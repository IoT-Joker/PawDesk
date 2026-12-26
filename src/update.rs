//! Signed GitHub releases with a Gitee mirror and an optional NAS. Destination
//! paths are fixed locally. A pending update is re-verified at startup.
mod nas;
use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use ed25519_dalek::{Signature, VerifyingKey};
use sha2::{Digest, Sha256};
use std::{
    ffi::c_void,
    io::Write,
    path::Path,
    process::Command,
    ptr::{null, null_mut},
};
use windows_sys::Win32::Networking::WinHttp::*;

const CHANNEL: &str = "IoT-Joker/PawDesk";
// The release signer and product ID stay the same on every download host.
const GITEE_REPO: &str = "git_Joker/PawDesk";
const CURRENT: &str = env!("CARGO_PKG_VERSION");
const LIMIT: u64 = 96 * 1024 * 1024;
const META_LIMIT: u64 = 48 * 1024;
fn digest(data: &[u8]) -> String {
    use std::fmt::Write;
    let mut text = String::with_capacity(64);
    for byte in Sha256::digest(data) {
        write!(&mut text, "{byte:02x}").unwrap();
    }
    text
}
fn version(s: &str) -> Result<[u32; 3], String> {
    let bad = "版本号无效";
    let list = s
        .split('.')
        .map(|n| {
            if n.is_empty()
                || n.len() > 7
                || (n.starts_with('0') && n.len() > 1)
                || !n.bytes().all(|c| c.is_ascii_digit())
            {
                return Err(bad);
            }
            n.parse::<u32>().map_err(|_| bad)
        })
        .collect::<Result<Vec<_>, _>>()?;
    list.try_into().map_err(|_| bad.into())
}

struct Package {
    release: Release,
    raw: Vec<u8>,
    data: Vec<u8>,
}
#[derive(Clone, Debug)]
struct Release {
    tag: String,
    size: u64,
    digest: String,
    notes: String,
}
impl Release {
    fn matches(&self, data: &[u8]) -> bool {
        data.len() as u64 == self.size && digest(data) == self.digest && data.starts_with(b"MZ")
    }
    fn newer(&self) -> bool {
        version(&self.tag).unwrap() > version(CURRENT).unwrap()
    }
}
fn verify(data: &[u8]) -> Result<Release, String> {
    verify_with(data, include_str!("release.pub").trim())
}
fn verify_with(data: &[u8], key: &str) -> Result<Release, String> {
    let err = "未通过 PawDesk 发布签名验证";
    if data.len() as u64 > META_LIMIT {
        return Err(err.into());
    }
    let outer: Value = serde_json::from_slice(data).map_err(|_| "更新清单格式错误")?;
    let decode = |field: &str| {
        STANDARD
            .decode(outer[field].as_str().ok_or(err)?)
            .map_err(|_| err)
    };
    let body = decode("signed")?;
    let sig = Signature::from_slice(&decode("signature")?).map_err(|_| err)?;
    let pubkey: [u8; 32] = STANDARD
        .decode(key)
        .map_err(|_| err)?
        .try_into()
        .map_err(|_| err)?;
    VerifyingKey::from_bytes(&pubkey)
        .map_err(|_| err)?
        .verify_strict(&body, &sig)
        .map_err(|_| err)?;
    let v: Value = serde_json::from_slice(&body).map_err(|_| "更新信息格式错误")?;
    if v["product"] != CHANNEL || v["target"] != "windows-x64" || v["file"] != "PawDesk.exe" {
        return Err("更新包不适用于这个应用或平台".into());
    }
    let tag = v["version"].as_str().ok_or("无版本号")?;
    version(tag)?;
    let size = v["size"]
        .as_u64()
        .filter(|n| (1..=LIMIT).contains(n))
        .ok_or("更新大小无效")?;
    let hash = v["sha256"]
        .as_str()
        .filter(|s| s.len() == 64 && s.bytes().all(|c| c.is_ascii_hexdigit()))
        .ok_or("更新摘要无效")?;
    Ok(Release {
        tag: tag.into(),
        size,
        digest: hash.to_lowercase(),
        notes: v["notes"].as_str().unwrap_or_default().into(),
    })
}
type Internet = *mut c_void;
struct Handle(Internet);
impl Handle {
    fn checked(p: Internet) -> Result<Self, String> {
        if p.is_null() {
            Err(net_error())
        } else {
            Ok(Self(p))
        }
    }
}
impl Drop for Handle {
    fn drop(&mut self) {
        // SAFETY: unique, successfully opened WinHTTP handle.
        unsafe {
            WinHttpCloseHandle(self.0);
        }
    }
}
fn net_error() -> String {
    format!("连接发布站点失败 ({})", std::io::Error::last_os_error())
}
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

fn get(
    host: &str,
    path: &str,
    max: u64,
    mut accept: impl FnMut(&[u8]) -> Result<(), String>,
) -> Result<(), String> {
    // SAFETY: synchronous requests, NUL-terminated strings and stack buffers live through each call.
    // The default WinHTTP TLS certificate checks and HTTPS downgrade protection stay enabled.
    unsafe {
        let session = Handle::checked(WinHttpOpen(
            wide("PawDesk-Windows/1.0").as_ptr(),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            null(),
            null(),
            0,
        ))?;
        if WinHttpSetTimeouts(session.0, 5000, 6000, 6000, 12000) == 0 {
            return Err(net_error());
        }
        let conn = Handle::checked(WinHttpConnect(session.0, wide(host).as_ptr(), 443, 0))?;
        let req = Handle::checked(WinHttpOpenRequest(
            conn.0,
            wide("GET").as_ptr(),
            wide(path).as_ptr(),
            null(),
            null(),
            null(),
            WINHTTP_FLAG_SECURE,
        ))?;
        if WinHttpSendRequest(req.0, null(), 0, null(), 0, 0, 0) == 0
            || WinHttpReceiveResponse(req.0, null_mut()) == 0
        {
            return Err(net_error());
        }
        let mut code = 0u32;
        let mut len = 4u32;
        if WinHttpQueryHeaders(
            req.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            null(),
            (&mut code as *mut u32).cast(),
            &mut len,
            null_mut(),
        ) == 0
        {
            return Err(net_error());
        }
        if code != 200 {
            return Err(format!("更新服务返回 HTTP {code}"));
        }
        let mut buf = vec![0u8; 65536];
        let mut total = 0;
        loop {
            let mut read = 0;
            if WinHttpReadData(req.0, buf.as_mut_ptr().cast(), buf.len() as u32, &mut read) == 0 {
                return Err(net_error());
            }
            if read == 0 {
                break;
            }
            total += u64::from(read);
            if total > max {
                return Err("下载内容超出预期大小".into());
            }
            accept(&buf[..read as usize])?;
        }
    }
    Ok(())
}
fn bytes(host: &str, path: &str, max: u64) -> Result<Vec<u8>, String> {
    let mut buf = Vec::new();
    get(host, path, max, |chunk| {
        buf.extend_from_slice(chunk);
        Ok(())
    })?;
    Ok(buf)
}

#[derive(Default)]
pub struct Updates {
    status: Mutex<Value>,
    busy: AtomicBool,
    stop: AtomicBool,
    ready: AtomicBool,
    idle_armed: AtomicBool,
}
impl Updates {
    fn arm_idle(&self, status: &Value) {
        self.idle_armed.store(
            status["state"] == "ready" && status["manualOnly"] != true,
            Ordering::Release,
        );
    }
    fn begin_idle_restart(
        &self,
        idle: impl Fn() -> Option<Duration>,
        verify: impl FnOnce() -> Result<(), String>,
    ) -> Result<bool, String> {
        let due = || idle().is_some_and(|elapsed| elapsed >= Duration::from_secs(5 * 60));
        if !self.idle_armed.load(Ordering::Acquire)
            || !due()
            || self.busy.swap(true, Ordering::AcqRel)
        {
            return Ok(false);
        }
        // Verification may take long enough for the user to resume work.
        let result = verify().map(|()| due());
        if !matches!(result, Ok(false)) {
            self.idle_armed.store(false, Ordering::Release);
        }
        if !matches!(result, Ok(true)) {
            self.busy.store(false, Ordering::Release);
        }
        result
    }
    pub fn cancel(&self) {
        self.stop.store(true, Ordering::Release)
    }
    fn dismiss(&self, version: &str) -> Result<Value, String> {
        let mut status = self.status.lock().unwrap();
        if status["state"] != "ready" || status["version"] != version {
            return Err("更新状态已改变".into());
        }
        // The choice only affects the question, never the idle timer or the package.
        status["dismissed"] = json!(true);
        Ok(status.clone())
    }
    pub(super) fn set(&self, app: &AppHandle, data: Value) {
        self.arm_idle(&data);
        *self.status.lock().unwrap() = data.clone();
        let _ = app.emit_to("main", "update-status", &data);
        let _ = app.emit_to("settings", "update-status", data);
    }
}
fn ready_status(r: &Release) -> Value {
    json!({"state":"ready","version":r.tag,"notes":r.notes})
}

fn small_read(path: &Path, limit: u64) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let file = fs::File::open(path).map_err(|e| e.to_string())?;
    let mut buf = Vec::new();
    file.take(limit + 1)
        .read_to_end(&mut buf)
        .map_err(|e| e.to_string())?;
    if buf.len() as u64 > limit {
        return Err("文件大小超过限制".into());
    }
    Ok(buf)
}
fn pending(dir: &Path) -> Result<(Release, Vec<u8>), String> {
    let r = verify(&small_read(&dir.join("latest.json"), META_LIMIT)?)?;
    if !r.newer() {
        return Err("版本已过期".into());
    }
    let data = small_read(&dir.join("PawDesk.next"), r.size)?;
    if !r.matches(&data) {
        return Err("文件校验失败".into());
    }
    Ok((r, data))
}

fn store_asset(path: &Path, data: &[u8]) -> Result<(), String> {
    let temp = path.with_extension(format!("{}.part", std::process::id()));
    let mut f = fs::File::create_new(&temp).map_err(|e| e.to_string())?;
    let result = f.write_all(data).and_then(|_| f.sync_all());
    drop(f);
    let done = result.and_then(|_| fs::rename(&temp, path));
    if done.is_err() {
        let _ = fs::remove_file(temp);
    }
    done.map_err(|e| e.to_string())
}
// Startup uses the same authenticated manifest and payload as the settings UI.
// A worker may outlive its deadline (e.g. blocked DNS), but can never write files.
const CHECK_WAIT: Duration = Duration::from_secs(5);
const DOWNLOAD_WAIT: Duration = Duration::from_secs(45);
const PERIOD: Duration = Duration::from_secs(30 * 60);

fn bounded<T: Send + 'static>(
    timeout: Duration,
    work: impl FnOnce(Instant) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let deadline = Instant::now() + timeout;
    let (tx, rx) = std::sync::mpsc::sync_channel(1);
    thread::Builder::new()
        .name("pawdesk-startup-update".into())
        .spawn(move || {
            let _ = tx.send(work(deadline));
        })
        .map_err(|e| e.to_string())?;
    rx.recv_timeout(deadline.saturating_duration_since(Instant::now()))
        .map_err(|_| "启动检查超时，已继续运行本地版本".to_string())?
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Direct {
    GitHub,
    Gitee(&'static str),
}

fn mirror_repo(s: &'static str) -> Option<Direct> {
    let (owner, repo) = s.split_once('/')?;
    let valid = |part: &str| {
        (1..=100).contains(&part.len())
            && part.as_bytes()[0].is_ascii_alphanumeric()
            && part
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_' | b'.'))
            && !part.ends_with('.')
            && !part.ends_with(".git")
    };
    (valid(owner) && valid(repo)).then_some(Direct::Gitee(s))
}
fn gitee() -> Option<Direct> {
    mirror_repo(option_env!("PAWDESK_GITEE_REPO").unwrap_or(GITEE_REPO))
}

impl Direct {
    fn label(self) -> &'static str {
        match self {
            Self::GitHub => "GitHub",
            Self::Gitee(_) => "Gitee",
        }
    }
    fn host(self) -> &'static str {
        match self {
            Self::GitHub => "github.com",
            Self::Gitee(_) => "gitee.com",
        }
    }
    fn manifest(self) -> String {
        match self {
            Self::GitHub => format!("/{CHANNEL}/releases/latest/download/latest.json"),
            Self::Gitee(repo) => format!("/{repo}/releases/download/latest/latest.json"),
        }
    }
    fn asset(self, tag: &str) -> String {
        let repo = match self {
            Self::GitHub => CHANNEL,
            Self::Gitee(repo) => repo,
        };
        format!("/{repo}/releases/download/v{tag}/PawDesk.exe")
    }
    fn latest(self) -> Result<(Release, Vec<u8>), String> {
        let raw = bytes(self.host(), &self.manifest(), META_LIMIT)?;
        Ok((verify(&raw)?, raw))
    }
}

fn direct_sources<T>(
    mirror: Option<Direct>,
    mut attempt: impl FnMut(Direct) -> Result<T, String>,
    before_retry: impl FnOnce() -> Result<(), String>,
) -> Result<T, String> {
    match (attempt(Direct::GitHub), mirror) {
        (Err(_), Some(site)) => {
            before_retry()?;
            attempt(site).map_err(|e| format!("GitHub 和 Gitee 更新未完成。{e}"))
        }
        (result, _) => result,
    }
}

fn download(
    site: Direct,
    release: &Release,
    mut progress: impl FnMut(u64) -> Result<(), String>,
) -> Result<Vec<u8>, String> {
    let path = site.asset(&release.tag);
    let mut data = Vec::with_capacity(release.size as usize);
    get(site.host(), &path, release.size, |chunk| {
        data.extend_from_slice(chunk);
        progress(data.len() as u64 * 100 / release.size)
    })?;
    if !release.matches(&data) {
        return Err("下载的文件未通过大小或 SHA-256 校验".into());
    }
    Ok(data)
}

fn stage(
    dir: &Path,
    raw: &[u8],
    data: &[u8],
    check: impl Fn() -> Result<(), String>,
) -> Result<(), String> {
    check()?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    store_asset(&dir.join("PawDesk.next"), data)?;
    check()?;
    // This file is the commit marker. apply_pending re-reads and verifies both files.
    store_asset(&dir.join("latest.json"), raw)
}

fn prepare(
    dir: &Path,
    startup: bool,
    check: &dyn Fn() -> Result<(), String>,
    mut notify: impl FnMut(Value),
) -> Result<Option<Release>, String> {
    let mut last = None;
    let mut progress = |release: Option<&Release>, percent: u64, source: &'static str| {
        let Some(release) = release else {
            notify(json!({"state":"checking","source":source}));
            return;
        };
        if last != Some((percent, source)) {
            last = Some((percent, source));
            notify(
                json!({"state":"downloading","version":release.tag,"percent":percent,"source":source}),
            );
        }
    };
    let mut known: Option<(Release, Vec<u8>)> = None;
    let attempt = |site: Direct| -> Result<Option<Package>, String> {
        check()?;
        // If GitHub supplied a signed release but lost the EXE connection, ask
        // the mirror only for that exact asset. A lagging mirror cannot lower the version.
        if known.is_none() {
            if site != Direct::GitHub {
                progress(None, 0, site.label())
            }
            let (release, raw) = bounded(CHECK_WAIT, move |_| site.latest())?;
            check()?;
            if !release.newer() {
                return Ok(None);
            }
            if let Ok((cached, _)) = pending(dir) {
                if version(&cached.tag)? >= version(&release.tag)? {
                    return Ok(None);
                }
            }
            known = Some((release, raw));
        }
        let (release, raw) = known.as_ref().ok_or("缺少签名清单")?;
        progress(Some(release), 0, site.label());
        let data = if startup {
            let target = release.clone();
            bounded(DOWNLOAD_WAIT, move |deadline| {
                download(site, &target, |_| {
                    if Instant::now() < deadline {
                        Ok(())
                    } else {
                        Err("下载更新超时".into())
                    }
                })
            })?
        } else {
            download(site, release, |percent| {
                check()?;
                progress(Some(release), percent, site.label());
                Ok(())
            })?
        };
        Ok(Some(Package {
            release: release.clone(),
            raw: raw.clone(),
            data,
        }))
    };
    let mirror = gitee();
    let result = direct_sources(mirror, attempt, || {
        check()?;
        if pending(dir).is_ok() {
            return Err("已准备本地更新".into());
        }
        Ok(())
    });
    let package = match result {
        Ok(value) => value,
        Err(primary) => {
            check()?;
            if !nas::enabled() || pending(dir).is_ok() {
                return Err(primary);
            }
            progress(None, 0, "绿联 NAS");
            let minimum = known.as_ref().map(|(r, _)| r);
            nas::fetch(dir, CURRENT, minimum, check, |r, p| {
                progress(Some(r), p, "绿联 NAS")
            })
            .map_err(|e| format!("直连更新未完成。{e}"))?
        }
    };
    check()?;
    if let Some(pkg) = package {
        stage(dir, &pkg.raw, &pkg.data, check)?;
        Ok(Some(pkg.release))
    } else {
        Ok(None)
    }
}

fn fetch(app: &AppHandle) -> Result<Value, String> {
    let st = app.state::<Local>();
    let u = &st.updates;
    let dir = st.root.join("updates");
    if let Ok((r, _)) = pending(&dir) {
        return Ok(ready_status(&r));
    }
    let check = || {
        if u.stop.load(Ordering::Acquire) || !st.running.load(Ordering::Relaxed) {
            Err("已取消更新".to_string())
        } else {
            Ok(())
        }
    };
    match prepare(&dir, false, &check, |v| u.set(app, v))? {
        Some(r) => Ok(ready_status(&r)),
        None => Ok(json!({"state":"current","version":CURRENT})),
    }
}
fn start(app: AppHandle) {
    let st = app.state::<Local>();
    let u = &st.updates;
    if st.smoke || u.busy.swap(true, Ordering::AcqRel) {
        return;
    }
    u.stop.store(false, Ordering::Release);
    u.set(&app, json!({"state":"checking"}));
    thread::spawn(move || {
        let result = fetch(&app).unwrap_or_else(|e| json!({"state":"error","message":e}));
        let state = app.state::<Local>();
        state.updates.set(&app, result);
        state.updates.busy.store(false, Ordering::Release);
    });
}
#[tauri::command]
pub fn check_update(app: AppHandle, window: WebviewWindow) {
    if !cfg!(feature = "preview") && window.label() == "settings" {
        start(app)
    }
}
#[tauri::command]
pub fn cancel_update(state: State<Local>) {
    state.updates.cancel()
}
#[tauri::command]
pub fn update_status(state: State<Local>) -> Value {
    let status = state.updates.status.lock().unwrap().clone();
    json!({"current":CURRENT,"update":status,"preview":cfg!(feature="preview"),"nas":nas::enabled(),"gitee":gitee().is_some()})
}
#[tauri::command]
pub fn dismiss_update(
    app: AppHandle,
    window: WebviewWindow,
    version: String,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("无效窗口".into());
    }
    let status = app.state::<Local>().updates.dismiss(&version)?;
    let _ = app.emit_to("main", "update-status", status);
    Ok(())
}
#[tauri::command]
pub fn restart_for_update(
    app: AppHandle,
    window: WebviewWindow,
    version: Option<String>,
) -> Result<(), String> {
    let state = app.state::<Local>();
    let status = state.updates.status.lock().unwrap().clone();
    if !(window.label() == "settings"
        || (window.label() == "main"
            && version.is_some()
            && version.as_deref() == status["version"].as_str()))
        || state.smoke
        || status["state"] != "ready"
        || state.updates.busy.swap(true, Ordering::AcqRel)
    {
        return Err("更新还未准备好".into());
    }
    if let Err(e) = fs::write(state.root.join("updates").join("manual"), b"apply") {
        state.updates.busy.store(false, Ordering::Release);
        return Err(e.to_string());
    }
    app.request_restart();
    Ok(())
}

// Called from the existing desktop timer, including when the pet is hidden.
// No input query or disk access unless a verified update is waiting.
pub fn restart_if_idle(app: &AppHandle, st: &Local) {
    let u = &st.updates;
    let idle = || {
        if st.smoke
            || !st.running.load(Ordering::Acquire)
            || !u.ready.load(Ordering::Acquire)
            || st.prefs()["autoUpdate"] != true
        {
            return None;
        }
        input::idle_duration()
    };
    let dir = || st.root.join("updates");
    match u.begin_idle_restart(idle, || pending(&dir()).map(|_| ())) {
        Ok(false) => {}
        Ok(true) => {
            // Separate from "manual": this must never override a disabled preference.
            if let Err(e) = fs::write(dir().join("idle"), b"restart") {
                u.set(app, json!({"state":"error","message":e.to_string()}));
                u.busy.store(false, Ordering::Release);
                return;
            }
            app.request_restart();
        }
        Err(e) => u.set(app, json!({"state":"error","message":e})),
    }
}

pub fn schedule(app: AppHandle) {
    thread::spawn(move || {
        let st = app.state::<Local>();
        let dir = st.root.join("updates");
        if let Ok((r, _)) = pending(&dir) {
            let mut status = ready_status(&r);
            // A package left after a failed automatic startup must not cause a restart loop.
            if st.prefs()["autoUpdate"] == true
                && st.updates.status.lock().unwrap()["state"] != "ready"
            {
                status["manualOnly"] = json!(true);
            }
            st.updates.set(&app, status);
        }
        // Retry a failed startup check in the background. A successful check
        // must not trigger a second network request just after the window appears.
        let retry = st.updates.status.lock().unwrap()["state"] == "error";
        thread::sleep(if retry {
            Duration::from_secs(60)
        } else {
            PERIOD
        });
        while st.running.load(Ordering::Relaxed) {
            if st.prefs()["autoUpdate"] == true
                && st.updates.status.lock().unwrap()["state"] != "ready"
            {
                start(app.clone());
            }
            thread::sleep(PERIOD);
        }
    });
}
pub fn ready(st: &Local) {
    if !st.smoke && !st.updates.ready.swap(true, Ordering::Relaxed) {
        let record = json!({"pid":std::process::id(),"version":CURRENT});
        let _ = fs::write(st.root.join("started.json"), record.to_string());
    }
}

// Only the child launched by a swap may skip its own manifest. A later tray
// restart can inherit --after-update, so the argument alone isn't sufficient.
fn installing(dir: &Path, tag: Option<&str>) -> bool {
    tag.is_some_and(|tag| {
        small_read(&dir.join("latest.json"), META_LIMIT)
            .and_then(|raw| verify(&raw))
            .is_ok_and(|r| r.tag == tag)
    })
}

impl Updates {
    // Called while holding the portable instance lock and before any WebView exists.
    pub fn before_launch(&self, base: &Path, guard: &fs::File) -> bool {
        let root = base.join("runtime");
        let dir = root.join("updates");
        let child =
            std::env::args().find_map(|arg| arg.strip_prefix("--after-update=").map(str::to_owned));
        if installing(&dir, child.as_deref()) {
            return false;
        }
        let manual = fs::remove_file(dir.join("manual")).is_ok();
        let idle = fs::remove_file(dir.join("idle")).is_ok();
        let automatic = settings::load(&root.join("settings.json"))["autoUpdate"] == true;
        if !automatic && !manual {
            return false;
        }
        if automatic && !manual && !idle {
            let state = match prepare(&dir, true, &|| Ok(()), |_| {}) {
                // A fresh download gets a choice on the pet. An explicit restart
                // with an already prepared package still installs it immediately.
                Ok(Some(release)) => {
                    *self.status.lock().unwrap() = ready_status(&release);
                    return false;
                }
                Ok(None) => json!({"state":"current","version":CURRENT}),
                Err(e) => json!({"state":"error","message":e}),
            };
            *self.status.lock().unwrap() = state;
        }
        // A previously verified download is also usable when GitHub is offline.
        apply_pending(base, guard, idle)
    }
}

// Run only after acquiring the single-instance lock. No shell, installer, registry
// or elevation is needed. The previous executable remains available for rollback.
fn apply_pending(base: &Path, guard: &fs::File, idle: bool) -> bool {
    let root = base.join("runtime");
    let dir = root.join("updates");
    let Ok((r, data)) = pending(&dir) else {
        return false;
    };
    let Ok(exe) = std::env::current_exe() else {
        return false;
    };
    let prev = dir.join("PawDesk.previous");
    let next = dir.join("PawDesk.verified");
    let failure = |reason: &str| {
        let _ = fs::write(dir.join("last-error.txt"), reason);
    };
    if let Err(err) = store_asset(&next, &data) {
        failure(&err);
        return false;
    }
    drop(data);
    // Both renames are on the same volume. Roll back if the second one fails.
    if let Err(e) = fs::rename(&exe, &prev) {
        failure(&e.to_string());
        return false;
    }
    if let Err(e) = fs::rename(&next, &exe) {
        let _ = fs::rename(&prev, &exe);
        failure(&e.to_string());
        return false;
    }
    let _ = guard.unlock();
    let mut cmd = Command::new(&exe);
    cmd.current_dir(base)
        .arg(format!("--after-update={}", r.tag));
    if !idle && std::env::args().any(|s| s == "--settings") {
        cmd.arg("--settings");
    }
    if let Ok(mut child) = cmd.spawn() {
        let since = Instant::now();
        while since.elapsed() < Duration::from_secs(25) {
            let booted = small_read(&root.join("started.json"), 256)
                .ok()
                .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
                .is_some_and(|v| v["pid"] == child.id() && v["version"] == r.tag);
            if booted {
                for name in ["PawDesk.next", "latest.json", "last-error.txt"] {
                    let _ = fs::remove_file(dir.join(name));
                }
                return true;
            }
            if let Ok(Some(_)) = child.try_wait() {
                break;
            }
            thread::sleep(Duration::from_millis(200));
        }
        // Never replace the executable behind a still running process.
        if !matches!(child.try_wait(), Ok(Some(_))) {
            failure("新版本仍在启动，上一个版本已保留");
            return true;
        }
    }
    if guard.try_lock().is_err() {
        return true;
    }
    if fs::rename(&prev, &exe).is_err() {
        failure("无法自动还原，请从 PawDesk.previous 恢复");
        return false;
    }
    let _ = fs::remove_file(dir.join("latest.json"));
    failure("新版本未能启动，已恢复之前的程序");
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    #[test]
    fn dismiss_only_hides_the_matching_prompt_and_keeps_idle_install_armed() {
        let u = Updates::default();
        let ready = json!({"state":"ready","version":"1.2.3"});
        u.arm_idle(&ready);
        *u.status.lock().unwrap() = ready;
        assert!(u.dismiss("1.2.2").is_err());
        assert_eq!(u.dismiss("1.2.3").unwrap()["dismissed"], true);
        assert!(!u
            .begin_idle_restart(|| Some(Duration::from_millis(299999)), || Ok(()))
            .unwrap());
        assert!(u
            .begin_idle_restart(|| Some(Duration::from_secs(300)), || Ok(()))
            .unwrap());
    }
    #[test]
    fn idle_restart_needs_a_ready_package_and_five_minutes_of_inactivity() {
        let updates = Updates::default();
        let idle = || Some(Duration::from_millis(300_000));
        assert!(!updates
            .begin_idle_restart(idle, || panic!("nothing prepared"))
            .unwrap());
        updates.arm_idle(&json!({"state":"downloading"}));
        assert!(!updates
            .begin_idle_restart(idle, || panic!("incomplete"))
            .unwrap());
        updates.arm_idle(&json!({"state":"ready"}));
        for elapsed in [
            None,
            Some(Duration::ZERO),
            Some(Duration::from_millis(299_999)),
        ] {
            assert!(!updates
                .begin_idle_restart(|| elapsed, || panic!("too early"))
                .unwrap());
        }
        assert!(updates.begin_idle_restart(idle, || Ok(())).unwrap());
        assert!(!updates
            .begin_idle_restart(idle, || panic!("duplicate"))
            .unwrap());
    }
    #[test]
    fn idle_restart_defers_on_new_input_or_disabled_updates_during_validation() {
        let updates = Updates::default();
        updates.arm_idle(&json!({"state":"ready"}));
        let quiet = Some(Duration::from_secs(360));
        for next in [Some(Duration::ZERO), None] {
            let elapsed = std::cell::Cell::new(quiet);
            assert!(!updates
                .begin_idle_restart(
                    || elapsed.get(),
                    || {
                        elapsed.set(next);
                        Ok(())
                    }
                )
                .unwrap());
            assert_eq!(elapsed.get(), next);
        }
        updates.busy.store(true, Ordering::Release);
        assert!(!updates
            .begin_idle_restart(|| quiet, || panic!("busy"))
            .unwrap());
        updates.busy.store(false, Ordering::Release);
        assert!(updates.begin_idle_restart(|| quiet, || Ok(())).unwrap());
    }
    #[test]
    fn idle_does_not_loop_after_a_failed_install() {
        let updates = Updates::default();
        updates.arm_idle(&json!({"state":"ready","manualOnly":true}));
        assert!(!updates
            .begin_idle_restart(|| Some(Duration::from_secs(600)), || Ok(()))
            .unwrap());
        updates.arm_idle(&json!({"state":"ready"}));
        assert!(updates
            .begin_idle_restart(|| Some(Duration::from_secs(600)), || Ok(()))
            .unwrap());
    }
    #[test]
    fn idle_restart_rejects_invalidated_downloads_without_retrying_every_frame() {
        let updates = Updates::default();
        updates.arm_idle(&json!({"state":"ready"}));
        let idle = || Some(Duration::from_secs(900));
        assert!(updates
            .begin_idle_restart(idle, || Err("invalid".into()))
            .is_err());
        assert!(!updates.busy.load(Ordering::Acquire));
        assert!(!updates
            .begin_idle_restart(idle, || panic!("failed package"))
            .unwrap());
    }
    #[test]
    fn default_gitee_routes_use_the_public_pawdesk_mirror() {
        let mirror = mirror_repo(GITEE_REPO).unwrap();
        assert_eq!(mirror.host(), "gitee.com");
        assert_eq!(
            mirror.manifest(),
            "/git_Joker/PawDesk/releases/download/latest/latest.json"
        );
        assert_eq!(
            mirror.asset("0.1.6"),
            "/git_Joker/PawDesk/releases/download/v0.1.6/PawDesk.exe"
        );
        if option_env!("PAWDESK_GITEE_REPO").is_none() {
            assert_eq!(gitee(), Some(mirror));
        }
    }
    #[test]
    fn gitee_only_accepts_a_fixed_repository_and_uses_its_own_latest_route() {
        for s in [
            "",
            "org",
            "org/",
            "org/..",
            "org/name.git",
            "org/other/path",
            "org/evil?target=x",
            "/bad/repo",
            "https://bad.invalid/o/r",
            "abc/x%2fy",
            "abc/repo#name",
            "abc/name\n",
        ] {
            assert!(mirror_repo(s).is_none(), "unexpected repo {s}");
        }
        let site = mirror_repo("my-org/PawDesk_mirror").unwrap();
        assert_eq!(site.host(), "gitee.com");
        assert_eq!(
            site.manifest(),
            "/my-org/PawDesk_mirror/releases/download/latest/latest.json"
        );
        assert_eq!(
            site.asset("1.0.0"),
            "/my-org/PawDesk_mirror/releases/download/v1.0.0/PawDesk.exe"
        );
        assert_eq!(
            Direct::GitHub.manifest(),
            "/IoT-Joker/PawDesk/releases/latest/download/latest.json"
        );
        assert_eq!(
            Direct::GitHub.asset("1.0.0"),
            "/IoT-Joker/PawDesk/releases/download/v1.0.0/PawDesk.exe"
        );
    }
    #[test]
    fn direct_order_skips_mirror_when_unnecessary_or_cancelled() {
        let gh = Direct::GitHub;
        let mirror = Direct::Gitee("mirror/test");
        let mut calls = Vec::new();
        let mut run = |site| {
            calls.push(site);
            Ok(site)
        };
        assert_eq!(
            direct_sources(Some(mirror), &mut run, || panic!("unexpected retry")),
            Ok(gh)
        );
        assert_eq!(calls, [gh]);
        calls.clear();
        let mut request = |site| {
            calls.push(site);
            if site == gh {
                Err("offline".into())
            } else {
                Ok(site)
            }
        };
        assert_eq!(
            direct_sources(None, &mut request, || panic!("no mirror")),
            Err("offline".into())
        );
        assert_eq!(
            direct_sources(Some(mirror), &mut request, || Err("cancel".into())),
            Err("cancel".into())
        );
        assert_eq!(
            direct_sources(Some(mirror), &mut request, || Ok(())),
            Ok(mirror)
        );
        assert_eq!(calls, [gh, gh, gh, mirror]);
        assert!(direct_sources::<()>(Some(mirror), |_| Err("offline".into()), || Ok(())).is_err());
    }
    #[test]
    #[ignore = "maintainer only: verify the live Gitee release, without installing"]
    fn gitee_release_readback() {
        let site = gitee().expect("Invalid Gitee repository");
        let (release, raw) = site.latest().unwrap();
        // A candidate build can verify the last published release before it is promoted.
        let expected =
            std::env::var("PAWDESK_VERIFY_GITEE_VERSION").unwrap_or_else(|_| CURRENT.to_owned());
        assert_eq!(release.tag, expected);
        let dist = PathBuf::from(format!(".release/dist/v{}", release.tag));
        assert_eq!(raw, fs::read(dist.join("latest.json")).unwrap());
        let data = download(site, &release, |_| Ok(())).unwrap();
        assert!(data == fs::read(dist.join("PawDesk.exe")).unwrap());
        println!("Gitee v{} verified ({} bytes)", release.tag, data.len());
    }
    fn sample(product: &str, tag: &str) -> (Vec<u8>, String) {
        // Ephemeral unit-test key, independent of the release public key.
        let k = SigningKey::from_bytes(&[7; 32]);
        let payload = json!({"product":product,"target":"windows-x64","file":"PawDesk.exe",
            "version":tag,"size":5,"sha256":digest(b"MZabc")})
        .to_string();
        let sig = k.sign(payload.as_bytes());
        (
            json!({"signed":STANDARD.encode(payload),"signature":STANDARD.encode(sig.to_bytes())})
                .to_string()
                .into_bytes(),
            STANDARD.encode(k.verifying_key().as_bytes()),
        )
    }
    #[test]
    fn signed_release_is_scoped_and_tamper_evident() {
        let (v, k) = sample(CHANNEL, "2.1.1");
        assert!(verify(&v).is_err());
        let release = verify_with(&v, &k).unwrap();
        assert!(release.matches(b"MZabc"));
        assert!(!release.matches(b"MZabx"));
        assert!(!release.matches(b"MZab"));
        let mut bad: Value = serde_json::from_slice(&v).unwrap();
        bad["signed"] = json!(STANDARD.encode("tampered"));
        assert!(verify_with(bad.to_string().as_bytes(), &k).is_err());
        for (product, version) in [
            ("other", "1.2.3"),
            (CHANNEL, "../file"),
            (CHANNEL, "1.2.3-beta"),
            (CHANNEL, "1.02.3"),
        ] {
            let (v, k) = sample(product, version);
            assert!(verify_with(&v, &k).is_err());
        }
    }
    #[test]
    fn no_reinstall_or_downgrade() {
        for v in ["0.0.0", CURRENT] {
            let (v, k) = sample(CHANNEL, v);
            assert!(!verify_with(&v, &k).unwrap().newer());
        }
        assert!(version("0.10.0").unwrap() > version("0.9.1").unwrap());
    }
    #[test]
    fn startup_obeys_deadline_even_if_worker_is_blocked() {
        let (send, wait) = std::sync::mpsc::channel();
        let started = Instant::now();
        let result = bounded(Duration::from_millis(25), move |_| {
            let _ = wait.recv_timeout(Duration::from_secs(4));
            Ok("late result")
        });
        assert!(result.is_err());
        assert!(started.elapsed() < Duration::from_secs(2));
        let _ = send.send(());
        assert_eq!(bounded(Duration::from_secs(2), |_| Ok(42)).unwrap(), 42);
        assert_eq!(
            bounded::<()>(Duration::from_secs(2), |_| Err("offline".into())),
            Err("offline".to_string())
        );
    }
    #[test]
    fn cancelled_download_cannot_publish_a_new_manifest() {
        let tmp = std::env::temp_dir().join(format!("pawdesk-cancel-{}", std::process::id()));
        fs::create_dir(&tmp).unwrap();
        let res = stage(&tmp, b"manifest", b"MZdata", || {
            if tmp.join("PawDesk.next").exists() {
                Err("cancel".to_string())
            } else {
                Ok(())
            }
        });
        assert!(res.is_err());
        assert!(!tmp.join("latest.json").exists());
        assert!(pending(&tmp).is_err());
        fs::remove_file(tmp.join("PawDesk.next")).unwrap();
        fs::remove_dir(tmp).unwrap();
    }
    #[test]
    fn disabled_startup_leaves_prepared_files_alone() {
        let base = std::env::temp_dir().join(format!("pawdesk-off-{}", std::process::id()));
        let root = base.join("runtime");
        let dir = root.join("updates");
        fs::create_dir_all(&dir).unwrap();
        let lock = fs::File::create(base.join("runtime.lock")).unwrap();
        lock.try_lock().unwrap();
        fs::write(root.join("settings.json"), br#"{"autoUpdate":false}"#).unwrap();
        let (raw, _) = sample(CHANNEL, "9.9.9");
        stage(&dir, &raw, b"MZabc", || Ok(())).unwrap();
        assert!(!installing(&dir, Some("9.9.9")));
        let updates = Updates::default();
        fs::write(dir.join("idle"), b"restart").unwrap();
        assert!(!updates.before_launch(&base, &lock));
        assert!(
            !dir.join("idle").exists(),
            "idle requests must be consumed even when disabled"
        );
        assert!(updates.status.lock().unwrap().is_null());
        assert_eq!(fs::read(dir.join("latest.json")).unwrap(), raw);
        assert_eq!(fs::read(dir.join("PawDesk.next")).unwrap(), b"MZabc");
        drop(lock);
        fs::remove_dir_all(base).unwrap();
    }
    #[test]
    fn idle_relaunch_does_not_fetch_again_or_apply_a_corrupt_package() {
        let base = std::env::temp_dir().join(format!("pawdesk-idle-{}", std::process::id()));
        let dir = base.join("runtime/updates");
        fs::create_dir_all(&dir).unwrap();
        let lock = fs::File::create(base.join("runtime.lock")).unwrap();
        lock.try_lock().unwrap();
        fs::write(
            base.join("runtime/settings.json"),
            br#"{"autoUpdate":true}"#,
        )
        .unwrap();
        fs::write(dir.join("idle"), b"restart").unwrap();
        fs::write(dir.join("latest.json"), b"invalid").unwrap();
        let updates = Updates::default();
        assert!(!updates.before_launch(&base, &lock));
        assert!(!dir.join("idle").exists());
        assert!(updates.status.lock().unwrap().is_null());
        assert!(!dir.join("PawDesk.previous").exists());
        drop(lock);
        fs::remove_dir_all(base).unwrap();
    }
    #[test]
    fn incomplete_or_foreign_download_is_not_executable() {
        let tmp = std::env::temp_dir().join(format!("pawdesk-stage-{}", std::process::id()));
        fs::create_dir(&tmp).unwrap();
        let (v, _) = sample(CHANNEL, "9.9.9");
        store_asset(&tmp.join("latest.json"), &v).unwrap();
        store_asset(&tmp.join("PawDesk.next"), b"MZabc").unwrap();
        assert!(pending(&tmp).is_err());
        for f in ["latest.json", "PawDesk.next"] {
            fs::remove_file(tmp.join(f)).unwrap();
        }
        fs::remove_dir(tmp).unwrap();
    }
}
