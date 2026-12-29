#![windows_subsystem = "windows"]
mod desktop;
mod dj;
mod fullscreen;
mod gamepad;
mod input;
mod keycaps;
mod litter;
mod mouse;
mod pet_menu;
mod quick;
mod update;
use desktop::{autostart_enabled, pick_fullscreen_app, set_autostart};
use pet_menu::popup;
use update::{cancel_update, check_update, restart_for_update, update_status};
mod settings;
mod verify;

use serde_json::{json, Value};
use std::{
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, MutexGuard,
    },
    thread,
    time::{Duration, Instant},
};
use tauri::{
    menu::Menu, tray::TrayIconBuilder, window::Color, AppHandle, Emitter, LogicalSize, Manager,
    PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Wry,
};
use windows_sys::Win32::{Foundation::SYSTEMTIME, System::SystemInformation::GetLocalTime};

// Keep both WebViews sharing this data directory on the same browser flags.
// An always-on-top non-activating window otherwise risks missing animation frames.
// Both windows share one WebView2 data directory and must use identical arguments.
const WEBVIEW_ARGS: &str = "--disable-features=CalculateNativeWinOcclusion --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --autoplay-policy=no-user-gesture-required";

struct Local {
    path: PathBuf,
    menu_dirty: AtomicBool,
    health: desktop::Health,
    updates: update::Updates,
    litter: Mutex<litter::Litter>,
    litter_path: PathBuf,
    prefs: Mutex<Arc<Value>>,
    regions: Mutex<Value>,
    table_offset: Mutex<(i32, i32)>,
    hidden: AtomicBool,
    covered: AtomicBool,
    running: AtomicBool,
    test_step: std::sync::atomic::AtomicU8,
    smoke: bool,
    root: PathBuf,
}
impl Local {
    fn tick_litter(&self, app: &AppHandle, action: litter::Action) -> Result<(), String> {
        let mut piles = self.litter.lock().unwrap_or_else(|e| e.into_inner());
        let enabled = self.prefs()["litterEnabled"] == true;
        let changed = piles
            .update(&self.litter_path, litter::awake_ms(), enabled, action)
            .map_err(|e| format!("无法保存铲屎进度：{e}"))?;
        let spot = match action {
            litter::Action::Scoop(id) => Some(id),
            _ => None,
        };
        if action != litter::Action::Flush && (changed || spot.is_some()) {
            app.emit_to(
                "main",
                "litter-count",
                json!({"count":piles.count,"seeds":piles.seeds,"golden":piles.golden,"spot":spot}),
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
    fn prefs(&self) -> MutexGuard<'_, Arc<Value>> {
        self.prefs.lock().unwrap_or_else(|e| e.into_inner())
    }
    fn regions(&self) -> MutexGuard<'_, Value> {
        self.regions.lock().unwrap_or_else(|e| e.into_inner())
    }
    fn invisible(&self) -> bool {
        self.hidden.load(Ordering::Relaxed) || self.covered.load(Ordering::Relaxed)
    }
}
fn show_state(app: &AppHandle) {
    let st = app.state::<Local>();
    if let Some(w) = app.get_webview_window("main") {
        if st.invisible() {
            let _ = app.emit_to("main", "pet-action", "hide");
            let _ = w.hide();
        } else {
            let _ = w.show();
            let _ = app.emit_to("main", "pet-action", "show");
        }
    }
}
fn apply(app: &AppHandle, patch: Value) -> Result<Value, String> {
    let st = app.state::<Local>();
    let next = {
        let mut current = st.prefs();
        let next = settings::update(&current, &patch, &st.path)?;
        *current = Arc::new(next.clone());
        next
    };
    if patch.get("alwaysOnTop").is_some() {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.set_always_on_top(next["alwaysOnTop"] == true);
        }
    }
    if patch.get("autoUpdate").is_some() && next["autoUpdate"] == false {
        st.updates.cancel();
    }
    st.menu_dirty.store(true, Ordering::Release);
    if patch.get("litterEnabled").is_some() {
        let _ = st.tick_litter(app, litter::Action::Tick);
    }
    app.emit("pet-settings", &next).map_err(|e| e.to_string())?;
    Ok(next)
}
#[tauri::command]
fn get_state(state: State<Local>) -> Value {
    json!({"hidden":state.invisible(),"version":env!("CARGO_PKG_VERSION"),"settings":**state.prefs(),"input":input::initial()})
}
#[tauri::command]
fn litter_action(
    window: WebviewWindow,
    app: AppHandle,
    state: State<Local>,
    spot: Option<u8>,
) -> Result<(), String> {
    if window.label() != "main" || spot.is_some_and(|n| n >= 5) {
        return Err("无效的铲屎位置".into());
    }
    if let Some(id) = spot {
        state.tick_litter(&app, litter::Action::Scoop(id))
    } else {
        let piles = state.litter.lock().unwrap_or_else(|e| e.into_inner());
        app.emit_to(
            "main",
            "litter-count",
            json!({"count":piles.count,"seeds":piles.seeds,"golden":piles.golden}),
        )
        .map_err(|e| e.to_string())
    }
}
#[tauri::command]
fn get_settings_state(state: State<Local>) -> Value {
    let prefs = state.prefs();
    json!({"settings":**prefs,"status":input::status(prefs["paused"]==true,keycaps::enabled(&prefs))})
}
#[tauri::command]
fn update_settings(app: AppHandle, patch: Value) -> Result<Value, String> {
    apply(&app, patch)
}
#[tauri::command]
fn set_hit_regions(state: State<Local>, regions: Value) -> Result<(), String> {
    if !regions.as_array().is_some_and(|r| r.len() < 500) {
        return Err("无效的鼠标区域".into());
    }
    *state.regions() = regions;
    Ok(())
}
#[tauri::command]
fn set_idle_memory(window: WebviewWindow, resting: bool) {
    if window.label() != "main" {
        return;
    }
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows::core::Interface;
    // Only on transitions, never per frame. Older runtimes keep the normal policy.
    let _ = window.with_webview(move |view| {
        // SAFETY: Tauri invokes this closure on the owning UI thread with a live controller.
        let Ok(core) = (unsafe { view.controller().CoreWebView2() }) else {
            return;
        };
        if let Ok(core) = core.cast::<ICoreWebView2_19>() {
            let level = if resting {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
            } else {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
            };
            // SAFETY: The COM interface is valid for this callback and level is a WebView2 enum.
            let _ = unsafe { core.SetMemoryUsageTargetLevel(level) };
        }
    });
}
#[tauri::command]
fn renderer_heartbeat(window: WebviewWindow, state: State<Local>) {
    if window.label() == "main" {
        state.health.beat();
        update::ready(&state);
    }
}
#[tauri::command]
fn end_demo(window: WebviewWindow) {
    if window.label() == "main" {
        let _ = window.set_focusable(false);
    }
}
#[tauri::command]
fn diag_note(window: WebviewWindow, state: State<Local>, note: String) {
    // Record only the category. No user input or JS error contents are written.
    let tag = if note.starts_with("render ") {
        "draw_error"
    } else {
        "frontend_event"
    };
    state.health.note(&state.root, window.label(), tag);
}
#[tauri::command]
fn pet_hidden(state: State<Local>) -> bool {
    state.hidden.load(Ordering::Relaxed)
}
#[tauri::command]
fn set_pet_hidden(app: AppHandle, hidden: bool) {
    app.state::<Local>().hidden.store(hidden, Ordering::Relaxed);
    show_state(&app);
}
#[tauri::command]
fn open_settings(app: AppHandle) {
    dispatch(&app, "prefs");
}
#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0)
}
#[tauri::command]
fn list_running_apps() -> Value {
    fullscreen::running_apps()
}
#[tauri::command]
fn open_link() -> Result<(), String> {
    let url = "https://github.com/IoT-Joker/PawDesk";
    let u: Vec<u16> = url.encode_utf16().chain([0]).collect();
    // SAFETY: only fixed HTTPS pages are allowed. The terminated buffer lives through the call.
    let r = unsafe {
        windows_sys::Win32::UI::Shell::ShellExecuteW(
            std::ptr::null_mut(),
            std::ptr::null(),
            u.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            1,
        )
    };
    if r as usize <= 32 {
        Err("无法打开项目页面".into())
    } else {
        Ok(())
    }
}
#[tauri::command]
async fn begin_drag(window: WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("窗口不匹配".into());
    }
    let pet = window.clone();
    window
        .run_on_main_thread(move || {
            if let Ok(hwnd) = pet.hwnd() {
                mouse::begin_drag(hwnd.0);
            }
        })
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn reset_window_bounds(window: WebviewWindow, width: u32, height: u32) -> Result<String, String> {
    if window.label() != "main" || !(200..=4200).contains(&width) || !(180..=3500).contains(&height)
    {
        return Err("无效的窗口尺寸".into());
    }
    window
        .set_size(PhysicalSize::new(width, height))
        .map_err(|e| e.to_string())?;
    Ok("".into())
}
// Grow the transparent stage around the table, keeping the normal pet's
// position separate from temporary movement at the edges of the work area.
#[tauri::command]
fn set_table_scale(window: WebviewWindow, state: State<Local>, scale: f64) -> Result<(), String> {
    if window.label() != "main" || !(1.0..=1.4).contains(&scale) {
        return Err("无效的牌桌比例".into());
    }
    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("找不到屏幕")?;
    let area = monitor.work_area();
    let dpi = monitor.scale_factor();
    let base = ((564. * dpi).ceil() as i32, (480. * dpi).ceil() as i32);
    let w = (564. * dpi * scale).ceil() as i32;
    let h = (480. * dpi * scale).ceil() as i32;
    let w = w.min(base.0.max(area.size.width as i32));
    let h = h.min(base.1.max(area.size.height as i32));
    let p = window.outer_position().map_err(|e| e.to_string())?;
    let mut offset = state.table_offset.lock().unwrap();
    let (x, y) = (p.x - offset.0, p.y - offset.1);
    let fit = |v: i32, start: i32, span: u32, size: i32| {
        v.clamp(start, start + (span as i32 - size).max(0))
    };
    let (left, top) = if scale == 1. {
        (x, y)
    } else {
        (
            fit(x - (w - base.0) / 2, area.position.x, area.size.width, w),
            fit(y - (h - base.1), area.position.y, area.size.height, h),
        )
    };
    window
        .set_size(PhysicalSize::new(w as u32, h as u32))
        .map_err(|e| e.to_string())?;
    window
        .set_position(PhysicalPosition::new(left, top))
        .map_err(|e| e.to_string())?;
    *offset = (left - x, top - y);
    Ok(())
}
fn place(window: &WebviewWindow) -> tauri::Result<()> {
    if let Some(m) = window.primary_monitor()? {
        let area = m.work_area();
        let scale = m.scale_factor();
        // Keep the whole stage visible, including the lower edge of the DJ deck.
        // Leave room for the regular pet at its default position.
        let inset = if cfg!(feature = "preview") { 320. } else { 0. };
        let x = area.position.x + area.size.width as i32 - ((564. + inset) * scale).ceil() as i32;
        let y = area.position.y + area.size.height as i32 - (480. * scale).ceil() as i32;
        window.set_size(LogicalSize::new(564., 480.))?;
        window.set_position(PhysicalPosition::new(
            x.max(area.position.x),
            y.max(area.position.y),
        ))?;
    }
    Ok(())
}
#[tauri::command]
fn reset_position(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("main") {
        place(&w).map_err(|e| e.to_string())?;
        *app.state::<Local>().table_offset.lock().unwrap() = (0, 0);
        let _ = app.emit_to("main", "pet-dpi-changed", 1.0);
    }
    set_pet_hidden(app, false);
    Ok(())
}
#[tauri::command]
async fn show_pet_menu(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("窗口不匹配".into());
    }
    quick::open(&app, None).or_else(|_| quick::native(&app))
}
fn panel(app: &AppHandle, page: &str) -> tauri::Result<()> {
    if let Some(w) = app.get_webview_window("settings") {
        w.unminimize()?;
        w.show()?;
        w.set_focus()?;
        app.emit_to("settings", "settings-navigate", page)?;
        return Ok(());
    }
    let st = app.state::<Local>();
    let mut builder =
        WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("settings.html".into()))
            .additional_browser_args(WEBVIEW_ARGS)
            .data_directory(st.root.join("webview"))
            .title("PawDesk · 设置")
            .inner_size(930., 704.)
            .min_inner_size(745., 540.)
            .focused(!st.smoke)
            .focusable(!st.smoke)
            .center()
            .decorations(false)
            .shadow(true)
            .always_on_top(true)
            .disable_drag_drop_handler()
            .on_navigation(|url| {
                url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri"
            })
            .initialization_script(format!("location.hash={};", json!(page)));
    if st.smoke {
        builder = builder.initialization_script(include_str!("probe.js"));
    }
    builder.build()?;
    Ok(())
}
fn next_breed(p: &Value, scheduled: bool) -> String {
    let mut pool: Vec<&str> = Vec::new();
    if scheduled && p["autoSwapFavoritesOnly"] == true {
        if let Some(favs) = p["favoriteBreeds"].as_array() {
            pool.extend(favs.iter().filter_map(Value::as_str));
        }
    }
    if pool.is_empty() {
        pool.extend(settings::BREEDS)
    }
    let idx = pool
        .iter()
        .position(|&id| p["breed"] == id)
        .map_or(0, |idx| (idx + 1) % pool.len());
    pool[idx].to_owned()
}
fn dispatch(app: &AppHandle, id: &str) {
    let st = app.state::<Local>();
    let s = st.prefs().clone();
    if matches!(id, "desk" | "game" | "dj") {
        let _ = app.emit_to("main", "pet-action", "end-table");
    }
    if let Some(patch) = pet_menu::edit(id, &s) {
        if let Ok(prefs) = apply(app, patch) {
            if id == "privacy" {
                let action = if prefs["privacyMode"] == true {
                    "privacy-on"
                } else {
                    "privacy-off"
                };
                let _ = app.emit_to("main", "pet-action", action);
            }
        }
        return;
    }
    match id {
        "race" | "guandan" | "mines" | "gomoku" | "yarn" | "laser" | "box" => {
            if st.hidden.load(Ordering::Relaxed) {
                set_pet_hidden(app.clone(), false);
            }
            let _ = app.emit_to("main", "pet-action", id);
        }
        "demo" => {
            if let Some(w) = app.get_webview_window("main") {
                set_pet_hidden(app.clone(), false);
                let _ = w.set_focusable(true);
                let _ = w.set_focus();
                let _ = app.emit_to("main", "pet-action", "keyboard-demo");
            }
        }
        "prefs" | "cats" | "closet" => {
            let handle = app.clone();
            let page = match id {
                "cats" => "cats",
                "closet" => "closet",
                _ => "general",
            };
            // Creating a WebView from the Windows event callback can block the message loop.
            thread::spawn(move || {
                if let Err(e) = panel(&handle, page) {
                    let _ = fs::write(
                        handle.state::<Local>().root.join("settings-error.txt"),
                        e.to_string(),
                    );
                }
            });
        }
        "next" => {
            let _ = apply(app, json!({"breed":next_breed(&s,false)}));
        }
        "restart" if !st.smoke => app.request_restart(),
        "hide" => set_pet_hidden(app.clone(), !st.hidden.load(Ordering::Relaxed)),
        "reset" => {
            let _ = apply(
                app,
                json!({"clickThrough":false,"streamBackground":"transparent"}),
            );
            let _ = reset_position(app.clone());
        }
        "exit" => app.exit(0),
        _ => (),
    }
}
fn local_minute() -> String {
    let mut dt = SYSTEMTIME::default();
    // SAFETY: GetLocalTime fills a valid local SYSTEMTIME.
    unsafe { GetLocalTime(&mut dt) };
    format!("{:02}:{:02}", dt.wHour, dt.wMinute)
}
fn rotation_changed(current: &Value, previous: &Value) -> bool {
    ["breed", "autoSwap", "autoSwapMinutes", "autoSwapTimes"]
        .iter()
        .any(|key| current[*key] != previous[*key])
}
fn background(app: AppHandle, w: WebviewWindow) {
    let st = app.state::<Local>();
    let Ok(hwnd) = w.hwnd() else { return };
    let mut reader = input::Reader::default();
    let mut ignored = false;
    let mut last_swap = Instant::now();
    let mut last_minute = local_minute();
    let mut poll_time = Instant::now();
    let mut litter_retry = Instant::now();
    let mut last_frame = Instant::now();
    let mut last_sent = Value::Null;
    let mut last_game = Value::Null;
    let mut dpi = w.scale_factor().unwrap_or(1.);
    let mut placement = desktop::Placement::default();
    let mut previous = st.prefs().clone();
    while st.running.load(Ordering::Relaxed) {
        let prefs = st.prefs().clone();
        if st.menu_dirty.swap(false, Ordering::AcqRel) {
            pet_menu::refresh(&app);
        }
        if poll_time.elapsed() >= Duration::from_millis(520) {
            poll_time = Instant::now();
            if poll_time >= litter_retry && st.tick_litter(&app, litter::Action::Tick).is_err() {
                litter_retry = poll_time + Duration::from_secs(60);
            }
            let current_dpi = w.scale_factor().unwrap_or(1.);
            if current_dpi != dpi {
                dpi = current_dpi;
                let _ = app.emit_to("main", "pet-dpi-changed", dpi);
            }
            if !st.smoke {
                desktop::consume_activation(&app, &st.root);
                let offset = *st.table_offset.lock().unwrap();
                placement.observe(&w, &st.root, offset);
                st.health.check(&w, &st.root, st.invisible());
                update::restart_if_idle(&app, &st);
            }
            let covered = !st.smoke && fullscreen::should_hide(&prefs);
            if covered != st.covered.swap(covered, Ordering::Relaxed) {
                show_state(&app);
            }
            let now = local_minute();
            if rotation_changed(&prefs, &previous) {
                last_swap = Instant::now();
                previous = prefs.clone();
            } else if prefs["autoSwap"] == true && prefs["paused"] != true && !st.invisible() {
                let times = prefs["autoSwapTimes"]
                    .as_array()
                    .map(Vec::as_slice)
                    .unwrap_or_default();
                let due = if times.is_empty() {
                    last_swap.elapsed().as_secs()
                        >= prefs["autoSwapMinutes"].as_u64().unwrap_or(30) * 60
                } else {
                    last_minute != now && times.iter().any(|v| v == &now)
                };
                if due {
                    let _ = apply(&app, json!({"breed":next_breed(&prefs,true)}));
                    last_swap = Instant::now();
                }
            }
            last_minute = now;
            if app.get_webview_window("settings").is_some() {
                let _ = app.emit_to(
                    "settings",
                    "panel-status",
                    input::status(prefs["paused"] == true, keycaps::enabled(&prefs)),
                );
            }
        }
        if !st.invisible() {
            if prefs["workMode"] == "game" && prefs["paused"] != true && !st.smoke {
                let game = gamepad::poll();
                if game != last_game {
                    let _ = app.emit_to("main", "gamepad-frame", &game);
                    last_game = game;
                }
            } else {
                last_game = Value::Null;
            }
            // Verification must also work on a non-input Windows desktop, where
            // there is no cursor to sample. Keep it independent of real input.
            let sampled = if st.smoke {
                let mut frame = input::initial();
                verify::simulate(&mut frame, st.test_step.load(Ordering::Relaxed));
                Some(frame)
            } else {
                reader.sample(hwnd.0, dpi, &prefs)
            };
            if let Some(mut frame) = sampled {
                let (x, y) = reader.last;
                let pass = {
                    let r = st.regions();
                    let through = prefs["clickThrough"] == true;
                    if r.is_null() {
                        through
                    } else {
                        !input::hits(&r, x, y, through)
                    }
                };
                if ignored != pass
                    && (!reader.left || ignored)
                    && w.set_ignore_cursor_events(pass).is_ok()
                {
                    ignored = pass;
                }
                if st.invisible() || (keycaps::enabled(&prefs) && !keycaps::enabled(&st.prefs())) {
                    reader.clear();
                    last_sent = Value::Null;
                    continue;
                }
                let seq = frame["seq"].take();
                if frame != last_sent || last_frame.elapsed() >= Duration::from_millis(500) {
                    last_sent = frame.clone();
                    frame["seq"] = seq;
                    let _ = app.emit_to("main", "pet-input", frame);
                    last_frame = Instant::now();
                }
            } else if !last_sent.is_null() {
                // The interactive desktop may have been locked or switched.
                reader.clear();
                last_sent = Value::Null;
                let mut blank = input::initial();
                blank["systemPrivacy"] = json!(true);
                let _ = app.emit_to("main", "pet-input", blank);
            }
        } else if !last_sent.is_null() {
            reader.clear();
            last_sent = Value::Null;
        }
        thread::sleep(Duration::from_millis(if st.invisible() {
            140
        } else if !st.smoke && keycaps::enabled(&prefs) {
            8
        } else if prefs["workMode"] == "game" {
            16
        } else {
            25
        }));
    }
}
fn meter(app: AppHandle) {
    let st = app.state::<Local>();
    let enabled = || {
        if !st.running.load(Ordering::Relaxed) || st.invisible() || st.smoke {
            return false;
        }
        let s = st.prefs();
        s["workMode"] == "dj" && s["paused"] != true
    };
    while st.running.load(Ordering::Relaxed) {
        if enabled() {
            dj::run(app.clone(), enabled);
        }
        thread::sleep(Duration::from_millis(250));
    }
}
fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let state = app.state::<Local>();
    let prefs = state.prefs().clone();
    let smoke = state.smoke;
    let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .additional_browser_args(WEBVIEW_ARGS)
        .title("PawDesk · 桌宠")
        .inner_size(564., 480.)
        .decorations(false)
        .resizable(false)
        .transparent(true)
        .background_color(Color(0, 0, 0, 0))
        .shadow(false)
        .always_on_top(prefs["alwaysOnTop"] == true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .visible(false)
        .disable_drag_drop_handler()
        .data_directory(state.root.join("webview"))
        .on_navigation(|url| url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri");
    if smoke {
        builder = builder.initialization_script(include_str!("probe.js"));
    }
    let w = builder.build()?;
    if smoke || !desktop::restore(&w, &state.root) {
        place(&w)?;
    }
    if !smoke {
        mouse::install(w.hwnd()?.0);
    }
    let icon = app.default_window_icon().ok_or("缺少托盘图标")?.clone();
    let _tray = TrayIconBuilder::with_id("pet")
        .icon(icon)
        .tooltip(pet_menu::title(&prefs))
        .on_tray_icon_event(quick::tray_event)
        .build(app)?;
    w.show()?;
    let handle = app.handle().clone();
    thread::spawn(move || background(handle, w));
    if smoke {
        verify::run(app.handle().clone());
    } else {
        let a = app.handle().clone();
        thread::spawn(move || meter(a));
        if !cfg!(feature = "preview") {
            update::schedule(app.handle().clone());
        }
        if std::env::args().any(|a| a == "--settings") {
            dispatch(app.handle(), "prefs");
        }
    }
    Ok(())
}
fn run(
    root: PathBuf,
    smoke: bool,
    updates: update::Updates,
) -> Result<(), Box<dyn std::error::Error>> {
    fs::create_dir_all(&root)?;
    let path = root.join("settings.json");
    let mut prefs = if smoke {
        settings::defaults()
    } else {
        settings::load(&path)
    };
    prefs["clickThrough"] = json!(false);
    prefs["streamBackground"] = json!("transparent");
    if !smoke {
        prefs["systemLanguage"] = json!(desktop::language());
    }
    if cfg!(feature = "preview") {
        prefs["autoUpdate"] = json!(false);
    }
    if smoke {
        prefs["autoUpdate"] = json!(false);
        prefs["followKeycaps"] = json!(true);
    }
    let litter_path = root.join("litter.json");
    // The isolated preview and renderer test start with two clickable examples.
    let initial_count = if smoke || cfg!(feature = "preview") {
        2
    } else {
        0
    };
    let piles = litter::Litter::load(
        &litter_path,
        litter::awake_ms(),
        prefs["litterEnabled"] == true,
        initial_count,
    );
    let local = Local {
        litter: Mutex::new(piles),
        litter_path,
        prefs: Mutex::new(Arc::new(prefs)),
        path,
        menu_dirty: AtomicBool::new(false),
        health: desktop::Health::default(),
        updates,
        regions: Mutex::new(Value::Null),
        table_offset: Mutex::default(),
        hidden: AtomicBool::new(false),
        covered: AtomicBool::new(false),
        running: AtomicBool::new(true),
        test_step: std::sync::atomic::AtomicU8::new(0),
        smoke,
        root,
    };
    tauri::Builder::default()
        .manage(local)
        .invoke_handler(tauri::generate_handler![
            get_state,
            litter_action,
            get_settings_state,
            update_settings,
            set_hit_regions,
            renderer_heartbeat,
            set_idle_memory,
            end_demo,
            diag_note,
            pet_hidden,
            set_pet_hidden,
            reset_position,
            reset_window_bounds,
            set_table_scale,
            update::dismiss_update,
            begin_drag,
            show_pet_menu,
            quick::quick_ready,
            quick::quick_games,
            quick::quick_scale,
            quick::quick_action,
            check_update,
            cancel_update,
            update_status,
            restart_for_update,
            pick_fullscreen_app,
            autostart_enabled,
            set_autostart,
            open_link,
            list_running_apps,
            quit_app,
            open_settings,
            verify::probe_report
        ])
        .on_menu_event(|app, event| dispatch(app, event.id().as_ref()))
        .setup(setup)
        .build(tauri::generate_context!())?
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit = event {
                let state = app.state::<Local>();
                state.running.store(false, Ordering::Relaxed);
                let _ = state.tick_litter(app, litter::Action::Flush);
            }
        });
    Ok(())
}
fn main() {
    let Some(dir) = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(ToOwned::to_owned))
    else {
        return;
    };
    let smoke = std::env::args().any(|s| s == "--verify");
    let runtime = if cfg!(feature = "preview") {
        "runtime-preview"
    } else {
        "runtime"
    };
    let mut root = dir.join(if smoke { "verification" } else { runtime });
    if smoke && root.exists() {
        root = dir.join(format!(
            "verification-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis()
        ));
    }
    let updates = update::Updates::default();
    let _guard = if !smoke {
        match fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(false)
            .open(root.with_extension("lock"))
        {
            Ok(lock) => {
                if lock.try_lock().is_err() {
                    // During a tray restart the old process may still be releasing the lock.
                    let mut locked = false;
                    for _ in 0..15 {
                        thread::sleep(Duration::from_millis(100));
                        if lock.try_lock().is_ok() {
                            locked = true;
                            break;
                        }
                    }
                    if !locked {
                        desktop::notify_running(&root, std::env::args().any(|s| s == "--settings"));
                        return;
                    }
                }
                if !cfg!(feature = "preview") && updates.before_launch(&dir, &lock) {
                    return;
                }
                Some(lock)
            }
            Err(e) => {
                let _ = fs::write(dir.join("startup-error.txt"), e.to_string());
                return;
            }
        }
    } else {
        None
    };
    if let Err(e) = run(root, smoke, updates) {
        let _ = fs::write(dir.join("startup-error.txt"), e.to_string());
        std::process::exit(1);
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restart_timer_only_for_schedule_or_cat() {
        let old = settings::defaults();
        for (field, val) in [
            ("autoSwap", json!(true)),
            ("autoSwapMinutes", json!(1)),
            ("autoSwapTimes", json!(["06:15"])),
            ("breed", json!("huangzongzi")),
        ] {
            let mut new = old.clone();
            new[field] = val;
            assert!(rotation_changed(&new, &old));
        }
        let mut new = old.clone();
        new["mirrorMode"] = json!(true);
        assert!(!rotation_changed(&new, &old));
    }
    #[test]
    fn rotate() {
        let mut s = settings::defaults();
        assert_eq!(next_breed(&s, true), "wangcai");
        s["autoSwapFavoritesOnly"] = json!(true);
        s["favoriteBreeds"] = json!(["huangzongzi", "black"]);
        assert_eq!(next_breed(&s, true), "huangzongzi");
        assert_eq!(next_breed(&s, false), "wangcai");
    }
}
