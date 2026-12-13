use std::time::{Duration, Instant};

const SLOW: Duration = Duration::from_millis(25);
const COOLDOWN: Duration = Duration::from_secs(2);

pub struct Perf {
    started: Instant,
    last: Instant,
    marks: Vec<(&'static str, Duration)>,
    logged: Option<Instant>,
}

impl Perf {
    pub fn new(now: Instant) -> Self {
        Perf { started: now, last: now, marks: Vec::with_capacity(12), logged: None }
    }

    pub fn begin(&mut self, now: Instant) {
        self.started = now;
        self.last = now;
        self.marks.clear();
    }

    pub fn mark(&mut self, label: &'static str, now: Instant) {
        self.marks.push((label, now.saturating_duration_since(self.last)));
        self.last = now;
    }

    pub fn finish(&mut self, now: Instant) -> Option<String> {
        let total = now.saturating_duration_since(self.started);
        if total < SLOW || self.logged.is_some_and(|at| now.saturating_duration_since(at) < COOLDOWN) {
            return None;
        }
        self.logged = Some(now);
        let parts: Vec<String> = self.marks.iter().filter(|(_, took)| took.as_millis() > 0).map(|(label, took)| format!("{label} {}", took.as_millis())).collect();
        Some(format!("slow tick {} ms ({})", total.as_millis(), parts.join(", ")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(base: Instant, ms: u64) -> Instant {
        base + Duration::from_millis(ms)
    }

    #[test]
    fn stays_quiet_for_a_fast_tick() {
        let base = Instant::now();
        let mut perf = Perf::new(base);
        perf.begin(base);
        perf.mark("net", at(base, 3));
        assert_eq!(perf.finish(at(base, 10)), None);
    }

    #[test]
    fn names_where_a_slow_tick_went() {
        let base = Instant::now();
        let mut perf = Perf::new(base);
        perf.begin(base);
        perf.mark("files", at(base, 1));
        perf.mark("ghosts", at(base, 41));
        perf.mark("hud", at(base, 42));
        assert_eq!(perf.finish(at(base, 43)).as_deref(), Some("slow tick 43 ms (files 1, ghosts 40, hud 1)"));
    }

    #[test]
    fn reports_at_most_once_per_cooldown() {
        let base = Instant::now();
        let mut perf = Perf::new(base);
        perf.begin(base);
        assert!(perf.finish(at(base, 50)).is_some());
        perf.begin(at(base, 100));
        assert_eq!(perf.finish(at(base, 160)), None);
        perf.begin(at(base, 2200));
        assert!(perf.finish(at(base, 2260)).is_some());
    }
}
