//! Windows desktop integration. Uses the named login entry and the app's own writable directory.
use super::*;
use std::{io::Write, path::Path};
use windows_sys::Win32::{Globalization::GetUserDefaultUILanguage, UI::Controls::Dialogs::*};
use winreg::{enums::*, RegKey};

pub fn language() -> &'static str {
    // SAFETY: the function takes no pointers and returns a LANGID.
    match unsafe { GetUserDefaultUILanguage() } & 0x3ff {
        0x04 => "zh",
        0x0c => "fr",
        0x07 => "de",
        0x11 => "ja",
        0x12 => "ko",
        0x19 => "ru",
        0x0a => "es",
        0x22 => "uk",
        _ => "en",
    }
}

// Login is opt-in and can be changed only from the settings window.
const LOGIN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const ENTRY: &str = "PawDesk";
fn login_command(exe: &Path) -> Result<String, String> {
    let value = format!("\"{}\"", exe.to_str().ok_or("程序路径不可用")?);
    if value.encode_utf16().count() > 260 {
        return Err("请将桌宠放在较短的路径后再设置登录启动".into());
    }
    Ok(value)
}
fn launch_state(enabled: bool) -> Value {
    json!({"enabled":enabled,"requiresApproval":false})
}
#[tauri::command]
pub fn autostart_enabled(state: State<Local>) -> Result<Value, String> {
    if state.smoke || cfg!(feature = "preview") {
        return Ok(launch_state(false));
    }
    let expected = login_command(&std::env::current_exe().map_err(|e| e.to_string())?)?;
    let current = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(LOGIN)
        .and_then(|k| k.get_value::<String, _>(ENTRY));
    match current {
        Ok(value) => Ok(launch_state(value == expected)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(launch_state(false)),
        Err(e) => Err(e.to_string()),
    }
}
#[tauri::command]
pub fn set_autostart(
    window: WebviewWindow,
    state: State<Local>,
    enabled: bool,
) -> Result<Value, String> {
    if cfg!(feature = "preview") {
        return Err("试玩版不修改登录启动项".into());
    }
    if state.smoke || window.label() != "settings" || !window.is_visible().unwrap_or(false) {
        return Err("请在设置窗口切换登录启动".into());
    }
    let expected = login_command(&std::env::current_exe().map_err(|e| e.to_string())?)?;
    let root = RegKey::predef(HKEY_CURRENT_USER);
    let key = root
        .open_subkey_with_flags(LOGIN, KEY_QUERY_VALUE | KEY_SET_VALUE)
        .map_err(|e| e.to_string())?;
    match key.get_value::<String, _>(ENTRY) {
        Ok(value) if value != expected => {
            return Err("其他位置的桌宠已设置登录启动，请先在原位置关闭。".into())
        }
        Ok(_) if !enabled => key.delete_value(ENTRY).map_err(|e| e.to_string())?,
        Ok(_) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            if enabled {
                key.set_value(ENTRY, &expected).map_err(|e| e.to_string())?;
            }
        }
        Err(e) => return Err(e.to_string()),
    }
    autostart_enabled(state)
}

fn choose_exe(owner: isize) -> Result<Option<PathBuf>, String> {
    let mut buffer = vec![0u16; 32768];
    let filter: Vec<u16> = "Windows 应用程序 (*.exe)\0*.exe\0\0"
        .encode_utf16()
        .collect();
    let title: Vec<u16> = "选择全屏时要收起桌宠的程序\0".encode_utf16().collect();
    let mut dialog = OPENFILENAMEW {
        lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        hwndOwner: owner as _,
        lpstrFilter: filter.as_ptr(),
        lpstrTitle: title.as_ptr(),
        lpstrFile: buffer.as_mut_ptr(),
        nMaxFile: buffer.len() as u32,
        Flags: OFN_NOCHANGEDIR | OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_EXPLORER,
        ..Default::default()
    };
    // SAFETY: buffers live for the synchronous dialog call, no executable is launched.
    if unsafe { GetOpenFileNameW(&mut dialog) } == 0 {
        let err = unsafe { CommDlgExtendedError() };
        return if err == 0 {
            Ok(None)
        } else {
            Err(format!("无法打开文件选择器 ({err})"))
        };
    }
    let n = buffer
        .iter()
        .position(|&unit| unit == 0)
        .unwrap_or(buffer.len());
    Ok(Some(PathBuf::from(
        String::from_utf16(&buffer[..n]).map_err(|_| "路径无效")?,
    )))
}

pub fn add_target(existing: &Value, path: &Path) -> Result<(Value, Value), String> {
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or("文件名无效")?;
    let id = fullscreen::app_id(name).ok_or("请选择有效的 EXE 文件")?;
    if id == "pawdesk.exe" {
        return Err("不能选择桌宠本身".into());
    }
    let mut items = existing.as_array().cloned().unwrap_or_default();
    if items.iter().any(|item| {
        item["id"]
            .as_str()
            .is_some_and(|s| s.eq_ignore_ascii_case(&id))
    }) {
        return Err("这个应用已经在列表中".into());
    }
    let mut target = json!({"name":name,"id":id});
    if let Some(token) = fullscreen::folder(path) {
        target["dir"] = json!(token);
    }
    items.push(target.clone());
    Ok((target, json!({"fullscreenTargets":items})))
}

#[tauri::command]
pub async fn pick_fullscreen_app(app: AppHandle, window: WebviewWindow) -> Result<Value, String> {
    if window.label() != "settings" || app.state::<Local>().smoke {
        return Err("请在设置窗口选择程序".into());
    }
    let owner = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    let Some(path) = tauri::async_runtime::spawn_blocking(move || choose_exe(owner))
        .await
        .map_err(|e| e.to_string())??
    else {
        return Ok(Value::Null);
    };
    if !path.is_file() {
        return Err("文件已移动".into());
    }
    let (target, patch) = add_target(&app.state::<Local>().prefs()["fullscreenTargets"], &path)?;
    apply(&app, patch)?;
    Ok(target)
}

pub fn notify_running(root: &Path, show_settings: bool) {
    let _ = fs::write(
        root.join("activate"),
        if show_settings { "settings" } else { "show" },
    );
}
pub fn consume_activation(app: &AppHandle, root: &Path) {
    let file = root.join("activate");
    if let Ok(s) = fs::read_to_string(&file) {
        if fs::remove_file(file).is_err() {
            return;
        }
        set_pet_hidden(app.clone(), false);
        if s == "settings" {
            dispatch(app, "prefs")
        }
    }
}

fn accessible(x: i32, y: i32, w: u32, h: u32, area: (i32, i32, u32, u32)) -> bool {
    let (ax, ay, aw, ah) = area;
    let (cx, cy) = (x as i64 + w as i64 / 2, y as i64 + h as i64 / 2);
    cx >= ax as i64 + 32
        && cy >= ay as i64 + 32
        && cx < ax as i64 + aw as i64 - 32
        && cy < ay as i64 + ah as i64 - 32
}
pub fn restore(w: &WebviewWindow, root: &Path) -> bool {
    let Some((x, y)) = fs::read(root.join("position.json"))
        .ok()
        .and_then(|b| serde_json::from_slice::<(i32, i32)>(&b).ok())
    else {
        return false;
    };
    let Ok(size) = w.outer_size() else {
        return false;
    };
    let fits = w.available_monitors().is_ok_and(|list| {
        list.iter().any(|mon| {
            let a = mon.work_area();
            accessible(
                x,
                y,
                size.width,
                size.height,
                (a.position.x, a.position.y, a.size.width, a.size.height),
            )
        })
    });
    fits && w.set_position(PhysicalPosition::new(x, y)).is_ok()
}

#[derive(Default)]
pub struct Placement {
    pending: Option<(i32, i32)>,
    saved: Option<(i32, i32)>,
}
impl Placement {
    pub fn observe(&mut self, w: &WebviewWindow, root: &Path, offset: (i32, i32)) {
        if !w.is_visible().unwrap_or(false) || w.is_minimized().unwrap_or(true) {
            return;
        }
        if let Ok(p) = w.outer_position() {
            let xy = (p.x - offset.0, p.y - offset.1);
            if self.pending == Some(xy)
                && self.saved != Some(xy)
                && fs::write(root.join("position.json"), json!(xy).to_string()).is_ok()
            {
                self.saved = Some(xy);
            }
            self.pending = Some(xy);
        }
    }
}

struct Heartbeat {
    last: Instant,
    attempts: u8,
}

impl Default for Heartbeat {
    fn default() -> Self {
        Self {
            last: Instant::now(),
            attempts: 0,
        }
    }
}

#[derive(Debug, PartialEq)]
enum Recovery {
    Reload,
    Notify,
}
impl Heartbeat {
    fn check(&mut self, now: Instant) -> Option<Recovery> {
        if self.attempts > 3 || now.duration_since(self.last) < Duration::from_secs(25) {
            return None;
        }
        self.attempts += 1;
        self.last = now;
        Some(if self.attempts <= 3 {
            Recovery::Reload
        } else {
            Recovery::Notify
        })
    }
}
#[derive(Default)]
pub struct Health {
    heartbeat: Mutex<Heartbeat>,
    log: Mutex<Option<Instant>>,
}
impl Health {
    pub fn beat(&self) {
        *self.heartbeat.lock().unwrap() = Heartbeat::default();
    }
    pub fn note(&self, root: &Path, window: &str, tag: &str) {
        let mut last = self.log.lock().unwrap();
        if tag == "frontend_event" && last.is_some_and(|at| at.elapsed() < Duration::from_secs(20))
        {
            return;
        }
        *last = Some(Instant::now());
        let path = root.join("diag.log");
        let rotate = fs::metadata(&path).is_ok_and(|m| m.len() > 64 * 1024);
        if let Ok(mut f) = fs::OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(rotate)
            .append(!rotate)
            .open(path)
        {
            let _ = writeln!(f, "{} {} {}", local_minute(), window, tag);
        }
    }
    pub fn check(&self, w: &WebviewWindow, root: &Path, hidden: bool) {
        if hidden || !w.is_visible().unwrap_or(false) || w.is_minimized().unwrap_or(true) {
            self.beat();
            return;
        }
        let action = self.heartbeat.lock().unwrap().check(Instant::now());
        match action {
            Some(Recovery::Reload) => {
                self.note(root, "main", "heartbeat_timeout");
                let _ = w.reload();
            }
            Some(Recovery::Notify) => {
                self.note(root, "main", "recovery_paused");
                let path = root.join("diag.log");
                thread::spawn(move || {
                    use windows_sys::Win32::UI::WindowsAndMessaging::{
                        MessageBoxW, MB_ICONWARNING, MB_OK,
                    };
                    let text:Vec<_> = format!("桌宠画面连续三次重载后仍未响应。请在托盘菜单中选择「重启桌宠」。\n\n诊断日志\n{}\0",path.display()).encode_utf16().collect();
                    let title: Vec<_> = "PawDesk\0".encode_utf16().collect();
                    // SAFETY: both buffers are zero-terminated and live throughout the dialog.
                    unsafe {
                        MessageBoxW(
                            std::ptr::null_mut(),
                            text.as_ptr(),
                            title.as_ptr(),
                            MB_OK | MB_ICONWARNING,
                        );
                    }
                });
            }
            None => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stalled_renderer_retries_three_times_then_warns_once() {
        let health = Health::default();
        {
            let mut beat = health.heartbeat.lock().unwrap();
            let at = beat.last;
            assert_eq!(beat.check(at + Duration::from_secs(24)), None);
            for t in [25, 50, 75] {
                assert_eq!(
                    beat.check(at + Duration::from_secs(t)),
                    Some(Recovery::Reload)
                );
            }
            assert_eq!(
                beat.check(at + Duration::from_secs(100)),
                Some(Recovery::Notify)
            );
            assert_eq!(beat.check(at + Duration::from_secs(200)), None);
        }
        health.beat();
        assert_eq!(health.heartbeat.lock().unwrap().attempts, 0);
    }
    #[test]
    fn path_with_spaces_is_quoted() {
        assert_eq!(
            login_command(Path::new(r"E:\desk pet\app.exe")).unwrap(),
            r#""E:\desk pet\app.exe""#
        );
    }
    #[test]
    fn picker_matches_without_disclosing_full_paths() {
        let (item, patch) = add_target(&json!([]), Path::new(r"E:\Test\Foo.EXE")).unwrap();
        assert_eq!(item["id"], "foo.exe");
        assert_eq!(item["name"], "Foo.EXE");
        assert!(!item.to_string().contains("Test"));
        assert!(add_target(&patch["fullscreenTargets"], Path::new("foo.exe")).is_err());
        assert!(add_target(&json!([]), Path::new("a.cmd")).is_err());
    }
    #[test]
    fn unplugged_display_cannot_swallow_pet() {
        assert!(accessible(-800, 90, 564, 480, (-1920, 0, 1920, 1080)));
        assert!(!accessible(-800, 90, 564, 480, (0, 0, 1920, 1080)));
        assert!(!accessible(
            i32::MAX,
            i32::MIN,
            564,
            480,
            (0, 0, 1920, 1080)
        ));
    }
}
