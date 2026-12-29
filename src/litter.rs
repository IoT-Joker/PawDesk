use serde_json::{json, Value};
use std::{fs, io, path::Path};
use windows_sys::Win32::System::WindowsProgramming::QueryUnbiasedInterruptTime;

const MIN: u64 = 3 * 3_600_000;
const MAX: u64 = 5 * 3_600_000;

fn interval() -> u64 {
    fastrand::u64(MIN..=MAX)
}

// Windows' unbiased clock excludes sleep and hibernation. No wall-clock
// timestamp is persisted, so time outside this process never counts.
pub fn awake_ms() -> u64 {
    let mut units = 0;
    // SAFETY: the output points to a writable 64-bit integer.
    unsafe { QueryUnbiasedInterruptTime(&mut units) };
    units / 10_000
}

#[derive(Clone, Copy, PartialEq)]
pub enum Action {
    Tick,
    Scoop,
    Flush,
}

#[derive(Clone, Copy)]
pub struct Litter {
    pub count: u32,
    left: u64,
    last: u64,
    enabled: bool,
    unsaved: u64,
}

impl Litter {
    pub fn load(path: &Path, now: u64, enabled: bool, initial: u32) -> Self {
        let saved: Value = fs::read(path)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        let count = saved["count"]
            .as_u64()
            .and_then(|n| n.try_into().ok())
            .unwrap_or(initial);
        let left = saved["remainingMs"]
            .as_u64()
            .filter(|ms| (1..=MAX).contains(ms))
            .unwrap_or_else(interval);
        Self {
            count,
            left,
            last: now,
            enabled,
            unsaved: 0,
        }
    }

    pub fn update(
        &mut self,
        path: &Path,
        now: u64,
        enabled: bool,
        action: Action,
    ) -> io::Result<bool> {
        let mut next = *self;
        next.enabled = enabled;
        next.last = now.max(self.last);
        if self.enabled {
            let mut elapsed = next.last - self.last;
            next.unsaved += elapsed;
            while elapsed >= next.left {
                elapsed -= next.left;
                next.count = next.count.saturating_add(1);
                next.left = interval();
            }
            next.left -= elapsed;
        }
        if enabled && action == Action::Scoop && self.count > 0 {
            next.count -= 1;
        }
        // Commit scoops, new piles, pausing and shutdown immediately. Keep
        // the idle loop disk-free between one-minute checkpoints.
        let changed = next.count != self.count;
        if changed
            || action == Action::Scoop
            || next.unsaved >= 60_000
            || (next.unsaved > 0 && (action == Action::Flush || !enabled))
        {
            crate::settings::persist(path, &json!({"count":next.count,"remainingMs":next.left}))?;
            next.unsaved = 0;
        }
        *self = next;
        Ok(changed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOUR: u64 = 3_600_000;
    fn path(label: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!(
            "pawdesk-litter-{label}-{}.json",
            std::process::id()
        ))
    }

    #[test]
    fn only_awake_runtime_is_used_and_each_pile_gets_a_new_deadline() {
        let path = path("interval");
        let mut state = Litter::load(&path, 0, true, 0);
        assert_eq!(state.count, 0);
        let mut now = 0;
        let mut different = false;
        let first = state.left;
        for i in 1..=12 {
            let wait = state.left;
            assert!((3 * HOUR..=5 * HOUR).contains(&wait));
            different |= wait != first;
            now += wait;
            assert!(!state.update(&path, now - 1, true, Action::Tick).unwrap());
            assert_eq!(state.count, i - 1);
            assert!(state.update(&path, now, true, Action::Tick).unwrap());
            assert_eq!(state.count, i);
        }
        assert!(different);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn restart_restores_unfinished_interval_and_one_click_removes_one_only() {
        let path = path("reopen");
        let mut state = Litter::load(&path, 0, true, 2);
        let first = state.left;
        state.update(&path, HOUR, true, Action::Scoop).unwrap();
        assert_eq!(state.count, 1);
        assert_eq!(state.left, first - HOUR);
        state
            .update(&path, HOUR + 125, true, Action::Flush)
            .unwrap();
        let mut state = Litter::load(&path, 90 * HOUR, true, 2);
        assert_eq!((state.count, state.left), (1, first - HOUR - 125));
        state.update(&path, 90 * HOUR, true, Action::Scoop).unwrap();
        let mut state = Litter::load(&path, 200, true, 2);
        assert_eq!((state.count, state.left), (0, first - HOUR - 125));
        assert!(!state.update(&path, 200, true, Action::Scoop).unwrap());
        assert!(state
            .update(&path, 200 + first - HOUR - 125, true, Action::Tick)
            .unwrap());
        assert_eq!(state.count, 1);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn disabled_time_is_not_billed_and_pause_survives_restart() {
        let path = path("pause");
        let mut state = Litter::load(&path, 0, true, 3);
        let wait = state.left;
        state.update(&path, HOUR, false, Action::Tick).unwrap();
        let mut state = Litter::load(&path, 2 * HOUR, false, 0);
        state
            .update(&path, 15 * HOUR, false, Action::Scoop)
            .unwrap();
        state.update(&path, 20 * HOUR, true, Action::Tick).unwrap();
        assert_eq!((state.left, state.count), (wait - HOUR, 3));
        assert!(state
            .update(&path, 20 * HOUR + wait - HOUR, true, Action::Tick)
            .unwrap());
        assert_eq!(state.count, 4);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn checkpoints_do_not_write_every_tick() {
        let path = path("checkpoint");
        let mut state = Litter::load(&path, 0, true, 0);
        let first = state.left;
        state.update(&path, 500, true, Action::Tick).unwrap();
        assert!(!path.exists());
        state.update(&path, 60_000, true, Action::Tick).unwrap();
        assert_eq!(Litter::load(&path, 0, true, 0).left, first - 60_000);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn save_failure_does_not_discard_a_pile() {
        let dir = path("failed");
        fs::create_dir(&dir).unwrap();
        let mut state = Litter::load(&dir, 0, true, 2);
        assert!(state.update(&dir, 12, true, Action::Scoop).is_err());
        assert_eq!(state.count, 2);
        fs::remove_dir(dir).unwrap();
    }
}
