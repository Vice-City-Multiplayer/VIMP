use super::{App, Ghost, DRIVER};
use crate::actions::{self, Act};
use crate::combat::{self, Blow, HitGate, Phase, Step};
use crate::gnat;
use crate::nat::{self, V3};
use crate::pose;
use crate::proto::{self, Out, PlayerState};
use crate::vh::Ent;
use std::time::Instant;

const AIM_DISTANCE: f32 = 80.0;
const GHOST_SHOT_DISTANCE: f32 = 40.0;
const FALLBACK_DAMAGE: f32 = 100.0;
const VEHICLE_AHEAD: f32 = 4.0;

#[derive(Default)]
pub(super) struct Local {
    armour: f32,
    fired: bool,
    dead: bool,
    last_blow: Option<Blow>,
    gate: HitGate,
}

impl Local {
    pub(super) fn sent(&mut self) {
        self.fired = false;
    }
}

pub(super) struct GhostFx {
    phase: Phase,
    armed: Ent,
    held: u64,
    held_ped: Ent,
    last_shot: Option<Instant>,
}

impl Default for GhostFx {
    fn default() -> Self {
        GhostFx { phase: Phase::Alive, armed: Ent::NULL, held: 0, held_ped: Ent::NULL, last_shot: None }
    }
}

fn weapon_wire(hash: u32, bare: u32) -> Option<String> {
    (hash != 0 && hash != bare).then(|| proto::model_hex(u64::from(hash)))
}

impl App {
    pub(super) fn sync_fill(&mut self, me: Ent, st: &mut PlayerState, now: Instant) {
        let max = gnat::max_health(me);
        let dead = nat::is_dead(me);
        self.track_death(dead, now);
        st.hp = Some(if dead { 0.0 } else { combat::to_wire(gnat::health(me), max) });
        st.ar = Some(self.sync.armour);
        st.dead = dead;
        st.w = weapon_wire(gnat::current_weapon(me), gnat::unarmed(me));
        if !dead && gnat::shooting(me) {
            self.sync.fired = true;
        }
        if !dead && (self.sync.fired || gnat::free_aiming()) {
            let (at, rot) = gnat::camera();
            st.aim = Some(combat::aim_point(at, rot, AIM_DISTANCE));
        }
        st.fire = self.sync.fired;
    }

    fn track_death(&mut self, dead: bool, now: Instant) {
        if dead && !self.sync.dead {
            let (by, w) = match combat::killer_of(self.sync.last_blow.as_ref(), now) {
                Some((by, w)) => (Some(by), Some(w)),
                None => (None, None),
            };
            if let Some(conn) = self.conn.as_ref() {
                conn.send(&Out::Dead { by, w: w.as_deref() });
            }
        }
        if !dead && self.sync.dead {
            self.sync.armour = 0.0;
            self.sync.last_blow = None;
        }
        self.sync.dead = dead;
    }

    pub(super) fn on_damage(&mut self, by: u32, w: String, dmg: f32, now: Instant) {
        let me = nat::player_ped();
        if !nat::exists(me) || nat::is_dead(me) || self.connected().is_none() {
            return;
        }
        let max = gnat::max_health(me);
        let before = combat::to_wire(gnat::health(me), max);
        let (hp, ar) = combat::apply_damage(before, self.sync.armour, dmg);
        self.sync.armour = ar;
        if hp != before {
            gnat::set_health(me, combat::from_wire(hp, max));
        }
        self.sync.last_blow = Some(Blow { by, w, at: now });
    }

    fn name_of(&self, id: u32) -> String {
        if self.conn.as_ref().and_then(|c| c.id) == Some(id) {
            return self.connect.name.trim().to_string();
        }
        self.ghosts.get(&id).map_or_else(|| format!("Player {id}"), |g| g.name.clone())
    }

    pub(super) fn on_kill(&mut self, id: u32, by: Option<u32>, w: Option<String>) {
        let victim = self.name_of(id);
        let killer = by.map(|b| self.name_of(b));
        let weapon = w.map(|w| proto::parse_model(&w)).and_then(combat::weapon_name);
        let text = combat::kill_text(killer.as_deref(), &victim, weapon);
        self.system(text);
    }

    pub(super) fn on_act(&mut self, rest: &serde_json::Map<String, serde_json::Value>, now: Instant) {
        let me = nat::player_ped();
        if !nat::exists(me) {
            return;
        }
        let Some(act) = actions::parse(rest) else {
            self.log(&format!("ignored act: {}", serde_json::Value::Object(rest.clone())));
            return;
        };
        match act {
            Act::Notify(text) => nat::notify(&text),
            Act::Tp { p, h } => self.warp(me, V3::from_arr(p), h.unwrap_or_else(|| nat::heading(me)), now),
            Act::Health { hp, ar } => {
                if let Some(hp) = hp {
                    gnat::set_health(me, combat::from_wire(hp, gnat::max_health(me)));
                }
                if let Some(ar) = ar {
                    self.sync.armour = ar;
                }
            }
            Act::Weapon { w, ammo, equip } => {
                let got = gnat::give_weapon(me, w);
                gnat::set_ammo(me, w, ammo);
                if equip {
                    gnat::equip(me, w);
                }
                self.log(&format!("act weapon {w:x} x{ammo}: ped has it {got}"));
            }
            Act::Strip => gnat::strip(me),
            Act::Freeze(on) => nat::freeze(self.control_target(me), on),
            Act::Vehicle { m, p, h } => self.give_vehicle(me, m, p, h),
            Act::Revive { p, h } => self.revive(me, p, h, now),
            Act::Kill => gnat::set_health(me, 0),
            Act::Look(look) => self.look_forced(look),
            Act::VehicleSet(set) => self.vehicle_set(me, &set),
        }
    }

    fn control_target(&self, me: Ent) -> Ent {
        if nat::on_foot(me) {
            return me;
        }
        Some(nat::vehicle_using(me)).filter(|v| nat::exists(*v)).unwrap_or(me)
    }

    fn give_vehicle(&mut self, me: Ent, model: u64, at: Option<[f32; 3]>, heading: Option<f32>) {
        if !nat::can_spawn() {
            self.log("act vehicle: this game build cannot spawn");
            return;
        }
        let here = nat::coords(me);
        let h = heading.unwrap_or_else(|| nat::heading(me));
        let spot = at.unwrap_or_else(|| combat::forward_point(here.arr(), h, VEHICLE_AHEAD));
        match nat::spawn_vehicle(model, V3::from_arr(spot), h) {
            Some(v) => nat::put_in_vehicle(me, v, DRIVER),
            None => self.log(&format!("act vehicle: model {model:x} did not spawn")),
        }
    }

    fn revive(&mut self, me: Ent, at: Option<[f32; 3]>, heading: Option<f32>, now: Instant) {
        gnat::resurrect(me);
        gnat::set_health(me, gnat::max_health(me));
        nat::clear_tasks_now(me);
        self.sync.armour = 0.0;
        self.was_dead = false;
        self.want_spawn = false;
        if let Some(p) = at {
            self.warp(me, V3::from_arr(p), heading.unwrap_or_else(|| nat::heading(me)), now);
        }
    }

    pub(super) fn sync_ghosts(&mut self, now: Instant) {
        let t = self.now_ms(now);
        let me = nat::player_ped();
        let can_hit = nat::exists(me) && !nat::is_dead(me);
        let reference = if can_hit { gnat::max_health(me) } else { 0 };
        let mut mine: Option<u32> = None;
        let mut hits: Vec<(u32, u32, f32, bool, Option<f64>)> = Vec::new();
        for (id, g) in self.ghosts.iter_mut() {
            let Some(s) = g.buf.sample(t) else { continue };
            if !ghost_alive(g, s.st.dead, now) {
                continue;
            }
            if let Some(st) = (!g.ped.is_null() && nat::exists(g.ped)).then_some(&s.st) {
                ghost_weapon_and_fire(g, st, now);
                if can_hit && self.sync.gate.ready(*id, now) {
                    if let Some((dmg, head)) = ghost_damage(g.ped, me, reference) {
                        let w = *mine.get_or_insert_with(|| gnat::current_weapon(me));
                        hits.push((*id, w, dmg, head, g.buf.shot_time(t)));
                        self.sync.gate.mark(*id, now);
                    }
                }
            }
        }
        if let Some(conn) = self.conn.as_ref() {
            for (id, w, dmg, head, shot) in hits {
                let ts = shot.map(|s| conn.bound_shot(now, s).max(0.0));
                conn.send(&Out::Hit { id, w: &proto::model_hex(u64::from(w)), dmg, head, ts });
            }
        }
    }

    pub(super) fn forget_hits(&mut self, id: u32) {
        self.sync.gate.forget(id);
    }
}

fn ghost_alive(g: &mut Ghost, dead: bool, now: Instant) -> bool {
    let (phase, step) = combat::death_step(g.fx.phase, dead, now);
    g.fx.phase = phase;
    match step {
        Step::Kill => {
            if !g.ped.is_null() && nat::exists(g.ped) {
                nat::clear_tasks_now(g.ped);
                gnat::let_die(g.ped);
            }
        }
        Step::Remove => g.remove(),
        Step::Nothing => {}
    }
    !dead
}

fn ghost_weapon_and_fire(g: &mut Ghost, st: &PlayerState, now: Instant) {
    if g.fx.armed != g.ped {
        gnat::arm_ghost(g.ped);
        g.fx.armed = g.ped;
        g.fx.held = 0;
        g.fx.held_ped = Ent::NULL;
    }
    let want = st.w.as_deref().map_or(0, proto::parse_model);
    if g.fx.held_ped != g.ped || g.fx.held != want {
        if want != 0 {
            let got = gnat::give_weapon(g.ped, want);
            gnat::equip(g.ped, want);
            nat::log_line(&format!("VIMP ghost {} weapon {want:x}: has it {got}", g.name));
        } else if g.fx.held != 0 {
            let bare = u64::from(gnat::unarmed(g.ped));
            if bare != 0 {
                gnat::equip(g.ped, bare);
            }
        }
        g.fx.held = want;
        g.fx.held_ped = g.ped;
    }
    if st.fire && want != 0 && pose::may_fire(st.a) && combat::shot_due(g.fx.last_shot, now) {
        g.fx.last_shot = Some(now);
        let at = nat::coords(g.ped).arr();
        let aim = st.aim.unwrap_or_else(|| combat::forward_point(at, st.h, GHOST_SHOT_DISTANCE));
        gnat::shoot_bullet(combat::muzzle(at, aim), aim, want, g.ped);
    }
}

fn ghost_damage(ghost: Ent, me: Ent, reference: i32) -> Option<(f32, bool)> {
    let drop = gnat::GHOST_HEALTH - gnat::health(ghost);
    let by_me = gnat::damaged_by(ghost, me);
    if drop <= 0 && !by_me {
        return None;
    }
    let head = by_me && gnat::last_damage_bone(ghost) == Some(gnat::HEAD_BONE);
    gnat::set_health(ghost, gnat::GHOST_HEALTH);
    gnat::clear_damage(ghost);
    if !by_me {
        return None;
    }
    let dmg = combat::damage_from_drop(drop, reference);
    Some((if dmg > 0.0 { dmg } else { FALLBACK_DAMAGE }, head))
}
