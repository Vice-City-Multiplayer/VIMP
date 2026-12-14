use crate::interp::{lerp, lerp_deg};
use crate::predict::{self, Smoother};
use crate::proto::EntState;
use crate::timeline::Timeline;
use std::collections::VecDeque;

const KEEP: usize = 24;
const MIN_GAP_MS: f64 = 50.0;
const HEARTBEAT_MS: f64 = 1000.0;
const MOVED_M: f32 = 0.05;
const TURNED_DEG: f32 = 0.5;
const BUDGET_PER_SEC: f64 = 100.0;
const BUDGET_BURST: f64 = 10.0;
const VELOCITY_SPAN_MS: f64 = 40.0;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Mode {
    Ghost,
    Owned,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Edge {
    None,
    Take,
    Release,
}

pub fn on_control(mode: Mode, own: bool) -> (Mode, Edge) {
    match (mode, own) {
        (Mode::Ghost, true) => (Mode::Owned, Edge::Take),
        (Mode::Owned, false) => (Mode::Ghost, Edge::Release),
        (mode, _) => (mode, Edge::None),
    }
}

pub struct Shown {
    pub st: EntState,
    #[allow(dead_code)]
    pub extrapolated: bool,
}

#[derive(Default)]
pub struct EntBuf {
    items: VecDeque<(f64, EntState)>,
    line: Timeline,
}

fn mix(a: &EntState, b: &EntState, f: f32) -> EntState {
    let p = [lerp(a.p[0], b.p[0], f), lerp(a.p[1], b.p[1], f), lerp(a.p[2], b.p[2], f)];
    let r = [lerp_deg(a.r[0], b.r[0], f), lerp_deg(a.r[1], b.r[1], f), lerp_deg(a.r[2], b.r[2], f)];
    EntState { p, r, v: b.v, w: b.w }
}

impl EntBuf {
    pub fn push(&mut self, now: f64, ts: Option<f64>, st: EntState) {
        let key = self.line.observe(now, ts);
        let at = self.items.partition_point(|(k, _)| *k < key);
        if self.items.get(at).is_some_and(|(k, _)| *k == key) {
            self.items[at].1 = st;
            return;
        }
        if at == 0 && self.items.len() >= KEEP {
            return;
        }
        self.items.insert(at, (key, st));
        while self.items.len() > KEEP {
            self.items.pop_front();
        }
    }

    pub fn clear(&mut self) {
        self.items.clear();
        self.line = Timeline::default();
    }

    #[cfg(test)]
    pub fn is_empty(&self) -> bool {
        self.items.is_empty()
    }

    pub fn newest(&self) -> Option<&EntState> {
        self.items.back().map(|x| &x.1)
    }

    pub fn sample(&self, now: f64) -> Option<Shown> {
        let t = self.line.play_time(now);
        let n = self.items.len();
        let first = self.items.front()?;
        let last = &self.items[n - 1];
        if n == 1 || t <= first.0 {
            return Some(Shown { st: first.1.clone(), extrapolated: false });
        }
        if t > last.0 {
            return Some(self.extrapolate(t));
        }
        let i = self.items.partition_point(|(k, _)| *k <= t).clamp(1, n - 1) - 1;
        let (a, b) = (&self.items[i], &self.items[i + 1]);
        if predict::speed_of(sub(b.1.p, a.1.p)) > predict::snap_limit((b.0 - a.0) as f32) {
            return Some(Shown { st: b.1.clone(), extrapolated: false });
        }
        let f = (((t - a.0) / (b.0 - a.0).max(1.0)) as f32).clamp(0.0, 1.0);
        Some(Shown { st: mix(&a.1, &b.1, f), extrapolated: false })
    }

    fn extrapolate(&self, t: f64) -> Shown {
        let n = self.items.len();
        let newest = &self.items[n - 1];
        let base = (0..n - 1).rev().find(|k| newest.0 - self.items[*k].0 >= VELOCITY_SPAN_MS).unwrap_or(n - 2);
        let secs = ((newest.0 - self.items[base].0) / 1000.0) as f32;
        let (a, b) = (&self.items[base].1, &newest.1);
        let hop = predict::speed_of(sub(b.p, a.p));
        let (vel, rates) = if hop > predict::snap_limit((newest.0 - self.items[base].0) as f32) {
            ([0.0; 3], [0.0; 3])
        } else {
            let v = b.v.unwrap_or_else(|| predict::velocity(a.p, b.p, secs));
            (v, [0.0, 0.0, predict::angular_rate(a.r[2], b.r[2], secs)])
        };
        let dt = (t - newest.0) as f32;
        let w = b.w.unwrap_or(rates);
        let r = [b.r[0], b.r[1], predict::wrap_deg(predict::extrapolate_angle(b.r[2], w[2], dt))];
        Shown { st: EntState { p: predict::extrapolate_pos(b.p, vel, dt), r, v: Some(vel), w: Some(w) }, extrapolated: true }
    }
}

fn sub(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

pub fn smooth(sm: &mut Smoother, shown: &mut Shown, now: f64) {
    let vel = shown.st.v.unwrap_or([0.0; 3]);
    let rate = shown.st.w.map_or(0.0, |w| w[2]);
    let (p, yaw) = sm.step(shown.st.p, shown.st.r[2], vel, rate, now);
    shown.st.p = p;
    shown.st.r[2] = yaw;
}

#[derive(Default)]
pub struct Tracker {
    last: Option<(f64, [f32; 3], [f32; 3])>,
}

impl Tracker {
    pub fn read(&mut self, now: f64, p: [f32; 3], r: [f32; 3]) -> EntState {
        let moved = match self.last {
            Some((t, lp, lr)) if now - t >= 16.0 && now - t <= 500.0 => {
                let secs = ((now - t) / 1000.0) as f32;
                let w = [predict::angular_rate(lr[0], r[0], secs), predict::angular_rate(lr[1], r[1], secs), predict::angular_rate(lr[2], r[2], secs)];
                Some((predict::velocity(lp, p, secs), w))
            }
            Some((t, _, _)) if now - t < 16.0 => return EntState { p, r, v: None, w: None },
            _ => None,
        };
        self.last = Some((now, p, r));
        match moved {
            Some((v, w)) => EntState { p, r, v: Some(v), w: Some(w) },
            None => EntState { p, r, v: None, w: None },
        }
    }

    pub fn clear(&mut self) {
        self.last = None;
    }
}

#[derive(Default)]
pub struct StateGate {
    sent: Option<(f64, [f32; 3], [f32; 3])>,
}

impl StateGate {
    pub fn due(&self, now: f64, p: [f32; 3], r: [f32; 3]) -> bool {
        let Some((t, sp, sr)) = self.sent else { return true };
        let dt = now - t;
        if dt < MIN_GAP_MS {
            return false;
        }
        let turned = (0..3).any(|i| predict::short_arc(sr[i], r[i]).abs() > TURNED_DEG);
        dt >= HEARTBEAT_MS || turned || predict::speed_of(sub(p, sp)) > MOVED_M
    }

    pub fn mark(&mut self, now: f64, p: [f32; 3], r: [f32; 3]) {
        self.sent = Some((now, p, r));
    }

    pub fn age(&self, now: f64) -> f64 {
        self.sent.map_or(f64::MAX, |(t, _, _)| now - t)
    }

    pub fn clear(&mut self) {
        self.sent = None;
    }
}

pub struct Budget {
    tokens: f64,
    at: f64,
}

impl Default for Budget {
    fn default() -> Self {
        Budget { tokens: BUDGET_BURST, at: 0.0 }
    }
}

impl Budget {
    pub fn refill(&mut self, now: f64) {
        let dt = (now - self.at).clamp(0.0, 1000.0);
        self.at = now;
        self.tokens = (self.tokens + dt / 1000.0 * BUDGET_PER_SEC).min(BUDGET_BURST);
    }

    pub fn take(&mut self) -> bool {
        if self.tokens < 1.0 {
            return false;
        }
        self.tokens -= 1.0;
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(x: f32, yaw: f32) -> EntState {
        EntState { p: [x, 0.0, 0.0], r: [0.0, 0.0, yaw], v: None, w: None }
    }

    fn fed(n: usize) -> (EntBuf, f64) {
        let mut b = EntBuf::default();
        let mut now = 0.0;
        for i in 0..n {
            now = 700.0 + 50.0 * i as f64;
            b.push(now, Some(50.0 * i as f64), at(i as f32 * 5.0, i as f32 * 2.0));
        }
        (b, now)
    }

    #[test]
    fn handoff_edges() {
        assert_eq!(on_control(Mode::Ghost, true), (Mode::Owned, Edge::Take));
        assert_eq!(on_control(Mode::Owned, false), (Mode::Ghost, Edge::Release));
        assert_eq!(on_control(Mode::Owned, true), (Mode::Owned, Edge::None));
        assert_eq!(on_control(Mode::Ghost, false), (Mode::Ghost, Edge::None));
    }

    #[test]
    fn interpolates_and_extrapolates_vehicles() {
        let (b, now) = fed(20);
        let s = b.sample(now).unwrap();
        assert!(!s.extrapolated && s.st.p[0] > 80.0 && s.st.p[0] < 95.0);
        let late = b.sample(now + 160.0).unwrap();
        assert!(late.extrapolated);
        assert!(late.st.p[0] > s.st.p[0]);
        let held = b.sample(now + 5000.0).unwrap();
        assert!(held.st.p[0] <= 95.0 + 100.0 * 0.176);
        assert!(held.st.r[2] <= 38.0 + 40.0 * 0.176 + 0.1);
    }

    #[test]
    fn uses_the_server_velocity_when_given() {
        let mut b = EntBuf::default();
        for i in 0..10 {
            b.push(i as f64 * 50.0, Some(i as f64 * 50.0), EntState { v: Some([10.0, 0.0, 0.0]), ..at(0.0, 0.0) });
        }
        let s = b.sample(450.0 + 150.0 + b.line.base()).unwrap();
        assert!(s.extrapolated);
        assert!(s.st.p[0] > 0.5 && s.st.p[0] <= 1.76);
    }

    #[test]
    fn a_far_hop_is_a_teleport_not_a_slide() {
        let (mut b, now) = fed(10);
        b.push(now + 50.0, Some(500.0), at(5000.0, 0.0));
        let s = b.sample(500.0 - 25.0 + b.line.base() + b.line.delay()).unwrap();
        assert_eq!(s.st.p[0], 5000.0);
    }

    #[test]
    fn reset_drops_history_and_empty_is_safe() {
        let mut b = EntBuf::default();
        assert!(b.sample(1.0).is_none() && b.is_empty() && b.newest().is_none());
        b.push(0.0, Some(0.0), at(1.0, 0.0));
        assert_eq!(b.newest().unwrap().p[0], 1.0);
        b.clear();
        assert!(b.is_empty() && b.sample(99.0).is_none());
    }

    #[test]
    fn the_tracker_derives_velocity_and_turn_rate() {
        let mut t = Tracker::default();
        assert_eq!(t.read(0.0, [0.0; 3], [0.0; 3]).v, None);
        let s = t.read(100.0, [5.0, 0.0, 0.0], [0.0, 0.0, 10.0]);
        assert!((s.v.unwrap()[0] - 50.0).abs() < 0.01);
        assert!((s.w.unwrap()[2] - 100.0).abs() < 0.01);
        assert_eq!(t.read(105.0, [6.0, 0.0, 0.0], [0.0; 3]).v, None);
        assert_eq!(t.read(5000.0, [60.0, 0.0, 0.0], [0.0; 3]).v, None);
        t.clear();
        assert_eq!(t.read(5100.0, [61.0, 0.0, 0.0], [0.0; 3]).v, None);
    }

    #[test]
    fn the_gate_sends_changes_promptly_and_idle_entities_rarely() {
        let mut g = StateGate::default();
        let (p, r) = ([0.0; 3], [0.0; 3]);
        assert!(g.due(0.0, p, r));
        g.mark(0.0, p, r);
        assert!(!g.due(30.0, [5.0, 0.0, 0.0], r));
        assert!(g.due(60.0, [5.0, 0.0, 0.0], r));
        assert!(!g.due(60.0, p, r));
        assert!(!g.due(900.0, p, r));
        assert!(g.due(1000.0, p, r));
        assert!(g.due(100.0, p, [0.0, 0.0, 2.0]));
        assert_eq!(g.age(100.0), 100.0);
        g.clear();
        assert!(g.due(0.0, p, r));
    }

    #[test]
    fn the_budget_caps_sends_per_second() {
        let mut b = Budget::default();
        b.refill(0.0);
        let burst = (0..50).filter(|_| b.take()).count();
        assert_eq!(burst as f64, BUDGET_BURST);
        b.refill(100.0);
        assert_eq!((0..50).filter(|_| b.take()).count(), 10);
        b.refill(100.0 + 1e9);
        assert_eq!((0..50).filter(|_| b.take()).count() as f64, BUDGET_BURST);
    }

    #[test]
    fn smoothing_blends_a_correction_and_snaps_a_teleport() {
        let mut sm = Smoother::default();
        let mut a = Shown { st: at(0.0, 0.0), extrapolated: false };
        smooth(&mut sm, &mut a, 0.0);
        let mut b = Shown { st: at(1.0, 0.0), extrapolated: false };
        smooth(&mut sm, &mut b, 16.0);
        assert!(b.st.p[0] > 0.0 && b.st.p[0] < 1.0);
        let mut c = Shown { st: at(500.0, 0.0), extrapolated: false };
        smooth(&mut sm, &mut c, 32.0);
        assert_eq!(c.st.p[0], 500.0);
    }
}
