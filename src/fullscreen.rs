//! Fullscreen targets use an EXE basename and an optional application-directory token.
//! Never send full paths or other applications' window titles to the WebView.
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::cell::RefCell;
use std::collections::{BTreeMap, HashSet};
use std::mem::size_of;
use std::path::Path;
use std::time::{Duration, Instant};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HANDLE, HWND, INVALID_HANDLE_VALUE, LPARAM, RECT},
    Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONULL},
    System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    },
    System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    },
    UI::WindowsAndMessaging::{
        EnumWindows, GetDesktopWindow, GetForegroundWindow, GetShellWindow, GetWindow,
        GetWindowLongW, GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
        GWL_EXSTYLE, GW_OWNER, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
    },
};

// Keep application identifiers safe for settings, filenames and display,
// then reads them back via dataset. Reject unsafe names before that round trip.
pub(super) fn app_id(name: &str) -> Option<String> {
    if name.trim() != name
        || name.len() <= 4
        || name.contains(['/', '\\', ':', '<', '>', '"', '\'', '&', '*', '?', '|'])
        || name.chars().any(char::is_control)
    {
        return None;
    }
    let id = name.to_lowercase();
    (id.ends_with(".exe")
        && !matches!(
            id.as_str(),
            "explorer.exe"
                | "shellexperiencehost.exe"
                | "searchhost.exe"
                | "startmenuexperiencehost.exe"
        ))
    .then_some(id)
}

// Some players open a second EXE for fullscreen video. Skip shared folders
// where grouping unrelated programs by their location would be surprising.
pub fn folder(path: &Path) -> Option<String> {
    let dir = path.parent()?;
    let leaf = dir.file_name()?.to_str()?.to_lowercase();
    if matches!(
        leaf.as_str(),
        "desktop"
            | "downloads"
            | "temp"
            | "bin"
            | "windows"
            | "system32"
            | "syswow64"
            | "program files"
            | "program files (x86)"
            | "programdata"
            | "documents"
    ) {
        return None;
    }
    let name = dir.to_str()?.to_lowercase().replace('/', "\\");
    let digest: [u8; 32] = Sha256::digest(name.as_bytes()).into();
    Some(digest.iter().map(|byte| format!("{byte:02x}")).collect())
}
fn application_folder(pid: u32) -> Option<String> {
    let mut exe = vec![0u16; 32768];
    let mut n = exe.len() as u32;
    // SAFETY: limited access for the system image filename only. The handle
    // is closed immediately and no process memory is read.
    let ok = unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return None;
        }
        let result = QueryFullProcessImageNameW(handle, 0, exe.as_mut_ptr(), &mut n);
        CloseHandle(handle);
        result != 0
    };
    if !ok {
        return None;
    }
    folder(Path::new(&String::from_utf16(&exe[..n as usize]).ok()?))
}

struct Snapshot(HANDLE);

impl Drop for Snapshot {
    fn drop(&mut self) {
        // SAFETY: we own one successful snapshot, never cloned or closed elsewhere.
        unsafe { CloseHandle(self.0) };
    }
}

fn names_for(mut wanted: HashSet<u32>) -> BTreeMap<String, (String, u32)> {
    let mut names = BTreeMap::new();
    if wanted.is_empty() {
        return names;
    }
    // SAFETY: TH32CS_SNAPPROCESS requests OS process metadata only.
    let raw = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if raw == INVALID_HANDLE_VALUE || raw.is_null() {
        return names;
    }
    let snapshot = Snapshot(raw);
    let mut entry = PROCESSENTRY32W {
        dwSize: size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    // SAFETY: the snapshot stays open and the correctly sized entry remains live
    // throughout the synchronous iteration. Only matched basenames leave this loop.
    unsafe {
        let mut ok = Process32FirstW(snapshot.0, &mut entry);
        while ok != 0 {
            if wanted.remove(&entry.th32ProcessID) {
                if let Some(end) = entry.szExeFile.iter().position(|c| *c == 0) {
                    if let Ok(name) = String::from_utf16(&entry.szExeFile[..end]) {
                        if let Some(id) = app_id(&name) {
                            names.entry(id).or_insert((name, entry.th32ProcessID));
                        }
                    }
                }
                if wanted.is_empty() {
                    break;
                }
            }
            ok = Process32NextW(snapshot.0, &mut entry);
        }
    }
    names
}

fn app_pid(hwnd: HWND, listing: bool) -> Option<u32> {
    let mut pid = 0;
    // SAFETY: User32 validates the borrowed HWND. The output pointer points
    // to a live u32 and is not retained. An expired window is not a match.
    unsafe {
        if hwnd.is_null()
            || hwnd == GetDesktopWindow()
            || hwnd == GetShellWindow()
            || IsWindowVisible(hwnd) == 0
            || IsIconic(hwnd) != 0
        {
            return None;
        }
        let style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if listing
            && style & WS_EX_APPWINDOW == 0
            && (style & WS_EX_TOOLWINDOW != 0 || !GetWindow(hwnd, GW_OWNER).is_null())
        {
            return None;
        }
        GetWindowThreadProcessId(hwnd, &mut pid);
    }
    (pid != 0 && pid != std::process::id()).then_some(pid)
}

unsafe extern "system" fn collect(hwnd: HWND, param: LPARAM) -> i32 {
    if let Some(pid) = app_pid(hwnd, true) {
        // SAFETY: running_apps passes this exclusive pointer only for the
        // duration of EnumWindows, which invokes callbacks synchronously.
        unsafe { &mut *(param as *mut HashSet<u32>) }.insert(pid);
    }
    1
}

pub fn running_apps() -> Value {
    let mut pids = HashSet::<u32>::new();
    // SAFETY: pids outlives all synchronous callbacks. No pointer is retained.
    unsafe { EnumWindows(Some(collect), (&mut pids as *mut HashSet<u32>) as LPARAM) };
    Value::Array(
        names_for(pids)
            .into_iter()
            .map(|(id, (name,pid))| json!({"id":id, "appName":name, "title":"", "dir":application_folder(pid)}))
            .collect(),
    )
}

fn covers_monitor(window: RECT, monitor: RECT) -> bool {
    // Compare against the whole monitor, not the taskbar-excluding work area.
    // The small tolerance permits rounding on mixed-DPI screens.
    monitor.right > monitor.left
        && monitor.bottom > monitor.top
        && window.left.abs_diff(monitor.left) <= 1
        && window.top.abs_diff(monitor.top) <= 1
        && window.right.abs_diff(monitor.right) <= 1
        && window.bottom.abs_diff(monitor.bottom) <= 1
}

fn selected(targets: &[Value], id: &str) -> bool {
    targets.iter().any(|target| {
        target
            .get("id")
            .and_then(Value::as_str)
            .and_then(app_id)
            .as_deref()
            == Some(id)
    })
}

struct ForegroundApp {
    pid: u32,
    checked: Instant,
    id: Option<String>,
    folder: Option<String>,
}
impl ForegroundApp {
    fn matches(&self, targets: &[Value]) -> bool {
        self.id.as_deref().is_some_and(|id| {
            selected(targets, id)
                || self.folder.as_ref().is_some_and(|token| {
                    targets
                        .iter()
                        .any(|target| target["dir"].as_str() == Some(token))
                })
        })
    }
}

thread_local! {
    // Avoid a process snapshot every input tick. Keep at most one basename,
    // recheck the enabled list each time, and expire the PID match promptly.
    static LAST_APP: RefCell<Option<ForegroundApp>> = const { RefCell::new(None) };
}

pub fn should_hide(settings: &Value) -> bool {
    let Some(targets) = settings["fullscreenTargets"].as_array() else {
        return false;
    };
    if settings["hideInFullscreen"].as_bool() != Some(true) || targets.is_empty() {
        return false;
    }
    let mut rect = RECT::default();
    let mut info = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    // SAFETY: borrowed system handles are checked; outputs have the documented
    // sizes, and all pointers remain live until their calls return.
    let pid = unsafe {
        let hwnd = GetForegroundWindow();
        let Some(pid) = app_pid(hwnd, false) else {
            return false;
        };
        let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONULL);
        if monitor.is_null()
            || GetMonitorInfoW(monitor, &mut info) == 0
            || GetWindowRect(hwnd, &mut rect) == 0
            || !covers_monitor(rect, info.rcMonitor)
        {
            return false;
        }
        pid
    };
    LAST_APP.with_borrow_mut(|cached| {
        if let Some(previous) = cached {
            if previous.pid == pid && previous.checked.elapsed() < Duration::from_secs(1) {
                return previous.matches(targets);
            }
        }
        let name = names_for(HashSet::from([pid])).into_keys().next();
        let app = ForegroundApp {
            pid,
            checked: Instant::now(),
            id: name,
            folder: if targets.iter().any(|t| t["dir"].is_string()) {
                application_folder(pid)
            } else {
                None
            },
        };
        let hide = app.matches(targets);
        *cached = Some(app);
        hide
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sibling_player_windows_match_without_storing_paths() {
        let token = folder(Path::new(r"E:\Apps\Player\ui.exe")).unwrap();
        assert_eq!(token.len(), 64);
        assert!(folder(Path::new(r"E:\Downloads\ui.exe")).is_none());
        assert!(app_id("Explorer.EXE").is_none());
        let helper = ForegroundApp {
            pid: 9,
            checked: Instant::now(),
            id: Some("video.exe".into()),
            folder: folder(Path::new(r"e:\apps\PLAYER\video.exe")),
        };
        assert!(helper.matches(&[json!({"id":"ui.exe","dir":token})]));
        assert!(!helper.matches(&[json!({"id":"other.exe","dir":"other"})]));
    }

    #[test]
    fn basename_only_case_insensitive() {
        let items = [json!({"id":"Player.EXE", "name":"unrelated.exe"})];
        assert!(selected(&items, "player.exe"));
        assert!(!selected(&items, "otherplayer.exe"));
        assert!(!selected(&items, "unrelated.exe"));
        assert_eq!(app_id("播放器.EXE").as_deref(), Some("播放器.exe"));
        assert!(!selected(&[json!({"id":r"C:\a\player.exe"})], "player.exe"));
    }

    #[test]
    fn reject_unsafe_picker_values() {
        for s in [
            ".exe",
            "x.exe.bak",
            "x<.exe",
            "a/b.exe",
            "a&b.exe",
            "a\"b.exe",
            "a\nb.exe",
        ] {
            assert!(app_id(s).is_none());
        }
    }

    #[test]
    fn disabled_and_empty_lists_never_hide() {
        assert!(!should_hide(
            &json!({"hideInFullscreen":true, "fullscreenTargets":[]})
        ));
        assert!(!should_hide(
            &json!({"hideInFullscreen":false, "fullscreenTargets":[{"id":"player.exe"}]})
        ));
    }

    #[test]
    fn monitor_area_excludes_maximized_work_area() {
        let screen = RECT {
            left: -1920,
            top: 0,
            right: 0,
            bottom: 1080,
        };
        assert!(covers_monitor(screen, screen));
        assert!(covers_monitor(RECT { top: 1, ..screen }, screen));
        assert!(!covers_monitor(
            RECT {
                bottom: 1040,
                ..screen
            },
            screen
        ));
        assert!(!covers_monitor(
            RECT {
                left: -1928,
                ..screen
            },
            screen
        ));
    }
}
