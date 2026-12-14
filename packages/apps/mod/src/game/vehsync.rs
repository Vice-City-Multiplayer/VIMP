use super::{App, DRIVER, SEND_EVERY};
use crate::nat;
use crate::vehact::VehSet;
use crate::vehpose::Tracker;
use crate::vehplan::{first_apply, plan, Op};
use crate::vehx::{diff, pack, rgb_bytes, Sender, VehExtras, LIGHT_HEAD, LIGHT_HIGH, LIGHT_LEFT, LIGHT_RIGHT, LIGHT_SIREN};
use crate::vh::Ent;
use crate::vnat;
use std::time::{Duration, Instant};

const SLOW_EVERY: Duration = Duration::from_millis(200);
const WHEELS: i32 = 8;
const WINDOWS: i32 = 8;
const FORCED_LIGHTS: u32 = LIGHT_HEAD | LIGHT_HIGH | LIGHT_LEFT | LIGHT_RIGHT | LIGHT_SIREN;
const SPIN_MIN: f32 = crate::vehpose::WHEEL_SPIN_MIN;

#[derive(Default)]
pub(super) struct LocalVeh {
    veh: Ent,
    sender: Sender,
    tracker: Tracker,
    slow: VehExtras,
    slow_at: Option<Instant>,
    forced: u32,
}

impl LocalVeh {
    pub(super) fn leave(&mut self) {
        self.veh = Ent::NULL;
        self.sender.reset();
        self.tracker.reset();
        self.slow = VehExtras::default();
        self.slow_at = None;
        self.forced = 0;
    }
}

#[derive(Default)]
pub(super) struct GhostVeh {
    model: String,
    known: VehExtras,
    applied: VehExtras,
    bound: Ent,
}

impl GhostVeh {
    pub(super) fn learn(&mut self, model: &str, x: Option<&VehExtras>) {
        if self.model != model {
            self.model = model.to_string();
            self.known = VehExtras::default();
        }
        if let Some(x) = x {
            self.known.merge(&x.sanitized());
        }
    }

    pub(super) fn drive(&mut self, veh: Ent) {
        if self.bound != veh {
            self.bound = veh;
            self.applied = first_apply(&self.known);
            vnat::prepare_ghost(veh);
        }
        for op in plan(&self.applied, &self.known, true) {
            apply(veh, &op);
        }
        let change = diff(&self.applied, &self.known);
        self.applied.merge(&change);
        if let Some(sa) = self.known.sa {
            vnat::steer(veh, sa);
        }
        if let Some(ws) = self.known.ws.filter(|ws| ws.abs() >= SPIN_MIN) {
            vnat::spin(veh, ws);
        }
    }
}

fn apply(v: Ent, op: &Op) {
    match op {
        Op::Door { i, open } => vnat::door(v, *i, *open),
        Op::DoorBroken(i) => vnat::break_door(v, *i),
        Op::Tyre { i, burst } => vnat::tyre(v, *i, *burst),
        Op::Window(i) => vnat::break_window(v, *i),
        Op::Body(h) => vnat::set_body_health(v, *h),
        Op::Engine(h) => vnat::set_engine_health(v, *h),
        Op::EngineOn(on) => vnat::engine_on(v, *on),
        Op::Lights(on) => vnat::headlights(v, *on),
        Op::HighBeam(on) => vnat::high_beam(v, *on),
        Op::Indicator { left, on } => vnat::indicator(v, *left, *on),
        Op::Siren(on) => vnat::siren(v, *on),
        Op::Handbrake(on) => vnat::handbrake(v, *on),
        Op::Colours(c) => vnat::set_colours(v, *c),
        Op::Rgb(k) => {
            if let (Some(a), Some(b)) = (rgb_bytes(&k[0]), rgb_bytes(&k[1])) {
                vnat::set_custom_colours(v, [a, b]);
            }
        }
        Op::Plate(text) => vnat::set_plate(v, text),
        Op::Livery(n) => vnat::set_livery(v, *n),
        Op::Extras(mask) => vnat::set_extras(v, *mask),
    }
}

fn permille(v: f32) -> f32 {
    if v.is_finite() {
        v.clamp(0.0, 1000.0)
    } else {
        0.0
    }
}

pub(super) fn read_slow(v: Ent) -> VehExtras {
    let (p, s) = vnat::colours(v);
    let doors = vnat::door_count(v);
    let open: Vec<bool> = (0..doors).map(|i| vnat::door_open(v, i)).collect();
    let broken: Vec<bool> = (0..doors).map(|i| vnat::door_broken(v, i)).collect();
    let windows: Vec<bool> = (0..WINDOWS).map(|i| !vnat::window_intact(v, i)).collect();
    let tyres: Vec<bool> = (0..WHEELS).map(|i| vnat::tyre_burst(v, i)).collect();
    VehExtras {
        c: Some([p.clamp(0, 255) as u32, s.clamp(0, 255) as u32]),
        l: Some(if vnat::siren_on(v) { LIGHT_SIREN } else { 0 }),
        d: Some(pack(&open)),
        db: Some(pack(&broken)),
        wn: Some(pack(&windows)),
        ty: Some(pack(&tyres)),
        bh: Some(permille(vnat::body_health(v))),
        eh: Some(permille(vnat::engine_health(v))),
        ..VehExtras::default()
    }
}

impl App {
    pub(super) fn vehicle_extras(&mut self, v: Ent, seat: Option<i32>, now: Instant) -> Option<VehExtras> {
        if seat != Some(DRIVER) {
            self.vx.leave();
            return None;
        }
        if self.connected().is_none() || now - self.last_send < SEND_EVERY {
            return None;
        }
        if self.vx.veh != v {
            self.vx.leave();
            self.vx.veh = v;
        }
        if self.vx.slow_at.is_none_or(|t| now >= t) {
            self.vx.slow = read_slow(v);
            self.vx.slow_at = Some(now + SLOW_EVERY);
        }
        let secs = self.now_ms(now) / 1000.0;
        let r = self.vx.tracker.update(nat::heading(v), vnat::forward_speed(v), secs);
        let mut x = self.vx.slow.clone();
        x.l = Some(x.l.unwrap_or(0) | self.vx.forced | r.lights);
        x.sa = Some(r.steer);
        x.ws = Some(r.wheel_speed);
        self.vx.sender.plan(x)
    }

    pub(super) fn vehicle_set(&mut self, me: Ent, set: &VehSet) {
        let v = Some(nat::vehicle_using(me)).filter(|v| nat::exists(*v));
        let Some(v) = v else {
            self.log("act vehicleset: not in a vehicle");
            return;
        };
        if set.fix {
            vnat::fix(v);
        }
        for op in plan(&read_slow(v), &set.x, false) {
            apply(v, &op);
        }
        if let Some(l) = set.x.l {
            self.vx.forced = l & FORCED_LIGHTS;
        }
        self.vx.sender.reset();
    }
}
