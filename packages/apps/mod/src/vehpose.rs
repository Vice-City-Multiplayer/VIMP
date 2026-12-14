use crate::vehx::{clamp_unit, LIGHT_BRAKE, LIGHT_REVERSE};

const WHEELBASE: f32 = 2.7;
const MAX_STEER_RAD: f32 = 0.6;
const MIN_SPEED: f32 = 1.5;
const MIN_DT: f32 = 0.01;
const MAX_DT: f32 = 0.5;
const STEER_SMOOTH: f32 = 0.5;
const REVERSE_SPEED: f32 = -0.6;
const BRAKE_DECEL: f32 = 2.0;
const MIN_BRAKE_SPEED: f32 = 0.5;
pub const GHOST_BODY_FLOOR: f32 = 150.0;
pub const GHOST_ENGINE_FLOOR: f32 = 350.0;
pub const WHEEL_SPIN_MIN: f32 = 0.5;

pub fn wrap_degrees(d: f32) -> f32 {
    let r = d % 360.0;
    if r > 180.0 {
        r - 360.0
    } else if r < -180.0 {
        r + 360.0
    } else {
        r
    }
}

pub fn steer_estimate(yaw_rad_s: f32, forward: f32) -> f32 {
    if !yaw_rad_s.is_finite() || forward.abs() < MIN_SPEED {
        return 0.0;
    }
    clamp_unit((WHEELBASE * yaw_rad_s / forward).atan() / MAX_STEER_RAD)
}

pub fn brake_reverse(prev_forward: f32, forward: f32, dt: f32) -> u32 {
    let mut lights = 0;
    if forward <= REVERSE_SPEED {
        lights |= LIGHT_REVERSE;
    }
    let decel = (prev_forward - forward) / dt.max(MIN_DT);
    if forward.abs() > MIN_BRAKE_SPEED && prev_forward.signum() == forward.signum() && decel * forward.signum() > BRAKE_DECEL {
        lights |= LIGHT_BRAKE;
    }
    lights
}

pub fn ghost_body(permille: f32) -> f32 {
    permille.clamp(GHOST_BODY_FLOOR, 1000.0)
}

pub fn ghost_engine(permille: f32) -> f32 {
    permille.clamp(GHOST_ENGINE_FLOOR, 1000.0)
}

#[derive(Default)]
pub struct Tracker {
    prev: Option<(f32, f32, f64)>,
    steer: f32,
}

#[derive(Clone, Copy, Debug, PartialEq, Default)]
pub struct Reading {
    pub steer: f32,
    pub wheel_speed: f32,
    pub lights: u32,
}

impl Tracker {
    pub fn reset(&mut self) {
        *self = Tracker::default();
    }

    pub fn update(&mut self, heading: f32, forward: f32, at: f64) -> Reading {
        let forward = if forward.is_finite() { forward } else { 0.0 };
        let Some((ph, pf, pt)) = self.prev.replace((heading, forward, at)) else {
            return Reading { wheel_speed: forward, ..Reading::default() };
        };
        let dt = (at - pt) as f32;
        if !(MIN_DT..=MAX_DT).contains(&dt) {
            return Reading { steer: self.steer, wheel_speed: forward, lights: 0 };
        }
        let yaw = wrap_degrees(heading - ph).to_radians() / dt;
        let target = steer_estimate(yaw, forward);
        self.steer += (target - self.steer) * STEER_SMOOTH;
        Reading { steer: self.steer, wheel_speed: forward, lights: brake_reverse(pf, forward, dt) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn straight_driving_does_not_steer() {
        assert_eq!(steer_estimate(0.0, 20.0), 0.0);
        assert_eq!(steer_estimate(1.0, 0.5), 0.0);
        assert_eq!(steer_estimate(f32::NAN, 10.0), 0.0);
    }

    #[test]
    fn turning_left_steers_positive_and_reverse_flips_it() {
        let left = steer_estimate(0.3, 10.0);
        assert!(left > 0.0 && left <= 1.0);
        assert!(steer_estimate(-0.3, 10.0) < 0.0);
        assert!(steer_estimate(0.3, -10.0) < 0.0);
        assert_eq!(steer_estimate(50.0, 10.0), 1.0);
    }

    #[test]
    fn heading_wraps_the_short_way() {
        assert!((wrap_degrees(190.0) + 170.0).abs() < 1e-3);
        assert!((wrap_degrees(-190.0) - 170.0).abs() < 1e-3);
    }

    #[test]
    fn brake_and_reverse_lights_follow_speed() {
        assert_eq!(brake_reverse(-3.0, -3.0, 0.1), LIGHT_REVERSE);
        assert_eq!(brake_reverse(20.0, 15.0, 0.1), LIGHT_BRAKE);
        assert_eq!(brake_reverse(20.0, 20.0, 0.1), 0);
        assert_eq!(brake_reverse(0.2, 0.0, 0.1), 0);
        assert_eq!(brake_reverse(-10.0, -15.0, 0.1), LIGHT_REVERSE);
    }

    #[test]
    fn tracker_smooths_and_ignores_stale_gaps() {
        let mut t = Tracker::default();
        assert_eq!(t.update(0.0, 10.0, 0.0).steer, 0.0);
        let a = t.update(3.0, 10.0, 0.1);
        let b = t.update(6.0, 10.0, 0.2);
        assert!(a.steer > 0.0 && b.steer > a.steer);
        let gap = t.update(90.0, 10.0, 5.0);
        assert_eq!(gap.steer, b.steer);
        assert_eq!(gap.wheel_speed, 10.0);
    }

    #[test]
    fn ghosts_are_never_wrecked() {
        assert_eq!(ghost_body(0.0), GHOST_BODY_FLOOR);
        assert_eq!(ghost_engine(10.0), GHOST_ENGINE_FLOOR);
        assert_eq!(ghost_body(700.0), 700.0);
        assert_eq!(ghost_engine(5000.0), 1000.0);
    }
}
