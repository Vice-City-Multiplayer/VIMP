use super::{App, Ghost};
use crate::gnat;
use crate::motion;
use crate::nat::{self, V3};
use crate::pose::{self, Board, GhostPose, Rider};
use crate::posenat;
use crate::proto::{Action, PlayerState};
use crate::vh::Ent;
use std::collections::HashMap;
use std::time::Instant;

const MOVING: f32 = 0.3;
const LOOK_DISTANCE: f32 = 30.0;
const SNAP: f32 = 0.6;

#[derive(Default)]
pub(super) struct Local {
    exit: pose::ExitWatch,
    last: Option<Action>,
}

impl App {
    pub(super) fn pose_fill(&mut self, me: Ent, st: &mut PlayerState, now: Instant) {
        let Some(base) = st.a else {
            self.pose_riding(st, now);
            return;
        };
        let aiming = gnat::free_aiming() || st.fire;
        let read = posenat::read(me, aiming);
        let mut flags = read.flags;
        let rider = self.pose.exit.update(None, now);
        flags.exiting = rider.is_some();
        flags.in_cover = flags.in_cover && !flags.entering;
        let picked = pose::pick(flags);
        let action = pose::overlay(base, picked);
        st.a = Some(action);
        match action {
            Action::Aim | Action::Reload | Action::Cover if aiming || read.aiming_from_cover => {
                st.ab = Some(pose::wire_pitch(posenat::camera_pitch()));
            }
            _ => {}
        }
        if action == Action::Cover {
            let rel = pose::relative_yaw(gnat::camera().1[2], st.h);
            st.cv = Some(pose::cover_side(flags.ducking, read.aiming_from_cover || aiming, rel));
        }
        if action == Action::Enter {
            let (veh, seat) = posenat::entering(me);
            let owner = (!veh.is_null()).then(|| motion::owner_of(veh, nat::coords(veh), nat::model(veh), &self.ghost_vehicles())).flatten();
            st.bd = pose::boarding(owner, seat);
        }
        if action == Action::Exit {
            st.bd = rider.and_then(|r| pose::boarding(r.owner, r.seat));
        }
        if !pose::may_fire(Some(action)) {
            st.fire = false;
        }
        self.pose_note(action);
    }

    fn pose_riding(&mut self, st: &PlayerState, now: Instant) {
        let riding = st.veh.as_ref().map(|v| Rider { owner: v.o, seat: v.s });
        self.pose.exit.update(riding, now);
    }

    fn pose_note(&mut self, action: Action) {
        if self.pose.last != Some(action) {
            if pose::layer_of(action) != pose::Layer::Plain {
                nat::log_line(&format!("VIMP pose local {action:?}"));
            }
            self.pose.last = Some(action);
        }
    }
}

pub(super) fn apply(g: &mut Ghost, st: &PlayerState, action: Action, hosts: &HashMap<u32, Ent>, speed: f32, error: f32, now: Instant) -> bool {
    let prev = g.motion;
    let changed = prev != Some(action);
    let pos = V3::from_arr(st.p);
    if changed {
        if pose::needs_clear(prev, action) {
            nat::clear_tasks(g.ped);
            g.task_at = None;
            g.pose.reset();
        }
        if let Some(on) = pose::action_mode(prev, action) {
            posenat::action_mode(g.ped, on);
        }
        if pose::layer_of(action) != pose::Layer::Plain {
            nat::log_line(&format!("VIMP ghost {} pose {action:?}", g.name));
        }
    }
    let handled = match action {
        Action::Cover => cover(g, st, pos, error, changed),
        Action::Crouch if speed < MOVING => crouch(g, pos, error, now),
        Action::Enter => enter(g, st, hosts, changed),
        Action::Ragdoll => {
            snap(g.ped, pos, error);
            true
        }
        Action::Aim | Action::Reload | Action::Melee => {
            aim(g, st, pos, action, changed, now);
            false
        }
        _ => false,
    };
    if handled {
        g.motion = Some(action);
        if !matches!(action, Action::Cover | Action::Enter | Action::Ragdoll) {
            nat::set_heading(g.ped, st.h);
        }
    }
    handled
}

fn snap(ped: Ent, pos: V3, error: f32) {
    if error > SNAP {
        nat::set_coords(ped, pos);
    }
}

fn cover(g: &mut Ghost, st: &PlayerState, pos: V3, error: f32, changed: bool) -> bool {
    if changed || g.pose.cover != st.cv {
        snap(g.ped, pos, error + SNAP);
        nat::set_heading(g.ped, st.h);
        posenat::into_cover(g.ped, pos, st.cv);
        g.pose.cover = st.cv;
    } else {
        snap(g.ped, pos, error);
    }
    true
}

fn crouch(g: &mut Ghost, pos: V3, error: f32, now: Instant) -> bool {
    snap(g.ped, pos, error);
    if GhostPose::due(&mut g.pose.duck_at, pose::DUCK_EVERY, now) {
        posenat::duck(g.ped);
    }
    true
}

fn enter(g: &mut Ghost, st: &PlayerState, hosts: &HashMap<u32, Ent>, changed: bool) -> bool {
    let bd = st.bd.map(pose::clean_boarding).unwrap_or_default();
    let Some(host) = bd.v.and_then(|v| hosts.get(&v).copied()).filter(|h| nat::exists(*h)) else { return false };
    if changed || !g.pose.board_done {
        g.pose.board_done = true;
        let dist = nat::coords(g.ped).dist(nat::coords(host));
        match pose::board_plan(dist, bd.s, nat::max_passengers(host), |s| nat::seat_free(host, s)) {
            Board::Task { seat } => posenat::enter_vehicle(g.ped, host, seat),
            Board::Warp { seat } => {
                nat::put_in_vehicle(g.ped, host, seat);
                g.shared = Some((host, seat));
            }
            Board::Wait => return false,
        }
    }
    true
}

fn aim(g: &mut Ghost, st: &PlayerState, pos: V3, action: Action, changed: bool, now: Instant) {
    if action == Action::Reload && changed {
        posenat::reload(g.ped);
    }
    if GhostPose::due(&mut g.pose.look_at, pose::LOOK_EVERY, now) {
        let target = st.aim.unwrap_or_else(|| pose::aim_target(pos.arr(), st.h, st.ab.unwrap_or(0.0), LOOK_DISTANCE));
        posenat::look_at(g.ped, V3::from_arr(target));
    }
}

pub(super) fn leave(g: &mut Ghost, now: Instant) -> bool {
    let veh = match g.shared {
        Some((host, _)) => host,
        None => g.veh,
    };
    if veh.is_null() || !nat::exists(veh) {
        return false;
    }
    let until = *g.pose.leaving.get_or_insert_with(|| {
        posenat::leave_vehicle(g.ped, veh);
        nat::log_line(&format!("VIMP ghost {} leaves its vehicle", g.name));
        now + pose::LEAVE_FOR
    });
    now < until
}
