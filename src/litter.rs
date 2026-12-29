use serde_json::{json, Value};
use std::{fs, io, path::Path};
use windows_sys::Win32::System::WindowsProgramming::QueryUnbiasedInterruptTime;

const MIN: u64 = 3 * 3_600_000;
const MAX: u64 = 5 * 3_600_000;

fn interval() -> u64 {
    fastrand::u64(MIN..=MAX)
}

// A seed identifies one visible pile. Its index anchors the pile and its
// residue selects one of the five shapes. Overflow stays in the count.
fn visible_seeds(saved: [u32; 5], count: u32, removed: u32) -> [u32; 5] {
    let mut seeds = [0; 5];
    let mut used = [false; 5];
    let mut needed = count.min(5);
    for (i, seed) in saved.into_iter().enumerate() {
        let shape = (seed % 5) as usize;
        if needed > 0 && seed != 0 && !used[shape] {
            seeds[i] = seed;
            used[shape] = true;
            needed -= 1;
        }
    }
    if needed > 0 {
        let mut slots = [0, 1, 2, 3, 4];
        fastrand::shuffle(&mut slots);
        for i in slots {
            if needed == 0 {
                break;
            }
            if seeds[i] != 0 {
                continue;
            }
            loop {
                let seed = fastrand::u32(1..=u32::MAX);
                let shape = (seed % 5) as usize;
                if seed != removed && !used[shape] {
                    seeds[i] = seed;
                    used[shape] = true;
                    needed -= 1;
                    break;
                }
            }
        }
    }
    seeds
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
    Scoop(u8),
    Flush,
}

#[derive(Clone, Copy)]
pub struct Litter {
    pub count: u32,
    pub seeds: [u32; 5],
    left: u64,
    last: u64,
    enabled: bool,
    unsaved: u64,
    save_seeds: bool,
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
        let old = serde_json::from_value(saved["seeds"].clone()).unwrap_or_default();
        let seeds = visible_seeds(old, count, 0);
        Self {
            count,
            seeds,
            left,
            last: now,
            enabled,
            unsaved: 0,
            save_seeds: seeds != old,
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
        let mut removed = 0;
        if let Action::Scoop(id) = action {
            if let Some(seed) = next.seeds.get_mut(usize::from(id)) {
                if enabled && *seed != 0 {
                    removed = std::mem::take(seed);
                    next.count -= 1;
                }
            }
        }
        let changed = next.count != self.count || removed != 0;
        if changed {
            next.seeds = visible_seeds(next.seeds, next.count, removed);
        }
        // Commit scoops, new piles, pausing and shutdown immediately. Keep
        // the idle loop disk-free between one-minute checkpoints.
        if changed
            || next.save_seeds
            || next.unsaved >= 60_000
            || (next.unsaved > 0 && (action == Action::Flush || !enabled))
        {
            crate::settings::persist(
                path,
                &json!({
                    "count": next.count, "remainingMs": next.left, "seeds": next.seeds
                }),
            )?;
            next.unsaved = 0;
            next.save_seeds = false;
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

    fn first_scoop(state: &Litter) -> Action {
        Action::Scoop(state.seeds.iter().position(|&s| s != 0).unwrap_or(0) as u8)
    }

    fn check_visuals(state: &Litter) {
        let mut used = [false; 5];
        for seed in state.seeds.into_iter().filter(|&s| s != 0) {
            let shape = (seed % 5) as usize;
            assert!(!used[shape], "duplicate shape");
            used[shape] = true;
        }
        assert_eq!(
            used.into_iter().filter(|&v| v).count(),
            state.count.min(5) as usize
        );
    }

    #[test]
    fn old_saves_gain_shapes_and_keep_them_across_pause_and_restart() {
        let path = path("legacy");
        fs::write(&path, br#"{"count":3,"remainingMs":5000}"#).unwrap();
        let mut piles = Litter::load(&path, 0, true, 2);
        check_visuals(&piles);
        let seeds = piles.seeds;
        piles.update(&path, 500, false, Action::Tick).unwrap();
        let mut saved = Litter::load(&path, 200, false, 0);
        assert_eq!((saved.count, saved.left, saved.seeds), (3, 4500, seeds));
        saved.update(&path, 5_000, true, Action::Tick).unwrap();
        saved.update(&path, 9_500, true, Action::Tick).unwrap();
        assert_eq!(saved.count, 4);
        check_visuals(&saved);
        for (index, seed) in seeds.into_iter().enumerate() {
            if seed != 0 {
                assert_eq!(saved.seeds[index], seed);
            }
        }
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn scooping_one_slot_leaves_the_other_positions_and_shapes_untouched() {
        let path = path("spot");
        fs::write(
            &path,
            br#"{"count":3,"remainingMs":5000,"seeds":[51,0,53,0,50]}"#,
        )
        .unwrap();
        let mut state = Litter::load(&path, 0, true, 0);
        assert!(state.update(&path, 200, true, Action::Scoop(2)).unwrap());
        assert_eq!(state.seeds, [51, 0, 0, 0, 50]);
        assert!(!state.update(&path, 300, true, Action::Scoop(2)).unwrap());
        assert_eq!(state.count, 2);
        assert_eq!(Litter::load(&path, 0, true, 2).seeds, state.seeds);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn a_hidden_pile_replaces_only_the_scooped_slot_when_full() {
        let path = path("overflow");
        let mut state = Litter::load(&path, 0, true, 6);
        let seeds = state.seeds;
        assert!(state.update(&path, 50, true, Action::Scoop(3)).unwrap());
        assert_eq!(state.count, 5);
        check_visuals(&state);
        assert_ne!(state.seeds[3], seeds[3]);
        for i in [0, 1, 2, 4] {
            assert_eq!(state.seeds[i], seeds[i]);
        }
        assert_eq!(Litter::load(&path, 80, true, 0).seeds, state.seeds);
        fs::remove_file(path).unwrap();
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
        state
            .update(&path, HOUR, true, first_scoop(&state))
            .unwrap();
        assert_eq!(state.count, 1);
        assert_eq!(state.left, first - HOUR);
        state
            .update(&path, HOUR + 125, true, Action::Flush)
            .unwrap();
        let mut state = Litter::load(&path, 90 * HOUR, true, 2);
        assert_eq!((state.count, state.left), (1, first - HOUR - 125));
        state
            .update(&path, 90 * HOUR, true, first_scoop(&state))
            .unwrap();
        let mut state = Litter::load(&path, 200, true, 2);
        assert_eq!((state.count, state.left), (0, first - HOUR - 125));
        assert!(!state.update(&path, 200, true, Action::Scoop(0)).unwrap());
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
            .update(&path, 15 * HOUR, false, first_scoop(&state))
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
        let before = state.seeds;
        assert!(state.update(&dir, 12, true, first_scoop(&state)).is_err());
        assert_eq!(state.count, 2);
        assert_eq!(state.seeds, before);
        fs::remove_dir(dir).unwrap();
    }
}
