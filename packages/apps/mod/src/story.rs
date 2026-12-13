use std::collections::BTreeSet;
use std::time::{Duration, Instant};

const KEEP_EVERY: Duration = Duration::from_secs(1);
const SCAN_EVERY: Duration = Duration::from_secs(15);
const MAX_THREADS: usize = 1024;

#[derive(Default)]
pub struct Story {
    held: bool,
    kept_at: Option<Instant>,
    scanned_at: Option<Instant>,
    baseline: Option<BTreeSet<i32>>,
    seen: BTreeSet<i32>,
}

pub fn started_since(baseline: &BTreeSet<i32>, seen: &BTreeSet<i32>, now: &BTreeSet<i32>) -> Vec<i32> {
    now.iter().filter(|id| !baseline.contains(id) && !seen.contains(id)).copied().collect()
}

pub fn read_threads(mut next: impl FnMut() -> i32) -> BTreeSet<i32> {
    let mut ids = BTreeSet::new();
    for _ in 0..MAX_THREADS {
        let id = next();
        if id == 0 || !ids.insert(id) {
            break;
        }
    }
    ids
}

impl Story {
    pub fn hold(&mut self, now: Instant, set_flag: impl FnOnce(bool), threads: impl FnOnce() -> BTreeSet<i32>) -> Vec<i32> {
        if self.kept_at.is_none_or(|at| now - at >= KEEP_EVERY) {
            self.kept_at = Some(now);
            self.held = true;
            set_flag(true);
        }
        if self.scanned_at.is_some_and(|at| now - at < SCAN_EVERY) {
            return Vec::new();
        }
        self.scanned_at = Some(now);
        let current = threads();
        let Some(baseline) = &self.baseline else {
            self.baseline = Some(current);
            return Vec::new();
        };
        let started = started_since(baseline, &self.seen, &current);
        self.seen.extend(started.iter().copied());
        started
    }

    pub fn release(&mut self, set_flag: impl FnOnce(bool)) {
        if self.held {
            set_flag(false);
        }
        *self = Story::default();
    }

    pub fn baseline_len(&self) -> usize {
        self.baseline.as_ref().map_or(0, BTreeSet::len)
    }

    pub fn started(&self) -> &BTreeSet<i32> {
        &self.seen
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn set(ids: &[i32]) -> BTreeSet<i32> {
        ids.iter().copied().collect()
    }

    #[test]
    fn reads_threads_until_the_iterator_ends_or_repeats() {
        let mut ids = vec![7, 3, 9, 0, 5].into_iter();
        assert_eq!(read_threads(|| ids.next().unwrap_or(0)), set(&[3, 7, 9]));
        let mut loops = [4, 8, 4].into_iter().cycle();
        assert_eq!(read_threads(|| loops.next().unwrap()), set(&[4, 8]));
    }

    #[test]
    fn reports_each_new_thread_once() {
        let t0 = Instant::now();
        let mut story = Story::default();
        let mut flags = Vec::new();
        assert!(story.hold(t0, |f| flags.push(f), || set(&[1, 2])).is_empty());
        assert_eq!(story.hold(t0 + SCAN_EVERY, |f| flags.push(f), || set(&[1, 2, 5])), vec![5]);
        assert!(story.hold(t0 + SCAN_EVERY * 2, |f| flags.push(f), || set(&[2, 5])).is_empty());
        assert_eq!(story.baseline_len(), 2);
        story.release(|f| flags.push(f));
        assert_eq!(flags, vec![true, true, true, false]);
        assert_eq!(story.baseline_len(), 0);
    }

    #[test]
    fn release_without_hold_leaves_the_flag_alone() {
        let mut flags = Vec::new();
        Story::default().release(|f| flags.push(f));
        assert!(flags.is_empty());
    }
}
