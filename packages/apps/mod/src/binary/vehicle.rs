use super::bytes::{Reader, Writer};
use super::extras::{merge, read_extras, write_extras, Bag};
use super::quant::{angle_code, angle_value, counter_code, hex_code, hex_value, position_code, position_value, seat_code, vector_code};
use serde_json::Value;

const O: u64 = 1;
const S: u64 = 2;
const EXT: u64 = 4;
const SAME_MODEL: u64 = 8;
const DELTA_POSITION: u64 = 16;
const NULL: u64 = 32;
const KNOWN: [&str; 5] = ["m", "p", "r", "o", "s"];
const MAX_SEAT_CODE: u64 = 16;

#[derive(Clone, Debug, PartialEq, Default)]
pub struct VehicleCode {
    pub is_null: bool,
    pub m: u64,
    pub p: [i64; 3],
    pub r: [i64; 3],
    pub o: Option<u64>,
    pub s: Option<u64>,
    pub extra: Bag,
}

pub fn vehicle_code(value: &Value) -> Option<VehicleCode> {
    if value.is_null() {
        return Some(VehicleCode { is_null: true, ..Default::default() });
    }
    let map = value.as_object()?;
    let mut code = VehicleCode {
        m: hex_code(map.get("m")?)?,
        p: vector_code(map.get("p")?, position_code)?,
        r: vector_code(map.get("r")?, angle_code)?,
        ..Default::default()
    };
    if let Some(o) = map.get("o") {
        code.o = Some(counter_code(o)?);
    }
    if let Some(s) = map.get("s") {
        code.s = Some(seat_code(s)? as u64);
    }
    code.extra = map.iter().filter(|(k, _)| !KNOWN.contains(&k.as_str())).map(|(k, v)| (k.clone(), v.clone())).collect();
    Some(code)
}

pub fn same_vehicle(a: &VehicleCode, b: &VehicleCode) -> bool {
    a == b && a.extra.is_empty()
}

pub fn write_vehicle(writer: &mut Writer, code: &VehicleCode, base: Option<&VehicleCode>) -> Option<()> {
    if code.is_null {
        writer.varint(NULL);
        return Some(());
    }
    let live = base.filter(|b| !b.is_null);
    let same_model = live.is_some_and(|b| b.m == code.m);
    let mut mask = 0;
    if code.o.is_some() {
        mask |= O;
    }
    if code.s.is_some() {
        mask |= S;
    }
    if !code.extra.is_empty() {
        mask |= EXT;
    }
    if same_model {
        mask |= SAME_MODEL;
    }
    if live.is_some() {
        mask |= DELTA_POSITION;
    }
    writer.varint(mask);
    if !same_model {
        writer.varint(code.m);
    }
    for at in 0..3 {
        match live {
            Some(b) => writer.zigzag(code.p[at] - b.p[at]),
            None => writer.i24(code.p[at])?,
        }
    }
    for angle in code.r {
        writer.u16(angle as u16);
    }
    if let Some(o) = code.o {
        writer.varint(o);
    }
    if let Some(s) = code.s {
        writer.varint(s);
    }
    if mask & EXT != 0 {
        write_extras(writer, &code.extra)?;
    }
    Some(())
}

pub fn read_vehicle(reader: &mut Reader, base: Option<&VehicleCode>) -> Option<VehicleCode> {
    let mask = reader.small()?;
    if mask == NULL {
        return Some(VehicleCode { is_null: true, ..Default::default() });
    }
    if mask > 0x1f {
        return None;
    }
    let live = base.filter(|b| !b.is_null);
    if mask & (SAME_MODEL | DELTA_POSITION) != 0 && live.is_none() {
        return None;
    }
    let m = if mask & SAME_MODEL != 0 { live?.m } else { reader.big()? };
    let mut p = [0i64; 3];
    for (at, slot) in p.iter_mut().enumerate() {
        *slot = if mask & DELTA_POSITION != 0 { live?.p[at] + reader.zigzag()? } else { reader.i24()? };
    }
    let r = [i64::from(reader.u16()?), i64::from(reader.u16()?), i64::from(reader.u16()?)];
    let mut code = VehicleCode { is_null: false, m, p, r, ..Default::default() };
    if mask & O != 0 {
        code.o = Some(u64::from(reader.u32()?));
    }
    if mask & S != 0 {
        code.s = Some(reader.small()?);
    }
    if mask & EXT != 0 {
        code.extra = read_extras(reader)?;
    }
    (code.s.unwrap_or(0) <= MAX_SEAT_CODE).then_some(code)
}

pub fn vehicle_value(code: &VehicleCode) -> Value {
    if code.is_null {
        return Value::Null;
    }
    let mut out = Bag::new();
    out.insert("m".into(), hex_value(code.m));
    out.insert("p".into(), Value::from(code.p.iter().map(|c| position_value(*c)).collect::<Vec<_>>()));
    out.insert("r".into(), Value::from(code.r.iter().map(|c| angle_value(*c)).collect::<Vec<_>>()));
    if let Some(o) = code.o {
        out.insert("o".into(), Value::from(o));
    }
    if let Some(s) = code.s {
        out.insert("s".into(), Value::from(s as i64 - 1));
    }
    merge(&mut out, code.extra.clone());
    Value::Object(out)
}
