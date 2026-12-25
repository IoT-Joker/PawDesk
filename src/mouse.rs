//! Pet window dragging and non-consuming wheel impulses.
use std::sync::atomic::{AtomicBool, AtomicI8, Ordering};
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM},
    UI::{
        Input::KeyboardAndMouse::{
            GetAsyncKeyState, GetCapture, ReleaseCapture, VK_LBUTTON, VK_RBUTTON,
        },
        Input::*,
        Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::{
            GetAncestor, GetCursorPos, GetSystemMetrics, PostMessageW, GA_ROOT, HTCAPTION,
            RI_MOUSE_WHEEL, SM_SWAPBUTTON, WM_INPUT, WM_NCDESTROY, WM_NCLBUTTONDOWN,
        },
    },
};
static WHEEL: AtomicI8 = AtomicI8::new(0);
static ENABLED: AtomicBool = AtomicBool::new(false);

fn drag_point() -> Option<POINT> {
    // The WebView request can reach the UI thread after the button was released.
    // GetAsyncKeyState reports physical buttons, including on left-handed setups.
    let mut point = POINT::default();
    // SAFETY: GetCursorPos writes only to this local POINT.
    unsafe {
        let primary = if GetSystemMetrics(SM_SWAPBUTTON) != 0 {
            VK_RBUTTON
        } else {
            VK_LBUTTON
        };
        (GetAsyncKeyState(primary as i32) < 0 && GetCursorPos(&mut point) != 0).then_some(point)
    }
}

pub fn begin_drag(window: HWND) {
    // Tao 0.38 latches its dragging flag until WM_EXITSIZEMOVE. A cancelled
    // move may never enter that loop, so send each gesture independently.
    let Some(point) = drag_point() else {
        return;
    };
    // WM_NCLBUTTONDOWN takes two signed screen coordinates packed by value.
    let coords = (point.x as u16 as u32) | ((point.y as u16 as u32) << 16);
    // SAFETY: runs on the pet's UI thread. Release only our WebView's capture.
    unsafe {
        let capture = GetCapture();
        if !capture.is_null() && GetAncestor(capture, GA_ROOT) == window {
            ReleaseCapture();
        }
        PostMessageW(
            window,
            WM_NCLBUTTONDOWN,
            HTCAPTION as WPARAM,
            coords as LPARAM,
        );
    }
}

pub fn pause() {
    ENABLED.store(false, Ordering::Relaxed);
    WHEEL.store(0, Ordering::Relaxed);
}
pub fn take(active: bool) -> Option<&'static str> {
    ENABLED.store(active, Ordering::Relaxed);
    match (active, WHEEL.swap(0, Ordering::Relaxed)) {
        (true, 1) => Some("WheelUp"),
        (true, -1) => Some("WheelDown"),
        _ => None,
    }
}
pub fn install(window: HWND) {
    let mouse = RAWINPUTDEVICE {
        usUsagePage: 1,
        usUsage: 2,
        dwFlags: RIDEV_INPUTSINK,
        hwndTarget: window,
    };
    // SAFETY: called on the owner UI thread for the main window only.
    unsafe {
        if SetWindowSubclass(window, Some(wheel_message), 0x434c, 0) != 0
            && RegisterRawInputDevices(&mouse, 1, std::mem::size_of_val(&mouse) as u32) == 0
        {
            RemoveWindowSubclass(window, Some(wheel_message), 0x434c);
        }
    }
}
unsafe extern "system" fn wheel_message(
    window: HWND,
    message: u32,
    w: WPARAM,
    l: LPARAM,
    id: usize,
    _: usize,
) -> LRESULT {
    // SAFETY: read a fixed-size RAWINPUT on WM_INPUT, never interpret another device as a mouse.
    unsafe {
        if message == WM_INPUT && ENABLED.load(Ordering::Relaxed) {
            let mut data = RAWINPUT::default();
            let mut bytes = std::mem::size_of::<RAWINPUT>() as u32;
            let size = GetRawInputData(
                l as HRAWINPUT,
                RID_INPUT,
                (&mut data as *mut RAWINPUT).cast(),
                &mut bytes,
                std::mem::size_of::<RAWINPUTHEADER>() as u32,
            );
            if size != u32::MAX
                && size >= std::mem::size_of::<RAWINPUT>() as u32
                && data.header.dwType == RIM_TYPEMOUSE
            {
                let b = data.data.mouse.Anonymous.Anonymous;
                if b.usButtonFlags as u32 & RI_MOUSE_WHEEL != 0 {
                    WHEEL.store((b.usButtonData as i16).signum() as i8, Ordering::Relaxed);
                }
            }
        }
        if message == WM_NCDESTROY {
            RemoveWindowSubclass(window, Some(wheel_message), id);
        }
        DefSubclassProc(window, message, w, l)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn wheel_is_transient() {
        WHEEL.store(1, Ordering::Relaxed);
        assert_eq!(take(true), Some("WheelUp"));
        assert_eq!(take(true), None);
        WHEEL.store(-1, Ordering::Relaxed);
        assert_eq!(take(false), None);
        assert_eq!(take(true), None);
        pause()
    }
}
