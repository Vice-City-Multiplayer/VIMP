use crate::entbuf::{self, Budget, EntBuf, Edge, Mode, StateGate, Tracker};
use crate::nat::{self, V3};
use crate::predict::Smoother;
use crate::proto::{self, EntSnap, EntState};
use crate::vh::Ent;
use std::collections::HashMap;
use std::time::{Duration, Instant};

const SPAWN_RETRY: Duration = Duration::from_secs(5);
const MAX_ENTITIES: usize = 192;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    Veh,
    Ped,
    Obj,
}

pub fn kind_of(ty: &str) -> Option<Kind> {
    match ty {
        "veh" => Some(Kind::Veh),
        "ped" => Some(Kind::Ped),
        "obj" => Some(Kind::Obj),
        _ => None,
    }
}

pub struct Made<'a> {
    pub id: u32,
    pub ty: &'a str,
    pub m: &'a str,
    pub p: [f32; 3],
    pub r: [f32; 3],
    pub fixed: bool,
    pub driver: Option<u32>,
}

#[derive(Debug, PartialEq)]
pub enum Outgoing {
    State { id: u32, g: u32, st: EntState },
    Drive { id: u32, on: bool },
}

struct Item {
    kind: Kind,
    model: u64,
    mode: Mode,
    buf: EntBuf,
    anchor: EntState,
    handle: Ent,
    retry_at: Option<Instant>,
    gen: u32,
    smooth: Smoother,
    gate: StateGate,
    tracker: Tracker,
    driven: bool,
    warned: bool,
}

impl Item {
    fn remove(&mut self) {
        nat::delete(&mut self.handle);
    }

    fn here(&self) -> EntState {
        self.buf.newest().cloned().unwrap_or_else(|| self.anchor.clone())
    }
}

#[derive(Default)]
pub struct Entities {
    items: HashMap<u32, Item>,
    wanted: HashMap<u32, u32>,
    budget: Budget,
    driving: Option<u32>,
}

impl Entities {
    #[cfg(test)]
    pub fn len(&self) -> usize {
        self.items.len()
    }

    pub fn clear(&mut self) {
        for item in self.items.values_mut() {
            item.remove();
        }
        self.items.clear();
        self.wanted.clear();
        self.driving = None;
    }

    pub fn create(&mut self, made: Made) {
        let Made { id, ty, m, p, r, fixed, driver } = made;
        let Some(kind) = kind_of(ty) else { return };
        if self.items.len() >= MAX_ENTITIES && !self.items.contains_key(&id) {
            return;
        }
        if let Some(mut old) = self.items.remove(&id) {
            old.remove();
        }
        let mode = if !fixed && self.wanted.contains_key(&id) { Mode::Owned } else { Mode::Ghost };
        let gen = self.wanted.remove(&id).unwrap_or(0);
        self.items.insert(
            id,
            Item {
                kind,
                model: proto::parse_model(m),
                mode,
                buf: EntBuf::default(),
                anchor: EntState { p, r, v: None, w: None },
                handle: Ent::NULL,
                retry_at: None,
                gen,
                smooth: Smoother::default(),
                gate: StateGate::default(),
                tracker: Tracker::default(),
                driven: driver.is_some(),
                warned: false,
            },
        );
    }

    pub fn delete(&mut self, id: u32) {
        self.wanted.remove(&id);
        if let Some(mut item) = self.items.remove(&id) {
            item.remove();
        }
    }

    pub fn snaps(&mut self, ts: Option<f64>, list: Vec<EntSnap>, now: f64) {
        for snap in list {
            let Some(item) = self.items.get_mut(&snap.id) else { continue };
            item.driven = snap.dr.is_some();
            if let Some(g) = snap.g {
                item.gen = g;
            }
            if snap.tp {
                teleport(item, snap.st, now);
            } else if item.mode == Mode::Ghost {
                item.buf.push(now, ts, snap.st);
            }
        }
    }

    pub fn control(&mut self, id: u32, own: bool, g: u32, now: f64) {
        let Some(item) = self.items.get_mut(&id) else {
            if own {
                self.wanted.insert(id, g);
            } else {
                self.wanted.remove(&id);
            }
            return;
        };
        item.gen = g;
        let (mode, edge) = entbuf::on_control(item.mode, own);
        item.mode = mode;
        item.gate.clear();
        item.tracker.clear();
        if edge == Edge::Release {
            let state = read_live(item).unwrap_or_else(|| item.here());
            item.smooth.seed(state.p, state.r[2], now);
            item.anchor = state;
            item.buf.clear();
        }
        if edge == Edge::Take {
            item.anchor = item.buf.sample(now).map_or_else(|| item.here(), |s| s.st);
        }
    }

    pub fn tick(&mut self, now: Instant, t: f64, local_veh: Ent, spawned: &mut bool, out: &mut Vec<Outgoing>) {
        self.budget.refill(t);
        let mut driving = None;
        let mut owned: Vec<u32> = Vec::new();
        for (id, item) in self.items.iter_mut() {
            let local = !local_veh.is_null() && item.handle == local_veh;
            if local && item.kind == Kind::Veh {
                driving = Some(*id);
            }
            if item.mode == Mode::Owned {
                owned.push(*id);
            } else if !local {
                run_ghost(item, t, now, spawned);
            }
        }
        if driving != self.driving {
            out.extend(self.driving.map(|id| Outgoing::Drive { id, on: false }));
            out.extend(driving.map(|id| Outgoing::Drive { id, on: true }));
            self.driving = driving;
        }
        owned.sort_by(|a, b| self.items[b].gate.age(t).total_cmp(&self.items[a].gate.age(t)));
        for id in owned {
            let Some(item) = self.items.get_mut(&id) else { continue };
            if let Some(state) = run_owned(item, t, now, spawned) {
                if self.budget.take() {
                    item.gate.mark(t, state.p, state.r);
                    out.push(Outgoing::State { id, g: item.gen, st: state });
                }
            }
        }
    }
}

fn teleport(item: &mut Item, st: EntState, now: f64) {
    item.buf.clear();
    item.smooth.reset();
    item.gate.clear();
    item.tracker.clear();
    item.anchor = st.clone();
    if item.mode == Mode::Owned && !item.handle.is_null() && nat::exists(item.handle) {
        place(item, &st);
        nat::set_velocity(item.handle, V3::default());
        item.smooth.seed(st.p, st.r[2], now);
    }
}

fn read_live(item: &Item) -> Option<EntState> {
    (!item.handle.is_null() && nat::exists(item.handle)).then(|| EntState { p: nat::coords(item.handle).arr(), r: nat::rotation(item.handle).arr(), v: None, w: None })
}

fn place(item: &Item, st: &EntState) {
    nat::set_coords(item.handle, V3::from_arr(st.p));
    match item.kind {
        Kind::Veh => nat::set_rotation(item.handle, V3::from_arr(st.r)),
        _ => nat::set_heading(item.handle, st.r[2]),
    }
}

fn ensure_spawned(item: &mut Item, st: &EntState, now: Instant, spawned: &mut bool) -> bool {
    if !item.handle.is_null() && nat::exists(item.handle) {
        return true;
    }
    item.handle = Ent::NULL;
    if item.kind == Kind::Obj {
        if !item.warned {
            item.warned = true;
            nat::log_line("VIMP entity: objects cannot be spawned by this host, skipped");
        }
        return false;
    }
    if *spawned || item.model == 0 || item.retry_at.is_some_and(|t| now < t) || !nat::can_spawn() {
        return false;
    }
    *spawned = true;
    let at = V3::from_arr(st.p);
    let made = match item.kind {
        Kind::Veh => nat::spawn_vehicle(item.model, at, st.r[2]),
        _ => nat::spawn_ped(item.model, at, st.r[2]),
    };
    match made {
        Some(e) => {
            nat::make_ghost(e, item.kind == Kind::Ped);
            if item.kind == Kind::Veh {
                nat::open_for_passengers(e);
            }
            item.handle = e;
            item.retry_at = None;
            true
        }
        None => {
            item.retry_at = Some(now + SPAWN_RETRY);
            false
        }
    }
}

fn run_ghost(item: &mut Item, t: f64, now: Instant, spawned: &mut bool) {
    if item.driven {
        item.remove();
        return;
    }
    let mut shown = item.buf.sample(t).unwrap_or(entbuf::Shown { st: item.anchor.clone(), extrapolated: false });
    entbuf::smooth(&mut item.smooth, &mut shown, t);
    if !ensure_spawned(item, &shown.st, now, spawned) {
        return;
    }
    place(item, &shown.st);
    if let (Kind::Veh, Some(v)) = (item.kind, shown.st.v) {
        nat::set_velocity(item.handle, V3::from_arr(v));
    }
}

fn run_owned(item: &mut Item, t: f64, now: Instant, spawned: &mut bool) -> Option<EntState> {
    let start = item.here();
    if !ensure_spawned(item, &start, now, spawned) {
        return None;
    }
    let p = nat::coords(item.handle).arr();
    let r = nat::rotation(item.handle).arr();
    let state = item.tracker.read(t, p, r);
    item.gate.due(t, p, r).then_some(state)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::host::fake::{with_host, Fake};

    fn snap(id: u32, x: f32, tp: bool) -> EntSnap {
        EntSnap { id, st: EntState { p: [x, 0.0, 0.0], r: [0.0; 3], v: None, w: None }, tp, g: None, dr: None }
    }

    fn make(e: &mut Entities, id: u32) {
        e.create(Made { id, ty: "veh", m: "abc", p: [1.0, 2.0, 3.0], r: [0.0, 0.0, 90.0], fixed: false, driver: None });
    }

    #[test]
    fn kinds() {
        assert_eq!(kind_of("veh"), Some(Kind::Veh));
        assert_eq!(kind_of("obj"), Some(Kind::Obj));
        assert_eq!(kind_of("boat"), None);
    }

    #[test]
    fn create_delete_and_unknown_types() {
        let mut e = Entities::default();
        make(&mut e, 1);
        e.create(Made { id: 2, ty: "boat", m: "abc", p: [0.0; 3], r: [0.0; 3], fixed: false, driver: None });
        assert_eq!(e.len(), 1);
        e.delete(1);
        e.delete(99);
        assert_eq!(e.len(), 0);
    }

    #[test]
    fn caps_the_number_of_entities() {
        let mut e = Entities::default();
        for id in 0..(MAX_ENTITIES as u32 + 20) {
            make(&mut e, id);
        }
        assert_eq!(e.len(), MAX_ENTITIES);
    }

    #[test]
    fn control_before_create_is_remembered() {
        let mut e = Entities::default();
        e.control(5, true, 3, 0.0);
        make(&mut e, 5);
        assert_eq!(e.items[&5].mode, Mode::Owned);
        assert_eq!(e.items[&5].gen, 3);
        e.control(6, true, 0, 0.0);
        e.control(6, false, 0, 0.0);
        make(&mut e, 6);
        assert_eq!(e.items[&6].mode, Mode::Ghost);
    }

    #[test]
    fn fixed_entities_are_never_owned() {
        let mut e = Entities::default();
        e.control(5, true, 0, 0.0);
        e.create(Made { id: 5, ty: "obj", m: "abc", p: [0.0; 3], r: [0.0; 3], fixed: true, driver: None });
        assert_eq!(e.items[&5].mode, Mode::Ghost);
    }

    #[test]
    fn snapshots_feed_ghosts_but_not_owned_entities() {
        let mut e = Entities::default();
        make(&mut e, 1);
        make(&mut e, 2);
        e.control(2, true, 0, 0.0);
        e.snaps(Some(100.0), vec![snap(1, 5.0, false), snap(2, 5.0, false), snap(9, 5.0, false)], 200.0);
        assert!(!e.items[&1].buf.is_empty());
        assert!(e.items[&2].buf.is_empty());
    }

    #[test]
    fn teleports_reset_the_ghost_and_adopt_the_generation() {
        let mut e = Entities::default();
        make(&mut e, 1);
        e.snaps(Some(0.0), vec![snap(1, 5.0, false)], 10.0);
        let mut tp = snap(1, 700.0, true);
        tp.g = Some(4);
        e.snaps(Some(10.0), vec![tp], 20.0);
        assert!(e.items[&1].buf.is_empty());
        assert_eq!(e.items[&1].anchor.p[0], 700.0);
        assert_eq!(e.items[&1].gen, 4);
    }

    #[test]
    fn taking_and_releasing_control_walks_the_state_machine() {
        let mut e = Entities::default();
        make(&mut e, 1);
        e.snaps(Some(0.0), vec![snap(1, 8.0, false)], 10.0);
        e.control(1, true, 2, 50.0);
        assert_eq!(e.items[&1].mode, Mode::Owned);
        assert_eq!(e.items[&1].anchor.p[0], 8.0);
        e.control(1, false, 2, 60.0);
        assert_eq!(e.items[&1].mode, Mode::Ghost);
        assert!(e.items[&1].buf.is_empty());
    }

    #[test]
    fn a_driven_entity_is_not_drawn_twice() {
        with_host(Fake::new(), |f| {
            let mut e = Entities::default();
            e.create(Made { id: 1, ty: "veh", m: "abc", p: [0.0; 3], r: [0.0; 3], fixed: false, driver: Some(3) });
            let mut spawned = false;
            e.tick(Instant::now(), 0.0, Ent::NULL, &mut spawned, &mut Vec::new());
            assert!(!spawned);
            assert_eq!(f.calls.lock().unwrap().spawns, 0);
        });
    }

    #[test]
    fn a_ghost_spawns_once_per_tick_and_objects_are_skipped() {
        with_host(Fake::new(), |f| {
            let mut e = Entities::default();
            make(&mut e, 1);
            make(&mut e, 2);
            e.create(Made { id: 3, ty: "obj", m: "abc", p: [0.0; 3], r: [0.0; 3], fixed: true, driver: None });
            let mut spawned = false;
            e.tick(Instant::now(), 0.0, Ent::NULL, &mut spawned, &mut Vec::new());
            assert!(spawned);
            assert_eq!(f.calls.lock().unwrap().spawns, 1);
        });
    }

    #[test]
    fn nothing_spawns_when_the_build_cannot() {
        with_host(Fake::new().without_spawn(), |f| {
            let mut e = Entities::default();
            make(&mut e, 1);
            let mut spawned = false;
            e.tick(Instant::now(), 0.0, Ent::NULL, &mut spawned, &mut Vec::new());
            assert!(!spawned);
            assert_eq!(f.calls.lock().unwrap().spawns, 0);
        });
    }

    #[test]
    fn clear_forgets_everything() {
        let mut e = Entities::default();
        make(&mut e, 1);
        e.control(2, true, 0, 0.0);
        e.clear();
        assert_eq!(e.len(), 0);
        make(&mut e, 2);
        assert_eq!(e.items[&2].mode, Mode::Ghost);
    }
}
