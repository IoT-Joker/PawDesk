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
    pub golden: [bool; 5],
    hidden_golden: u32,
    left: u64,
    last: u64,
    enabled: bool,
    unsaved: u64,
    needs_save: bool,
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
        // Old saves have no rarity. Never roll for previously earned piles.
        let mut golden: [bool; 5] =
            serde_json::from_value(saved["golden"].clone()).unwrap_or_default();
        for (flag, seed) in golden.iter_mut().zip(seeds) {
            *flag &= seed != 0;
        }
        // Only the isolated demo starts with examples. Normal startup passes 0.
        if initial == 2 && saved.is_null() {
            if let Some(id) = seeds.iter().rposition(|seed| *seed != 0) {
                golden[id] = true;
            }
        }
        let hidden_golden = saved["hiddenGolden"]
            .as_u64()
            .unwrap_or_default()
            .min(count.saturating_sub(5) as u64) as u32;
        Self {
            count,
            seeds,
            golden,
            hidden_golden,
            left,
            last: now,
            enabled,
            unsaved: 0,
            needs_save: seeds != old || (count > 0 && saved.get("golden").is_none()),
        }
    }

    fn add_pile(&mut self, rare: bool) {
        if self.count == u32::MAX {
            return;
        }
        self.count += 1;
        if self.count <= 5 {
            let old = self.seeds;
            self.seeds = visible_seeds(old, self.count, 0);
            if let Some(id) = old.iter().zip(self.seeds).position(|(&a, b)| a != b) {
                self.golden[id] = rare;
            }
        } else if rare {
            // Let gold occupy a visible spot. The displaced normal pile remains
            // in the count, just like any other pile beyond the five slots.
            if let Some(id) = self.golden.iter().position(|v| !v) {
                let replaced = std::mem::take(&mut self.seeds[id]);
                self.seeds = visible_seeds(self.seeds, self.count, replaced);
                self.golden[id] = true;
            } else {
                self.hidden_golden += 1;
            }
        }
    }

    pub fn update(
        &mut self,
        path: &Path,
        now: u64,
        enabled: bool,
        action: Action,
    ) -> io::Result<bool> {
        self.update_with_roll(path, now, enabled, action, || fastrand::u8(0..100))
    }

    fn update_with_roll(
        &mut self,
        path: &Path,
        now: u64,
        enabled: bool,
        action: Action,
        mut roll: impl FnMut() -> u8,
    ) -> io::Result<bool> {
        let mut next = *self;
        next.enabled = enabled;
        next.last = now.max(self.last);
        // A click belongs to the pile the user saw, even on a deadline.
        let mut removed = 0;
        if let Action::Scoop(id) = action {
            let id = usize::from(id);
            if enabled && next.seeds.get(id).is_some_and(|seed| *seed != 0) {
                removed = std::mem::take(&mut next.seeds[id]);
                next.count -= 1;
                next.seeds = visible_seeds(next.seeds, next.count, removed);
                next.golden[id] = next.hidden_golden > 0;
                next.hidden_golden = next.hidden_golden.saturating_sub(1);
            }
        }
        if self.enabled {
            let mut elapsed = next.last - self.last;
            next.unsaved += elapsed;
            while elapsed >= next.left {
                elapsed -= next.left;
                next.add_pile(roll() == 0);
                next.left = interval();
            }
            next.left -= elapsed;
        }
        let changed = next.count != self.count || removed != 0;
        // Commit scoops, new piles, pausing and shutdown immediately. Keep
        // the idle loop disk-free between one-minute checkpoints.
        if changed
            || next.needs_save
            || next.unsaved >= 60_000
            || (next.unsaved > 0 && (action == Action::Flush || !enabled))
        {
            crate::settings::persist(
                path,
                &json!({
                    "count": next.count, "remainingMs": next.left, "seeds": next.seeds,
                    "golden": next.golden, "hiddenGolden": next.hidden_golden
                }),
            )?;
            next.unsaved = 0;
            next.needs_save = false;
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
    fn exactly_one_of_one_hundred_rolls_is_gold_and_only_on_birth() {
        let path = path("odds");
        let mut state = Litter::load(&path, 0, true, 0);
        let mut now = 0;
        let mut calls = 0;
        for n in 0..100u8 {
            now += state.left;
            state
                .update_with_roll(&path, now, true, Action::Tick, || {
                    calls += 1;
                    n
                })
                .unwrap();
            assert_eq!(calls, n + 1);
            assert_eq!(
                state.golden.iter().filter(|g| **g).count(),
                usize::from(n == 0)
            );
            state
                .update_with_roll(&path, now, true, first_scoop(&state), || {
                    panic!("rerolled on scoop")
                })
                .unwrap();
            assert_eq!(state.golden, [false; 5]);
        }
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn gold_survives_a_restart_and_removing_its_neighbor() {
        let path = path("rare");
        fs::write(
            &path,
            br#"{"count":1,"seeds":[51,0,0,0,0],"remainingMs":500}"#,
        )
        .unwrap();
        let mut piles = Litter::load(&path, 0, true, 2);
        assert_eq!(piles.golden, [false; 5]);
        piles
            .update_with_roll(&path, 500, true, Action::Tick, || 0)
            .unwrap();
        let spot = piles
            .golden
            .iter()
            .position(|g| *g)
            .expect("new pile should be gold");
        assert_ne!(spot, 0);
        let original = piles.seeds[spot];
        piles.update(&path, 501, true, Action::Scoop(0)).unwrap();
        let mut saved = Litter::load(&path, 8, false, 2);
        assert!(saved.golden[spot]);
        assert_eq!(saved.seeds[spot], original);
        saved
            .update_with_roll(&path, 10 * HOUR, true, Action::Tick, || {
                panic!("rolled while off")
            })
            .unwrap();
        assert_eq!(saved.count, 1);
        saved
            .update(&path, 10 * HOUR, true, Action::Scoop(spot as u8))
            .unwrap();
        let clean = Litter::load(&path, 0, true, 2);
        assert_eq!(clean.golden, [false; 5]);
        assert_eq!(clean.count, 0);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn gold_stays_visible_in_full_and_overflowing_layouts() {
        let path = path("stacked-gold");
        let mut state = Litter::load(&path, 0, true, 0);
        let mut now = 0;
        for n in 0..11 {
            now += state.left;
            state
                .update_with_roll(
                    &path,
                    now,
                    true,
                    Action::Tick,
                    || if n < 5 { 99 } else { 0 },
                )
                .unwrap();
            check_visuals(&state);
            assert_eq!(
                state.golden.iter().filter(|g| **g).count(),
                (n as usize + 1).saturating_sub(5).min(5)
            );
        }
        let mut state = Litter::load(&path, 0, true, 0);
        assert_eq!(state.hidden_golden, 1);
        for remaining in (0..6u32).rev() {
            let id = state.golden.iter().position(|g| *g).unwrap();
            state
                .update(&path, 0, true, Action::Scoop(id as u8))
                .unwrap();
            assert_eq!(
                state.golden.iter().filter(|g| **g).count() as u32 + state.hidden_golden,
                remaining
            );
        }
        assert_eq!(state.count, 5);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn only_a_fresh_demo_gets_one_sample_gold() {
        let path = path("demo");
        let empty = Litter::load(&path, 0, true, 0);
        assert_eq!((empty.count, empty.golden), (0, [false; 5]));
        let demo = Litter::load(&path, 0, true, 2);
        assert_eq!(demo.golden.iter().filter(|g| **g).count(), 1);
        fs::write(
            &path,
            br#"{"count":2,"remainingMs":1234,"seeds":[51,0,52,0,0]}"#,
        )
        .unwrap();
        let old = Litter::load(&path, 0, true, 2);
        assert_eq!(old.golden, [false; 5]);
        assert_eq!((old.seeds, old.left), ([51, 0, 52, 0, 0], 1234));
        fs::remove_file(path).unwrap();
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
