use crate::proto::{PlayerState, VehState};
use std::collections::VecDeque;

pub const DELAY_MS: f64 = 100.0;
const KEEP: usize = 16;
const SNAP_DIST: f32 = 25.0;

#[derive(Default)]
pub struct Buffer {
    items: VecDeque<(f64, PlayerState)>,
}

pub fn lerp(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}

pub fn lerp_deg(a: f32, b: f32, t: f32) -> f32 {
    let mut d = (b - a) % 360.0;
    if d > 180.0 {
        d -= 360.0;
    } else if d < -180.0 {
        d += 360.0;
    }
    a + d * t
}

fn lerp3(a: [f32; 3], b: [f32; 3], t: f32) -> [f32; 3] {
    [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
}

fn dist(a: [f32; 3], b: [f32; 3]) -> f32 {
    ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)).sqrt()
}

pub struct Sample {
    pub st: PlayerState,
    pub vel: [f32; 3],
}

impl Buffer {
    pub fn push(&mut self, now_ms: f64, st: PlayerState) {
        self.items.push_back((now_ms, st));
        while self.items.len() > KEEP {
            self.items.pop_front();
        }
    }

    pub fn last_time(&self) -> Option<f64> {
        self.items.back().map(|x| x.0)
    }

    pub fn sample(&self, now_ms: f64) -> Option<Sample> {
        let t = now_ms - DELAY_MS;
        let n = self.items.len();
        if n == 0 {
            return None;
        }
        if n == 1 || t <= self.items[0].0 {
            return Some(Sample { st: self.items[0].1.clone(), vel: [0.0; 3] });
        }
        let mut i = n - 2;
        for k in 0..n - 1 {
            if self.items[k + 1].0 > t {
                i = k;
                break;
            }
        }
        let (ta, a) = (&self.items[i].0, &self.items[i].1);
        let (tb, b) = (&self.items[i + 1].0, &self.items[i + 1].1);
        let span = (tb - ta).max(1.0);
        let f = (((t - ta) / span) as f32).clamp(0.0, 1.5);
        let secs = (span / 1000.0) as f32;
        let vel_of = |pa: [f32; 3], pb: [f32; 3]| [(pb[0] - pa[0]) / secs, (pb[1] - pa[1]) / secs, (pb[2] - pa[2]) / secs];

        if dist(a.p, b.p) > SNAP_DIST {
            return Some(Sample { st: b.clone(), vel: [0.0; 3] });
        }
        let veh = match (&a.veh, &b.veh) {
            (Some(va), Some(vb)) if va.m == vb.m && dist(va.p, vb.p) <= SNAP_DIST * 2.0 => Some(VehState {
                p: lerp3(va.p, vb.p, f),
                r: [lerp_deg(va.r[0], vb.r[0], f), lerp_deg(va.r[1], vb.r[1], f), lerp_deg(va.r[2], vb.r[2], f)],
                ..vb.clone()
            }),
            _ => b.veh.clone(),
        };
        let vel = match (&a.veh, &b.veh) {
            (Some(va), Some(vb)) => vel_of(va.p, vb.p),
            _ => vel_of(a.p, b.p),
        };
        Some(Sample {
            st: PlayerState {
                p: lerp3(a.p, b.p, f),
                h: lerp_deg(a.h, b.h, f),
                veh,
                sp: b.sp.map(|sb| lerp(a.sp.unwrap_or(sb), sb, f.min(1.0))),
                ..b.clone()
            },
            vel,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::proto::Action;

    fn st(x: f32, h: f32) -> PlayerState {
        PlayerState { p: [x, 0.0, 0.0], h, m: "1".into(), veh: None, a: None, sp: None, ..Default::default() }
    }

    #[test]
    fn blends_between_snapshots() {
        let mut b = Buffer::default();
        b.push(0.0, st(0.0, 350.0));
        b.push(100.0, st(10.0, 10.0));
        let s = b.sample(50.0 + DELAY_MS).unwrap();
        assert!((s.st.p[0] - 5.0).abs() < 1e-3);
        assert!((s.st.h - 360.0).abs() < 1e-3 || s.st.h.abs() < 1e-3);
        assert!((s.vel[0] - 100.0).abs() < 1e-2);
    }

    #[test]
    fn teleports_on_big_jumps() {
        let mut b = Buffer::default();
        b.push(0.0, st(0.0, 0.0));
        b.push(100.0, st(1000.0, 0.0));
        assert_eq!(b.sample(50.0 + DELAY_MS).unwrap().st.p[0], 1000.0);
    }

    #[test]
    fn carries_vehicle_extras() {
        let mut b = Buffer::default();
        let x = crate::vehx::VehExtras { l: Some(3), sa: Some(0.5), ..Default::default() };
        let veh = |x0: f32, x: Option<crate::vehx::VehExtras>| Some(VehState { m: "v".into(), p: [x0, 0.0, 0.0], r: [0.0; 3], o: None, s: None, x });
        b.push(0.0, PlayerState { veh: veh(0.0, None), ..st(0.0, 0.0) });
        b.push(100.0, PlayerState { veh: veh(10.0, Some(x.clone())), ..st(10.0, 0.0) });
        assert_eq!(b.sample(50.0 + DELAY_MS).unwrap().st.veh.unwrap().x, Some(x));
    }

    #[test]
    fn carries_movement_and_seat() {
        let mut b = Buffer::default();
        let veh = |x: f32| Some(VehState { m: "v".into(), p: [x, 0.0, 0.0], r: [0.0; 3], o: Some(3), s: Some(1), x: None });
        b.push(0.0, PlayerState { veh: veh(0.0), a: Some(Action::Walk), sp: Some(1.0), ..st(0.0, 0.0) });
        b.push(100.0, PlayerState { veh: veh(10.0), a: Some(Action::Run), sp: Some(3.0), ..st(10.0, 0.0) });
        let s = b.sample(50.0 + DELAY_MS).unwrap();
        assert_eq!(s.st.a, Some(Action::Run));
        assert!((s.st.sp.unwrap() - 2.0).abs() < 1e-3);
        let v = s.st.veh.unwrap();
        assert_eq!((v.o, v.s), (Some(3), Some(1)));
        assert!((v.p[0] - 5.0).abs() < 1e-3);
    }

    #[test]
    fn short_way_round() {
        assert!((lerp_deg(170.0, -170.0, 0.5) - 180.0).abs() < 1e-3);
        assert!((lerp_deg(10.0, 350.0, 0.5) - 0.0).abs() < 1e-3);
    }
}
