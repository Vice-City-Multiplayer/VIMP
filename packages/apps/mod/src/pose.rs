use crate::proto::{Action, Boarding, Cover};
use std::time::{Duration, Instant};

pub const MAX_PITCH: f32 = 90.0;
pub const ANY_SEAT: i32 = -2;
pub const BOARD_RANGE: f32 = 12.0;
pub const EXIT_HOLD: Duration = Duration::from_millis(1400);
pub const LEAVE_FOR: Duration = Duration::from_millis(2500);
pub const DUCK_EVERY: Duration = Duration::from_millis(1500);
pub const LOOK_EVERY: Duration = Duration::from_millis(400);
const MAX_SEAT: i32 = 15;
const MAX_DOOR: u32 = 15;
const PITCH_STEP: f32 = 0.5;

#[derive(Clone, Copy, Default, Debug, PartialEq, Eq)]
pub struct PoseFlags {
    pub ragdoll: bool,
    pub rolling: bool,
    pub exiting: bool,
    pub entering: bool,
    pub in_cover: bool,
    pub reloading: bool,
    pub aiming: bool,
    pub melee: bool,
    pub ducking: bool,
}

pub fn pick(f: PoseFlags) -> Option<Action> {
    if f.ragdoll {
        Some(Action::Ragdoll)
    } else if f.rolling {
        Some(Action::Roll)
    } else if f.exiting {
        Some(Action::Exit)
    } else if f.entering {
        Some(Action::Enter)
    } else if f.in_cover {
        Some(Action::Cover)
    } else if f.reloading {
        Some(Action::Reload)
    } else if f.aiming {
        Some(Action::Aim)
    } else if f.melee {
        Some(Action::Melee)
    } else if f.ducking {
        Some(Action::Crouch)
    } else {
        None
    }
}

pub fn overlay(base: Action, pose: Option<Action>) -> Action {
    match (base, pose) {
        (base, None) => base,
        (_, Some(p @ (Action::Ragdoll | Action::Roll))) => p,
        (Action::Climb | Action::Swim | Action::Jump | Action::Fall, _) => base,
        (_, Some(p)) => p,
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Layer {
    Plain,
    Duck,
    Aim,
    Cover,
    Board,
    Limp,
}

pub fn layer_of(a: Action) -> Layer {
    match a {
        Action::Crouch => Layer::Duck,
        Action::Aim | Action::Reload | Action::Melee => Layer::Aim,
        Action::Cover => Layer::Cover,
        Action::Enter | Action::Exit => Layer::Board,
        Action::Ragdoll | Action::Roll => Layer::Limp,
        _ => Layer::Plain,
    }
}

pub fn needs_clear(prev: Option<Action>, next: Action) -> bool {
    let before = prev.map_or(Layer::Plain, layer_of);
    before != layer_of(next) && matches!(before, Layer::Duck | Layer::Cover | Layer::Board | Layer::Limp)
}

pub fn action_mode(prev: Option<Action>, next: Action) -> Option<bool> {
    let was = prev.map(layer_of) == Some(Layer::Aim);
    let is = layer_of(next) == Layer::Aim;
    (was != is).then_some(is)
}

pub fn may_fire(a: Option<Action>) -> bool {
    !matches!(a, Some(Action::Ragdoll | Action::Roll | Action::Enter | Action::Exit | Action::Climb | Action::Melee))
}

pub fn clamp_pitch(p: f32) -> f32 {
    if p.is_finite() {
        p.clamp(-MAX_PITCH, MAX_PITCH)
    } else {
        0.0
    }
}

pub fn wire_pitch(p: f32) -> f32 {
    (clamp_pitch(p) / PITCH_STEP).round() * PITCH_STEP
}

pub fn aim_target(at: [f32; 3], heading: f32, pitch: f32, dist: f32) -> [f32; 3] {
    let (h, p) = (heading.to_radians(), clamp_pitch(pitch).to_radians());
    [at[0] - h.sin() * p.cos() * dist, at[1] + h.cos() * p.cos() * dist, at[2] + 0.55 + p.sin() * dist]
}

pub fn relative_yaw(cam: f32, heading: f32) -> f32 {
    let d = (cam - heading) % 360.0;
    if d > 180.0 {
        d - 360.0
    } else if d < -180.0 {
        d + 360.0
    } else {
        d
    }
}

pub fn cover_side(ducking: bool, aiming: bool, rel_yaw: f32) -> Cover {
    if aiming {
        if rel_yaw >= 0.0 {
            Cover::Left
        } else {
            Cover::Right
        }
    } else if ducking {
        Cover::Low
    } else {
        Cover::High
    }
}

pub fn clean_seat(seat: Option<i32>) -> Option<i32> {
    seat.filter(|s| (-1..=MAX_SEAT).contains(s))
}

pub fn boarding(owner: Option<u32>, seat: Option<i32>) -> Option<Boarding> {
    let seat = clean_seat(seat);
    (owner.is_some() || seat.is_some()).then_some(Boarding { v: owner, s: seat, d: None })
}

pub fn clean_boarding(b: Boarding) -> Boarding {
    Boarding { v: b.v, s: clean_seat(b.s), d: b.d.filter(|d| *d <= MAX_DOOR) }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Rider {
    pub owner: Option<u32>,
    pub seat: Option<i32>,
}

#[derive(Default)]
pub struct ExitWatch {
    rider: Option<Rider>,
    until: Option<Instant>,
}

impl ExitWatch {
    pub fn update(&mut self, riding: Option<Rider>, now: Instant) -> Option<Rider> {
        if riding.is_some() {
            self.rider = riding;
            self.until = None;
            return None;
        }
        let rider = self.rider?;
        let until = *self.until.get_or_insert(now + EXIT_HOLD);
        if now < until {
            Some(rider)
        } else {
            self.rider = None;
            self.until = None;
            None
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Board {
    Task { seat: i32 },
    Warp { seat: i32 },
    Wait,
}

pub fn pick_seat(want: Option<i32>, max_passengers: i32, free: impl Fn(i32) -> bool) -> Option<i32> {
    clean_seat(want)
        .filter(|s| free(*s))
        .or_else(|| (-1..max_passengers.clamp(0, MAX_SEAT)).find(|s| free(*s)))
}

pub fn board_plan(dist: f32, want: Option<i32>, max_passengers: i32, free: impl Fn(i32) -> bool) -> Board {
    if !dist.is_finite() {
        return Board::Wait;
    }
    if dist <= BOARD_RANGE {
        return Board::Task { seat: clean_seat(want).unwrap_or(ANY_SEAT) };
    }
    pick_seat(want, max_passengers, free).map_or(Board::Wait, |seat| Board::Warp { seat })
}

#[derive(Default)]
pub struct GhostPose {
    pub cover: Option<Cover>,
    pub board_done: bool,
    pub leaving: Option<Instant>,
    pub duck_at: Option<Instant>,
    pub look_at: Option<Instant>,
}

impl GhostPose {
    pub fn due(slot: &mut Option<Instant>, every: Duration, now: Instant) -> bool {
        if slot.is_none_or(|t| now >= t) {
            *slot = Some(now + every);
            true
        } else {
            false
        }
    }

    pub fn reset(&mut self) {
        *self = GhostPose::default();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_by_priority() {
        let all = PoseFlags { ragdoll: true, rolling: true, exiting: true, entering: true, in_cover: true, reloading: true, aiming: true, melee: true, ducking: true };
        assert_eq!(pick(all), Some(Action::Ragdoll));
        assert_eq!(pick(PoseFlags { ragdoll: false, ..all }), Some(Action::Roll));
        assert_eq!(pick(PoseFlags { ragdoll: false, rolling: false, ..all }), Some(Action::Exit));
        assert_eq!(pick(PoseFlags { exiting: false, ragdoll: false, rolling: false, ..all }), Some(Action::Enter));
        let low = PoseFlags { in_cover: true, reloading: true, aiming: true, melee: true, ducking: true, ..PoseFlags::default() };
        assert_eq!(pick(low), Some(Action::Cover));
        assert_eq!(pick(PoseFlags { in_cover: false, ..low }), Some(Action::Reload));
        assert_eq!(pick(PoseFlags { in_cover: false, reloading: false, ..low }), Some(Action::Aim));
        assert_eq!(pick(PoseFlags { melee: true, ducking: true, ..PoseFlags::default() }), Some(Action::Melee));
        assert_eq!(pick(PoseFlags { ducking: true, ..PoseFlags::default() }), Some(Action::Crouch));
        assert_eq!(pick(PoseFlags::default()), None);
    }

    #[test]
    fn overlay_keeps_airborne_and_water_motion() {
        assert_eq!(overlay(Action::Run, None), Action::Run);
        assert_eq!(overlay(Action::Run, Some(Action::Aim)), Action::Aim);
        assert_eq!(overlay(Action::Idle, Some(Action::Cover)), Action::Cover);
        for base in [Action::Climb, Action::Swim, Action::Jump, Action::Fall] {
            assert_eq!(overlay(base, Some(Action::Aim)), base);
            assert_eq!(overlay(base, Some(Action::Crouch)), base);
            assert_eq!(overlay(base, Some(Action::Ragdoll)), Action::Ragdoll);
            assert_eq!(overlay(base, Some(Action::Roll)), Action::Roll);
        }
    }

    #[test]
    fn clears_tasks_when_leaving_a_task_layer() {
        assert!(needs_clear(Some(Action::Crouch), Action::Run));
        assert!(needs_clear(Some(Action::Cover), Action::Aim));
        assert!(needs_clear(Some(Action::Enter), Action::Idle));
        assert!(needs_clear(Some(Action::Ragdoll), Action::Idle));
        assert!(!needs_clear(Some(Action::Enter), Action::Exit));
        assert!(!needs_clear(Some(Action::Aim), Action::Run));
        assert!(!needs_clear(Some(Action::Run), Action::Cover));
        assert!(!needs_clear(None, Action::Crouch));
        assert!(!needs_clear(Some(Action::Aim), Action::Reload));
    }

    #[test]
    fn raises_and_lowers_the_weapon_at_the_edges() {
        assert_eq!(action_mode(Some(Action::Run), Action::Aim), Some(true));
        assert_eq!(action_mode(None, Action::Melee), Some(true));
        assert_eq!(action_mode(Some(Action::Aim), Action::Reload), None);
        assert_eq!(action_mode(Some(Action::Aim), Action::Run), Some(false));
        assert_eq!(action_mode(Some(Action::Run), Action::Walk), None);
    }

    #[test]
    fn fires_only_when_the_pose_allows() {
        assert!(may_fire(None));
        assert!(may_fire(Some(Action::Aim)));
        assert!(may_fire(Some(Action::Cover)));
        assert!(may_fire(Some(Action::Run)));
        for a in [Action::Ragdoll, Action::Roll, Action::Enter, Action::Exit, Action::Climb, Action::Melee] {
            assert!(!may_fire(Some(a)));
        }
    }

    #[test]
    fn clamps_and_rounds_pitch() {
        assert_eq!(clamp_pitch(120.0), 90.0);
        assert_eq!(clamp_pitch(-120.0), -90.0);
        assert_eq!(clamp_pitch(f32::NAN), 0.0);
        assert_eq!(wire_pitch(12.3), 12.5);
        assert_eq!(wire_pitch(-12.1), -12.0);
        assert_eq!(wire_pitch(f32::INFINITY), 0.0);
    }

    #[test]
    fn aims_along_heading_and_pitch() {
        let t = aim_target([0.0, 0.0, 0.0], 0.0, 0.0, 10.0);
        assert!((t[1] - 10.0).abs() < 1e-4 && t[0].abs() < 1e-4 && (t[2] - 0.55).abs() < 1e-4);
        let up = aim_target([0.0, 0.0, 0.0], 90.0, 30.0, 10.0);
        assert!(up[0] < -8.0 && (up[2] - 5.55).abs() < 1e-3);
        let down = aim_target([0.0, 0.0, 0.0], 0.0, -500.0, 10.0);
        assert!((down[2] + 9.45).abs() < 1e-3);
    }

    #[test]
    fn normalizes_relative_yaw() {
        assert_eq!(relative_yaw(10.0, 350.0), -340.0 + 360.0);
        assert_eq!(relative_yaw(350.0, 10.0), -20.0);
        assert_eq!(relative_yaw(90.0, 90.0), 0.0);
    }

    #[test]
    fn chooses_the_cover_side() {
        assert_eq!(cover_side(false, false, 0.0), Cover::High);
        assert_eq!(cover_side(true, false, 0.0), Cover::Low);
        assert_eq!(cover_side(true, true, 30.0), Cover::Left);
        assert_eq!(cover_side(false, true, -30.0), Cover::Right);
    }

    #[test]
    fn cleans_seats_and_boarding() {
        assert_eq!(clean_seat(Some(-1)), Some(-1));
        assert_eq!(clean_seat(Some(16)), None);
        assert_eq!(clean_seat(Some(-2)), None);
        assert_eq!(boarding(None, None), None);
        assert_eq!(boarding(Some(3), Some(99)), Some(Boarding { v: Some(3), s: None, d: None }));
        assert_eq!(boarding(None, Some(0)), Some(Boarding { v: None, s: Some(0), d: None }));
        assert_eq!(clean_boarding(Boarding { v: Some(1), s: Some(40), d: Some(40) }), Boarding { v: Some(1), s: None, d: None });
    }

    #[test]
    fn holds_the_exit_after_leaving_a_vehicle() {
        let t0 = Instant::now();
        let mut w = ExitWatch::default();
        let rider = Rider { owner: Some(4), seat: Some(1) };
        assert_eq!(w.update(None, t0), None);
        assert_eq!(w.update(Some(rider), t0), None);
        assert_eq!(w.update(None, t0), Some(rider));
        assert_eq!(w.update(None, t0 + EXIT_HOLD / 2), Some(rider));
        assert_eq!(w.update(None, t0 + EXIT_HOLD + Duration::from_millis(1)), None);
        assert_eq!(w.update(None, t0 + EXIT_HOLD * 3), None);
        assert_eq!(w.update(Some(rider), t0), None);
    }

    #[test]
    fn plans_boarding_by_distance() {
        let free = |s: i32| s != -1;
        assert_eq!(board_plan(3.0, Some(2), 3, free), Board::Task { seat: 2 });
        assert_eq!(board_plan(3.0, None, 3, free), Board::Task { seat: ANY_SEAT });
        assert_eq!(board_plan(3.0, Some(99), 3, free), Board::Task { seat: ANY_SEAT });
        assert_eq!(board_plan(40.0, Some(2), 3, free), Board::Warp { seat: 2 });
        assert_eq!(board_plan(40.0, Some(-1), 3, free), Board::Warp { seat: 0 });
        assert_eq!(board_plan(40.0, None, 3, |_| false), Board::Wait);
        assert_eq!(board_plan(f32::NAN, None, 3, free), Board::Wait);
    }

    #[test]
    fn paces_repeated_tasks() {
        let t0 = Instant::now();
        let mut slot = None;
        assert!(GhostPose::due(&mut slot, DUCK_EVERY, t0));
        assert!(!GhostPose::due(&mut slot, DUCK_EVERY, t0 + Duration::from_millis(100)));
        assert!(GhostPose::due(&mut slot, DUCK_EVERY, t0 + DUCK_EVERY));
    }
}
