//! Convert the first connected XInput pad into a GamepadMotion frame.
use serde_json::{json, Value};
use std::cell::Cell;
use std::time::{Duration, Instant};
use windows_sys::Win32::UI::Input::XboxController::*;

thread_local! {
    // The input worker polls the active slot only. Repeated empty-slot probes
    // can stall other input handling on some Windows drivers.
    static ACTIVE: Cell<Option<u32>> = const { Cell::new(None) };
    static RETRY_AT: Cell<Option<Instant>> = const { Cell::new(None) };
}

fn read_slot(slot: u32) -> Option<XINPUT_GAMEPAD> {
    let mut state = XINPUT_STATE::default();
    // SAFETY: slot comes from 0..XUSER_MAX_COUNT. This synchronous API writes
    // to a live, aligned XINPUT_STATE and does not retain the pointer.
    let status = unsafe { XInputGetState(slot, &mut state) };
    (status == 0).then_some(state.Gamepad)
}

pub fn poll() -> Value {
    if let Some(slot) = ACTIVE.get() {
        if let Some(pad) = read_slot(slot) {
            return frame(Some(pad));
        }
        ACTIVE.set(None);
    }
    let now = Instant::now();
    if RETRY_AT.get().is_none_or(|at| at <= now) {
        for slot in 0..XUSER_MAX_COUNT {
            if let Some(pad) = read_slot(slot) {
                ACTIVE.set(Some(slot));
                RETRY_AT.set(None);
                return frame(Some(pad));
            }
        }
        RETRY_AT.set(Some(now + Duration::from_millis(1500)));
    }
    frame(None)
}

fn stick(x: i16, y: i16, deadzone: u16) -> (f64, f64) {
    // The Canvas model uses positive Y downward. Cast before negating i16::MIN.
    let (x, y) = (f64::from(x), -f64::from(y));
    let radius = x.hypot(y);
    let dead = f64::from(deadzone);
    if radius <= dead {
        return (0.0, 0.0);
    }
    let scale = ((radius - dead) / (32767.0 - dead)).min(1.0) / radius;
    (x * scale, y * scale)
}

fn trigger(value: u8) -> f64 {
    let threshold = XINPUT_GAMEPAD_TRIGGER_THRESHOLD as u8;
    f64::from(value.saturating_sub(threshold)) / f64::from(u8::MAX - threshold)
}

pub(super) fn frame(pad: Option<XINPUT_GAMEPAD>) -> Value {
    let p = pad.unwrap_or_default();
    let pressed = |mask: u16| p.wButtons & mask != 0;
    let (lx, ly) = stick(p.sThumbLX, p.sThumbLY, XINPUT_GAMEPAD_LEFT_THUMB_DEADZONE);
    let (rx, ry) = stick(p.sThumbRX, p.sThumbRY, XINPUT_GAMEPAD_RIGHT_THUMB_DEADZONE);
    // Standard XInputGetState has no touch, Share or Guide fields.
    json!({
        "connected": pad.is_some(),
        "lx": lx, "ly": ly, "rx": rx, "ry": ry,
        "lt": trigger(p.bLeftTrigger), "rt": trigger(p.bRightTrigger),
        "a": pressed(XINPUT_GAMEPAD_A), "b": pressed(XINPUT_GAMEPAD_B),
        "x": pressed(XINPUT_GAMEPAD_X), "y": pressed(XINPUT_GAMEPAD_Y),
        "lb": pressed(XINPUT_GAMEPAD_LEFT_SHOULDER),
        "rb": pressed(XINPUT_GAMEPAD_RIGHT_SHOULDER),
        "ls": pressed(XINPUT_GAMEPAD_LEFT_THUMB),
        "rs": pressed(XINPUT_GAMEPAD_RIGHT_THUMB),
        "up": pressed(XINPUT_GAMEPAD_DPAD_UP), "down": pressed(XINPUT_GAMEPAD_DPAD_DOWN),
        "left": pressed(XINPUT_GAMEPAD_DPAD_LEFT), "right": pressed(XINPUT_GAMEPAD_DPAD_RIGHT),
        "view": pressed(XINPUT_GAMEPAD_BACK), "menu": pressed(XINPUT_GAMEPAD_START),
        "share": false, "guide": false, "touchActive": false, "touchX": 0, "touchY": 0
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn neutral_when_absent_or_within_deadzone() {
        let idle = frame(None);
        assert_eq!(idle["connected"], false);
        assert_eq!(idle["a"], false);
        assert_eq!(idle["lx"], 0.0);
        assert_eq!(
            stick(4000, -4000, XINPUT_GAMEPAD_LEFT_THUMB_DEADZONE),
            (0.0, 0.0)
        );
        assert_eq!(trigger(30), 0.0);
    }

    #[test]
    fn maps_buttons_and_normalizes_screen_coordinates() {
        let f = frame(Some(XINPUT_GAMEPAD {
            wButtons: XINPUT_GAMEPAD_A | XINPUT_GAMEPAD_BACK | XINPUT_GAMEPAD_DPAD_UP,
            sThumbLY: i16::MAX,
            sThumbRX: i16::MIN,
            sThumbRY: i16::MIN,
            bRightTrigger: u8::MAX,
            ..Default::default()
        }));
        assert_eq!(f["connected"], true);
        assert_eq!(f["a"], true);
        assert_eq!(f["view"], true);
        assert_eq!(f["menu"], false);
        assert_eq!(f["up"], true);
        assert_eq!(f["rt"], 1.0);
        assert_eq!(f["ly"], -1.0);
        let (x, y) = stick(i16::MIN, i16::MIN, XINPUT_GAMEPAD_RIGHT_THUMB_DEADZONE);
        assert!(x < 0.0 && y > 0.0 && (x.hypot(y) - 1.0).abs() < 1e-10);
    }
}
