//! Render-only input snapshots. Anonymous mode uses the Windows idle stamp.
use crate::keycaps;
use serde_json::{json, Value};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use windows_sys::Win32::{
    Foundation::{HWND, POINT},
    Graphics::Gdi::ScreenToClient,
    UI::{
        Input::KeyboardAndMouse::{
            GetAsyncKeyState, GetLastInputInfo, LASTINPUTINFO, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON,
            VK_XBUTTON1, VK_XBUTTON2,
        },
        WindowsAndMessaging::GetCursorPos,
    },
};
pub fn status(paused: bool, follow: bool) -> Value {
    let description = if follow {
        "全局键位跟随已开启。共享屏幕时可切换到隐私模式。"
    } else {
        "匿名轻拍已开启。打开全局键位跟随后，猫爪会按到对应位置。"
    };
    json!({"paused":paused,"systemPrivacy":false,"permissions":{"inputMonitoring":true,
        "accessibility":follow,"supported":true,"listenerRunning":true,
        "message":description}})
}
pub fn initial() -> Value {
    snapshot(false, false)
}
fn snapshot(paused: bool, follow: bool) -> Value {
    let mut s = status(paused, follow);
    let v = json!({"seq":0,"cursor":{"x":-10000,"y":-10000},"keys":[],"capLights":[],"buttons":[],"pulses":[],
      "typingActive":false,"inputLayout":"us","capsLock":false,"privacy":false});
    if let (Some(obj), Value::Object(m)) = (s.as_object_mut(), v) {
        obj.extend(m);
    }
    s
}
pub fn hits(regions: &Value, x: f64, y: f64) -> bool {
    let Some(regions) = regions.as_array() else {
        return false;
    };
    regions.iter().any(|r| {
        let [Some(rx), Some(ry), Some(w), Some(h)] =
            ["x", "y", "width", "height"].map(|k| r[k].as_f64())
        else {
            return false;
        };
        if w <= 0.0 || h <= 0.0 {
            return false;
        }
        let dx = (x - rx) / w;
        let dy = (y - ry) / h;
        if r["kind"] == "ellipse" {
            (dx - 0.5).powi(2) + (dy - 0.5).powi(2) <= 0.25
        } else {
            (0.0..=1.0).contains(&dx) && (0.0..=1.0).contains(&dy)
        }
    })
}
#[derive(Default)]
pub struct Reader {
    pub seq: u64,
    pub last: (f64, f64),
    pub left: bool,
    previous: [bool; 5],
    tick: Option<u32>,
    active_to: Option<Instant>,
    pulse: u64,
    keyboard: keycaps::Keyboard,
    refresh_until: Option<Instant>,
}
impl Reader {
    pub fn clear(&mut self) {
        self.keyboard.reset();
        self.active_to = None;
        self.refresh_until = None;
        self.previous = [false; 5];
        crate::mouse::pause();
        self.tick = None;
        self.left = false;
    }

    pub fn sample(&mut self, hwnd: HWND, dpi: f64, prefs: &Value, hidden: bool) -> Option<Value> {
        let mut pos = POINT::default();
        // SAFETY: hwnd is the live pet window. Both functions write to this local POINT.
        if unsafe { GetCursorPos(&mut pos) == 0 || ScreenToClient(hwnd, &mut pos) == 0 } {
            return None;
        }
        let xy = (pos.x as f64 / dpi, pos.y as f64 / dpi);
        let paused = prefs["paused"] == true || hidden || prefs["workMode"] != "desk";
        let privacy = prefs["privacyMode"] == true;
        let follow = !paused && keycaps::enabled(prefs);
        let mut last = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        // SAFETY: initialized struct with the expected size. No device data is requested.
        let stamp = if !paused && unsafe { GetLastInputInfo(&mut last) != 0 } {
            Some(last.dwTime)
        } else {
            None
        };
        let scroll = crate::mouse::take(!paused && !privacy);
        // SAFETY: these are the five documented mouse-button constants only.
        let buttons = [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON, VK_XBUTTON1, VK_XBUTTON2]
            .map(|b| !paused && unsafe { GetAsyncKeyState(b as i32) < 0 });
        let now = Instant::now();
        let changed = stamp != self.tick;
        if follow
            || scroll.is_some()
            || paused
            || xy != self.last
            || buttons != self.previous
            || buttons.iter().any(|b| *b)
        {
            self.active_to = None;
        } else if self.tick.is_some() && stamp.is_some() && self.tick != stamp {
            self.active_to = Some(now + Duration::from_millis(370));
        }
        self.tick = stamp;
        self.last = xy;
        self.left = buttons[0];
        let mut held = vec![];
        let mut pulses = vec![];
        for (i, name) in [
            "MouseLeft",
            "MouseRight",
            "MouseMiddle",
            "MouseBack",
            "MouseForward",
        ]
        .iter()
        .enumerate()
        {
            if !privacy && buttons[i] {
                held.push(*name);
                if !self.previous[i] {
                    self.pulse += 1;
                    let at_ms = SystemTime::now()
                        .duration_since(UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_millis() as u64;
                    pulses.push(json!({"code":name,"id":self.pulse,"atMs":at_ms}));
                }
            }
        }
        if let Some(code) = scroll {
            self.pulse += 1;
            let at_ms = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;
            pulses.push(json!({"code":code,"id":self.pulse,"atMs":at_ms}));
        }
        self.previous = buttons;
        self.seq += 1;
        let mut frame = snapshot(prefs["paused"] == true, follow);
        frame["seq"] = json!(self.seq);
        frame["privacy"] = json!(privacy);
        frame["typingActive"] = json!(self.active_to.is_some_and(|t| now < t));
        frame["anonymousActivity"] = json!(!follow);
        if follow && stamp.is_some() {
            // Consecutive presses can land in the same Windows clock tick.
            if changed {
                self.refresh_until = Some(now + Duration::from_millis(35));
            }
            let refresh = self.refresh_until.is_some_and(|t| now < t);
            self.keyboard.draw(&mut frame, prefs, changed, refresh);
        } else {
            self.keyboard.reset();
            self.refresh_until = None;
        }
        frame["cursor"] = json!({"x":xy.0,"y":xy.1});
        frame["buttons"] = json!(held);
        frame["pulses"] = json!(pulses);
        Some(frame)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn edges() {
        let r = json!([{"kind":"ellipse","x":1,"y":2,"width":100,"height":40},{"kind":"control","x":200,"y":200,"width":50,"height":10}]);
        assert!(hits(&r, 51., 22.));
        assert!(!hits(&r, 1., 2.));
        assert!(hits(&r, 240., 206.));
        assert!(!hits(&r, 500., 300.));
    }
    #[test]
    fn no_key_data() {
        let f = initial();
        assert_eq!(f["keys"], json!([]));
        assert_eq!(f["capLights"], json!([]));
        assert_eq!(f["typingActive"], false);
    }
}
