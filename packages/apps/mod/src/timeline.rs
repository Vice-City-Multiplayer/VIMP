use std::collections::VecDeque;

pub const MIN_DELAY_MS: f64 = 60.0;
pub const MAX_DELAY_MS: f64 = 250.0;
const WINDOW: usize = 64;
const SLEW_MS: f64 = 1.0;
const RESYNC_MS: f64 = 150.0;
const MAX_INTERVAL_MS: f64 = 1000.0;
const MARGIN_MS: f64 = 6.0;
const ALPHA: f64 = 1.0 / 16.0;

#[derive(Default)]
pub struct Timeline {
    transits: VecDeque<f64>,
    base: Option<f64>,
    last_key: Option<f64>,
    last_arrival: Option<f64>,
    interval: f64,
    excess_mean: f64,
    excess_dev: f64,
    stamped: bool,
}

fn ewma(old: f64, sample: f64) -> f64 {
    old + (sample - old) * ALPHA
}

impl Timeline {
    pub fn observe(&mut self, arrival: f64, ts: Option<f64>) -> f64 {
        let key = ts.unwrap_or(arrival);
        if ts.is_some() && self.last_key.is_some_and(|k| key <= k) {
            return key;
        }
        self.stamped = ts.is_some();
        let step = match (self.last_key, self.last_arrival) {
            (Some(k), Some(a)) if key > k => Some((key - k, arrival - a)),
            _ => None,
        };
        if let Some((dk, _)) = step.filter(|(dk, _)| *dk < MAX_INTERVAL_MS) {
            self.interval = if self.interval == 0.0 { dk } else { ewma(self.interval, dk) };
        }
        if ts.is_some() {
            self.track_transit(arrival - key);
        } else if let Some((_, da)) = step.filter(|(_, da)| *da < MAX_INTERVAL_MS) {
            let dev = (da - self.interval).abs();
            self.excess_mean = 0.0;
            self.excess_dev = ewma(self.excess_dev, dev);
        }
        if self.last_key.is_none_or(|k| key > k) {
            self.last_key = Some(key);
            self.last_arrival = Some(arrival);
        }
        key
    }

    fn track_transit(&mut self, transit: f64) {
        self.transits.push_back(transit);
        while self.transits.len() > WINDOW {
            self.transits.pop_front();
        }
        let floor = self.transits.iter().copied().fold(f64::INFINITY, f64::min);
        self.base = Some(match self.base {
            None => floor,
            Some(b) if (floor - b).abs() > RESYNC_MS => floor,
            Some(b) => b + (floor - b).clamp(-SLEW_MS, SLEW_MS),
        });
        let excess = (transit - self.base.unwrap_or(transit)).max(0.0);
        self.excess_mean = ewma(self.excess_mean, excess);
        self.excess_dev = ewma(self.excess_dev, (excess - self.excess_mean).abs());
    }

    pub fn stamped(&self) -> bool {
        self.stamped && self.base.is_some()
    }

    pub fn base(&self) -> f64 {
        if self.stamped {
            self.base.unwrap_or(0.0)
        } else {
            0.0
        }
    }

    pub fn jitter(&self) -> f64 {
        self.excess_mean + 2.0 * self.excess_dev
    }

    pub fn delay(&self) -> f64 {
        (self.interval + self.jitter() + MARGIN_MS).clamp(MIN_DELAY_MS, MAX_DELAY_MS)
    }

    pub fn play_time(&self, now: f64) -> f64 {
        now - self.base() - self.delay()
    }

    pub fn shot_time(&self, now: f64) -> Option<f64> {
        self.stamped().then(|| self.play_time(now))
    }
}

#[derive(Default)]
pub struct ClockSync {
    window: VecDeque<(f64, f64)>,
    rtt: Option<f64>,
}

const SYNC_WINDOW: usize = 8;
const MAX_SYNC_RTT_MS: f64 = 2000.0;

impl ClockSync {
    pub fn observe(&mut self, sent: f64, received: f64, server_ts: Option<f64>) -> f64 {
        let rtt = (received - sent).max(0.0);
        self.rtt = Some(self.rtt.map_or(rtt, |r| r + (rtt - r) * 0.25));
        if let Some(ts) = server_ts.filter(|_| rtt <= MAX_SYNC_RTT_MS) {
            self.window.push_back((rtt, ts + rtt / 2.0 - received));
            while self.window.len() > SYNC_WINDOW {
                self.window.pop_front();
            }
        }
        rtt
    }

    pub fn rtt(&self) -> Option<f64> {
        self.rtt
    }

    pub fn offset(&self) -> Option<f64> {
        self.window.iter().copied().min_by(|a, b| a.0.total_cmp(&b.0)).map(|(_, offset)| offset)
    }

    pub fn server_now(&self, local: f64) -> Option<f64> {
        self.offset().map(|o| local + o)
    }

    pub fn bound_shot(&self, local: f64, shot: f64) -> f64 {
        match self.server_now(local) {
            Some(now) => shot.clamp(now - 1000.0, now),
            None => shot,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn feed(t: &mut Timeline, n: usize, step: f64, latency: impl Fn(usize) -> f64) {
        for i in 0..n {
            let ts = 1000.0 + step * i as f64;
            t.observe(ts + 500.0 + latency(i), Some(ts));
        }
    }

    #[test]
    fn steady_stream_uses_the_minimum_delay() {
        let mut t = Timeline::default();
        feed(&mut t, 60, 33.0, |_| 20.0);
        assert!(t.delay() >= MIN_DELAY_MS && t.delay() < 70.0);
        assert!((t.base() - 520.0).abs() < 1.0);
    }

    #[test]
    fn slower_snapshots_need_a_longer_delay() {
        let mut t = Timeline::default();
        feed(&mut t, 60, 66.0, |_| 20.0);
        assert!(t.delay() > 66.0 && t.delay() < 90.0, "{}", t.delay());
    }

    #[test]
    fn jitter_grows_the_delay_and_it_is_clamped() {
        let mut calm = Timeline::default();
        let mut shaky = Timeline::default();
        feed(&mut calm, 120, 50.0, |_| 20.0);
        feed(&mut shaky, 120, 50.0, |i| 20.0 + if i % 3 == 0 { 70.0 } else { 0.0 });
        assert!(shaky.delay() > calm.delay() + 30.0);
        let mut awful = Timeline::default();
        feed(&mut awful, 120, 200.0, |i| if i % 2 == 0 { 400.0 } else { 0.0 });
        assert_eq!(awful.delay(), MAX_DELAY_MS);
    }

    #[test]
    fn a_late_burst_does_not_move_the_base() {
        let mut t = Timeline::default();
        feed(&mut t, 30, 33.0, |_| 20.0);
        let before = t.base();
        t.observe(1000.0 + 33.0 * 30.0 + 500.0 + 300.0, Some(1000.0 + 33.0 * 30.0));
        assert_eq!(t.base(), before);
    }

    #[test]
    fn the_base_slews_instead_of_jumping() {
        let mut t = Timeline::default();
        feed(&mut t, 70, 33.0, |_| 50.0);
        let before = t.base();
        for i in 0..5 {
            let ts = 10_000.0 + 33.0 * i as f64;
            t.observe(ts + 500.0 + 10.0, Some(ts));
        }
        assert!(before - t.base() <= 5.0 * SLEW_MS + 1e-9);
        assert!(t.base() < before);
    }

    #[test]
    fn a_huge_clock_change_resyncs_at_once() {
        let mut t = Timeline::default();
        feed(&mut t, 70, 33.0, |_| 20.0);
        for i in 0..70 {
            let ts = 50_000.0 + 33.0 * i as f64;
            t.observe(ts + 5000.0, Some(ts));
        }
        assert!((t.base() - 5000.0).abs() < 1.0);
    }

    #[test]
    fn without_timestamps_the_arrival_pattern_drives_it() {
        let mut t = Timeline::default();
        let mut now = 0.0;
        for i in 0..80 {
            now += if i % 2 == 0 { 20.0 } else { 80.0 };
            assert_eq!(t.observe(now, None), now);
        }
        assert!(!t.stamped());
        assert_eq!(t.base(), 0.0);
        assert!(t.delay() > 60.0 + 20.0);
        assert_eq!(t.shot_time(now), None);
    }

    #[test]
    fn reordered_or_repeated_keys_do_not_corrupt_the_interval() {
        let mut t = Timeline::default();
        feed(&mut t, 40, 33.0, |_| 20.0);
        let d = t.delay();
        t.observe(9999.0, Some(1000.0));
        t.observe(9999.0, Some(1000.0 + 33.0 * 39.0));
        assert!((t.delay() - d).abs() < 20.0);
    }

    #[test]
    fn play_time_trails_the_newest_key_by_the_delay() {
        let mut t = Timeline::default();
        feed(&mut t, 60, 33.0, |_| 20.0);
        let newest = 1000.0 + 33.0 * 59.0;
        let arrival = newest + 520.0;
        assert!((t.play_time(arrival) - (newest - t.delay())).abs() < 1.0);
        assert!(t.shot_time(arrival).is_some());
    }

    #[test]
    fn clock_sync_prefers_the_fastest_round_trip() {
        let mut c = ClockSync::default();
        assert_eq!(c.server_now(10.0), None);
        c.observe(0.0, 200.0, Some(5100.0));
        c.observe(1000.0, 1040.0, Some(6020.0));
        c.observe(2000.0, 2300.0, Some(7000.0));
        assert!((c.offset().unwrap() - 5000.0).abs() < 1e-9);
        assert!((c.server_now(3000.0).unwrap() - 8000.0).abs() < 1e-9);
        assert!(c.rtt().unwrap() > 40.0);
    }

    #[test]
    fn clock_sync_ignores_pongs_without_a_server_time_or_with_absurd_rtts() {
        let mut c = ClockSync::default();
        c.observe(0.0, 50.0, None);
        c.observe(0.0, 5000.0, Some(1.0));
        assert_eq!(c.offset(), None);
        assert!(c.rtt().is_some());
    }

    #[test]
    fn shots_are_kept_within_a_second_of_the_server_clock() {
        let mut c = ClockSync::default();
        c.observe(0.0, 20.0, Some(1010.0));
        let now = c.server_now(100.0).unwrap();
        assert_eq!(c.bound_shot(100.0, now + 500.0), now);
        assert_eq!(c.bound_shot(100.0, now - 5000.0), now - 1000.0);
        assert_eq!(c.bound_shot(100.0, now - 100.0), now - 100.0);
        assert_eq!(ClockSync::default().bound_shot(0.0, 42.0), 42.0);
    }
}
