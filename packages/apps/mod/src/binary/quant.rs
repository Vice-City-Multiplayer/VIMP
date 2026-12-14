use serde_json::Value;

const POSITION_SCALE: f64 = 64.0;
const POSITION_LIMIT: f64 = 8_388_607.0;
const ANGLE_STEPS: f64 = 65536.0;
const SPEED_SCALE: f64 = 8.0;
const HEALTH_SCALE: f64 = 4.0;
const HEALTH_MAX: f64 = 1000.0;
const SEAT_MIN: f64 = -1.0;
const SEAT_MAX: f64 = 15.0;
#[cfg(test)]
const TENTH_LIMIT: f64 = 1e6;

pub const ACTIONS: [&str; 8] = ["idle", "walk", "run", "sprint", "jump", "fall", "swim", "climb"];

fn round(value: f64) -> f64 {
    (value + 0.5).floor()
}

fn number(value: &Value) -> Option<f64> {
    value.as_f64().filter(|n| n.is_finite())
}

fn whole(value: &Value) -> Option<f64> {
    number(value).filter(|n| n.fract() == 0.0)
}

pub fn position_code(value: &Value) -> Option<i64> {
    let code = round(number(value)? * POSITION_SCALE);
    (code.abs() <= POSITION_LIMIT).then_some(code as i64)
}

pub fn position_value(code: i64) -> Value {
    Value::from(code as f64 / POSITION_SCALE)
}

pub fn vector_code(value: &Value, code: fn(&Value) -> Option<i64>) -> Option<[i64; 3]> {
    let items = value.as_array().filter(|a| a.len() == 3)?;
    Some([code(&items[0])?, code(&items[1])?, code(&items[2])?])
}

pub fn angle_code(value: &Value) -> Option<i64> {
    let turns = ((number(value)? % 360.0) + 360.0) % 360.0;
    Some((round(turns / 360.0 * ANGLE_STEPS) % ANGLE_STEPS) as i64)
}

pub fn angle_value(code: i64) -> Value {
    Value::from(code as f64 * 360.0 / ANGLE_STEPS)
}

pub fn speed_code(value: &Value) -> Option<i64> {
    let v = number(value).filter(|v| *v >= 0.0)?;
    let code = round(v * SPEED_SCALE);
    (code <= 255.0).then_some(code as i64)
}

pub fn speed_value(code: i64) -> Value {
    Value::from(code as f64 / SPEED_SCALE)
}

pub fn health_code(value: &Value) -> Option<i64> {
    let v = number(value).filter(|v| (0.0..=HEALTH_MAX).contains(v))?;
    Some(round(v * HEALTH_SCALE) as i64)
}

pub fn health_value(code: i64) -> Value {
    Value::from(code as f64 / HEALTH_SCALE)
}

pub fn hex_code(value: &Value) -> Option<u64> {
    let text = value.as_str()?;
    let canonical = text == "0" || (!text.starts_with('0') && !text.is_empty());
    let digits = text.len() <= 16 && text.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    if !canonical || !digits {
        return None;
    }
    u64::from_str_radix(text, 16).ok()
}

pub fn hex_value(code: u64) -> Value {
    Value::from(format!("{code:x}"))
}

pub fn seat_code(value: &Value) -> Option<i64> {
    let seat = whole(value).filter(|s| (SEAT_MIN..=SEAT_MAX).contains(s))?;
    Some(seat as i64 + 1)
}

pub fn counter_code(value: &Value) -> Option<u64> {
    let n = whole(value).filter(|n| (0.0..=4_294_967_295.0).contains(n))?;
    Some(n as u64)
}

pub fn action_code(value: &Value) -> Option<i64> {
    let at = ACTIONS.iter().position(|name| Some(*name) == value.as_str())?;
    Some(at as i64)
}

#[cfg(test)]
pub fn tenth_code(value: &Value) -> Option<i64> {
    let v = number(value).filter(|v| v.abs() <= TENTH_LIMIT)?;
    Some(round(v * 10.0) as i64)
}

pub fn tenth_value(code: i64) -> Value {
    Value::from(code as f64 / 10.0)
}
