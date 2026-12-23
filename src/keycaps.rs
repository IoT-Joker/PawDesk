//! Instantaneous highlights on the pet's drawn keyboard. The only keyboard
//! payload for the renderer is a set of lit keycap positions for this frame.
//! No system hooks, character translation, text access, or input recording.
use serde_json::{json, Value};
use std::time::{Duration, Instant};
use windows::Win32::{
    System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_MULTITHREADED,
    },
    UI::Accessibility::{
        AutomationElementMode_None, CUIAutomation8, IUIAutomation2, IUIAutomationCacheRequest,
        UIA_IsPasswordPropertyId,
    },
};
use windows_sys::Win32::UI::{
    Input::KeyboardAndMouse::*,
    WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId},
};

/// Only the focused control's IsPassword flag is requested. COM and the
/// cache live on the pet's background thread, never on the WebView UI thread.
struct PasswordCheck {
    automation: IUIAutomation2,
    request: IUIAutomationCacheRequest,
    _apartment: Apartment,
}
struct Apartment;
impl Drop for Apartment {
    fn drop(&mut self) {
        // SAFETY: created only after a successful CoInitializeEx on this thread.
        unsafe { CoUninitialize() }
    }
}
impl PasswordCheck {
    fn new() -> windows::core::Result<Self> {
        // SAFETY: all interfaces are used and destroyed on this worker only.
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
            let apartment = Apartment;
            let automation: IUIAutomation2 =
                CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER)?;
            automation.SetConnectionTimeout(150)?;
            automation.SetTransactionTimeout(150)?;
            let request = automation.CreateCacheRequest()?;
            request.SetAutomationElementMode(AutomationElementMode_None)?;
            request.AddProperty(UIA_IsPasswordPropertyId)?;
            Ok(Self {
                automation,
                request,
                _apartment: apartment,
            })
        }
    }
    fn allows_display(&self) -> bool {
        // SAFETY: no live element is retained and no value or name is queried.
        unsafe {
            self.automation
                .GetFocusedElementBuildCache(&self.request)
                .and_then(|e| e.CachedIsPassword())
                .is_ok_and(|password| !password.as_bool())
        }
    }
}

const MAIN_CAPS: usize = 78;
const PAD_END: usize = MAIN_CAPS + 21;

/// Slot order shared with the keyboard in web/pet.js,
/// followed by the three additional ISO/JIS positions. Physical positions
/// are stable even on AZERTY/QWERTZ and while a Chinese IME is composing.
fn deck(layout: HKL) -> Vec<VIRTUAL_KEY> {
    let position = |scan| {
        // SAFETY: this maps a fixed keycap position, never a character.
        unsafe { MapVirtualKeyExW(scan, MAPVK_VSC_TO_VK_EX, layout) as VIRTUAL_KEY }
    };
    let mut caps = vec![VK_ESCAPE];
    caps.extend(VK_F1..=VK_F12);
    caps.extend([VK_DELETE, position(0x29)]);
    caps.extend((0x02..=0x0d).map(position));
    caps.extend([VK_BACK, VK_TAB]);
    caps.extend((0x10..=0x1b).map(position));
    caps.extend([position(0x2b), VK_CAPITAL]);
    caps.extend((0x1e..=0x28).map(position));
    caps.extend([VK_RETURN, VK_LSHIFT]);
    caps.extend((0x2c..=0x35).map(position));
    caps.extend([
        VK_RSHIFT,
        VK_LCONTROL,
        VK_LWIN,
        VK_LMENU,
        VK_SPACE,
        VK_RMENU,
        VK_RWIN,
        VK_RCONTROL,
        VK_LEFT,
        VK_DOWN,
        VK_UP,
        VK_RIGHT,
    ]);
    debug_assert_eq!(caps.len(), MAIN_CAPS);
    // Windows exposes the main and numeric Enter as one current button.
    // Avoid lighting both at once, always show the main Enter.
    caps.extend([
        VK_HOME,
        VK_END,
        VK_PRIOR,
        VK_NEXT,
        VK_NUMLOCK,
        VK_DIVIDE,
        VK_MULTIPLY,
        VK_SUBTRACT,
        VK_NUMPAD7,
        VK_NUMPAD8,
        VK_NUMPAD9,
        VK_ADD,
        VK_NUMPAD4,
        VK_NUMPAD5,
        VK_NUMPAD6,
        VK_NUMPAD1,
        VK_NUMPAD2,
        VK_NUMPAD3,
        0,
        VK_NUMPAD0,
        VK_DECIMAL,
    ]);
    debug_assert_eq!(caps.len(), PAD_END);
    caps.extend([position(0x56), position(0x7d), position(0x73)]);
    caps
}

fn layout_name(id: u16) -> &'static str {
    if id == 0x0809 {
        return "gb";
    }
    match id & 0x03ff {
        0x0c => "fr",
        0x07 => "de",
        0x11 => "ja",
        0x12 => "ko",
        0x19 => "ru",
        0x0a => "es",
        0x22 => "uk",
        _ => "us",
    }
}
pub fn enabled(prefs: &Value) -> bool {
    prefs["followKeycaps"] == true
        && prefs["workMode"] == "desk"
        && prefs["privacyMode"] == false
        && prefs["paused"] == false
}

#[derive(Default)]
pub struct Keyboard {
    guard: Option<PasswordCheck>,
    layout: usize,
    caps: Vec<VIRTUAL_KEY>,
    held: bool,
    // Only a short-lived protection decision, not which keys were down.
    checked: Option<(usize, Instant, bool)>,
}

impl Keyboard {
    pub fn reset(&mut self) {
        self.held = false;
        self.checked = None;
    }
    pub fn draw(&mut self, frame: &mut Value, prefs: &Value, changed: bool, refresh: bool) {
        // SAFETY: handles identify the current foreground layout. No thread
        // attachment, process access, window title or text is requested.
        let foreground = unsafe { GetForegroundWindow() };
        let thread = unsafe { GetWindowThreadProcessId(foreground, std::ptr::null_mut()) };
        if foreground.is_null() || thread == 0 {
            self.reset();
            frame["systemPrivacy"] = json!(true);
            return;
        }
        let layout = unsafe { GetKeyboardLayout(thread) };
        if layout.is_null() {
            self.reset();
            frame["systemPrivacy"] = json!(true);
            return;
        }
        if self.layout != layout as usize {
            self.layout = layout as usize;
            self.caps = deck(layout);
            self.reset();
        }
        let name = layout_name(self.layout as u16);
        frame["inputLayout"] = json!(name);
        // The cat looks up while the lock indicator is on. Only the toggle
        // bit is relevant, independent of the physical Caps Lock keycap.
        frame["capsLock"] = json!(unsafe { GetKeyState(VK_CAPITAL.into()) } & 1 != 0);
        if !refresh && !self.held {
            return;
        }
        let pad = prefs["showNumpad"] == true;
        let mut lights = Vec::new();
        for (slot, &vk) in self.caps.iter().enumerate() {
            if vk == 0
                || (!pad && (MAIN_CAPS..PAD_END).contains(&slot))
                || (slot == PAD_END && !matches!(name, "fr" | "de" | "gb" | "es"))
                || (slot > PAD_END && name != "ja")
            {
                continue;
            }
            // SAFETY: only the current down state of visible keys. Ignore the
            // historical low bit, there is no event hook or retained sequence.
            if unsafe { GetAsyncKeyState(vk.into()) < 0 } {
                lights.push(slot);
            }
        }
        if lights.is_empty() {
            self.reset();
            return;
        }
        self.held = true;
        // Recheck on every new input, focus change and during a long hold.
        let active = foreground as usize;
        if changed
            || self.checked.is_none_or(|(last, at, _)| {
                last != active || at.elapsed() >= Duration::from_millis(130)
            })
        {
            if self.guard.is_none() {
                self.guard = PasswordCheck::new().ok();
            }
            let allowed = self
                .guard
                .as_ref()
                .is_some_and(PasswordCheck::allows_display);
            self.checked = Some((active, Instant::now(), allowed));
        }
        if self.checked.is_some_and(|(_, _, ok)| ok)
            && unsafe { GetForegroundWindow() } == foreground
        {
            frame["capLights"] = json!(lights);
        } else {
            frame["systemPrivacy"] = json!(true);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn disabled_for_anonymous_private_paused_and_non_desk() {
        let mut s = crate::settings::defaults();
        assert!(!enabled(&s));
        s["followKeycaps"] = json!(true);
        assert!(enabled(&s));
        for (field, value) in [
            ("paused", json!(true)),
            ("privacyMode", json!(true)),
            ("workMode", json!("game")),
            ("workMode", json!("dj")),
        ] {
            let mut other = s.clone();
            other[field] = value;
            assert!(!enabled(&other));
        }
    }
    #[test]
    fn keycap_order_matches_windows_deck() {
        // SAFETY: zero requests the test thread's own layout.
        let layout = unsafe { GetKeyboardLayout(0) };
        let d = deck(layout);
        assert_eq!(d.len(), 102);
        assert_eq!(d[12], VK_F12);
        assert_eq!(d[27], VK_BACK);
        assert_eq!(d[54], VK_RETURN);
        assert_eq!(d[70], VK_SPACE);
        assert_eq!(d[75], VK_DOWN);
        assert_eq!(d[76], VK_UP);
        assert_eq!(d[93], VK_NUMPAD1);
        if matches!(layout as u16, 0x0409 | 0x0804) {
            assert_eq!(d[43], VK_A);
            assert_eq!(d[51], VK_L);
        }
    }
    #[test]
    fn supported_input_layouts() {
        assert_eq!(layout_name(0x0804), "us");
        assert_eq!(layout_name(0x0809), "gb");
        assert_eq!(layout_name(0x0407), "de");
        assert_eq!(layout_name(0x0411), "ja");
    }
}
