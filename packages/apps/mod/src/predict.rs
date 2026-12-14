pub const FULL_MS: f32 = 100.0;
pub const MAX_MS: f32 = 250.0;
pub const MAX_SPEED: f32 = 150.0;
pub const MAX_YAW_RATE: f32 = 720.0;
pub const SNAP_DIST: f32 = 25.0;
pub const SNAP_SPEED: f32 = 60.0;
pub const BLEND_MS: f32 = 100.0;
const TAU_MS: f32 = BLEND_MS / 3.0;
const SNAP_BASE: f32 = 3.0;
const SNAP_PER_SPEED: f32 = 0.25;
const SNAP_YAW: f32 = 60.0;
const MAX_STEP_MS: f64 = 250.0;

pub fn effective_seconds(dt_ms: f32) -> f32 {
    let dt = dt_ms.clamp(0.0, MAX_MS);
    if dt <= FULL_MS {
        return dt / 1000.0;
    }
    let over = dt - FULL_MS;
    let span = MAX_MS - FULL_MS;
    (FULL_MS + over - over * over / (2.0 * span)) / 1000.0
}

pub fn rate_factor(dt_ms: f32) -> f32 {
    if dt_ms <= FULL_MS {
        1.0
    } else {
        (1.0 - (dt_ms - FULL_MS) / (MAX_MS - FULL_MS)).max(0.0)
    }
}

pub fn extrapolate_pos(p: [f32; 3], v: [f32; 3], dt_ms: f32) -> [f32; 3] {
    let s = effective_seconds(dt_ms);
    [p[0] + v[0] * s, p[1] + v[1] * s, p[2] + v[2] * s]
}

pub fn wrap_deg(a: f32) -> f32 {
    a.rem_euclid(360.0)
}

pub fn short_arc(from: f32, to: f32) -> f32 {
    let d = (to - from) % 360.0;
    if d > 180.0 {
        d - 360.0
    } else if d < -180.0 {
        d + 360.0
    } else {
        d
    }
}

pub fn extrapolate_angle(deg: f32, rate: f32, dt_ms: f32) -> f32 {
    deg + rate * effective_seconds(dt_ms)
}

pub fn velocity(pa: [f32; 3], pb: [f32; 3], secs: f32) -> [f32; 3] {
    if secs < 0.001 {
        return [0.0; 3];
    }
    let v = [(pb[0] - pa[0]) / secs, (pb[1] - pa[1]) / secs, (pb[2] - pa[2]) / secs];
    let mag = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    if !mag.is_finite() {
        return [0.0; 3];
    }
    if mag > MAX_SPEED {
        let k = MAX_SPEED / mag;
        return [v[0] * k, v[1] * k, v[2] * k];
    }
    v
}

pub fn angular_rate(a: f32, b: f32, secs: f32) -> f32 {
    if secs < 0.001 {
        return 0.0;
    }
    (short_arc(a, b) / secs).clamp(-MAX_YAW_RATE, MAX_YAW_RATE)
}

pub fn snap_limit(gap_ms: f32) -> f32 {
    SNAP_DIST + SNAP_SPEED * gap_ms.clamp(0.0, 1000.0) / 1000.0
}

pub fn speed_of(v: [f32; 3]) -> f32 {
    (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt()
}

pub fn snap_error(speed: f32) -> f32 {
    SNAP_BASE + SNAP_PER_SPEED * speed
}

#[derive(Default)]
pub struct Smoother {
    pos: Option<[f32; 3]>,
    yaw: Option<f32>,
    at: f64,
}

impl Smoother {
    pub fn seed(&mut self, pos: [f32; 3], yaw: f32, now_ms: f64) {
        self.pos = Some(pos);
        self.yaw = Some(wrap_deg(yaw));
        self.at = now_ms;
    }

    pub fn reset(&mut self) {
        self.pos = None;
        self.yaw = None;
    }

    pub fn step(&mut self, target: [f32; 3], yaw: f32, vel: [f32; 3], yaw_rate: f32, now_ms: f64) -> ([f32; 3], f32) {
        let dt = now_ms - self.at;
        self.at = now_ms;
        let (Some(pos), Some(old_yaw)) = (self.pos, self.yaw) else { return self.set(target, yaw) };
        if dt <= 0.0 || dt > MAX_STEP_MS {
            return self.set(target, yaw);
        }
        let secs = dt as f32 / 1000.0;
        let k = 1.0 - (-(dt as f32) / TAU_MS).exp();
        let pred = [pos[0] + vel[0] * secs, pos[1] + vel[1] * secs, pos[2] + vel[2] * secs];
        let err = [target[0] - pred[0], target[1] - pred[1], target[2] - pred[2]];
        if speed_of(err) > snap_error(speed_of(vel)) {
            return self.set(target, yaw);
        }
        let out = [pred[0] + err[0] * k, pred[1] + err[1] * k, pred[2] + err[2] * k];
        let yaw_pred = old_yaw + yaw_rate * secs;
        let yaw_err = short_arc(yaw_pred, yaw);
        let yaw_out = if yaw_err.abs() > SNAP_YAW { yaw } else { yaw_pred + yaw_err * k };
        self.pos = Some(out);
        self.yaw = Some(wrap_deg(yaw_out));
        (out, wrap_deg(yaw_out))
    }

    fn set(&mut self, target: [f32; 3], yaw: f32) -> ([f32; 3], f32) {
        self.pos = Some(target);
        self.yaw = Some(wrap_deg(yaw));
        (target, wrap_deg(yaw))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extrapolation_is_linear_then_decays_and_stops() {
        assert!((effective_seconds(50.0) - 0.05).abs() < 1e-6);
        assert!((effective_seconds(100.0) - 0.1).abs() < 1e-6);
        assert!(effective_seconds(175.0) < 0.175);
        assert!((effective_seconds(250.0) - 0.175).abs() < 1e-5);
        assert_eq!(effective_seconds(5000.0), effective_seconds(250.0));
        assert_eq!(effective_seconds(-3.0), 0.0);
    }

    #[test]
    fn extrapolation_never_moves_backwards_or_overshoots() {
        let mut last = 0.0;
        for ms in 0..400 {
            let s = effective_seconds(ms as f32);
            assert!(s >= last - 1e-7, "{ms}");
            assert!(s <= 0.1751);
            last = s;
        }
        let p = extrapolate_pos([0.0; 3], [40.0, 0.0, 0.0], 1000.0);
        assert!(p[0] <= 7.01 && p[0] > 6.9);
    }

    #[test]
    fn the_rate_fades_to_zero() {
        assert_eq!(rate_factor(50.0), 1.0);
        assert!((rate_factor(175.0) - 0.5).abs() < 1e-6);
        assert_eq!(rate_factor(250.0), 0.0);
        assert_eq!(rate_factor(900.0), 0.0);
    }

    #[test]
    fn angles_take_the_short_way_and_rates_are_capped() {
        assert!((short_arc(350.0, 10.0) - 20.0).abs() < 1e-4);
        assert!((short_arc(10.0, 350.0) + 20.0).abs() < 1e-4);
        assert!((angular_rate(350.0, 10.0, 0.1) - 200.0).abs() < 1e-3);
        assert_eq!(angular_rate(0.0, 180.0, 0.01), MAX_YAW_RATE);
        assert_eq!(angular_rate(0.0, 10.0, 0.0), 0.0);
        assert!((extrapolate_angle(350.0, 90.0, 100.0) - 359.0).abs() < 1e-3);
        assert!((wrap_deg(-10.0) - 350.0).abs() < 1e-4);
    }

    #[test]
    fn velocity_is_capped_and_survives_zero_and_nan_input() {
        let v = velocity([0.0; 3], [1000.0, 0.0, 0.0], 0.033);
        assert!((speed_of(v) - MAX_SPEED).abs() < 1e-2);
        assert_eq!(velocity([0.0; 3], [1.0, 0.0, 0.0], 0.0), [0.0; 3]);
        assert_eq!(velocity([0.0; 3], [f32::NAN, 0.0, 0.0], 0.1), [0.0; 3]);
        assert!((velocity([0.0; 3], [3.3, 0.0, 0.0], 0.033)[0] - 100.0).abs() < 0.1);
    }

    #[test]
    fn the_snap_limit_grows_with_the_gap() {
        assert!((snap_limit(33.0) - 26.98).abs() < 0.01);
        assert!(snap_limit(900.0) > 75.0);
        assert_eq!(snap_limit(99999.0), SNAP_DIST + SNAP_SPEED);
    }

    #[test]
    fn small_errors_blend_out_within_about_a_blend_time() {
        let mut s = Smoother::default();
        s.step([0.0; 3], 0.0, [0.0; 3], 0.0, 0.0);
        let mut out = [0.0; 3];
        let mut prev = f32::MAX;
        for i in 1..=6 {
            out = s.step([1.0, 0.0, 0.0], 0.0, [0.0; 3], 0.0, i as f64 * 16.0).0;
            let err = 1.0 - out[0];
            assert!(err < prev && err >= 0.0, "monotone, no overshoot");
            prev = err;
        }
        assert!(1.0 - out[0] < 0.07);
    }

    #[test]
    fn large_errors_teleport() {
        let mut s = Smoother::default();
        s.step([0.0; 3], 0.0, [0.0; 3], 0.0, 0.0);
        let (p, _) = s.step([30.0, 0.0, 0.0], 0.0, [0.0; 3], 0.0, 16.0);
        assert_eq!(p, [30.0, 0.0, 0.0]);
        let (p, _) = s.step([34.0, 0.0, 0.0], 0.0, [0.0; 3], 0.0, 32.0);
        assert_eq!(p, [34.0, 0.0, 0.0]);
    }

    #[test]
    fn a_moving_target_is_tracked_without_lag() {
        let mut s = Smoother::default();
        let v = [30.0, 0.0, 0.0];
        let mut out = [0.0; 3];
        for i in 0..120 {
            let t = i as f64 * 16.0;
            out = s.step([30.0 * t as f32 / 1000.0, 0.0, 0.0], 0.0, v, 0.0, t).0;
        }
        assert!((out[0] - 30.0 * 1.904).abs() < 0.01, "{}", out[0]);
    }

    #[test]
    fn a_hitch_or_a_clock_step_resets_instead_of_gliding() {
        let mut s = Smoother::default();
        s.step([0.0; 3], 0.0, [0.0; 3], 0.0, 0.0);
        assert_eq!(s.step([2.0, 0.0, 0.0], 0.0, [0.0; 3], 0.0, 5000.0).0, [2.0, 0.0, 0.0]);
        assert_eq!(s.step([1.0, 0.0, 0.0], 0.0, [0.0; 3], 0.0, 4000.0).0, [1.0, 0.0, 0.0]);
    }

    #[test]
    fn yaw_blends_the_short_way_and_snaps_on_big_turns() {
        let mut s = Smoother::default();
        s.step([0.0; 3], 350.0, [0.0; 3], 0.0, 0.0);
        let (_, yaw) = s.step([0.0; 3], 10.0, [0.0; 3], 0.0, 16.0);
        assert!(yaw > 350.0 || yaw < 10.0);
        assert!((short_arc(350.0, yaw)).abs() < 20.0);
        let (_, yaw) = s.step([0.0; 3], 120.0, [0.0; 3], 0.0, 32.0);
        assert!((yaw - 120.0).abs() < 1e-3);
    }

    #[test]
    fn a_seeded_smoother_blends_from_the_seed() {
        let mut s = Smoother::default();
        s.seed([0.0; 3], 0.0, 100.0);
        let (p, _) = s.step([1.0, 0.0, 0.0], 0.0, [0.0; 3], 0.0, 116.0);
        assert!(p[0] > 0.0 && p[0] < 1.0);
    }

    #[test]
    fn reset_forgets_the_last_output() {
        let mut s = Smoother::default();
        s.step([0.0; 3], 0.0, [0.0; 3], 0.0, 0.0);
        s.reset();
        assert_eq!(s.step([2.0, 0.0, 0.0], 0.0, [0.0; 3], 0.0, 16.0).0, [2.0, 0.0, 0.0]);
    }
}
