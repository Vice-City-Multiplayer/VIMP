use crate::vehpose::{ghost_body, ghost_engine};
use crate::vehx::{bit, changed_bits, diff, VehExtras, LIGHT_HEAD, LIGHT_HIGH, LIGHT_LEFT, LIGHT_RIGHT, LIGHT_SIREN};

#[derive(Clone, Debug, PartialEq)]
pub enum Op {
    Door { i: i32, open: bool },
    DoorBroken(i32),
    Tyre { i: i32, burst: bool },
    Window(i32),
    Body(f32),
    Engine(f32),
    EngineOn(bool),
    Lights(bool),
    HighBeam(bool),
    Indicator { left: bool, on: bool },
    Siren(bool),
    Handbrake(bool),
    Colours([u32; 2]),
    Rgb([String; 2]),
    Plate(String),
    Livery(u32),
    Extras(u32),
}

fn flag(mask: u32, probe: u32) -> bool {
    mask & probe != 0
}

fn light_ops(before: u32, after: u32) -> Vec<Op> {
    let mut ops = Vec::new();
    let changed = |probe: u32| flag(before, probe) != flag(after, probe);
    if changed(LIGHT_HEAD) {
        ops.push(Op::Lights(flag(after, LIGHT_HEAD)));
    }
    if changed(LIGHT_HIGH) {
        ops.push(Op::HighBeam(flag(after, LIGHT_HIGH)));
    }
    if changed(LIGHT_LEFT) {
        ops.push(Op::Indicator { left: true, on: flag(after, LIGHT_LEFT) });
    }
    if changed(LIGHT_RIGHT) {
        ops.push(Op::Indicator { left: false, on: flag(after, LIGHT_RIGHT) });
    }
    if changed(LIGHT_SIREN) {
        ops.push(Op::Siren(flag(after, LIGHT_SIREN)));
    }
    ops
}

fn door_ops(applied: &VehExtras, change: &VehExtras) -> Vec<Op> {
    let mut ops = Vec::new();
    if let Some(open) = change.d {
        ops.extend(changed_bits(applied.d.unwrap_or(0), open).into_iter().map(|(i, on)| Op::Door { i: i as i32, open: on }));
    }
    if let Some(broken) = change.db {
        let was = applied.db.unwrap_or(0);
        ops.extend((0..8).filter(|i| bit(broken, *i) && !bit(was, *i)).map(|i| Op::DoorBroken(i as i32)));
    }
    ops
}

fn glass_ops(applied: &VehExtras, change: &VehExtras) -> Vec<Op> {
    let mut ops = Vec::new();
    if let Some(broken) = change.wn {
        let was = applied.wn.unwrap_or(0);
        ops.extend((0..8).filter(|i| bit(broken, *i) && !bit(was, *i)).map(|i| Op::Window(i as i32)));
    }
    if let Some(burst) = change.ty {
        ops.extend(changed_bits(applied.ty.unwrap_or(0), burst).into_iter().map(|(i, on)| Op::Tyre { i: i as i32, burst: on }));
    }
    ops
}

pub fn plan(applied: &VehExtras, want: &VehExtras, ghost: bool) -> Vec<Op> {
    let change = diff(applied, want);
    let mut ops = Vec::new();
    ops.extend(change.c.map(Op::Colours));
    ops.extend(change.k.clone().map(Op::Rgb));
    ops.extend(change.pl.clone().map(Op::Plate));
    ops.extend(change.lv.map(Op::Livery));
    ops.extend(change.ex.map(Op::Extras));
    ops.extend(change.bh.map(|v| Op::Body(if ghost { ghost_body(v) } else { v })));
    ops.extend(change.eh.map(|v| Op::Engine(if ghost { ghost_engine(v) } else { v })));
    ops.extend(change.e.map(Op::EngineOn));
    ops.extend(change.hb.map(Op::Handbrake));
    ops.extend(door_ops(applied, &change));
    ops.extend(glass_ops(applied, &change));
    if let Some(l) = change.l {
        ops.extend(light_ops(applied.l.unwrap_or(0), l));
    }
    ops
}

pub fn first_apply(want: &VehExtras) -> VehExtras {
    VehExtras { l: Some(want.l.unwrap_or(0)), d: Some(want.d.unwrap_or(0)), ..VehExtras::default() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_changed_means_no_ops() {
        let x = VehExtras { l: Some(5), d: Some(3), bh: Some(500.0), ..Default::default() };
        assert!(plan(&x, &x, true).is_empty());
    }

    #[test]
    fn doors_open_shut_and_break() {
        let before = VehExtras { d: Some(0b011), ..Default::default() };
        let now = VehExtras { d: Some(0b110), db: Some(0b1000), ..Default::default() };
        let ops = plan(&before, &now, true);
        assert!(ops.contains(&Op::Door { i: 0, open: false }));
        assert!(ops.contains(&Op::Door { i: 2, open: true }));
        assert!(ops.contains(&Op::DoorBroken(3)));
        assert!(!ops.contains(&Op::Door { i: 1, open: true }));
    }

    #[test]
    fn lights_only_touch_changed_bits() {
        let before = VehExtras { l: Some(LIGHT_HEAD | LIGHT_LEFT), ..Default::default() };
        let now = VehExtras { l: Some(LIGHT_HEAD | LIGHT_RIGHT | LIGHT_SIREN), ..Default::default() };
        let ops = plan(&before, &now, false);
        assert_eq!(ops, vec![Op::Indicator { left: true, on: false }, Op::Indicator { left: false, on: true }, Op::Siren(true)]);
    }

    #[test]
    fn tyres_windows_and_health_for_ghosts_and_owners() {
        let want = VehExtras { ty: Some(0b101), wn: Some(0b10), bh: Some(0.0), eh: Some(0.0), ..Default::default() };
        let ghost = plan(&VehExtras::default(), &want, true);
        assert!(ghost.contains(&Op::Tyre { i: 0, burst: true }) && ghost.contains(&Op::Tyre { i: 2, burst: true }));
        assert!(ghost.contains(&Op::Window(1)));
        assert!(ghost.contains(&Op::Body(crate::vehpose::GHOST_BODY_FLOOR)));
        assert!(ghost.contains(&Op::Engine(crate::vehpose::GHOST_ENGINE_FLOOR)));
        let owner = plan(&VehExtras::default(), &want, false);
        assert!(owner.contains(&Op::Body(0.0)));
    }

    #[test]
    fn identity_and_state_ops_follow_the_wire() {
        let want = VehExtras { c: Some([1, 2]), pl: Some("AB".into()), e: Some(true), hb: Some(false), lv: Some(3), ..Default::default() };
        let ops = plan(&VehExtras::default(), &want, true);
        assert_eq!(ops, vec![Op::Colours([1, 2]), Op::Plate("AB".into()), Op::Livery(3), Op::EngineOn(true), Op::Handbrake(false)]);
    }

    #[test]
    fn first_apply_starts_from_closed_and_dark() {
        let f = first_apply(&VehExtras::default());
        assert_eq!((f.l, f.d), (Some(0), Some(0)));
        let ops = plan(&f, &VehExtras { d: Some(1), ..Default::default() }, true);
        assert_eq!(ops, vec![Op::Door { i: 0, open: true }]);
    }
}
