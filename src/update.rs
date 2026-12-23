//! Signed GitHub releases for the portable Windows app. Downloads never select URLs
//! or destination paths from the network. A pending update is re-verified at startup.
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

#[derive(Debug)]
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
}
impl Updates {
    pub fn cancel(&self) {
        self.stop.store(true, Ordering::Release)
    }
    fn set(&self, app: &AppHandle, data: Value) {
        *self.status.lock().unwrap() = data.clone();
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
    let raw = bytes(
        "github.com",
        &format!("/{CHANNEL}/releases/latest/download/latest.json"),
        META_LIMIT,
    )?;
    check()?;
    let release = verify(&raw)?;
    if !release.newer() {
        return Ok(json!({"state":"current","version":CURRENT}));
    }
    let path = format!("/{CHANNEL}/releases/download/v{}/PawDesk.exe", release.tag);
    let mut data = Vec::with_capacity(release.size as usize);
    let mut percent = 0;
    u.set(
        app,
        json!({"state":"downloading","version":release.tag,"percent":0}),
    );
    get("github.com", &path, release.size, |chunk| {
        check()?;
        data.extend_from_slice(chunk);
        let new_percent = data.len() as u64 * 100 / release.size;
        if new_percent != percent {
            percent = new_percent;
            u.set(
                app,
                json!({"state":"downloading","version":release.tag,"percent":percent}),
            );
        }
        Ok(())
    })?;
    if !release.matches(&data) {
        return Err("下载的文件未通过大小或 SHA-256 校验".into());
    }
    check()?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    store_asset(&dir.join("PawDesk.next"), &data)?;
    check()?;
    store_asset(&dir.join("latest.json"), &raw)?;
    Ok(ready_status(&release))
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
    if window.label() == "settings" {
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
    json!({"current":CURRENT,"update":status})
}
#[tauri::command]
pub fn restart_for_update(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    let state = app.state::<Local>();
    if window.label() != "settings"
        || state.smoke
        || state.updates.status.lock().unwrap()["state"] != "ready"
    {
        return Err("更新还未准备好".into());
    }
    fs::write(state.root.join("updates").join("manual"), b"apply").map_err(|e| e.to_string())?;
    app.request_restart();
    Ok(())
}

pub fn schedule(app: AppHandle) {
    thread::spawn(move || {
        let st = app.state::<Local>();
        let dir = st.root.join("updates");
        if let Ok((r, _)) = pending(&dir) {
            st.updates.set(&app, ready_status(&r));
        }
        thread::sleep(Duration::from_secs(12));
        while st.running.load(Ordering::Relaxed) {
            if st.prefs()["autoUpdate"] == true
                && st.updates.status.lock().unwrap()["state"] != "ready"
            {
                start(app.clone());
            }
            thread::sleep(Duration::from_secs(6 * 3600));
        }
    });
}
pub fn ready(st: &Local) {
    if !st.smoke && !st.updates.ready.swap(true, Ordering::Relaxed) {
        let record = json!({"pid":std::process::id(),"version":CURRENT});
        let _ = fs::write(st.root.join("started.json"), record.to_string());
    }
}

// Run only after acquiring the single-instance lock. No shell, installer, registry
// or elevation is needed. The previous executable remains available for rollback.
pub fn apply_pending(base: &Path, guard: &fs::File) -> bool {
    let root = base.join("runtime");
    let dir = root.join("updates");
    if !dir.join("latest.json").exists() {
        return false;
    }
    let manual = fs::remove_file(dir.join("manual")).is_ok();
    if !manual && settings::load(&root.join("settings.json"))["autoUpdate"] != true {
        return false;
    }
    let Ok((r, data)) = pending(&dir) else {
        return false;
    };
    if std::env::args().any(|s| s == format!("--after-update={}", r.tag)) {
        return false;
    }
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
    if std::env::args().any(|s| s == "--settings") {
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
