use crate::vehx::VehExtras;
use serde_json::{Map, Value};

#[derive(Clone, Debug, PartialEq)]
pub struct VehSet {
    pub x: VehExtras,
    pub fix: bool,
}

pub fn parse(f: &Map<String, Value>) -> Option<VehSet> {
    let x: VehExtras = serde_json::from_value(Value::Object(f.clone())).ok()?;
    let set = VehSet { x: x.sanitized(), fix: f.get("fix").and_then(Value::as_bool).unwrap_or(false) };
    (set.fix || !set.x.is_empty()).then_some(set)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn run(v: Value) -> Option<VehSet> {
        parse(v.as_object().unwrap())
    }

    #[test]
    fn reads_the_extras_and_the_fix_flag() {
        let set = run(json!({"a":"vehicleset","c":[3,4],"pl":"VIMP","fix":true})).unwrap();
        assert_eq!((set.x.c, set.x.pl.as_deref(), set.fix), (Some([3, 4]), Some("VIMP"), true));
    }

    #[test]
    fn clamps_and_rejects_malformed_fields() {
        let set = run(json!({"a":"vehicleset","bh":5000,"l":255})).unwrap();
        assert_eq!((set.x.bh, set.x.l), (Some(1000.0), Some(127)));
        assert_eq!(run(json!({"a":"vehicleset"})), None);
        assert_eq!(run(json!({"a":"vehicleset","c":"red"})), None);
        assert_eq!(run(json!({"a":"vehicleset","bh":"x"})), None);
    }
}
