use serde::{Deserialize, Serialize};

pub const LIGHT_HEAD: u32 = 1;
pub const LIGHT_HIGH: u32 = 2;
pub const LIGHT_LEFT: u32 = 4;
pub const LIGHT_RIGHT: u32 = 8;
pub const LIGHT_BRAKE: u32 = 16;
pub const LIGHT_REVERSE: u32 = 32;
pub const LIGHT_SIREN: u32 = 64;
pub const LIGHT_ALL: u32 = 127;
pub const PLATE_LENGTH: usize = 8;
const PERMILLE_STEP: f32 = 5.0;
const STEER_STEP: f32 = 0.04;
const SPEED_STEP: f32 = 0.5;
const MAX_WHEEL_SPEED: f32 = 300.0;

macro_rules! fields {
    ($($name:ident: $ty:ty),* $(,)?) => {
        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
        pub struct VehExtras {
            $(#[serde(default, skip_serializing_if = "Option::is_none")] pub $name: Option<$ty>,)*
        }

        impl VehExtras {
            pub fn merge(&mut self, other: &VehExtras) {
                $(if other.$name.is_some() { self.$name = other.$name.clone(); })*
            }

            pub fn is_empty(&self) -> bool {
                true $(&& self.$name.is_none())*
            }
        }
    };
}

fields! {
    c: [u32; 2],
    k: [String; 2],
    l: u32,
    d: u32,
    db: u32,
    wn: u32,
    ty: u32,
    bh: f32,
    eh: f32,
    e: bool,
    sa: f32,
    ws: f32,
    hb: bool,
    hn: bool,
    pl: String,
    lv: u32,
    ex: u32,
}

pub fn pack(bits: &[bool]) -> u32 {
    bits.iter().take(32).enumerate().fold(0, |mask, (i, on)| mask | (u32::from(*on) << i))
}

pub fn bit(mask: u32, i: usize) -> bool {
    i < 32 && mask >> i & 1 == 1
}

pub fn changed_bits(before: u32, after: u32) -> Vec<(usize, bool)> {
    (0..32).filter(|i| bit(before, *i) != bit(after, *i)).map(|i| (i, bit(after, i))).collect()
}

fn near(a: Option<f32>, b: Option<f32>, step: f32) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => (a - b).abs() < step,
        (None, None) => true,
        _ => false,
    }
}

pub fn clamp_unit(v: f32) -> f32 {
    if v.is_finite() {
        v.clamp(-1.0, 1.0)
    } else {
        0.0
    }
}

pub fn clean_plate(text: &str) -> String {
    text.chars().filter(|c| (' '..='~').contains(c)).take(PLATE_LENGTH).collect()
}

pub fn clean_rgb(text: &str) -> Option<String> {
    (text.len() == 6 && text.chars().all(|c| c.is_ascii_hexdigit())).then(|| text.to_ascii_lowercase())
}

pub fn rgb_bytes(hex: &str) -> Option<(u8, u8, u8)> {
    let hex = clean_rgb(hex)?;
    let byte = |i: usize| u8::from_str_radix(&hex[i..i + 2], 16).ok();
    Some((byte(0)?, byte(2)?, byte(4)?))
}

impl VehExtras {
    pub fn sanitized(&self) -> VehExtras {
        let permille = |v: f32| if v.is_finite() { v.clamp(0.0, 1000.0) } else { 0.0 };
        let rgb = self.k.as_ref().and_then(|k| Some([clean_rgb(&k[0])?, clean_rgb(&k[1])?]));
        VehExtras {
            c: self.c.map(|c| [c[0].min(255), c[1].min(255)]),
            k: rgb,
            l: self.l.map(|l| l & LIGHT_ALL),
            d: self.d.map(|m| m & 0xff),
            db: self.db.map(|m| m & 0xff),
            wn: self.wn.map(|m| m & 0xff),
            ty: self.ty.map(|m| m & 0xffff),
            bh: self.bh.map(permille),
            eh: self.eh.map(permille),
            e: self.e,
            sa: self.sa.map(clamp_unit),
            ws: self.ws.map(|v| if v.is_finite() { v.clamp(-MAX_WHEEL_SPEED, MAX_WHEEL_SPEED) } else { 0.0 }),
            hb: self.hb,
            hn: self.hn,
            pl: self.pl.as_deref().map(clean_plate),
            lv: self.lv.map(|v| v.min(255)),
            ex: self.ex.map(|m| m & 0xffff),
        }
    }
}

fn changed<T: PartialEq + Clone>(known: &Option<T>, now: &Option<T>) -> Option<T> {
    if known == now {
        None
    } else {
        now.clone()
    }
}

pub fn diff(known: &VehExtras, now: &VehExtras) -> VehExtras {
    let pick = |k: Option<f32>, n: Option<f32>, step: f32| if near(k, n, step) { None } else { n };
    VehExtras {
        c: changed(&known.c, &now.c),
        k: changed(&known.k, &now.k),
        l: changed(&known.l, &now.l),
        d: changed(&known.d, &now.d),
        db: changed(&known.db, &now.db),
        wn: changed(&known.wn, &now.wn),
        ty: changed(&known.ty, &now.ty),
        bh: pick(known.bh, now.bh, PERMILLE_STEP),
        eh: pick(known.eh, now.eh, PERMILLE_STEP),
        e: changed(&known.e, &now.e),
        sa: pick(known.sa, now.sa, STEER_STEP),
        ws: pick(known.ws, now.ws, SPEED_STEP),
        hb: changed(&known.hb, &now.hb),
        hn: changed(&known.hn, &now.hn),
        pl: changed(&known.pl, &now.pl),
        lv: changed(&known.lv, &now.lv),
        ex: changed(&known.ex, &now.ex),
    }
}

pub struct Sender {
    known: VehExtras,
    since_full: u32,
}

const FULL_EVERY: u32 = 90;

impl Default for Sender {
    fn default() -> Self {
        Sender { known: VehExtras::default(), since_full: FULL_EVERY }
    }
}

impl Sender {
    pub fn reset(&mut self) {
        *self = Sender::default();
    }

    pub fn plan(&mut self, now: VehExtras) -> Option<VehExtras> {
        let now = now.sanitized();
        self.since_full += 1;
        let out = if self.since_full >= FULL_EVERY {
            self.since_full = 0;
            self.known = VehExtras::default();
            now.clone()
        } else {
            diff(&self.known, &now)
        };
        self.known.merge(&out);
        (!out.is_empty()).then_some(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_pack_and_unpack() {
        let mask = pack(&[true, false, true, true]);
        assert_eq!(mask, 0b1101);
        assert!(bit(mask, 0) && !bit(mask, 1) && bit(mask, 3) && !bit(mask, 40));
        assert_eq!(changed_bits(0b0101, 0b0110), vec![(0, false), (1, true)]);
    }

    #[test]
    fn merge_keeps_what_is_not_sent() {
        let mut a = VehExtras { bh: Some(900.0), l: Some(1), ..Default::default() };
        a.merge(&VehExtras { bh: Some(500.0), ..Default::default() });
        assert_eq!((a.bh, a.l), (Some(500.0), Some(1)));
    }

    #[test]
    fn sanitize_clamps_everything() {
        let wild = VehExtras {
            c: Some([900, 3]),
            k: Some(["FF00aa".into(), "12".into()]),
            l: Some(255),
            bh: Some(f32::NAN),
            eh: Some(5000.0),
            sa: Some(3.0),
            ws: Some(-9999.0),
            pl: Some("ab\u{7}c defghijk".into()),
            ..Default::default()
        };
        let s = wild.sanitized();
        assert_eq!((s.c, s.k, s.l), (Some([255, 3]), None, Some(127)));
        assert_eq!((s.bh, s.eh, s.sa, s.ws), (Some(0.0), Some(1000.0), Some(1.0), Some(-300.0)));
        assert_eq!(s.pl.as_deref(), Some("abc defg"));
        let ok = VehExtras { k: Some(["FF00aa".into(), "000000".into()]), ..Default::default() }.sanitized();
        assert_eq!(ok.k, Some(["ff00aa".into(), "000000".into()]));
    }

    #[test]
    fn diff_ignores_noise_and_reports_changes() {
        let known = VehExtras { bh: Some(900.0), sa: Some(0.1), l: Some(1), ..Default::default() };
        let now = VehExtras { bh: Some(902.0), sa: Some(0.5), l: Some(1), d: Some(1), ..Default::default() };
        let d = diff(&known, &now);
        assert_eq!((d.bh, d.sa, d.l, d.d), (None, Some(0.5), None, Some(1)));
    }

    #[test]
    fn sender_sends_full_then_deltas_then_full_again() {
        let mut s = Sender::default();
        let a = VehExtras { l: Some(1), bh: Some(1000.0), ..Default::default() };
        assert_eq!(s.plan(a.clone()), Some(a.clone()));
        assert_eq!(s.plan(a.clone()), None);
        let b = VehExtras { l: Some(3), ..a.clone() };
        assert_eq!(s.plan(b.clone()), Some(VehExtras { l: Some(3), ..Default::default() }));
        let mut fulls = 0;
        for _ in 0..FULL_EVERY * 2 {
            if s.plan(b.clone()) == Some(b.clone()) {
                fulls += 1;
            }
        }
        assert_eq!(fulls, 2);
        s.reset();
        assert_eq!(s.plan(b.clone()), Some(b));
    }

    #[test]
    fn rgb_parses_hex_bytes() {
        assert_eq!(rgb_bytes("FF8001"), Some((255, 128, 1)));
        assert_eq!(rgb_bytes("ff80"), None);
        assert_eq!(rgb_bytes("gg0000"), None);
    }

    #[test]
    fn wire_form_skips_empty_fields() {
        let x = VehExtras { l: Some(5), pl: Some("AB".into()), ..Default::default() };
        assert_eq!(serde_json::to_string(&x).unwrap(), r#"{"l":5,"pl":"AB"}"#);
        let back: VehExtras = serde_json::from_str(r#"{"c":[1,2],"sa":-0.5,"unknown":1}"#).unwrap();
        assert_eq!((back.c, back.sa), (Some([1, 2]), Some(-0.5)));
    }
}
