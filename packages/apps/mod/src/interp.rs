use crate::predict::{self, Smoother};
use crate::proto::{PlayerState, VehState};
use crate::timeline::Timeline;
use std::collections::VecDeque;

const KEEP: usize = 32;
const VELOCITY_SPAN_MS: f64 = 40.0;

#[derive(Default)]
pub struct Buffer {
    items: VecDeque<(f64, PlayerState)>,
    line: Timeline,
    arrived: Option<f64>,
}

pub fn lerp(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}

pub fn lerp_deg(a: f32, b: f32, t: f32) -> f32 {
    a + predict::short_arc(a, b) * t
}

fn lerp3(a: [f32; 3], b: [f32; 3], t: f32) -> [f32; 3] {
    [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
}

fn dist(a: [f32; 3], b: [f32; 3]) -> f32 {
    predict::speed_of([a[0] - b[0], a[1] - b[1], a[2] - b[2]])
}

pub struct Sample {
    pub st: PlayerState,
    pub vel: [f32; 3],
    pub yaw_rate: f32,
    #[allow(dead_code)]
    pub extrapolated: bool,
}

fn body(st: &PlayerState) -> ([f32; 3], f32) {
    match &st.veh {
        Some(v) => (v.p, v.r[2]),
        None => (st.p, st.h),
    }
}

impl Sample {
    fn still(st: PlayerState) -> Sample {
        Sample { st, vel: [0.0; 3], yaw_rate: 0.0, extrapolated: false }
    }
}

impl Buffer {
    pub fn push(&mut self, now_ms: f64, ts: Option<f64>, st: PlayerState) {
        let key = self.line.observe(now_ms, ts);
        self.arrived = Some(now_ms);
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

    pub fn last_time(&self) -> Option<f64> {
        self.arrived
    }

    pub fn shot_time(&self, now_ms: f64) -> Option<f64> {
        self.line.shot_time(now_ms)
    }

    pub fn sample(&self, now_ms: f64) -> Option<Sample> {
        let t = self.line.play_time(now_ms);
        let n = self.items.len();
        let first = self.items.front()?;
        if n == 1 || t <= first.0 {
            return Some(Sample::still(first.1.clone()));
        }
        let last = &self.items[n - 1];
        if t > last.0 {
            return Some(self.extrapolate(t));
        }
        let i = self.items.partition_point(|(k, _)| *k <= t).clamp(1, n - 1) - 1;
        Some(self.blend(i, t))
    }

    fn rates(&self, a: &(f64, PlayerState), b: &(f64, PlayerState)) -> ([f32; 3], f32, bool) {
        let gap = (b.0 - a.0) as f32;
        let secs = gap / 1000.0;
        let ((pa, ya), (pb, yb)) = (body(&a.1), body(&b.1));
        let same = a.1.veh.as_ref().map(|v| &v.m) == b.1.veh.as_ref().map(|v| &v.m);
        if !same || dist(pa, pb) > predict::snap_limit(gap) {
            return ([0.0; 3], 0.0, true);
        }
        (predict::velocity(pa, pb, secs), predict::angular_rate(ya, yb, secs), false)
    }

    fn blend(&self, i: usize, t: f64) -> Sample {
        let (a, b) = (&self.items[i], &self.items[i + 1]);
        let (vel, yaw_rate, teleport) = self.rates(a, b);
        if dist(a.1.p, b.1.p) > predict::snap_limit((b.0 - a.0) as f32) || teleport && a.1.veh.is_none() {
            return Sample::still(b.1.clone());
        }
        let f = (((t - a.0) / (b.0 - a.0).max(1.0)) as f32).clamp(0.0, 1.0);
        let (sa, sb) = (&a.1, &b.1);
        let veh = match (&sa.veh, &sb.veh) {
            (Some(va), Some(vb)) if !teleport => Some(VehState {
                p: lerp3(va.p, vb.p, f),
                r: [lerp_deg(va.r[0], vb.r[0], f), lerp_deg(va.r[1], vb.r[1], f), lerp_deg(va.r[2], vb.r[2], f)],
                ..vb.clone()
            }),
            _ => sb.veh.clone(),
        };
        let st = PlayerState {
            p: lerp3(sa.p, sb.p, f),
            h: lerp_deg(sa.h, sb.h, f),
            veh,
            sp: sb.sp.map(|s| lerp(sa.sp.unwrap_or(s), s, f)),
            ..sb.clone()
        };
        Sample { st, vel, yaw_rate, extrapolated: false }
    }

    fn reference(&self) -> usize {
        let n = self.items.len();
        let newest = self.items[n - 1].0;
        (0..n - 1).rev().find(|k| newest - self.items[*k].0 >= VELOCITY_SPAN_MS).unwrap_or(n - 2)
    }

    fn extrapolate(&self, t: f64) -> Sample {
        let n = self.items.len();
        let (newest, base) = (&self.items[n - 1], &self.items[self.reference()]);
        let (vel, yaw_rate, _) = self.rates(base, newest);
        let dt = (t - newest.0) as f32;
        let mut st = newest.1.clone();
        st.p = predict::extrapolate_pos(st.p, vel, dt);
        st.h = predict::wrap_deg(predict::extrapolate_angle(st.h, yaw_rate, dt));
        if let Some(v) = st.veh.as_mut() {
            v.p = predict::extrapolate_pos(v.p, vel, dt);
            v.r[2] = predict::wrap_deg(predict::extrapolate_angle(v.r[2], yaw_rate, dt));
        }
        let fade = predict::rate_factor(dt);
        Sample { st, vel: [vel[0] * fade, vel[1] * fade, vel[2] * fade], yaw_rate: yaw_rate * fade, extrapolated: true }
    }
}

#[derive(Default)]
pub struct Smooth {
    inner: Smoother,
    veh: bool,
}

impl Smooth {
    pub fn apply(&mut self, s: &mut Sample, now_ms: f64) {
        let on_veh = s.st.veh.is_some();
        if on_veh != self.veh {
            self.inner.reset();
            self.veh = on_veh;
        }
        let (target, yaw) = body(&s.st);
        let (p, y) = self.inner.step(target, yaw, s.vel, s.yaw_rate, now_ms);
        let shift = [p[0] - target[0], p[1] - target[1], p[2] - target[2]];
        s.st.p = [s.st.p[0] + shift[0], s.st.p[1] + shift[1], s.st.p[2] + shift[2]];
        match s.st.veh.as_mut() {
            Some(v) => {
                v.p = p;
                v.r[2] = y;
            }
            None => s.st.h = y,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::proto::Action;

    fn st(x: f32, h: f32) -> PlayerState {
        PlayerState { p: [x, 0.0, 0.0], h, m: "1".into(), veh: None, a: None, sp: None, ..Default::default() }
    }

    fn car(x: f32, yaw: f32) -> PlayerState {
        let veh = VehState { m: "v".into(), p: [x, 0.0, 0.0], r: [0.0, 0.0, yaw], o: None, s: None, x: None };
        PlayerState { veh: Some(veh), ..st(x, 0.0) }
    }

    fn fed(step: f64, count: usize, make: impl Fn(usize) -> PlayerState) -> (Buffer, f64) {
        let mut b = Buffer::default();
        let mut now = 0.0;
        for i in 0..count {
            now = 700.0 + step * i as f64;
            b.push(now, Some(step * i as f64), make(i));
        }
        (b, now)
    }

    #[test]
    fn interpolation_follows_the_timeline() {
        let (b, now) = fed(50.0, 20, |i| st(i as f32 * 5.0, 0.0));
        let t = b.line.play_time(now);
        let s = b.sample(now).unwrap();
        assert!((s.st.p[0] - (t / 10.0) as f32).abs() < 0.05, "{} vs {}", s.st.p[0], t / 10.0);
        assert!((s.vel[0] - 100.0).abs() < 1.0);
        assert!(!s.extrapolated);
    }

    #[test]
    fn heading_goes_the_short_way() {
        let mut b = Buffer::default();
        b.push(0.0, Some(0.0), st(0.0, 350.0));
        b.push(0.0, Some(100.0), st(0.0, 10.0));
        let key = 50.0;
        let now = key + b.line.base() + b.line.delay();
        let s = b.sample(now).unwrap();
        assert!((s.st.h - 360.0).abs() < 1e-2 || s.st.h.abs() < 1e-2, "{}", s.st.h);
    }

    #[test]
    fn teleports_on_big_jumps() {
        let (mut b, now) = fed(33.0, 10, |i| st(i as f32, 0.0));
        b.push(now + 33.0, Some(33.0 * 10.0), st(1000.0, 0.0));
        let t = 33.0 * 9.5 + b.line.base();
        let s = b.sample(t + b.line.delay()).unwrap();
        assert_eq!(s.st.p[0], 1000.0);
        assert_eq!(s.vel, [0.0; 3]);
    }

    #[test]
    fn carries_vehicle_extras() {
        let mut b = Buffer::default();
        let x = crate::vehx::VehExtras { l: Some(3), sa: Some(0.5), ..Default::default() };
        let veh = |x0: f32, x: Option<crate::vehx::VehExtras>| Some(VehState { m: "v".into(), p: [x0, 0.0, 0.0], r: [0.0; 3], o: None, s: None, x });
        b.push(0.0, Some(0.0), PlayerState { veh: veh(0.0, None), ..st(0.0, 0.0) });
        b.push(0.0, Some(100.0), PlayerState { veh: veh(10.0, Some(x.clone())), ..st(10.0, 0.0) });
        assert_eq!(b.sample(50.0 + b.line.base() + b.line.delay()).unwrap().st.veh.unwrap().x, Some(x));
    }

    #[test]
    fn carries_movement_and_seat() {
        let mut b = Buffer::default();
        let veh = |x: f32| Some(VehState { m: "v".into(), p: [x, 0.0, 0.0], r: [0.0; 3], o: Some(3), s: Some(1), x: None });
        b.push(0.0, Some(0.0), PlayerState { veh: veh(0.0), a: Some(Action::Walk), sp: Some(1.0), ..st(0.0, 0.0) });
        b.push(0.0, Some(100.0), PlayerState { veh: veh(10.0), a: Some(Action::Run), sp: Some(3.0), ..st(10.0, 0.0) });
        let s = b.sample(50.0 + b.line.base() + b.line.delay()).unwrap();
        assert_eq!(s.st.a, Some(Action::Run));
        assert!((s.st.sp.unwrap() - 2.0).abs() < 1e-3);
        let v = s.st.veh.unwrap();
        assert_eq!((v.o, v.s), (Some(3), Some(1)));
        assert!((v.p[0] - 5.0).abs() < 1e-3);
    }

    #[test]
    fn a_late_packet_is_extrapolated_with_velocity_then_held() {
        let (b, now) = fed(50.0, 20, |i| st(i as f32 * 5.0, 0.0));
        let newest_x = 95.0;
        let s = b.sample(now + 120.0).unwrap();
        assert!(s.extrapolated);
        assert!(s.st.p[0] > newest_x - 20.0 && s.st.p[0] < newest_x + 100.0 * 0.175 + 0.01);
        let held = b.sample(now + 2000.0).unwrap();
        let held_more = b.sample(now + 4000.0).unwrap();
        assert!(held.extrapolated);
        assert_eq!(held.st.p, held_more.st.p);
        assert!(held.st.p[0] <= newest_x + 17.6);
        assert_eq!(held.vel, [0.0; 3]);
    }

    #[test]
    fn extrapolation_never_overshoots_after_a_stop() {
        let (mut b, now) = fed(50.0, 20, |i| st(i as f32 * 5.0, 0.0));
        for k in 0..6 {
            b.push(now + 50.0 * (k + 1) as f64, Some(50.0 * (20 + k) as f64), st(95.0, 0.0));
        }
        let far = b.sample(now + 5000.0).unwrap();
        assert!((far.st.p[0] - 95.0).abs() < 0.01);
    }

    #[test]
    fn vehicles_extrapolate_yaw_rate_and_position() {
        let (b, now) = fed(50.0, 20, |i| car(i as f32 * 2.0, i as f32 * 3.0));
        let s = b.sample(now + 150.0).unwrap();
        let v = s.st.veh.unwrap();
        assert!(s.extrapolated);
        assert!(v.p[0] > 38.0);
        let newest_yaw = 57.0;
        assert!(v.r[2] > newest_yaw && v.r[2] < newest_yaw + 60.0 * 0.176 + 0.5, "{}", v.r[2]);
        assert!(s.yaw_rate.abs() <= 60.0 + 0.01);
    }

    #[test]
    fn reordered_packets_land_in_order_and_duplicates_replace() {
        let mut b = Buffer::default();
        b.push(100.0, Some(0.0), st(0.0, 0.0));
        b.push(200.0, Some(100.0), st(10.0, 0.0));
        b.push(210.0, Some(50.0), st(5.0, 0.0));
        b.push(220.0, Some(50.0), st(5.5, 0.0));
        assert_eq!(b.items.len(), 3);
        assert_eq!(b.items[1].1.p[0], 5.5);
        let keys: Vec<f64> = b.items.iter().map(|x| x.0).collect();
        assert_eq!(keys, vec![0.0, 50.0, 100.0]);
    }

    #[test]
    fn a_loss_burst_is_bridged_by_extrapolation_then_corrected() {
        let (mut b, now) = fed(33.0, 30, |i| st(i as f32 * 1.0, 0.0));
        let probe = now + 300.0;
        let during = b.sample(probe).unwrap();
        assert!(during.extrapolated);
        let resume_key = 33.0 * 29.0 + 400.0;
        b.push(probe, Some(resume_key), st(29.0 + 12.0, 0.0));
        let after = b.sample(probe + 100.0).unwrap();
        assert!(after.st.p[0] >= 28.0 && after.st.p[0] <= 41.5);
    }

    #[test]
    fn a_full_buffer_ignores_ancient_packets_and_keeps_the_newest() {
        let (mut b, now) = fed(33.0, 100, |i| st(i as f32, 0.0));
        b.push(now + 1.0, Some(-5000.0), st(-9.0, 0.0));
        assert_eq!(b.items.len(), KEEP);
        assert!(b.items.iter().all(|x| x.1.p[0] >= 0.0));
        assert_eq!(b.last_time(), Some(now + 1.0));
    }

    #[test]
    fn works_without_server_time() {
        let mut b = Buffer::default();
        for i in 0..20 {
            b.push(i as f64 * 33.0, None, st(i as f32 * 3.3, 0.0));
        }
        let s = b.sample(19.0 * 33.0).unwrap();
        assert!(s.st.p[0] > 40.0 && s.st.p[0] < 63.0);
        assert!(b.shot_time(0.0).is_none());
    }

    #[test]
    fn empty_and_single_buffers_are_safe() {
        let mut b = Buffer::default();
        assert!(b.sample(10.0).is_none());
        b.push(0.0, Some(0.0), st(4.0, 0.0));
        assert_eq!(b.sample(9999.0).unwrap().st.p[0], 4.0);
    }

    #[test]
    fn smoothing_keeps_a_moving_car_on_its_track_and_blends_corrections() {
        let (b, now) = fed(33.0, 30, |i| car(i as f32 * 1.0, 0.0));
        let mut smooth = Smooth::default();
        let mut s = b.sample(now).unwrap();
        smooth.apply(&mut s, now);
        let before = s.st.veh.as_ref().unwrap().p[0];
        let mut s2 = b.sample(now + 16.0).unwrap();
        smooth.apply(&mut s2, now + 16.0);
        let after = s2.st.veh.as_ref().unwrap().p[0];
        assert!(after > before && after - before < 1.5);
        assert_eq!(s2.st.p[0], s2.st.veh.as_ref().unwrap().p[0]);
    }
}
