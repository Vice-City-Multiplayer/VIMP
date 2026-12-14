use crate::nat::V3;
use crate::proto::{Action, VehState};
use crate::vh::Ent;

pub const DRIVER: i32 = -1;
const MOVING_SPEED: f32 = 0.3;
const WALK_SPEED: f32 = 1.6;
const RUN_SPEED: f32 = 4.5;
const SPRINT_SPEED: f32 = 6.5;
const WALK_BLEND: f32 = 1.0;
const RUN_BLEND: f32 = 2.0;
const SPRINT_BLEND: f32 = 3.0;
const TELEPORT_DIST: f32 = 3.0;
const IDLE_SNAP: f32 = 0.6;
const LEAD_SECS: f32 = 0.5;
const MAX_LEAD: f32 = 4.0;
const OWNER_RANGE: f32 = 2.5;
const MAX_SEAT: i32 = 15;

#[derive(Clone, Copy, Default, Debug, PartialEq, Eq)]
pub struct Flags {
    pub climbing: bool,
    pub swimming: bool,
    pub jumping: bool,
    pub falling: bool,
    pub sprinting: bool,
    pub running: bool,
    pub walking: bool,
}

pub fn choose_action(f: Flags, speed: f32) -> Action {
    if f.climbing {
        Action::Climb
    } else if f.swimming {
        Action::Swim
    } else if f.jumping {
        Action::Jump
    } else if f.falling {
        Action::Fall
    } else if f.sprinting {
        Action::Sprint
    } else if f.running {
        Action::Run
    } else if f.walking {
        Action::Walk
    } else if speed >= SPRINT_SPEED {
        Action::Sprint
    } else if speed >= RUN_SPEED {
        Action::Run
    } else if speed >= MOVING_SPEED {
        Action::Walk
    } else {
        Action::Idle
    }
}

pub fn speed_blend(speed: f32) -> f32 {
    if speed < MOVING_SPEED {
        0.0
    } else if speed <= WALK_SPEED {
        WALK_BLEND
    } else if speed <= RUN_SPEED {
        WALK_BLEND + (speed - WALK_SPEED) / (RUN_SPEED - WALK_SPEED) * (RUN_BLEND - WALK_BLEND)
    } else if speed <= SPRINT_SPEED {
        RUN_BLEND + (speed - RUN_SPEED) / (SPRINT_SPEED - RUN_SPEED) * (SPRINT_BLEND - RUN_BLEND)
    } else {
        SPRINT_BLEND
    }
}

fn moving(speed: f32, cap: f32) -> f32 {
    speed_blend(speed).min(cap)
}

pub fn blend_ratio(action: Action, speed: f32) -> f32 {
    match action {
        Action::Walk => WALK_BLEND,
        Action::Run => RUN_BLEND,
        Action::Sprint => SPRINT_BLEND,
        Action::Swim => speed_blend(speed).min(RUN_BLEND),
        Action::Crouch => moving(speed, WALK_BLEND),
        Action::Aim | Action::Reload | Action::Melee | Action::Enter => moving(speed, RUN_BLEND),
        Action::Roll => SPRINT_BLEND,
        Action::Idle | Action::Jump | Action::Fall | Action::Climb | Action::Cover | Action::Exit | Action::Ragdoll => 0.0,
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Step {
    Teleport,
    Stand { snap: bool },
    Move { blend: f32, retask: bool },
    Jump,
    Climb,
    Airborne,
}

pub fn plan(action: Action, prev: Option<Action>, error: f32, speed: f32, retask_due: bool) -> Step {
    if error > TELEPORT_DIST {
        return Step::Teleport;
    }
    let changed = prev != Some(action);
    match action {
        Action::Jump if changed => Step::Jump,
        Action::Climb if changed => Step::Climb,
        Action::Jump | Action::Climb | Action::Fall => Step::Airborne,
        _ => {
            let blend = blend_ratio(action, speed);
            if blend <= 0.0 {
                Step::Stand { snap: error > IDLE_SNAP }
            } else {
                Step::Move { blend, retask: retask_due || changed }
            }
        }
    }
}

pub fn lead_target(pos: V3, vel: V3) -> V3 {
    let lead = V3::new(vel.x * LEAD_SECS, vel.y * LEAD_SECS, 0.0);
    let len = (lead.x * lead.x + lead.y * lead.y).sqrt();
    let k = if len > MAX_LEAD { MAX_LEAD / len } else { 1.0 };
    V3::new(pos.x + lead.x * k, pos.y + lead.y * k, pos.z)
}

pub fn find_seat(max_passengers: i32, is_me: impl Fn(i32) -> bool) -> Option<i32> {
    (DRIVER..max_passengers.clamp(0, MAX_SEAT)).find(|seat| is_me(*seat))
}

pub struct Candidate {
    pub id: u32,
    pub veh: Ent,
    pub pos: V3,
    pub model: u64,
}

pub fn owner_of(veh: Ent, pos: V3, model: u64, ghosts: &[Candidate]) -> Option<u32> {
    if let Some(c) = ghosts.iter().find(|c| !veh.is_null() && c.veh == veh) {
        return Some(c.id);
    }
    ghosts
        .iter()
        .filter(|c| c.model == model && c.pos.dist(pos) < OWNER_RANGE)
        .min_by(|a, b| a.pos.dist(pos).total_cmp(&b.pos.dist(pos)))
        .map(|c| c.id)
}

pub fn seat_report(seat: Option<i32>, owner: Option<u32>) -> (Option<u32>, Option<i32>) {
    match seat {
        Some(DRIVER) => (None, Some(DRIVER)),
        Some(s) => (owner, Some(s)),
        None => (None, None),
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ride {
    Own { seat: i32 },
    Shared { owner: u32, seat: i32 },
}

pub fn ride_of(v: &VehState, self_id: u32) -> Ride {
    match (v.o, v.s) {
        (Some(owner), Some(seat)) if owner != self_id && (0..=MAX_SEAT).contains(&seat) => Ride::Shared { owner, seat },
        (_, Some(seat)) if (DRIVER..=MAX_SEAT).contains(&seat) => Ride::Own { seat },
        _ => Ride::Own { seat: DRIVER },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn action_follows_the_flags_in_order() {
        let all = Flags { climbing: true, swimming: true, jumping: true, falling: true, sprinting: true, running: true, walking: true };
        assert_eq!(choose_action(all, 0.0), Action::Climb);
        assert_eq!(choose_action(Flags { climbing: false, ..all }, 0.0), Action::Swim);
        assert_eq!(choose_action(Flags { jumping: true, falling: true, ..Flags::default() }, 0.0), Action::Jump);
        assert_eq!(choose_action(Flags { falling: true, sprinting: true, ..Flags::default() }, 9.0), Action::Fall);
        assert_eq!(choose_action(Flags { sprinting: true, ..Flags::default() }, 0.0), Action::Sprint);
        assert_eq!(choose_action(Flags { running: true, ..Flags::default() }, 0.0), Action::Run);
        assert_eq!(choose_action(Flags { walking: true, ..Flags::default() }, 0.0), Action::Walk);
    }

    #[test]
    fn action_falls_back_to_speed() {
        let none = Flags::default();
        assert_eq!(choose_action(none, 0.0), Action::Idle);
        assert_eq!(choose_action(none, 0.2), Action::Idle);
        assert_eq!(choose_action(none, 1.0), Action::Walk);
        assert_eq!(choose_action(none, 5.0), Action::Run);
        assert_eq!(choose_action(none, 7.0), Action::Sprint);
    }

    #[test]
    fn speed_maps_to_blend_ratio() {
        assert_eq!(speed_blend(0.1), 0.0);
        assert_eq!(speed_blend(1.0), WALK_BLEND);
        assert!((speed_blend((WALK_SPEED + RUN_SPEED) / 2.0) - 1.5).abs() < 1e-4);
        assert_eq!(speed_blend(RUN_SPEED), RUN_BLEND);
        assert!((speed_blend((RUN_SPEED + SPRINT_SPEED) / 2.0) - 2.5).abs() < 1e-4);
        assert_eq!(speed_blend(20.0), SPRINT_BLEND);
        assert_eq!(blend_ratio(Action::Walk, 9.0), WALK_BLEND);
        assert_eq!(blend_ratio(Action::Sprint, 0.0), SPRINT_BLEND);
        assert_eq!(blend_ratio(Action::Swim, 20.0), RUN_BLEND);
        assert_eq!(blend_ratio(Action::Swim, 0.0), 0.0);
        assert_eq!(blend_ratio(Action::Idle, 5.0), 0.0);
        assert_eq!(blend_ratio(Action::Crouch, 9.0), WALK_BLEND);
        assert_eq!(blend_ratio(Action::Crouch, 0.0), 0.0);
        assert_eq!(blend_ratio(Action::Aim, 9.0), RUN_BLEND);
        assert_eq!(blend_ratio(Action::Aim, 1.0), WALK_BLEND);
        assert_eq!(blend_ratio(Action::Roll, 0.0), SPRINT_BLEND);
        assert_eq!(blend_ratio(Action::Cover, 5.0), 0.0);
    }

    #[test]
    fn plans_the_ghost_step() {
        assert_eq!(plan(Action::Walk, Some(Action::Walk), 10.0, 1.0, false), Step::Teleport);
        assert_eq!(plan(Action::Run, Some(Action::Walk), 0.5, 4.0, false), Step::Move { blend: RUN_BLEND, retask: true });
        assert_eq!(plan(Action::Run, Some(Action::Run), 0.5, 4.0, false), Step::Move { blend: RUN_BLEND, retask: false });
        assert_eq!(plan(Action::Run, Some(Action::Run), 0.5, 4.0, true), Step::Move { blend: RUN_BLEND, retask: true });
        assert_eq!(plan(Action::Idle, Some(Action::Run), 0.2, 0.0, false), Step::Stand { snap: false });
        assert_eq!(plan(Action::Idle, Some(Action::Idle), 1.0, 0.0, false), Step::Stand { snap: true });
        assert_eq!(plan(Action::Jump, Some(Action::Run), 0.5, 4.0, false), Step::Jump);
        assert_eq!(plan(Action::Jump, Some(Action::Jump), 0.5, 4.0, false), Step::Airborne);
        assert_eq!(plan(Action::Climb, None, 1.0, 0.0, false), Step::Climb);
        assert_eq!(plan(Action::Fall, Some(Action::Jump), 2.0, 8.0, false), Step::Airborne);
        assert_eq!(plan(Action::Swim, Some(Action::Swim), 0.1, 0.0, false), Step::Stand { snap: false });
        assert_eq!(plan(Action::Crouch, Some(Action::Run), 0.1, 2.0, false), Step::Move { blend: WALK_BLEND, retask: true });
        assert_eq!(plan(Action::Aim, Some(Action::Aim), 0.1, 0.0, false), Step::Stand { snap: false });
        assert_eq!(plan(Action::Cover, Some(Action::Aim), 2.0, 0.0, false), Step::Stand { snap: true });
    }

    #[test]
    fn leads_along_the_velocity() {
        let t = lead_target(V3::new(1.0, 2.0, 3.0), V3::new(2.0, 0.0, 5.0));
        assert_eq!(t, V3::new(2.0, 2.0, 3.0));
        let far = lead_target(V3::default(), V3::new(0.0, 100.0, 0.0));
        assert!((far.y - MAX_LEAD).abs() < 1e-4);
    }

    #[test]
    fn finds_the_local_seat() {
        assert_eq!(find_seat(3, |s| s == DRIVER), Some(DRIVER));
        assert_eq!(find_seat(3, |s| s == 2), Some(2));
        assert_eq!(find_seat(3, |s| s == 3), None);
        assert_eq!(find_seat(0, |s| s == DRIVER), Some(DRIVER));
        assert_eq!(find_seat(0, |s| s == 0), None);
        assert_eq!(find_seat(99, |s| s == 20), None);
    }

    fn ent(a: u64) -> Ent {
        Ent { a, b: 1 }
    }

    #[test]
    fn resolves_the_owner() {
        let ghosts = [
            Candidate { id: 4, veh: ent(10), pos: V3::new(0.0, 0.0, 0.0), model: 7 },
            Candidate { id: 5, veh: ent(11), pos: V3::new(1.0, 0.0, 0.0), model: 7 },
        ];
        assert_eq!(owner_of(ent(11), V3::new(50.0, 0.0, 0.0), 1, &ghosts), Some(5));
        assert_eq!(owner_of(ent(99), V3::new(0.2, 0.0, 0.0), 7, &ghosts), Some(4));
        assert_eq!(owner_of(ent(99), V3::new(0.9, 0.0, 0.0), 7, &ghosts), Some(5));
        assert_eq!(owner_of(ent(99), V3::new(0.2, 0.0, 0.0), 8, &ghosts), None);
        assert_eq!(owner_of(ent(99), V3::new(9.0, 0.0, 0.0), 7, &ghosts), None);
        assert_eq!(owner_of(Ent::NULL, V3::new(50.0, 0.0, 0.0), 7, &[Candidate { id: 1, veh: Ent::NULL, pos: V3::default(), model: 7 }]), None);
    }

    #[test]
    fn reports_the_seat() {
        assert_eq!(seat_report(Some(DRIVER), Some(4)), (None, Some(DRIVER)));
        assert_eq!(seat_report(Some(1), Some(4)), (Some(4), Some(1)));
        assert_eq!(seat_report(Some(0), None), (None, Some(0)));
        assert_eq!(seat_report(None, Some(4)), (None, None));
    }

    fn veh(o: Option<u32>, s: Option<i32>) -> VehState {
        VehState { m: "1".into(), p: [0.0; 3], r: [0.0; 3], o, s, x: None }
    }

    #[test]
    fn chooses_the_ride() {
        assert_eq!(ride_of(&veh(None, None), 2), Ride::Own { seat: DRIVER });
        assert_eq!(ride_of(&veh(None, Some(DRIVER)), 2), Ride::Own { seat: DRIVER });
        assert_eq!(ride_of(&veh(None, Some(1)), 2), Ride::Own { seat: 1 });
        assert_eq!(ride_of(&veh(Some(4), Some(1)), 2), Ride::Shared { owner: 4, seat: 1 });
        assert_eq!(ride_of(&veh(Some(2), Some(1)), 2), Ride::Own { seat: 1 });
        assert_eq!(ride_of(&veh(Some(4), Some(DRIVER)), 2), Ride::Own { seat: DRIVER });
        assert_eq!(ride_of(&veh(Some(4), None), 2), Ride::Own { seat: DRIVER });
        assert_eq!(ride_of(&veh(None, Some(40)), 2), Ride::Own { seat: DRIVER });
    }
}
