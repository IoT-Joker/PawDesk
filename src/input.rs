//! Render-only input snapshots. Anonymous mode uses the Windows idle stamp.
use crate::keycaps;
use serde_json::{json, Value};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use windows_sys::Win32::{
    Foundation::{HWND, POINT},
    Graphics::Gdi::ScreenToClient,
    System::SystemInformation::GetTickCount,
    UI::{
        Input::KeyboardAndMouse::{
            GetAsyncKeyState, GetLastInputInfo, LASTINPUTINFO, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON,
            VK_XBUTTON1, VK_XBUTTON2,
        },
        WindowsAndMessaging::GetCursorPos,
    },
};
fn last_input_tick() -> Option<u32> {
    let mut last = LASTINPUTINFO {
        cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
        dwTime: 0,
    };
    // SAFETY: initialized output struct. Only the session's input timestamp is requested.
    (unsafe { GetLastInputInfo(&mut last) } != 0).then_some(last.dwTime)
}
fn idle_time(last: Option<u32>, now: u32) -> Option<Duration> {
    // Both times are 32-bit uptime ticks. Reject ambiguous or future timestamps.
    let elapsed = now.wrapping_sub(last?);
    (elapsed <= i32::MAX as u32).then(|| Duration::from_millis(elapsed.into()))
}
pub fn idle_duration() -> Option<Duration> {
    let last = last_input_tick();
    // SAFETY: GetTickCount takes no arguments. Read after the input timestamp.
    idle_time(last, unsafe { GetTickCount() })
}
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
pub fn hits(regions: &Value, x: f64, y: f64, through: bool) -> bool {
    let Some(regions) = regions.as_array() else {
        return false;
    };
    regions.iter().any(|r| {
        // A table opened from the tray stays clickable even when the user
        // normally lets clicks pass through the pet. Never change that setting.
        let kind = r["kind"].as_str().unwrap_or_default();
        if through && !matches!(kind, "table" | "hand" | "felt" | "update" | "toy" | "board") {
            return false;
        }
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
        if kind == "felt" {
            // Sloping shoulders and rounded front edge of the four-seat table.
            let inset = (153. - 0.55 * dy * 349.).max(0.) / 740.;
            (0.0..=1.0).contains(&dy) && (inset..=1. - inset).contains(&dx)
        } else if kind == "table" {
            let inset = 16. / 408. * (1. - dy);
            (0.0..=1.0).contains(&dy) && (inset..=1. - inset).contains(&dx)
        } else if r["kind"] == "ellipse" {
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

    pub fn sample(&mut self, hwnd: HWND, dpi: f64, prefs: &Value) -> Option<Value> {
        let mut pos = POINT::default();
        // SAFETY: hwnd is the live pet window. Both functions write to this local POINT.
        if unsafe { GetCursorPos(&mut pos) == 0 || ScreenToClient(hwnd, &mut pos) == 0 } {
            return None;
        }
        let xy = (pos.x as f64 / dpi, pos.y as f64 / dpi);
        let paused = prefs["paused"] == true || prefs["workMode"] != "desk";
        let privacy = prefs["privacyMode"] == true;
        let follow = !paused && keycaps::enabled(prefs);
        let stamp = if paused { None } else { last_input_tick() };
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
    fn idle_time_handles_tick_wrap_and_rejects_unavailable_or_future_stamps() {
        assert_eq!(idle_time(None, 400_000), None);
        assert_eq!(idle_time(Some(400_001), 400_000), None);
        assert_eq!(idle_time(Some(400_000), 400_000), Some(Duration::ZERO));
        assert_eq!(
            idle_time(Some(u32::MAX - 99_999), 200_000),
            Some(Duration::from_secs(300))
        );
    }
    #[test]
    fn edges() {
        let r = json!([{"kind":"ellipse","x":1,"y":2,"width":100,"height":40},{"kind":"control","x":200,"y":200,"width":50,"height":10}]);
        assert!(hits(&r, 51., 22., false));
        assert!(!hits(&r, 1., 2., false));
        assert!(hits(&r, 240., 206., false));
        assert!(!hits(&r, 500., 300., false));
        assert!(!hits(&r, 51., 22., true));
    }
    #[test]
    fn transparent_edges_pass_clicks_while_cards_are_playable() {
        let r = json!([{"kind":"table","x":26,"y":314,"width":408,"height":150}]);
        for through in [false, true] {
            assert!(!hits(&r, 27., 315., through));
            assert!(hits(&r, 200., 429., through));
            assert!(!hits(&r, 200., 465., through));
        }
    }
    #[test]
    fn minefield_stays_clickable_in_pass_through_mode() {
        let r = json!([{"kind":"board","x":35,"y":170,"width":360,"height":248}]);
        for through in [true, false] {
            assert!(hits(&r, 38., 173., through));
            assert!(hits(&r, 394., 174., through));
            assert!(!hits(&r, 395.5, 202., through));
        }
    }
    #[test]
    fn active_toy_keeps_only_its_controls_clickable_in_pass_through_mode() {
        let regions = json!([
            {"kind":"toy","x":120,"y":240,"width":50,"height":50},
            {"kind":"ellipse","x":200,"y":140,"width":70,"height":70}
        ]);
        assert!(hits(&regions, 145., 265., true));
        assert!(!hits(&regions, 235., 175., true));
        assert!(!hits(&regions, 50., 260., false));
    }
    #[test]
    fn update_prompt_is_interactive_even_with_click_through() {
        let regions = json!([{"kind":"update","x":10,"y":20,"width":180,"height":76}]);
        assert!(hits(&regions, 90., 75., true));
        assert!(!hits(&regions, 90., 100., true));
    }
    #[test]
    fn guandan_fans_receive_clicks_but_the_top_corners_do_not() {
        let r = json!([
          {"kind":"felt","x":10,"y":269,"width":740,"height":349},
          {"kind":"hand","x":99,"y":232,"width":100,"height":117},
          {"kind":"hand","x":561,"y":232,"width":100,"height":117},
          {"kind":"hand","x":278,"y":182,"width":204,"height":95}
        ]);
        for through in [false, true] {
            for (x, y) in [
                (149., 280.),
                (611., 290.),
                (380., 230.),
                (76., 535.),
                (680., 535.),
                (380., 401.),
            ] {
                assert!(hits(&r, x, y, through));
            }
            assert!(!hits(&r, 20., 280., through));
            assert!(!hits(&r, 720., 320., through));
            assert!(!hits(&r, 250., 200., through));
        }
    }
    #[test]
    fn no_key_data() {
        let f = initial();
        assert_eq!(f["keys"], json!([]));
        assert_eq!(f["capLights"], json!([]));
        assert_eq!(f["typingActive"], false);
    }
}
