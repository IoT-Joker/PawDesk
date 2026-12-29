//! Validated and atomically persisted PawDesk preferences.
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    fs::{self, OpenOptions},
    io::{self, Write},
    path::Path,
    sync::atomic::{AtomicU64, Ordering},
};

pub const BREEDS: [&str; 15] = [
    "black",
    "wangcai",
    "siamese",
    "tuxedo",
    "huangzongzi",
    "golden",
    "silver",
    "ragdoll",
    "lioncat",
    "calico",
    "lihua",
    "bengal",
    "amshort",
    "bluewhite",
    "blue",
];
const LABELS: [&str; 15] = [
    "黑猫",
    "白猫",
    "暹罗猫",
    "奶牛猫",
    "黄粽子",
    "金渐层",
    "银渐层",
    "布偶猫",
    "狮子猫",
    "三花猫",
    "狸花猫",
    "豹猫",
    "美短虎斑",
    "蓝白猫",
    "蓝猫",
];

pub fn defaults() -> Value {
    json!({
        "language":"zh", "systemLanguage":"zh","autoUpdate":true,
        "keyboardLayout": "auto", "workMode": "desk", "gamepadStyle": "classic",
        "keyboardSound": false, "mouseSound": false,
        "keyboardTone": "mx-blue", "mouseTone": "crisp",
        "keyboardVolume": 65, "mouseVolume": 65,

        "breed": "black", "breedNames": {}, "favoriteBreeds": [], "outfits": {},
        "handoverAnimation": true, "handoverSound": false,
        "autoSwap": false, "autoSwapMinutes": 30,
        "autoSwapTimes": [], "autoSwapFavoritesOnly": false,
        "scale": 1, "mirrorMode": false, "showKeyLabels": true,
        "showNumpad": false, "showKeyBubbles": true,
        "followKeycaps": false, "privacyMode": false, "paused": false, "dancing": false, "clickThrough": false,
        "hoverFade": false, "hoverOpacity": 35,
        "streamBackground": "transparent", "alwaysOnTop": true,
        "reducedMotion": false, "loafing": true, "litterEnabled": true,
        "hideInFullscreen": true, "fullscreenTargets": []
    })
}

fn names(old: &Value, patch: &Value) -> Result<Value, String> {
    let mut result = old.as_object().ok_or("cat-name-invalid")?.clone();
    for (breed, value) in patch.as_object().ok_or("cat-name-invalid")? {
        if !BREEDS.contains(&breed.as_str()) {
            return Err("cat-name-unknown".into());
        }
        let name = value.as_str().ok_or("cat-name-invalid")?;
        if name.is_empty() {
            result.remove(breed);
            continue;
        }
        if name
            .chars()
            .any(|c| c.is_control() || matches!(c, '\u{2028}' | '\u{2029}'))
        {
            return Err("cat-name-invalid".into());
        }
        let name = name.trim();
        if name.is_empty() {
            return Err("cat-name-empty".into());
        }
        if name.chars().count() > 16 {
            return Err("cat-name-long".into());
        }
        result.insert(breed.to_owned(), Value::from(name));
    }
    let mut used = HashSet::new();
    for (breed, value) in &result {
        let label = value.as_str().ok_or("cat-name-invalid")?.to_lowercase();
        if BREEDS.iter().zip(LABELS).any(|(&id, labels)| {
            id != breed.as_str() && labels.split('|').any(|item| item == label)
        }) || !used.insert(label)
        {
            return Err("cat-name-duplicate".into());
        }
    }
    Ok(Value::Object(result))
}

// A patch replaces one cat's complete outfit. An empty outfit removes its entry.
fn outfits(old: &Value, patch: &Value) -> Result<Value, String> {
    let mut result = old.as_object().ok_or("无效的衣柜")?.clone();
    for (breed, value) in patch.as_object().ok_or("无效的衣柜")? {
        let items = value.as_object().ok_or("无效的搭配")?;
        if !BREEDS.contains(&breed.as_str())
            || !items.iter().all(|(slot, item)| {
                matches!(
                    (slot.as_str(), item.as_str()),
                    ("head", Some("beret" | "crown" | "chick"))
                        | ("eyes", Some("round" | "shades" | "heart"))
                        | ("neck", Some("bow" | "bell" | "sailor"))
                )
            })
        {
            return Err("猫咪或配饰不存在".into());
        }
        if items.is_empty() {
            result.remove(breed);
        } else {
            result.insert(breed.clone(), value.clone());
        }
    }
    Ok(Value::Object(result))
}

fn clock_time(s: &str) -> bool {
    matches!(
        s.as_bytes(),
        [b'0'..=b'1', b'0'..=b'9', b':', b'0'..=b'5', b'0'..=b'9']
            | [b'2', b'0'..=b'3', b':', b'0'..=b'5', b'0'..=b'9']
    )
}

fn valid_targets(v: &Value) -> bool {
    let safe = |s: &str| {
        !s.trim().is_empty() && !s.contains(['<', '>', '"']) && !s.chars().any(char::is_control)
    };
    v.as_array().is_some_and(|targets| {
        targets.iter().all(|item| {
            item.as_object().is_some_and(|obj| {
                obj.contains_key("id")
                    && obj.contains_key("name")
                    && obj.iter().all(|(key, value)| {
                        matches!(key.as_str(), "id" | "name" | "dir")
                            && value.as_str().is_some_and(safe)
                    })
            })
        })
    })
}

fn apply(settings: &mut Value, key: &str, value: &Value) -> Result<(), String> {
    let text = value.as_str().unwrap_or_default();
    let is_valid = match key {
        "outfits" => {
            settings[key] = outfits(&settings[key], value)?;
            return Ok(());
        }
        "breedNames" => {
            settings[key] = names(&settings[key], value)?;
            return Ok(());
        }
        "favoriteBreeds" | "autoSwapTimes" => {
            let mut unique = HashSet::new();
            let mut items = Vec::new();
            for item in value.as_array().ok_or("预期为数组")? {
                let s = item.as_str().ok_or("预期为字符串")?;
                let valid = if key == "autoSwapTimes" {
                    clock_time(s)
                } else {
                    BREEDS.contains(&s)
                };
                if !valid || !unique.insert(s) {
                    return Err(format!("无效或重复的 {key} 项"));
                }
                items.push(s);
            }
            if key == "autoSwapTimes" {
                items.sort_unstable();
            }
            settings[key] = json!(items);
            return Ok(());
        }
        "language" => matches!(
            text,
            "auto" | "zh" | "en" | "fr" | "de" | "ja" | "ko" | "ru" | "es" | "uk"
        ),
        "keyboardLayout" => matches!(
            text,
            "auto" | "us" | "gb" | "fr" | "de" | "ja" | "ko" | "ru" | "es" | "uk"
        ),
        "breed" => BREEDS.contains(&text),
        "keyboardTone" => matches!(text, "mahjong" | "mx-clear" | "mx-blue"),
        "mouseTone" => matches!(text, "crisp" | "g502"),
        "keyboardVolume" | "mouseVolume" => matches!(value.as_u64(), Some(0..=100)),
        "gamepadStyle" => matches!(text, "classic" | "snow" | "arcade"),
        "workMode" => matches!(text, "desk" | "dj" | "game"),
        "streamBackground" => matches!(text, "transparent" | "green"),
        "autoSwapMinutes" => matches!(value.as_u64(), Some(1..=1440)),
        "hoverOpacity" => matches!(value.as_u64(), Some(1..=90)),
        "scale" => value.as_f64().is_some_and(|n| (0.4..=1.4).contains(&n)),
        "fullscreenTargets" => valid_targets(value),
        "autoUpdate"
        | "keyboardSound"
        | "mouseSound"
        | "handoverAnimation"
        | "handoverSound"
        | "autoSwap"
        | "autoSwapFavoritesOnly"
        | "mirrorMode"
        | "showKeyLabels"
        | "showNumpad"
        | "showKeyBubbles"
        | "followKeycaps"
        | "privacyMode"
        | "paused"
        | "dancing"
        | "loafing"
        | "litterEnabled"
        | "clickThrough"
        | "hoverFade"
        | "alwaysOnTop"
        | "reducedMotion"
        | "hideInFullscreen" => value.is_boolean(),
        // OS-managed fields (including autostart) cannot be added by a patch.
        _ => false,
    };
    if !is_valid {
        return Err(format!("不支持的设置或设置值无效：{key}"));
    }
    settings[key] = value.clone();
    Ok(())
}

pub fn load(path: &Path) -> Value {
    let mut settings = defaults();
    if let Ok(bytes) = fs::read(path) {
        if let Ok(Value::Object(saved)) = serde_json::from_slice(&bytes) {
            for (key, value) in saved {
                // One old or damaged field should not invalidate all other preferences.
                if key != "systemLanguage" {
                    let _ = apply(&mut settings, &key, &value);
                }
            }
        }
    }
    settings
}

pub(crate) fn persist(path: &Path, settings: &Value) -> io::Result<()> {
    static SEQ: AtomicU64 = AtomicU64::new(0);
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let n = SEQ.fetch_add(1, Ordering::Relaxed);
    let temp = path.with_extension(format!("{}.{}.tmp", std::process::id(), n));
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temp)?;
    let result = (|| {
        file.write_all(&serde_json::to_vec_pretty(settings)?)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}

/// Validate the entire patch and publish the new snapshot only after a successful save.
pub fn update(current: &Value, patch: &Value, path: &Path) -> Result<Value, String> {
    let mut next = current.clone();
    for (key, value) in patch.as_object().ok_or("设置更新必须是 JSON 对象")? {
        apply(&mut next, key, value)?;
    }
    persist(path, &next).map_err(|e| format!("无法保存设置：{e}"))?;
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn dance_is_an_opt_in_boolean() {
        let mut prefs = defaults();
        assert!(apply(&mut prefs, "dancing", &json!(true)).is_ok());
        assert!(apply(&mut prefs, "dancing", &json!("yes")).is_err());
        apply(&mut prefs, "breed", &json!("calico")).unwrap();
        assert_eq!(prefs["dancing"], true);
    }

    #[test]
    fn only_bundled_click_sounds_and_valid_volumes_are_accepted() {
        let mut prefs = defaults();
        for (field, tone) in [("keyboardTone", "mx-blue"), ("mouseTone", "crisp")] {
            assert!(apply(&mut prefs, field, &json!(tone)).is_ok());
            assert!(apply(&mut prefs, field, &json!("../test")).is_err());
        }
        for field in ["keyboardVolume", "mouseVolume"] {
            for value in [0, 100] {
                assert!(apply(&mut prefs, field, &json!(value)).is_ok());
            }
            for value in [-1, 101] {
                assert!(apply(&mut prefs, field, &json!(value)).is_err());
            }
        }
    }

    #[test]
    fn global_follow_is_explicit_and_independent_of_privacy() {
        let mut s = defaults();
        assert_eq!(s["followKeycaps"], false);
        apply(&mut s, "followKeycaps", &json!(true)).unwrap();
        apply(&mut s, "privacyMode", &json!(true)).unwrap();
        assert_eq!(s["followKeycaps"], true);
        assert!(apply(&mut s, "followKeycaps", &json!("yes")).is_err());
    }

    #[test]
    fn schedule_and_favorite_order() {
        let mut s = defaults();
        apply(&mut s, "autoSwapTimes", &json!(["23:59", "00:00"])).unwrap();
        assert_eq!(s["autoSwapTimes"], json!(["00:00", "23:59"]));
        for times in [
            json!(["24:00"]),
            json!(["01:60"]),
            json!(["1:10"]),
            json!(["20:20", "20:20"]),
        ] {
            assert!(apply(&mut s, "autoSwapTimes", &times).is_err());
        }
        apply(&mut s, "favoriteBreeds", &json!(["huangzongzi", "black"])).unwrap();
        assert_eq!(s["favoriteBreeds"], json!(["huangzongzi", "black"]));
    }

    #[test]
    fn merge_and_reset_names() {
        let old = json!({"black":"小黑","siamese":"白白"});
        assert_eq!(
            names(&old, &json!({"black":"","huangzongzi":" 小蓝 "})).unwrap(),
            json!({"siamese":"白白","huangzongzi":"小蓝"})
        );
        for name in ["黑猫", "奶牛猫", "小黑", "x\ny", " "] {
            assert!(names(&old, &json!({"huangzongzi": name})).is_err());
        }
    }

    #[test]
    fn outfits_are_independent_and_invalid_patches_are_atomic() {
        let mut p = defaults();
        assert_eq!(p["loafing"], true);
        assert!(apply(&mut p, "loafing", &json!(1)).is_err());
        apply(&mut p, "loafing", &json!(false)).unwrap();
        let look = json!({"head":"beret","eyes":"round","neck":"bow"});
        for breed in BREEDS {
            apply(&mut p, "outfits", &json!({(breed):look})).unwrap();
        }
        let old = p.clone();
        for bad in [
            json!({"black":{},"siamese":{"neck":"crown"}}),
            json!({"unknown":{}}),
            json!({"black":{"head":"other"}}),
            json!({"black":{"tail":"bell"}}),
            json!({"black":null}),
        ] {
            assert!(apply(&mut p, "outfits", &bad).is_err());
            assert_eq!(p, old);
        }
        apply(&mut p, "outfits", &json!({"siamese":{"eyes":"heart"}})).unwrap();
        assert_eq!(p["outfits"]["siamese"], json!({"eyes":"heart"}));
        apply(&mut p, "outfits", &json!({"black":{}})).unwrap();
        assert!(p["outfits"].get("black").is_none());
        assert_eq!(p["outfits"]["wangcai"], look);
    }

    #[test]
    fn validated_settings_roundtrip() {
        let path = std::env::temp_dir().join(format!("pawdesk-test-{}.json", std::process::id()));
        fs::File::create_new(&path).unwrap();
        let original = update(&defaults(), &json!({"breed":"huangzongzi"}), &path).unwrap();
        assert_eq!(original["litterEnabled"], true);
        let saved = update(
            &original,
            &json!({"scale":0.65,"litterEnabled":false,
                "outfits":{"huangzongzi":{"head":"chick","neck":"bell"}}}),
            &path,
        )
        .unwrap();
        assert_eq!(saved["litterEnabled"], false);
        assert_eq!(load(&path), saved);
        for bad in [
            json!({"litterEnabled":"false"}),
            json!({"breed":"black","scale":8}),
            json!({"autostart":true}),
            json!({"systemLanguage":"en"}),
        ] {
            assert!(update(&saved, &bad, &path).is_err());
            assert_eq!(load(&path), saved);
        }
        fs::write(
            &path,
            br#"{"breed":"unknown","paused":true,"systemLanguage":"en"}"#,
        )
        .unwrap();
        let recovered = load(&path);
        assert_eq!(recovered["litterEnabled"], true);
        assert_eq!(recovered["breed"], "black");
        assert_eq!(recovered["systemLanguage"], "zh");
        assert_eq!(recovered["paused"], true);
        fs::remove_file(path).unwrap();
    }
}
