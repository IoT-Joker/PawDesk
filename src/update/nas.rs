//! Fallback for the public UGREENlink folder. No Tauri bridge, logged-in profile,
//! listener, clipboard, host objects or page-supplied file paths.
use super::{small_read, verify, version, Package, Release, META_LIMIT};
use serde_json::{json, Value};
use std::{
    cell::RefCell,
    fs,
    path::{Path, PathBuf},
    rc::Rc,
    sync::mpsc::{channel, Receiver},
    thread,
    time::{Duration, Instant},
};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::{
    core::{w, Interface, HSTRING, PCWSTR, PWSTR},
    Win32::{
        Foundation::{HWND, RECT},
        System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED},
    },
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DestroyWindow, DispatchMessageW, PeekMessageW, TranslateMessage, MSG,
    PM_REMOVE, WM_QUIT, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_POPUP,
};

type Result<T> = std::result::Result<T, String>;
const SHARE: Option<&str> = option_env!("PAWDESK_NAS_SHARE");
const PAGE: &str = include_str!("share.js");
const UNAVAILABLE: &str = "绿联分享不可用，请稍后重试";
const TIMEOUT: &str = "访问绿联分享超时，已保留本地版本";
const CHECK: Duration = Duration::from_secs(35);
const DOWNLOAD: Duration = Duration::from_secs(120);

fn share_url(input: &str) -> bool {
    let Some(rest) = input.strip_prefix("https://ug.link/") else {
        return false;
    };
    let Some((owner, id)) = rest.split_once("/filemgr/share-download/?id=") else {
        return false;
    };
    !owner.is_empty()
        && owner
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"_-".contains(&c))
        && id.len() == 32
        && id.bytes().all(|c| c.is_ascii_hexdigit())
}
fn allowed(input: &str) -> bool {
    tauri::Url::parse(input).is_ok_and(|url| {
        url.scheme() == "https"
            && url.port().is_none()
            && url.username().is_empty()
            && url.password().is_none()
            && url
                .host_str()
                .is_some_and(|host| host == "ug.link" || host.ends_with(".ug.link"))
    })
}
pub(super) fn enabled() -> bool {
    SHARE.is_some_and(share_url)
}
fn newest(list: &Value) -> Option<&str> {
    list.as_array()?
        .iter()
        .filter_map(|name| {
            let tag = name.as_str()?.strip_prefix("PawDesk-v")?;
            Some((version(tag).ok()?, tag))
        })
        .max_by_key(|v| v.0)
        .map(|v| v.1)
}

fn unavailable<T>(_: T) -> String {
    UNAVAILABLE.into()
}

// This object only lives on its worker STA. Pump a bounded batch at a time so even
// a busy page cannot prevent cancellation or keep startup waiting indefinitely.
struct Pump<'a> {
    deadline: Instant,
    check: &'a dyn Fn() -> Result<()>,
}
impl Pump<'_> {
    fn poll(&self) -> Result<()> {
        (self.check)()?;
        if Instant::now() >= self.deadline {
            return Err(TIMEOUT.into());
        }
        // SAFETY: the STA owns this message queue and all its window handles.
        unsafe {
            let mut msg = MSG::default();
            for _ in 0..64 {
                if PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, PM_REMOVE) == 0 {
                    break;
                }
                if msg.message == WM_QUIT {
                    return Err(UNAVAILABLE.into());
                }
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
        thread::sleep(Duration::from_millis(12));
        Ok(())
    }
    fn receive<T>(&self, rx: Receiver<T>) -> Result<T> {
        loop {
            match rx.try_recv() {
                Ok(value) => return Ok(value),
                Err(std::sync::mpsc::TryRecvError::Empty) => self.poll()?,
                Err(_) => return Err(UNAVAILABLE.into()),
            }
        }
    }
    fn pause(&self, ms: u64) -> Result<()> {
        let end = Instant::now() + Duration::from_millis(ms);
        while Instant::now() < end {
            self.poll()?
        }
        Ok(())
    }
}

struct Host(HWND);
impl Host {
    fn new() -> Result<Self> {
        // SAFETY: fresh worker STA. The system STATIC class needs no custom WndProc.
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED)
                .ok()
                .map_err(unavailable)?;
            let hwnd = CreateWindowExW(
                WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW,
                w!("STATIC").as_ptr(),
                std::ptr::null(),
                WS_POPUP,
                0,
                0,
                1200,
                860,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null(),
            );
            if hwnd.is_null() {
                CoUninitialize();
                return Err(UNAVAILABLE.into());
            }
            Ok(Self(HWND(hwnd)))
        }
    }
}
impl Drop for Host {
    fn drop(&mut self) {
        // SAFETY: the controller and its callbacks have gone out of scope on this STA.
        unsafe {
            DestroyWindow(self.0 .0);
            CoUninitialize();
        }
    }
}

#[derive(Default)]
struct Transfer {
    expected: Option<(PathBuf, u64)>,
    active: Option<ICoreWebView2DownloadOperation>,
}
struct Browser {
    controller: ICoreWebView2Controller,
    view: ICoreWebView2,
    transfer: Rc<RefCell<Transfer>>,
}
impl Drop for Browser {
    fn drop(&mut self) {
        // SAFETY: all WebView interfaces belong to this thread.
        unsafe {
            let active = self.transfer.borrow_mut().active.take();
            if let Some(op) = active {
                let _ = op.Cancel();
            }
            let _ = self.controller.Close();
        }
    }
}
impl Browser {
    fn open(host: &Host, profile: &Path, url: &str, pump: &Pump<'_>) -> Result<Self> {
        let (tx, rx) = channel();
        // SAFETY: COM is initialized, paths are copied by WebView2, the host outlives
        // this controller, and callbacks only hold owned data on the worker STA.
        unsafe {
            CreateCoreWebView2EnvironmentWithOptions(
                PCWSTR::null(),
                &HSTRING::from(profile.as_os_str()),
                None,
                &CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |ok, env| {
                    let _ = tx.send(ok.and_then(|_| env.ok_or_else(windows::core::Error::empty)));
                    Ok(())
                })),
            )
            .map_err(unavailable)?;
            let env = pump
                .receive(rx)?
                .map_err(unavailable)?
                .cast::<ICoreWebView2Environment10>()
                .map_err(unavailable)?;
            let options = env
                .CreateCoreWebView2ControllerOptions()
                .map_err(unavailable)?;
            options
                .SetIsInPrivateModeEnabled(true)
                .map_err(unavailable)?;
            let (tx, rx) = channel();
            env.CreateCoreWebView2ControllerWithOptions(
                host.0,
                &options,
                &CreateCoreWebView2ControllerCompletedHandler::create(Box::new(
                    move |ok, controller| {
                        let _ = tx.send(
                            ok.and_then(|_| controller.ok_or_else(windows::core::Error::empty)),
                        );
                        Ok(())
                    },
                )),
            )
            .map_err(unavailable)?;
            let controller = pump.receive(rx)?.map_err(unavailable)?;
            let view = controller.CoreWebView2().map_err(unavailable)?;
            let browser = Self {
                controller,
                view,
                transfer: Default::default(),
            };
            browser.configure().map_err(unavailable)?;
            browser
                .view
                .Navigate(&HSTRING::from(url))
                .map_err(unavailable)?;
            Ok(browser)
        }
    }
    fn configure(&self) -> windows::core::Result<()> {
        // SAFETY: handlers are owned by the isolated view. Native pointers from URI
        // getters are converted immediately and freed by CoTaskMemPWSTR.
        unsafe {
            self.controller.SetBounds(RECT {
                left: 0,
                top: 0,
                right: 1200,
                bottom: 860,
            })?;
            self.controller.SetIsVisible(false)?;
            let view = &self.view;
            view.cast::<ICoreWebView2_8>()?.SetIsMuted(true)?;
            let settings = view.Settings()?;
            settings.SetAreHostObjectsAllowed(false)?;
            settings.SetIsWebMessageEnabled(false)?;
            settings.SetAreDefaultScriptDialogsEnabled(false)?;
            settings.SetAreDefaultContextMenusEnabled(false)?;
            settings.SetAreDevToolsEnabled(false)?;
            let mut token = 0;
            view.add_NewWindowRequested(
                &NewWindowRequestedEventHandler::create(Box::new(|_, args| {
                    if let Some(args) = args {
                        args.SetHandled(true)?;
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            let state = self.transfer.clone();
            view.add_PermissionRequested(
                &PermissionRequestedEventHandler::create(Box::new(move |_, args| {
                    if let Some(args) = args {
                        let mut kind = COREWEBVIEW2_PERMISSION_KIND_UNKNOWN_PERMISSION;
                        args.PermissionKind(&mut kind)?;
                        let asset = state
                            .borrow()
                            .expected
                            .as_ref()
                            .is_some_and(|(p, _)| p.ends_with("asset.part"));
                        let mut uri = PWSTR::null();
                        // The second download is initiated only after signature verification.
                        // Grant no general browser permissions and never persist this choice.
                        if kind == COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS
                            && asset
                            && args.Uri(&mut uri).is_ok()
                            && allowed(&CoTaskMemPWSTR::from(uri).to_string())
                        {
                            args.cast::<ICoreWebView2PermissionRequestedEventArgs3>()?
                                .SetSavesInProfile(false)?;
                            args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW)?;
                        } else {
                            args.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)?;
                        }
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            view.add_NavigationStarting(
                &NavigationStartingEventHandler::create(Box::new(|_, args| {
                    if let Some(args) = args {
                        let mut ptr = PWSTR::null();
                        if args.Uri(&mut ptr).is_err()
                            || !allowed(&CoTaskMemPWSTR::from(ptr).to_string())
                        {
                            args.SetCancel(true)?;
                        }
                    }
                    Ok(())
                })),
                &mut token,
            )?;
            view.cast::<ICoreWebView2_10>()?
                .add_BasicAuthenticationRequested(
                    &BasicAuthenticationRequestedEventHandler::create(Box::new(|_, args| {
                        if let Some(args) = args {
                            args.SetCancel(true)?;
                        }
                        Ok(())
                    })),
                    &mut token,
                )?;
            let state = self.transfer.clone();
            view.cast::<ICoreWebView2_4>()?.add_DownloadStarting(
                &DownloadStartingEventHandler::create(Box::new(move |_, args| {
                    let Some(args) = args else { return Ok(()) };
                    args.SetHandled(true)?;
                    args.SetCancel(true)?;
                    let Some((path, limit)) = state.borrow_mut().expected.take() else {
                        return Ok(());
                    };
                    let op = args.DownloadOperation()?;
                    let mut uri = PWSTR::null();
                    op.Uri(&mut uri)?;
                    let mut size = 0;
                    op.TotalBytesToReceive(&mut size)?;
                    if !allowed(&CoTaskMemPWSTR::from(uri).to_string())
                        || !(1..=limit as i64).contains(&size)
                    {
                        return Ok(());
                    }
                    args.SetResultFilePath(&HSTRING::from(path.as_os_str()))?;
                    state.borrow_mut().active = Some(op);
                    args.SetCancel(false)
                })),
                &mut token,
            )?;
        }
        Ok(())
    }

    fn until(&self, pump: &Pump<'_>, mode: &str, name: &str) -> Result<Value> {
        let js = format!("({PAGE})({},{})", json!(mode), json!(name));
        loop {
            let (tx, rx) = channel();
            // SAFETY: only the embedded, constant DOM adapter runs. Arguments are JSON
            // strings, and ExecuteScript returns data rather than executable source.
            unsafe {
                self.view
                    .ExecuteScript(
                        &HSTRING::from(&js),
                        &ExecuteScriptCompletedHandler::create(Box::new(move |ok, body| {
                            let _ = tx.send(ok.map(|_| body));
                            Ok(())
                        })),
                    )
                    .map_err(unavailable)?;
            }
            if let Ok(body) = pump.receive(rx)? {
                let value: Value = serde_json::from_str(&body).unwrap_or_default();
                if value == "blocked" {
                    return Err(UNAVAILABLE.into());
                }
                if value == true || newest(&value).is_some() {
                    return Ok(value);
                }
            }
            pump.pause(250)?;
        }
    }
    fn file(
        &self,
        pump: &Pump<'_>,
        dir: &Path,
        name: &str,
        limit: u64,
        mut progress: impl FnMut(u64),
    ) -> Result<Vec<u8>> {
        let start = Pump {
            deadline: pump.deadline.min(Instant::now() + Duration::from_secs(12)),
            check: pump.check,
        };
        self.until(&start, "select", name)?;
        // A fresh directory created by the caller. Never trust a suggested path or name.
        let path = dir.join(if name == "latest.json" {
            "meta.part"
        } else {
            "asset.part"
        });
        self.transfer.borrow_mut().expected = Some((path.clone(), limit));
        self.until(&start, "download", name)?;
        let op = loop {
            if let Some(op) = self.transfer.borrow().active.clone() {
                break op;
            }
            if self.transfer.borrow().expected.is_none() {
                return Err(UNAVAILABLE.into());
            }
            start.poll()?;
        };
        loop {
            pump.pause(100)?;
            let mut state = COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS;
            let mut count = 0;
            // SAFETY: download belongs to this view. Both out pointers are local.
            unsafe {
                op.State(&mut state).map_err(unavailable)?;
                op.BytesReceived(&mut count).map_err(unavailable)?;
            }
            if count < 0 || count as u64 > limit {
                return Err("绿联文件超过大小限制".into());
            }
            progress(count as u64 * 100 / limit);
            match state {
                COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED => break,
                COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS => continue,
                _ => return Err("绿联下载中断".into()),
            }
        }
        self.transfer.borrow_mut().active = None;
        small_read(&path, limit)
    }
}

struct Scratch(PathBuf);
impl Drop for Scratch {
    fn drop(&mut self) {
        // This uniquely named directory contains only this request's downloads.
        let _ = fs::remove_dir_all(&self.0);
    }
}

// A folder name locates a candidate. Only a verified manifest can identify
// the update, and a GitHub manifest already seen is a lower bound.
fn needed(release: &Release, tag: &str, current: &str, minimum: Option<&Release>) -> Result<bool> {
    if release.tag != tag {
        return Err("绿联文件夹与签名版本不符".into());
    }
    if let Some(known) = minimum {
        if version(tag)? < version(&known.tag)?
            || (tag == known.tag && (known.digest != release.digest || known.size != release.size))
        {
            return Err("绿联还未同步 GitHub 上的版本".into());
        }
    }
    Ok(version(tag)? > version(current)?)
}

pub(super) fn fetch(
    dir: &Path,
    current: &str,
    minimum: Option<&Release>,
    check: &dyn Fn() -> Result<()>,
    mut progress: impl FnMut(&Release, u64),
) -> Result<Option<Package>> {
    let url = SHARE.filter(|s| share_url(s)).ok_or(UNAVAILABLE)?;
    check()?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let path = dir.join(format!("nas-{}-{stamp}", std::process::id()));
    fs::create_dir(&path).map_err(|e| e.to_string())?;
    let scratch = Scratch(path);
    let mut pump = Pump {
        deadline: Instant::now() + CHECK,
        check,
    };
    let host = Host::new()?;
    let view = Browser::open(&host, &dir.join("UGREEN.WebView2"), url, &pump)?;
    view.until(&pump, "open", "PawDesk")?;
    let list = view.until(&pump, "list", "")?;
    let tag = newest(&list).ok_or(UNAVAILABLE)?;
    view.until(&pump, "open", &format!("PawDesk-v{tag}"))?;
    let raw = view.file(&pump, &scratch.0, "latest.json", META_LIMIT, |_| {})?;
    let release = verify(&raw)?;
    if !needed(&release, tag, current, minimum)? {
        return Ok(None);
    }
    progress(&release, 0);
    pump.deadline = Instant::now() + DOWNLOAD;
    let data = view.file(&pump, &scratch.0, "PawDesk.exe", release.size, |p| {
        progress(&release, p)
    })?;
    if !release.matches(&data) {
        return Err("绿联文件未通过大小或 SHA-256 校验".into());
    }
    check()?;
    Ok(Some(Package { release, raw, data }))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn fallback_verifies_version_and_github_identity_before_fetching_asset() {
        let original = Release {
            tag: "0.1.6".into(),
            digest: "abc".into(),
            size: 10,
            notes: String::new(),
        };
        let decide = |r: &Release, dir: &str, local: &str| needed(r, dir, local, Some(&original));
        assert_eq!(decide(&original, "0.1.6", "0.1.4"), Ok(true));
        assert_eq!(decide(&original, "0.1.6", "0.1.6"), Ok(false));
        assert_eq!(decide(&original, "0.1.6", "0.1.7"), Ok(false));
        assert!(decide(&original, "0.1.7", "0.1.4").is_err());
        for other in [
            Release {
                digest: "def".into(),
                ..original.clone()
            },
            Release {
                size: 11,
                ..original.clone()
            },
            Release {
                tag: "0.1.5".into(),
                ..original.clone()
            },
        ] {
            assert!(decide(&other, &other.tag, "0.1.4").is_err());
        }
    }
    #[test]
    #[ignore = "release workstation only: reads back the published pair via WebView2"]
    fn nas_release_readback() {
        let current = super::super::CURRENT;
        let dir = std::env::temp_dir().join(format!("pawdesk-nas-readback-{}", std::process::id()));
        let dist = PathBuf::from(format!(".release/dist/v{current}"));
        let package = fetch(&dir, "0.0.0", None, &|| Ok(()), |_, _| {})
            .unwrap()
            .unwrap();
        assert_eq!(package.release.tag, current);
        for (file, data) in [("latest.json", package.raw), ("PawDesk.exe", package.data)] {
            assert!(
                fs::read(dist.join(file)).unwrap() == data,
                "mismatched {file}"
            );
            println!(
                "NAS {file}: {} bytes {}",
                data.len(),
                super::super::digest(&data)
            );
        }
        // Repeat with a clean view. No EXE request is allowed for the current version.
        assert!(fetch(&dir, current, None, &|| Ok(()), |_, _| panic!(
            "unexpected download"
        ))
        .unwrap()
        .is_none());
    }
    #[test]
    fn only_public_share_and_secure_origins() {
        assert!(share_url(
            "https://ug.link/test/filemgr/share-download/?id=0123456789abcdef0123456789abcdef"
        ));
        for address in [
            "https://ug.link/x/filemgr/collect-invite/?id=0123456789abcdef0123456789abcdef",
            "https://ug.link/../filemgr/share-download/?id=0123456789abcdef0123456789abcdef",
            "https://ug.link/test/filemgr/share-download/?id=bad",
        ] {
            assert!(!share_url(address));
        }
        assert!(allowed("https://a.b.ug.link/"));
        for url in [
            "http://ug.link/",
            "https://ug.link.bad.invalid/",
            "https://evilug.link",
            "https://ug.link:1234/",
            "file:///C:/",
            "https://ug.link@bad.invalid/",
        ] {
            assert!(!allowed(url));
        }
    }
    #[test]
    fn select_numeric_version_ignore_unknown_folders() {
        assert_eq!(
            newest(&json!([
                "PawDesk",
                "latest.json",
                "PawDesk-v0.1.9",
                "PawDesk-v0.1.10",
                "PawDesk-v1.0.0-test",
                "PawDesk-v1.0.01"
            ])),
            Some("0.1.10")
        );
        assert_eq!(newest(&json!(["PawDesk-v../test", "PawDesk", null])), None);
    }
}
