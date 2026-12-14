use crate::look::{pairs, Look, MAX_COMPONENTS, MAX_PROPS};
use crate::nat::Call;
use crate::vh::Ent;
use serde::Deserialize;
use std::path::Path;

const NO_PALETTE: i32 = 0;
const PROP_CLEARED: i32 = -1;

#[derive(Deserialize, Default, Clone, Copy, Debug, PartialEq)]
#[serde(default)]
pub struct Hashes {
    pub get_drawable: Option<Hex>,
    pub get_texture: Option<Hex>,
    pub set_component: Option<Hex>,
    pub get_prop: Option<Hex>,
    pub get_prop_texture: Option<Hex>,
    pub set_prop: Option<Hex>,
    pub clear_prop: Option<Hex>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hex(pub u64);

impl<'de> Deserialize<'de> for Hex {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let text = String::deserialize(d)?;
        u64::from_str_radix(text.trim().trim_start_matches("0x"), 16).map(Hex).map_err(serde::de::Error::custom)
    }
}

impl Hashes {
    pub fn load(dir: &Path) -> Hashes {
        let raw = std::fs::read_to_string(dir.join("dress.json")).unwrap_or_default();
        serde_json::from_str(raw.trim_start_matches('\u{feff}')).unwrap_or_default()
    }

    pub fn components(&self) -> bool {
        self.get_drawable.is_some() && self.get_texture.is_some() && self.set_component.is_some()
    }

    pub fn props(&self) -> bool {
        self.get_prop.is_some() && self.get_prop_texture.is_some() && self.set_prop.is_some() && self.clear_prop.is_some()
    }

    pub fn any(&self) -> bool {
        self.components() || self.props()
    }
}

fn int(hash: Option<Hex>, ped: Ent, slot: usize) -> Option<i32> {
    Some(Call::new(hash?.0).e(ped).i(slot as i32).run().i32())
}

fn read_pairs(ped: Ent, count: usize, first: Option<Hex>, second: Option<Hex>) -> Vec<i32> {
    let mut out = Vec::with_capacity(count * 2);
    for slot in 0..count {
        out.push(int(first, ped, slot).unwrap_or(-1));
        out.push(int(second, ped, slot).unwrap_or(-1));
    }
    out
}

pub fn read(h: &Hashes, ped: Ent, model: String) -> Look {
    let c = if h.components() { read_pairs(ped, MAX_COMPONENTS, h.get_drawable, h.get_texture) } else { Vec::new() };
    let p = if h.props() { read_pairs(ped, MAX_PROPS, h.get_prop, h.get_prop_texture) } else { Vec::new() };
    Look { m: model, c, p }
}

pub fn apply(h: &Hashes, ped: Ent, look: &Look) {
    if let Some(set) = h.set_component.filter(|_| h.components()) {
        for (slot, drawable, texture) in pairs(&look.c).filter(|(_, d, _)| *d >= 0) {
            Call::new(set.0).e(ped).i(slot as i32).i(drawable).i(texture.max(0)).i(NO_PALETTE).run();
        }
    }
    if h.props() {
        apply_props(h, ped, look);
    }
}

fn apply_props(h: &Hashes, ped: Ent, look: &Look) {
    let (Some(set), Some(clear)) = (h.set_prop, h.clear_prop) else { return };
    for (slot, index, texture) in pairs(&look.p) {
        if index == PROP_CLEARED {
            Call::new(clear.0).e(ped).i(slot as i32).run();
        } else if index >= 0 {
            Call::new(set.0).e(ped).i(slot as i32).i(index).i(texture.max(0)).b(true).run();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::host::fake::{with_host, Fake};

    const E: Ent = Ent { a: 1, b: 2 };

    fn all() -> Hashes {
        let h = Some(Hex(0x10));
        Hashes { get_drawable: h, get_texture: Some(Hex(0x11)), set_component: Some(Hex(0x12)), get_prop: Some(Hex(0x13)), get_prop_texture: Some(Hex(0x14)), set_prop: Some(Hex(0x15)), clear_prop: Some(Hex(0x16)) }
    }

    #[test]
    fn hashes_come_from_hex_strings() {
        let h: Hashes = serde_json::from_str(r#"{"get_drawable":"0xAB","set_component":"ff"}"#).unwrap();
        assert_eq!((h.get_drawable, h.set_component, h.get_texture), (Some(Hex(0xab)), Some(Hex(0xff)), None));
        assert!(!h.components() && !h.any());
        assert!(all().components() && all().props());
        assert!(serde_json::from_str::<Hashes>(r#"{"get_drawable":"zz"}"#).is_err());
        assert_eq!(Hashes::load(Path::new("definitely-missing-dir")), Hashes::default());
    }

    #[test]
    fn nothing_is_called_without_hashes() {
        with_host(Fake::new(), |f| {
            let look = Look { m: "ab".into(), c: vec![1, 2], p: vec![0, 1] };
            apply(&Hashes::default(), E, &look);
            assert_eq!(read(&Hashes::default(), E, "ab".into()), Look { m: "ab".into(), c: vec![], p: vec![] });
            assert!(f.calls.lock().unwrap().inits.is_empty());
        });
    }

    #[test]
    fn apply_skips_unset_slots_and_clears_props() {
        with_host(Fake::new(), |f| {
            let look = Look { m: String::new(), c: vec![-1, -1, 4, 2], p: vec![-1, 0, 3, 1] };
            apply(&all(), E, &look);
            let c = f.calls.lock().unwrap();
            assert_eq!(c.inits, vec![0x12, 0x16, 0x15]);
        });
    }

    #[test]
    fn read_walks_every_slot() {
        with_host(Fake::new(), |f| {
            let look = read(&all(), E, "ab".into());
            assert_eq!((look.c.len(), look.p.len()), (MAX_COMPONENTS * 2, MAX_PROPS * 2));
            assert_eq!(f.calls.lock().unwrap().inits.len(), MAX_COMPONENTS * 2 + MAX_PROPS * 2);
        });
    }
}
