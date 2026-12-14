use crate::look::Look;
use crate::proto;
use serde_json::{Map, Value};

pub const COORD_LIMIT: f64 = 100_000.0;
pub const AMMO_LIMIT: u32 = 9999;
pub const TEXT_LIMIT: usize = 240;
const HEADING_LIMIT: f64 = 360.0;

#[derive(Clone, Debug, PartialEq)]
pub enum Act {
    Notify(String),
    Tp { p: [f32; 3], h: Option<f32> },
    Health { hp: Option<f32>, ar: Option<f32> },
    Weapon { w: u64, ammo: u32, equip: bool },
    Strip,
    Freeze(bool),
    Vehicle { m: u64, p: Option<[f32; 3]>, h: Option<f32> },
    Revive { p: Option<[f32; 3]>, h: Option<f32> },
    Kill,
    Look(Look),
    VehicleSet(crate::vehact::VehSet),
}

type Fields = Map<String, Value>;

fn point(v: &Value) -> Option<[f32; 3]> {
    let items = v.as_array().filter(|a| a.len() == 3)?;
    let mut out = [0f32; 3];
    for (slot, item) in out.iter_mut().zip(items) {
        let n = item.as_f64().filter(|n| n.is_finite() && n.abs() <= COORD_LIMIT)?;
        *slot = n as f32;
    }
    Some(out)
}

fn opt_point(f: &Fields) -> Result<Option<[f32; 3]>, ()> {
    f.get("p").filter(|v| !v.is_null()).map_or(Ok(None), |v| point(v).map(Some).ok_or(()))
}

fn heading(f: &Fields) -> Option<f32> {
    f.get("h").and_then(Value::as_f64).filter(|h| h.is_finite()).map(|h| h.clamp(-HEADING_LIMIT, HEADING_LIMIT) as f32)
}

fn permille(f: &Fields, key: &str) -> Option<f32> {
    f.get(key).and_then(Value::as_f64).filter(|n| n.is_finite()).map(|n| n.clamp(0.0, 1000.0) as f32)
}

fn hash(f: &Fields, key: &str) -> Option<u64> {
    f.get(key).and_then(Value::as_str).map(proto::parse_model).filter(|h| *h != 0)
}

fn ammo(f: &Fields) -> Option<u32> {
    let n = f.get("ammo").and_then(Value::as_f64).filter(|n| n.is_finite())?;
    Some(n.clamp(0.0, f64::from(AMMO_LIMIT)) as u32)
}

pub fn parse(f: &Fields) -> Option<Act> {
    let kind = f.get("a").and_then(Value::as_str)?;
    match kind {
        "notify" => {
            let text: String = f.get("text").and_then(Value::as_str)?.chars().filter(|c| !c.is_control()).take(TEXT_LIMIT).collect();
            (!text.trim().is_empty()).then_some(Act::Notify(text))
        }
        "tp" => Some(Act::Tp { p: point(f.get("p")?)?, h: heading(f) }),
        "health" => {
            let (hp, ar) = (permille(f, "hp"), permille(f, "ar"));
            (hp.is_some() || ar.is_some()).then_some(Act::Health { hp, ar })
        }
        "weapon" => Some(Act::Weapon { w: hash(f, "w")?, ammo: ammo(f)?, equip: f.get("equip").and_then(Value::as_bool).unwrap_or(false) }),
        "strip" => Some(Act::Strip),
        "freeze" => Some(Act::Freeze(f.get("on").and_then(Value::as_bool)?)),
        "vehicle" => Some(Act::Vehicle { m: hash(f, "m")?, p: opt_point(f).ok()?, h: heading(f) }),
        "revive" => Some(Act::Revive { p: opt_point(f).ok()?, h: heading(f) }),
        "kill" => Some(Act::Kill),
        "look" => serde_json::from_value::<Look>(f.get("look")?.clone()).ok()?.sanitized().map(Act::Look),
        "vehicleset" => crate::vehact::parse(f).map(Act::VehicleSet),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn run(v: Value) -> Option<Act> {
        parse(v.as_object().unwrap())
    }

    #[test]
    fn decodes_every_action() {
        assert_eq!(run(json!({"a":"notify","text":"hi"})), Some(Act::Notify("hi".into())));
        assert_eq!(run(json!({"a":"tp","p":[1,2,3],"h":90})), Some(Act::Tp { p: [1.0, 2.0, 3.0], h: Some(90.0) }));
        assert_eq!(run(json!({"a":"health","hp":500})), Some(Act::Health { hp: Some(500.0), ar: None }));
        assert_eq!(run(json!({"a":"weapon","w":"ff","ammo":30,"equip":true})), Some(Act::Weapon { w: 0xff, ammo: 30, equip: true }));
        assert_eq!(run(json!({"a":"strip"})), Some(Act::Strip));
        assert_eq!(run(json!({"a":"freeze","on":true})), Some(Act::Freeze(true)));
        assert_eq!(run(json!({"a":"vehicle","m":"1a"})), Some(Act::Vehicle { m: 0x1a, p: None, h: None }));
        assert_eq!(run(json!({"a":"vehicle","m":"1a","p":[0,0,1],"h":-45})), Some(Act::Vehicle { m: 0x1a, p: Some([0.0, 0.0, 1.0]), h: Some(-45.0) }));
        assert_eq!(run(json!({"a":"revive"})), Some(Act::Revive { p: None, h: None }));
        assert_eq!(run(json!({"a":"kill"})), Some(Act::Kill));
        assert_eq!(run(json!({"a":"look","look":{"m":"AB","c":[1,2,3],"p":[0,1]}})), Some(Act::Look(Look { m: "ab".into(), c: vec![1, 2], p: vec![0, 1] })));
        assert_eq!(run(json!({"a":"look","look":{"m":"zz"}})), None);
        assert_eq!(run(json!({"a":"look"})), None);
    }

    #[test]
    fn rejects_out_of_range_coordinates() {
        assert_eq!(run(json!({"a":"tp","p":[100001,0,0]})), None);
        assert_eq!(run(json!({"a":"tp","p":[0,-100001,0]})), None);
        assert!(run(json!({"a":"tp","p":[100000,-100000,0]})).is_some());
        assert_eq!(run(json!({"a":"tp","p":[1,2]})), None);
        assert_eq!(run(json!({"a":"tp","p":["a",2,3]})), None);
        assert_eq!(run(json!({"a":"tp"})), None);
        assert_eq!(run(json!({"a":"revive","p":[0,0,900000]})), None);
        assert_eq!(run(json!({"a":"vehicle","m":"1a","p":[1e9,0,0]})), None);
    }

    #[test]
    fn clamps_values() {
        assert_eq!(run(json!({"a":"weapon","w":"ff","ammo":50000})), Some(Act::Weapon { w: 0xff, ammo: 9999, equip: false }));
        assert_eq!(run(json!({"a":"weapon","w":"ff","ammo":-4})), Some(Act::Weapon { w: 0xff, ammo: 0, equip: false }));
        assert_eq!(run(json!({"a":"health","hp":5000,"ar":-3})), Some(Act::Health { hp: Some(1000.0), ar: Some(0.0) }));
        assert_eq!(run(json!({"a":"tp","p":[0,0,0],"h":9000})), Some(Act::Tp { p: [0.0; 3], h: Some(360.0) }));
        let long = "x".repeat(500);
        match run(json!({"a":"notify","text":long})) {
            Some(Act::Notify(t)) => assert_eq!(t.chars().count(), TEXT_LIMIT),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn decodes_vehicleset() {
        match run(json!({"a":"vehicleset","c":[1,2],"fix":true})) {
            Some(Act::VehicleSet(set)) => assert!(set.fix && set.x.c == Some([1, 2])),
            other => panic!("{other:?}"),
        }
        assert_eq!(run(json!({"a":"vehicleset"})), None);
    }

    #[test]
    fn rejects_malformed_actions() {
        assert_eq!(run(json!({"a":"warp"})), None);
        assert_eq!(run(json!({"text":"x"})), None);
        assert_eq!(run(json!({"a":"health"})), None);
        assert_eq!(run(json!({"a":"weapon","w":"zz","ammo":1})), None);
        assert_eq!(run(json!({"a":"weapon","w":"0","ammo":1})), None);
        assert_eq!(run(json!({"a":"weapon","w":"ff"})), None);
        assert_eq!(run(json!({"a":"freeze"})), None);
        assert_eq!(run(json!({"a":"vehicle"})), None);
        assert_eq!(run(json!({"a":"notify","text":"  "})), None);
        assert_eq!(run(json!({"a":7})), None);
    }
}
