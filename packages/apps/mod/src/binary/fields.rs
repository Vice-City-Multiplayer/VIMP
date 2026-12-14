use super::bytes::{Reader, Writer};
use super::extras::Bag;
use super::quant::*;
use super::vehicle::{read_vehicle, same_vehicle, vehicle_code, vehicle_value, write_vehicle, VehicleCode};
use serde_json::Value;

pub const KEYS: [&str; 12] = ["p", "h", "m", "veh", "a", "sp", "hp", "ar", "w", "dead", "aim", "fire"];

const P: usize = 0;
const H: usize = 1;
const M: usize = 2;
const VEH: usize = 3;
const A: usize = 4;
const SP: usize = 5;
const HP: usize = 6;
const AR: usize = 7;
const W: usize = 8;
const DEAD: usize = 9;
const AIM: usize = 10;
const FIRE: usize = 11;
const ANGLE_STEPS: i64 = 65536;
const HALF_TURN: i64 = 32768;

#[derive(Clone, Debug, PartialEq)]
pub enum Code {
    Int(i64),
    Big(u64),
    Vec3([i64; 3]),
    Flag,
    Veh(VehicleCode),
}

pub fn code_of(field: usize, value: &Value) -> Option<Code> {
    match field {
        P | AIM => vector_code(value, position_code).map(Code::Vec3),
        H => angle_code(value).map(Code::Int),
        M | W => hex_code(value).map(Code::Big),
        VEH => vehicle_code(value).map(Code::Veh),
        A => action_code(value).map(Code::Int),
        SP => speed_code(value).map(Code::Int),
        HP | AR => health_code(value).map(Code::Int),
        _ => (value == &Value::Bool(true)).then_some(Code::Flag),
    }
}

fn wrapped(diff: i64) -> i64 {
    (diff + HALF_TURN).rem_euclid(ANGLE_STEPS) - HALF_TURN
}

pub fn write_code(field: usize, writer: &mut Writer, code: &Code, base: Option<&Code>) -> Option<()> {
    match (field, code) {
        (P, Code::Vec3(v)) => {
            for at in 0..3 {
                match base {
                    Some(Code::Vec3(b)) => writer.zigzag(v[at] - b[at]),
                    _ => writer.i24(v[at])?,
                }
            }
        }
        (AIM, Code::Vec3(v)) => {
            for each in v {
                writer.i24(*each)?;
            }
        }
        (H, Code::Int(c)) => match base {
            Some(Code::Int(b)) => writer.zigzag(wrapped(c - b)),
            _ => writer.u16(*c as u16),
        },
        (M | W, Code::Big(c)) => writer.varint(*c),
        (VEH, Code::Veh(v)) => {
            let live = match base {
                Some(Code::Veh(b)) => Some(b),
                _ => None,
            };
            write_vehicle(writer, v, live)?;
        }
        (A | SP, Code::Int(c)) => writer.u8(*c as u8),
        (HP | AR, Code::Int(c)) => writer.varint(*c as u64),
        (DEAD | FIRE, Code::Flag) => {}
        _ => return None,
    }
    Some(())
}

pub fn read_code(field: usize, reader: &mut Reader, base: Option<&Code>) -> Option<Code> {
    Some(match field {
        P => {
            let mut v = [0i64; 3];
            for (at, slot) in v.iter_mut().enumerate() {
                *slot = match base {
                    Some(Code::Vec3(b)) => b[at] + reader.zigzag()?,
                    _ => reader.i24()?,
                };
            }
            Code::Vec3(v)
        }
        AIM => Code::Vec3([reader.i24()?, reader.i24()?, reader.i24()?]),
        H => Code::Int(match base {
            Some(Code::Int(b)) => (b + reader.zigzag()?).rem_euclid(ANGLE_STEPS),
            _ => i64::from(reader.u16()?),
        }),
        M | W => Code::Big(reader.big()?),
        VEH => {
            let live = match base {
                Some(Code::Veh(b)) => Some(b),
                _ => None,
            };
            Code::Veh(read_vehicle(reader, live)?)
        }
        A | SP => Code::Int(i64::from(reader.u8()?)),
        HP | AR => Code::Int(i64::try_from(reader.small()?).ok()?),
        _ => Code::Flag,
    })
}

pub fn value_of(field: usize, code: &Code) -> Option<Value> {
    Some(match (field, code) {
        (P | AIM, Code::Vec3(v)) => Value::from(v.iter().map(|c| position_value(*c)).collect::<Vec<_>>()),
        (H, Code::Int(c)) => angle_value(*c),
        (M | W, Code::Big(c)) => hex_value(*c),
        (VEH, Code::Veh(v)) => vehicle_value(v),
        (A, Code::Int(c)) => Value::from(*ACTIONS.get(usize::try_from(*c).ok()?)?),
        (SP, Code::Int(c)) => speed_value(*c),
        (HP | AR, Code::Int(c)) => health_value(*c),
        (DEAD | FIRE, Code::Flag) => Value::Bool(true),
        _ => return None,
    })
}

pub fn same_code(field: usize, a: &Code, b: &Code) -> bool {
    match (field, a, b) {
        (VEH, Code::Veh(x), Code::Veh(y)) => same_vehicle(x, y),
        _ => a == b,
    }
}

pub fn base_code(field: usize, base: Option<&Bag>) -> Option<Code> {
    code_of(field, base?.get(KEYS[field])?)
}
