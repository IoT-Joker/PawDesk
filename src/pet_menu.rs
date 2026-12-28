//! Native fallback and action dispatch share the quick menu's settings snapshot.
use super::*;
use std::sync::OnceLock;
use tauri::menu::MenuBuilder;
use tauri::menu::{CheckMenuItem, MenuItem, SubmenuBuilder};

fn labels(p: &Value) -> &'static Value {
    static ALL: OnceLock<Value> = OnceLock::new();
    let labels = ALL.get_or_init(|| {
        serde_json::from_str(include_str!("menu-labels.json")).expect("menu labels")
    });
    let code = if p["language"] == "auto" {
        &p["systemLanguage"]
    } else {
        &p["language"]
    };
    labels
        .get(code.as_str().unwrap_or("zh"))
        .unwrap_or(&labels["zh"])
}

pub fn name(p: &Value, breed: &str) -> String {
    p["breedNames"][breed]
        .as_str()
        .or_else(|| labels(p)["breeds"][breed].as_str())
        .unwrap_or(breed)
        .to_string()
}
pub fn title(p: &Value) -> String {
    format!(
        "PawDesk{} · {}",
        if cfg!(feature = "preview") {
            " 试玩"
        } else {
            ""
        },
        name(p, p["breed"].as_str().unwrap_or("black"))
    )
}

pub fn popup(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let p = app.state::<Local>().prefs().clone();
    let lang = labels(&p);
    let t = |id: &str| lang[id].as_str().expect("translated label");
    let check = |id: &str, text: &str, checked: bool| {
        CheckMenuItem::with_id(app, id, text, true, checked, None::<&str>)
    };
    let mut cats = SubmenuBuilder::new(app, t("swap"));
    let favorites = p["favoriteBreeds"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if favorites.is_empty() {
        cats = cats.item(&MenuItem::with_id(
            app,
            "empty",
            t("empty"),
            false,
            None::<&str>,
        )?);
    }
    for breed in favorites.iter().filter_map(Value::as_str) {
        let display = name(&p, breed).replace('&', "&&");
        cats = cats.item(&check(
            &format!("swap-{breed}"),
            &display,
            p["breed"] == breed,
        )?);
    }
    let cats = cats
        .separator()
        .text("next", t("next"))
        .text("cats", t("cats"))
        .build()?;
    let mut modes = SubmenuBuilder::new(app, t("modes"));
    for (id, label) in [
        ("desk", t("desk")),
        ("dj", "音乐律动"),
        ("game", "手柄模式"),
    ] {
        modes = modes.item(&check(id, label, p["workMode"] == id)?);
    }
    let modes = modes.build()?;
    let games = SubmenuBuilder::with_id(app, "games", t("games"))
        .text("race", t("race"))
        .text("guandan", t("guandan"))
        .text("mines", t("mines"))
        .text("gomoku", t("gomoku"))
        .separator()
        .text("yarn", t("yarn"))
        .text("laser", t("laser"))
        .text("box", t("box"))
        .build()?;
    let mut builder = MenuBuilder::new(app)
        .item(&cats)
        .item(&modes)
        .item(&check("dance", t("dance"), p["dancing"] == true)?)
        .item(&games)
        .text("closet", t("closet"))
        .separator();
    for (id, setting) in TOGGLES {
        builder = builder.item(&check(id, t(id), p[setting] == true)?);
        if id == "top" {
            let pct = (p["scale"].as_f64().unwrap_or(1.) * 100.).round() as u32;
            let mut sizes = SubmenuBuilder::new(app, format!("{}   {pct}%", t("size")));
            for n in (40..=140).step_by(20) {
                sizes = sizes.item(&check(&format!("size-{n}"), &format!("{n}%"), n == pct)?);
            }
            builder = builder.item(&sizes.build()?);
        }
    }
    builder
        .text("demo", t("demo"))
        .text("reset", t("reset"))
        .separator()
        .text("prefs", t("prefs"))
        .text("restart", t("restart"))
        .text("hide", t("hide"))
        .text("exit", t("exit"))
        .build()
}

const TOGGLES: [(&str, &str); 6] = [
    ("rest", "paused"),
    ("privacy", "privacyMode"),
    ("through", "clickThrough"),
    ("top", "alwaysOnTop"),
    ("mirror", "mirrorMode"),
    ("bubbles", "showKeyBubbles"),
];

pub fn edit(id: &str, p: &Value) -> Option<Value> {
    if let Some(value) = id.strip_prefix("size-") {
        let pct = value
            .parse::<u32>()
            .ok()
            .filter(|n| (40..=140).contains(n))?;
        return Some(json!({"scale":f64::from(pct)/100.}));
    }
    if let Some(cat) = id
        .strip_prefix("swap-")
        .filter(|b| settings::BREEDS.contains(b))
    {
        return Some(json!({"breed":cat}));
    }
    if matches!(id, "desk" | "dj" | "game") {
        return Some(json!({"workMode":id}));
    }
    if id == "dance" {
        return Some(json!({"dancing":p["dancing"]!=true}));
    }
    let (_, key) = TOGGLES.iter().find(|(action, _)| *action == id)?;
    Some(json!({(*key):p[*key]!=true}))
}

pub fn refresh(app: &AppHandle) {
    if let Some(tray) = app.tray_by_id("pet") {
        let tooltip = title(&app.state::<Local>().prefs());
        let _ = tray.set_tooltip(Some(tooltip));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn fallback_size_respects_the_slider_limits() {
        let p = settings::defaults();
        assert_eq!(edit("size-60", &p), Some(json!({"scale":0.6})));
        assert_eq!(edit("size-141", &p), None);
        assert_eq!(edit("size-39", &p), None);
        assert_eq!(edit("games", &p), None);
    }
    #[test]
    fn dance_toggles_independently_of_coat_and_mode() {
        let mut prefs = settings::defaults();
        assert_eq!(prefs["dancing"], false);
        assert_eq!(labels(&prefs)["dance"], "跳舞");
        for breed in settings::BREEDS {
            prefs["breed"] = json!(breed);
            for mode in ["desk", "dj", "game"] {
                prefs["workMode"] = json!(mode);
                for enabled in [false, true] {
                    prefs["dancing"] = json!(enabled);
                    assert_eq!(edit("dance", &prefs), Some(json!({"dancing":!enabled})));
                }
            }
        }
    }

    #[test]
    fn menus_and_aliases() {
        let mut p = settings::defaults();
        assert_eq!(labels(&p)["mines"], "猫爪扫雷");
        for breed in settings::BREEDS {
            assert!(labels(&p)["breeds"][breed].is_string());
        }
        p["breedNames"]["black"] = json!("煤球");
        assert_eq!(name(&p, "black"), "煤球");
        assert_eq!(edit("swap-silver", &p), Some(json!({"breed":"silver"})));
        assert!(edit("swap-invalid", &p).is_none());
        assert_eq!(edit("dj", &p), Some(json!({"workMode":"dj"})));
        assert_eq!(edit("bubbles", &p), Some(json!({"showKeyBubbles":false})));
    }
}
