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
                for w in ["main", "settings", "quick"] {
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
            state
                .updates
                .set(&app, json!({"state":"ready","version":"9.9.9"}));
            check("main-prompt")?;
            if !state
                .regions()
                .as_array()
                .is_some_and(|r| r.iter().any(|a| a["kind"] == "update"))
            {
                return Err("Missing prompt hit region".into());
            }
            app.emit_to("main", "probe-dismiss", ())
                .map_err(|e| e.to_string())?;
            check("main-dismissed")?;
            state.updates.set(&app, json!({"state":"current"}));
            check("main-sleep")?;
            for (i, name) in ["a", "l", "pair", "protected", "mouse", "anonymous"]
                .iter()
                .enumerate()
            {
                state.test_step.store((i + 1) as u8, Ordering::Relaxed);
                check(&format!("main-{name}"))?;
            }
            state.test_step.store(0, Ordering::Relaxed);
            let check_dance = |expected: bool| -> Result<(), String> {
                let menu = popup(&app).map_err(|e| e.to_string())?;
                let Some(tauri::menu::MenuItemKind::Check(item)) = menu.get("dance") else {
                    return Err("Missing native dance toggle".into());
                };
                if item.text().map_err(|e| e.to_string())? != "跳舞"
                    || item.is_checked().map_err(|e| e.to_string())? != expected
                    || settings::load(&state.path)["dancing"] != expected
                {
                    return Err("Dance toggle and stored preference disagree".into());
                }
                Ok(())
            };
            check_dance(false)?;
            quick::open(&app, None)?;
            check("quick-panel")?;
            check("main-dance")?;
            check_dance(true)?;
            state.test_step.store(1, Ordering::Relaxed);
            check("main-dance-key")?;
            state.test_step.store(5, Ordering::Relaxed);
            check("main-dance-mouse")?;
            state.test_step.store(0, Ordering::Relaxed);
            check("main-dance-resume")?;
            dispatch(&app, "rest");
            check("main-dance-pause")?;
            dispatch(&app, "rest");
            check("main-dance-hop")?;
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
            check_dance(true)?;
            apply(&app, json!({"handoverAnimation":false}))?;
            for breed in settings::BREEDS {
                dispatch(&app, &format!("swap-{breed}"));
                check(&format!("main-dance-{breed}"))?;
            }
            quick::open(&app, None)?;
            check("quick-checked")?;
            check("main-stopped")?;
            check_dance(false)?;
            apply(&app, json!({"breed":"wangcai"}))?;
            apply(&app, json!({"handoverAnimation":true}))?;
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
            dispatch(&app, "dance");
            check("main-dance-dj")?;
            dispatch(&app, "game");
            check("main-dance-game")?;
            apply(
                &app,
                json!({"scale":1.4,"mirrorMode":true,"reducedMotion":true}),
            )?;
            check("main-dance-reduced")?;
            dispatch(&app, "dance");
            apply(
                &app,
                json!({"scale":1,"mirrorMode":false,"reducedMotion":false}),
            )?;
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
            let menu = popup(&app).map_err(|e| e.to_string())?;
            let games = menu.get("games").ok_or("Missing native games menu")?;
            let games = games.as_submenu().ok_or("Expected a games submenu")?;
            if ["race", "guandan", "mines", "gomoku", "yarn", "laser", "box"]
                .iter()
                .any(|id| games.get(*id).is_none())
                || menu.get("closet").is_none()
                || games.get("loaf").is_some()
                || menu.get("loafing").is_some()
            {
                return Err("Unexpected native game or wardrobe actions".into());
            }
            let original = state.prefs().clone();
            let position = main.outer_position().map_err(|e| e.to_string())?;
            let size = main.inner_size().map_err(|e| e.to_string())?;
            state.test_step.store(7, Ordering::Relaxed);
            quick::open(&app, None)?;
            check("quick-race")?;
            check("main-race-hand")?;
            check("main-race")?;
            check("main-race-closed")?;
            state.test_step.store(8, Ordering::Relaxed);
            quick::open(&app, None)?;
            check("quick-guandan")?;
            check("main-guandan")?;
            for (zoom, phase) in [
                (0.4, "main-small-measured"),
                (1.4, "main-large-measured"),
                (1.0, "main-normal-measured"),
            ] {
                app.emit_to("main", "quick-scale", zoom)
                    .map_err(|e| e.to_string())?;
                check(phase)?;
            }
            check("main-guard-left")?;
            check("main-guard-partner")?;
            check("main-guard-right")?;
            check("main-guandan-play")?;
            check("main-guandan-hard")?;
            check("main-guandan-closed")?;
            if !main.is_visible().unwrap_or(false)
                || main.outer_position().ok() != Some(position)
                || main.inner_size().ok() != Some(size)
                || *state.prefs() != original
            {
                return Err("Pet or preferences changed after card games".into());
            }
            for phase in ["first", "second", "third"] {
                state.test_step.store(0, Ordering::Relaxed);
                check(&format!("main-loaf-{phase}"))?;
                state.test_step.store(1, Ordering::Relaxed);
                check(&format!("main-caught-{phase}"))?;
            }
            state.test_step.store(0, Ordering::Relaxed);
            dispatch(&app, "yarn");
            check("main-yarn")?;
            for (zoom, phase) in [
                (0.4, "main-yarn-small"),
                (1.4, "main-yarn-large"),
                (1.0, "main-yarn-return"),
            ] {
                app.emit_to("main", "quick-scale", zoom)
                    .map_err(|e| e.to_string())?;
                check(phase)?;
            }
            for phase in ["main-laser", "main-box", "main-play-closed"] {
                check(phase)?;
            }
            state.test_step.store(9, Ordering::Relaxed);
            quick::open(&app, None)?;
            for phase in [
                "quick-mines",
                "main-mines-start",
                "main-mines-play",
                "main-mines-paw",
                "main-mines-help",
            ] {
                check(phase)?;
            }
            for (zoom, phase) in [(0.4, "small"), (1.4, "large"), (1.0, "normal")] {
                app.emit_to("main", "quick-scale", zoom)
                    .map_err(|e| e.to_string())?;
                check(&format!("main-mines-{phase}"))?;
            }
            for phase in [
                "main-mines-lost",
                "main-mines-hard",
                "main-mines-won",
                "main-mines-closed",
            ] {
                check(phase)?;
            }
            state.test_step.store(10, Ordering::Relaxed);
            quick::open(&app, None)?;
            for phase in [
                "quick-gomoku",
                "main-gomoku-start",
                "main-gomoku-reply",
                "main-gomoku-hard",
                "main-gomoku-game",
            ] {
                check(phase)?;
            }
            for (zoom, phase) in [(0.4, "small"), (1.4, "large"), (1.0, "normal")] {
                app.emit_to("main", "quick-scale", zoom)
                    .map_err(|e| e.to_string())?;
                check(&format!("main-gomoku-{phase}"))?;
            }
            check("main-gomoku-closed")?;
            for phase in ["main-litter-two", "main-litter-one", "main-litter-clean"] {
                check(phase)?;
            }
            let saved: Value = serde_json::from_slice(
                &fs::read(state.root.join("litter.json")).map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())?;
            if saved["count"] != 0 || saved["remainingMs"].as_u64().unwrap_or_default() == 0 {
                return Err("Litter click not persisted".into());
            }
            if *state.prefs() != original
                || main.inner_size().ok() != Some(size)
                || main.outer_position().ok() != Some(position)
            {
                return Err("Play changed pet size, position or preferences".into());
            }
            Ok(())
        })();
        let _=fs::write(state.root.join("result.json"),json!({"ok":result.is_ok(),"error":result.as_ref().err(),"version":env!("CARGO_PKG_VERSION")}).to_string());
        app.exit(if result.is_ok() { 0 } else { 1 });
    });
}
