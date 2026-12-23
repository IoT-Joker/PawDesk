//! Isolated GUI smoke test. Only the pet canvas can be exported, and only with --verify.
use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};

pub fn simulate(frame: &mut Value, step: u8) {
    // Keep the simulated pointer away from the pet during the idle interval.
    if step != 0 {
        frame["cursor"] = json!({"x":252,"y":216});
    }
    match step {
        1 => frame["capLights"] = json!([43]),
        2 => frame["capLights"] = json!([51]),
        3 => frame["capLights"] = json!([43, 51]),
        4 => {
            frame["capLights"] = json!([43]);
            frame["systemPrivacy"] = json!(true);
        }
        5 => {
            frame["buttons"] = json!(["MouseBack"]);
            frame["pulses"] = json!([{"code":"WheelUp"}])
        }
        6 => frame["typingActive"] = json!(true),
        _ => {}
    }
}
#[tauri::command]
pub fn probe_report(
    window: WebviewWindow,
    state: State<Local>,
    phase: String,
    details: Value,
    png: Option<String>,
) -> Result<(), String> {
    if !state.smoke
        || phase.len() > 24
        || !phase.bytes().all(|b| b.is_ascii_lowercase() || b == b'-')
    {
        return Err("Test inactive".into());
    }
    let path = state.root.join(format!("{}-{phase}", window.label()));
    if let Some(image) = png {
        if image.len() > 4_000_000 {
            return Err("Image too large".into());
        }
        let bytes = STANDARD.decode(image).map_err(|e| e.to_string())?;
        fs::write(path.with_extension("png"), bytes).map_err(|e| e.to_string())?;
    }
    fs::write(path.with_extension("json"), details.to_string()).map_err(|e| e.to_string())
}
pub fn run(app: AppHandle) {
    thread::spawn(move || {
        let state = app.state::<Local>();
        let check = |name: &str| -> Result<(), String> {
            let attempts = if name == "main-sleep" { 560 } else { 130 };
            for _ in 0..attempts {
                for w in ["main", "settings"] {
                    if let Ok(s) = fs::read_to_string(state.root.join(format!("{w}-error.json"))) {
                        return Err(s);
                    }
                }
                if state.root.join(format!("{name}.json")).is_file() {
                    return Ok(());
                }
                thread::sleep(Duration::from_millis(65));
            }
            Err(format!("Timeout waiting for {name}"))
        };
        let result = (|| -> Result<(), String> {
            check("main-idle")?;
            if app.tray_by_id("pet").is_none()
                || state.regions().as_array().is_none_or(Vec::is_empty)
            {
                return Err("Tray or hit regions missing".into());
            }
            check("main-sleep")?;
            for (i, name) in ["a", "l", "pair", "protected", "mouse", "anonymous"]
                .iter()
                .enumerate()
            {
                state.test_step.store((i + 1) as u8, Ordering::Relaxed);
                check(&format!("main-{name}"))?;
            }
            state.test_step.store(0, Ordering::Relaxed);
            panel(&app, "cats").map_err(|e| e.to_string())?;
            check("settings-panel")?;
            for phase in ["arrive", "swap", "turn", "exit", "sit", "seated"] {
                check(&format!("main-{phase}"))?;
            }
            let prefs = state.prefs().clone();
            if prefs["breed"] != "wangcai" || prefs["favoriteBreeds"] != json!(["wangcai"]) {
                return Err("Cat or star did not persist".into());
            }
            let menu = popup(&app).map_err(|e| e.to_string())?;
            if menu.get("restart").is_none() {
                return Err("Missing native menu".into());
            }
            dispatch(&app, "game");
            let mut pad = gamepad::frame(None);
            pad["connected"] = json!(true);
            pad["a"] = json!(true);
            app.emit_to("main", "gamepad-frame", pad)
                .map_err(|e| e.to_string())?;
            check("main-swipe")?;
            check("main-carry")?;
            check("main-game")?;
            dispatch(&app, "dj");
            app.emit_to("main","dj-audio",json!({"status":"running","energy":0.64,"playing":true,"bass":0.7,"mid":0.55,"high":0.4,"beat":true})).map_err(|e|e.to_string())?;
            check("main-dj")?;
            dispatch(&app, "desk");
            dispatch(&app, "hide");
            thread::sleep(Duration::from_millis(300));
            let main = app.get_webview_window("main").ok_or("Missing window")?;
            if main.is_visible().unwrap_or(true) {
                return Err("Hide failed".into());
            }
            dispatch(&app, "hide");
            thread::sleep(Duration::from_millis(300));
            if !main.is_visible().unwrap_or(false) {
                return Err("Show failed".into());
            }
            Ok(())
        })();
        let _=fs::write(state.root.join("result.json"),json!({"ok":result.is_ok(),"error":result.as_ref().err(),"version":env!("CARGO_PKG_VERSION")}).to_string());
        app.exit(if result.is_ok() { 0 } else { 1 });
    });
}
