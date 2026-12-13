use crate::nat;
use std::time::{Duration, Instant};

const SECONDS_PER_DAY: f64 = 86_400.0;
const WEATHER_RETRY: Duration = Duration::from_millis(1000);

#[derive(Clone, Copy, Debug, PartialEq)]
struct Clock {
    base: f64,
    rate: f64,
    since: Instant,
}

impl Clock {
    fn at(&self, now: Instant) -> f64 {
        (self.base + now.saturating_duration_since(self.since).as_secs_f64() * self.rate).rem_euclid(SECONDS_PER_DAY)
    }
}

pub fn hms(seconds: f64) -> (i32, i32, i32) {
    let s = seconds.rem_euclid(SECONDS_PER_DAY) as i32;
    (s / 3600, s / 60 % 60, s % 60)
}

fn weather_due(target: u32, current: (u32, u32), last: Option<Instant>, now: Instant) -> bool {
    match last {
        None => true,
        Some(at) => (current.0 != target || current.1 != target) && now.saturating_duration_since(at) >= WEATHER_RETRY,
    }
}

#[derive(Default)]
pub struct World {
    clock: Option<Clock>,
    weather: Option<u32>,
    weather_set_at: Option<Instant>,
    holding_clock: bool,
}

impl World {
    pub fn set(&mut self, clock: Option<f64>, rate: f64, weather: Option<&str>, now: Instant) -> bool {
        let rate = if rate.is_finite() { rate } else { 0.0 };
        let next = clock.filter(|c| c.is_finite()).map(|base| Clock { base, rate, since: now });
        let weather = weather.map(nat::joaat);
        let changed = self.weather != weather || self.clock.map(|c| c.rate) != next.map(|c| c.rate);
        if self.weather != weather {
            self.weather_set_at = None;
        }
        self.clock = next;
        self.weather = weather;
        changed
    }

    pub fn time_at(&self, now: Instant) -> Option<(i32, i32, i32)> {
        self.clock.map(|c| hms(c.at(now)))
    }

    pub fn apply(&mut self, now: Instant) {
        match self.time_at(now) {
            Some((h, m, s)) => {
                nat::pause_clock(true);
                nat::set_clock_time(h, m, s);
                self.holding_clock = true;
            }
            None => self.release_clock(),
        }
        match self.weather {
            Some(hash) => {
                if weather_due(hash, nat::weather_now(), self.weather_set_at, now) {
                    nat::set_weather(hash);
                    self.weather_set_at = Some(now);
                }
            }
            None => self.release_weather(),
        }
    }

    pub fn release(&mut self) {
        self.release_clock();
        self.release_weather();
    }

    pub fn clear(&mut self) {
        self.release();
        *self = World::default();
    }

    fn release_clock(&mut self) {
        if self.holding_clock {
            nat::pause_clock(false);
            self.holding_clock = false;
        }
    }

    fn release_weather(&mut self) {
        if self.weather_set_at.take().is_some() {
            nat::release_weather();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_the_day() {
        assert_eq!(hms(0.0), (0, 0, 0));
        assert_eq!(hms(13.0 * 3600.0 + 45.0 * 60.0 + 9.7), (13, 45, 9));
        assert_eq!(hms(86_400.0 + 61.0), (0, 1, 1));
        assert_eq!(hms(-60.0), (23, 59, 0));
    }

    #[test]
    fn holds_a_fixed_time() {
        let now = Instant::now();
        let mut w = World::default();
        assert!(w.set(Some(12.0 * 3600.0), 0.0, None, now));
        assert_eq!(w.time_at(now + Duration::from_secs(600)), Some((12, 0, 0)));
    }

    #[test]
    fn runs_the_clock_and_wraps() {
        let now = Instant::now();
        let mut w = World::default();
        w.set(Some(23.0 * 3600.0 + 59.0 * 60.0), 30.0, None, now);
        assert_eq!(w.time_at(now + Duration::from_secs(1)), Some((23, 59, 30)));
        assert_eq!(w.time_at(now + Duration::from_secs(4)), Some((0, 1, 0)));
    }

    #[test]
    fn reports_only_real_changes() {
        let now = Instant::now();
        let mut w = World::default();
        assert!(w.set(Some(0.0), 30.0, Some("RAIN"), now));
        assert!(!w.set(Some(100.0), 30.0, Some("rain"), now));
        assert!(w.set(Some(100.0), 30.0, Some("CLEAR"), now));
        assert!(w.set(None, 0.0, Some("CLEAR"), now));
        assert_eq!(w.time_at(now), None);
    }

    #[test]
    fn retries_weather_only_when_it_drifted() {
        let now = Instant::now();
        let rain = nat::joaat("RAIN");
        let later = now + WEATHER_RETRY;
        assert!(weather_due(rain, (0, 0), None, now));
        assert!(!weather_due(rain, (rain, rain), Some(now), later));
        assert!(!weather_due(rain, (0, rain), Some(now), now));
        assert!(weather_due(rain, (0, rain), Some(now), later));
    }
}
