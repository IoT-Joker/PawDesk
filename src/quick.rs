//! The tray and the pet open the same short-lived menu. No extra idle WebView.
use super::*;
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconEvent};

const MENU_WIDTH: f64 = 332.;
const GAMES_WIDTH: f64 = 164.;

fn menu_rect(left: i32, start: i32, span: u32, dpi: f64, expanded: bool) -> (i32, u32) {
    let logical = MENU_WIDTH + if expanded { GAMES_WIDTH } else { 0. };
    let width = span.min((logical * dpi).round() as u32);
    (left.clamp(start, start + (span - width) as i32), width)
}

fn origin(cursor: i32, start: i32, span: u32, size: i32) -> i32 {
    let end = start + span as i32 - size;
    let preferred = if cursor + 4 <= end {
        cursor + 4
    } else {
        cursor - size - 4
    };
    preferred.clamp(start, end.max(start))
}

pub fn native(app: &AppHandle) -> Result<(), String> {
    let window = app.get_webview_window("main").ok_or("桌宠窗口不可用")?;
    let menu = popup(app).map_err(|e| e.to_string())?;
    window.popup_menu(&menu).map_err(|e| e.to_string())
}

pub fn open(app: &AppHandle, point: Option<PhysicalPosition<f64>>) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("quick") {
        return window.close().map_err(|e| e.to_string());
    }
    let state = app.state::<Local>();
    let point = if state.smoke {
        PhysicalPosition::new(300., 240.)
    } else {
        point
            .or_else(|| app.cursor_position().ok())
            .ok_or("菜单位置不可用")?
    };
    let monitor = app
        .monitor_from_point(point.x, point.y)
        .ok()
        .flatten()
        .or_else(|| app.primary_monitor().ok().flatten())
        .ok_or("屏幕不可用")?;
    let bounds = monitor.work_area();
    let dpi = monitor.scale_factor();
    let width = MENU_WIDTH.min(f64::from(bounds.size.width) / dpi);
    let height = 538_f64.min(f64::from(bounds.size.height) / dpi);
    let x = origin(
        point.x as i32,
        bounds.position.x,
        bounds.size.width,
        (width * dpi).ceil() as i32,
    );
    let y = origin(
        point.y as i32,
        bounds.position.y,
        bounds.size.height,
        (height * dpi).ceil() as i32,
    );
    let mut builder = WebviewWindowBuilder::new(app, "quick", WebviewUrl::App("quick.html".into()))
        .title("PawDesk · 快捷菜单")
        .additional_browser_args(WEBVIEW_ARGS)
        .data_directory(state.root.join("webview"))
        .inner_size(width, height)
        .visible(false)
        .focused(false)
        .focusable(!state.smoke)
        .skip_taskbar(true)
        .transparent(true)
        .background_color(Color(0, 0, 0, 0))
        .shadow(false)
        .decorations(false)
        .resizable(false)
        .always_on_top(true)
        .disable_drag_drop_handler()
        .on_navigation(|url| url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri");
    if state.smoke {
        builder = builder.initialization_script(include_str!("probe.js"));
        if state.test_step.load(Ordering::Relaxed) == 7 {
            builder = builder.initialization_script("window.__checkRace=true;");
        } else if state.test_step.load(Ordering::Relaxed) == 8 {
            builder = builder.initialization_script("window.__checkGuandan=true;");
        } else if state.test_step.load(Ordering::Relaxed) == 9 {
            builder = builder.initialization_script("window.__checkMines=true;");
        } else if state.test_step.load(Ordering::Relaxed) == 10 {
            builder = builder.initialization_script("window.__checkGomoku=true;");
        }
    }
    let window = builder.build().map_err(|e| e.to_string())?;
    // A pointer capture can be lost if the menu is closed during a drag.
    let handle = app.clone();
    window.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) {
            let saved = handle.state::<Local>().prefs()["scale"].clone();
            let _ = handle.emit_to("main", "quick-scale", saved);
        }
    });
    if let Err(e) = window.set_position(PhysicalPosition::new(x, y)) {
        let _ = window.close();
        return Err(e.to_string());
    }
    Ok(())
}

pub fn tray_event(tray: &TrayIcon, event: TrayIconEvent) {
    if let TrayIconEvent::Click {
        button,
        button_state: MouseButtonState::Up,
        position,
        ..
    } = event
    {
        let app = tray.app_handle().clone();
        thread::spawn(move || {
            // Middle-click is a native fallback even if the renderer is unavailable.
            if button == MouseButton::Middle || open(&app, Some(position)).is_err() {
                let _ = native(&app);
            }
        });
    }
}

#[tauri::command]
pub async fn quick_ready(window: WebviewWindow, app: AppHandle) -> Result<(), String> {
    if window.label() != "quick" {
        return Err("窗口不匹配".into());
    }
    window.show().map_err(|e| e.to_string())?;
    if !app.state::<Local>().smoke {
        window.set_focus().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn quick_games(window: WebviewWindow, expanded: bool) -> Result<(), String> {
    if window.label() != "quick" {
        return Err("窗口不匹配".into());
    }
    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("屏幕不可用")?;
    let work = monitor.work_area();
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    let size = window.inner_size().map_err(|e| e.to_string())?;
    let (x, width) = menu_rect(
        pos.x,
        work.position.x,
        work.size.width,
        monitor.scale_factor(),
        expanded,
    );
    if x != pos.x {
        window
            .set_position(PhysicalPosition::new(x, pos.y))
            .map_err(|e| e.to_string())?;
    }
    window
        .set_size(PhysicalSize::new(width, size.height))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn quick_scale(window: WebviewWindow, app: AppHandle, percent: u32) -> Result<(), String> {
    if window.label() != "quick" || !(40..=140).contains(&percent) {
        return Err("无效的桌宠大小".into());
    }
    app.emit_to("main", "quick-scale", f64::from(percent) / 100.)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn quick_action(app: AppHandle, window: WebviewWindow, id: String) -> Result<(), String> {
    if window.label() != "quick" {
        return Err("窗口不匹配".into());
    }
    window.close().map_err(|e| e.to_string())?;
    if id == "native" && !app.state::<Local>().smoke {
        return native(&app);
    }
    dispatch(&app, &id);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn games_flyout_fits_work_area_and_only_takes_space_while_open() {
        assert_eq!(menu_rect(90, 0, 1920, 1., true), (90, 496));
        assert_eq!(menu_rect(1550, 0, 1920, 1., true), (1424, 496));
        assert_eq!(menu_rect(1424, 0, 1920, 1., false), (1424, 332));
        assert_eq!(menu_rect(-422, -1920, 1920, 1.25, true), (-620, 620));
        assert_eq!(menu_rect(40, 0, 450, 1.5, true), (0, 450));
    }
    #[test]
    fn popup_position_fits_monitor_work_area() {
        assert_eq!(origin(30, 0, 1920, 332), 34);
        assert_eq!(origin(1912, 0, 1920, 332), 1576);
        assert_eq!(origin(-6, -1920, 1920, 498), -508);
        assert_eq!(origin(-2200, -1920, 1920, 498), -1920);
        assert_eq!(origin(320, 0, 480, 454), 0);
        assert_eq!(origin(200, 0, 300, 332), 0);
    }
}
