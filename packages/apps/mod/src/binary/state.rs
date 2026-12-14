use super::bytes::{Reader, Writer};
use super::extras::{merge, read_extras, write_extras, Bag};
use super::fields::{base_code, code_of, read_code, same_code, value_of, write_code, KEYS};

pub const BIT_EXT: u64 = 1 << 12;
pub const BIT_INTRO: u64 = 1 << 13;
const FIELD_BITS: u64 = (1 << 12) - 1;

#[derive(Clone, Debug, PartialEq)]
pub struct Prepared {
    pub mask: u64,
    pub same: u64,
    pub body: Vec<u8>,
}

pub fn prepare_state(state: &Bag, base: Option<&Bag>) -> Option<Prepared> {
    let mut extras: Bag = state.iter().filter(|(k, _)| !KEYS.contains(&k.as_str())).map(|(k, v)| (k.clone(), v.clone())).collect();
    let mut body = Writer::new();
    let (mut mask, mut same) = (0u64, 0u64);
    for (field, key) in KEYS.iter().enumerate() {
        let Some(value) = state.get(*key) else { continue };
        let Some(code) = code_of(field, value) else {
            extras.insert((*key).to_string(), value.clone());
            continue;
        };
        let bit = 1u64 << field;
        mask |= bit;
        let base = base_code(field, base);
        if base.as_ref().is_some_and(|b| same_code(field, &code, b)) {
            same |= bit;
            continue;
        }
        write_code(field, &mut body, &code, base.as_ref())?;
    }
    if !extras.is_empty() {
        mask |= BIT_EXT;
        write_extras(&mut body, &extras)?;
    }
    Some(Prepared { mask, same, body: body.into_bytes() })
}

pub type Intro<'a> = &'a mut dyn FnMut(&mut Reader) -> Option<()>;

pub fn read_state(reader: &mut Reader, base: Option<&Bag>, intro: Option<Intro>) -> Option<Bag> {
    let mask = reader.small()?;
    if mask >= BIT_INTRO * 2 {
        return None;
    }
    if mask & BIT_INTRO != 0 {
        intro?(reader)?;
    }
    let same = if base.is_some() { reader.small()? } else { 0 };
    if same & !mask & FIELD_BITS != 0 || same & (BIT_EXT | BIT_INTRO) != 0 {
        return None;
    }
    let mut out = Bag::new();
    for (field, key) in KEYS.iter().enumerate() {
        let bit = 1u64 << field;
        if mask & bit == 0 {
            continue;
        }
        let base = base_code(field, base);
        let code = if same & bit != 0 { base? } else { read_code(field, reader, base.as_ref())? };
        out.insert((*key).to_string(), value_of(field, &code)?);
    }
    if mask & BIT_EXT != 0 {
        merge(&mut out, read_extras(reader)?);
    }
    Some(out)
}

pub fn is_complete(state: &Bag) -> bool {
    state.get("p").is_some_and(|v| v.is_array()) && state.get("h").is_some_and(|v| v.is_number()) && state.get("m").is_some_and(|v| v.is_string())
}
