use serde_json::Value;

pub const MAX_TEXT: usize = 240;
pub const MAX_ITEM: usize = 80;
pub const MAX_ITEMS: usize = 20;
pub const MIN_SIZE: f64 = 0.005;
pub const MAX_SIZE: f64 = 0.1;
pub const MIN_MS: u64 = 500;
pub const MAX_MS: u64 = 30_000;

pub const DEFAULT_SIZE: f32 = 0.016;
pub const DEFAULT_COLOR: u32 = 0xFFFF_FFFF;
pub const DEFAULT_BAR: u32 = 0x3B82_F6FF;
pub const DEFAULT_BACK: u32 = 0x0000_0099;
pub const DEFAULT_TOAST_MS: u64 = 4000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Align {
    Left,
    Center,
    Right,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Element {
    Text { x: f32, y: f32, text: String, size: f32, color: u32, align: Align },
    Rect { x: f32, y: f32, w: f32, h: f32, color: u32 },
    Bar { x: f32, y: f32, w: f32, h: f32, v: f32, color: u32, back: u32 },
    Menu { title: String, items: Vec<String>, sel: usize },
    Toast { text: String, ms: u64, color: u32 },
}

pub fn valid_id(id: &str) -> bool {
    (1..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b':' | b'-'))
}

pub fn parse_color(text: &str) -> Option<u32> {
    if text.len() != 8 || !text.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    u32::from_str_radix(text, 16).ok()
}

pub fn clean(text: &str, max: usize) -> String {
    text.chars().filter(|ch| !ch.is_control()).take(max).collect()
}

fn unit(el: &Value, key: &str) -> Option<f32> {
    let n = el.get(key)?.as_f64()?;
    (n.is_finite() && (0.0..=1.0).contains(&n)).then_some(n as f32)
}

fn color(el: &Value, key: &str, default: u32) -> Option<u32> {
    match el.get(key) {
        None => Some(default),
        Some(v) => parse_color(v.as_str()?),
    }
}

fn text(el: &Value, key: &str) -> Option<String> {
    Some(clean(el.get(key)?.as_str()?, MAX_TEXT))
}

fn size(el: &Value) -> Option<f32> {
    match el.get("size") {
        None => Some(DEFAULT_SIZE),
        Some(v) => {
            let n = v.as_f64()?;
            (n.is_finite() && (MIN_SIZE..=MAX_SIZE).contains(&n)).then_some(n as f32)
        }
    }
}

fn align(el: &Value) -> Option<Align> {
    match el.get("align") {
        None => Some(Align::Left),
        Some(v) => match v.as_str()? {
            "l" => Some(Align::Left),
            "c" => Some(Align::Center),
            "r" => Some(Align::Right),
            _ => None,
        },
    }
}

fn menu(el: &Value) -> Option<Element> {
    let raw = el.get("items")?.as_array()?;
    if raw.is_empty() || raw.len() > MAX_ITEMS {
        return None;
    }
    let items = raw.iter().map(|v| v.as_str().map(|s| clean(s, MAX_ITEM))).collect::<Option<Vec<_>>>()?;
    let sel = match el.get("sel") {
        None => 0,
        Some(v) => v.as_u64().filter(|n| *n < MAX_ITEMS as u64)? as usize,
    };
    Some(Element::Menu { title: text(el, "title")?, sel: sel.min(items.len() - 1), items })
}

fn toast(el: &Value) -> Option<Element> {
    let ms = match el.get("ms") {
        None => DEFAULT_TOAST_MS,
        Some(v) => v.as_u64().filter(|n| (MIN_MS..=MAX_MS).contains(n))?,
    };
    Some(Element::Toast { text: text(el, "text")?, ms, color: color(el, "color", DEFAULT_COLOR)? })
}

pub fn parse(el: &Value) -> Option<Element> {
    match el.get("k")?.as_str()? {
        "text" => Some(Element::Text {
            x: unit(el, "x")?,
            y: unit(el, "y")?,
            text: text(el, "text")?,
            size: size(el)?,
            color: color(el, "color", DEFAULT_COLOR)?,
            align: align(el)?,
        }),
        "rect" => Some(Element::Rect { x: unit(el, "x")?, y: unit(el, "y")?, w: unit(el, "w")?, h: unit(el, "h")?, color: parse_color(el.get("color")?.as_str()?)? }),
        "bar" => Some(Element::Bar {
            x: unit(el, "x")?,
            y: unit(el, "y")?,
            w: unit(el, "w")?,
            h: unit(el, "h")?,
            v: unit(el, "v")?,
            color: color(el, "color", DEFAULT_BAR)?,
            back: color(el, "back", DEFAULT_BACK)?,
        }),
        "menu" => menu(el),
        "toast" => toast(el),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn ids_follow_the_contract() {
        assert!(valid_id("hud.hp:1_a-b"));
        assert!(!valid_id(""));
        assert!(!valid_id("a b"));
        assert!(!valid_id("~local"));
        assert!(!valid_id(&"a".repeat(65)));
    }

    #[test]
    fn colours_are_eight_hex_digits() {
        assert_eq!(parse_color("FF00aa80"), Some(0xFF00_AA80));
        assert_eq!(parse_color("FF00AA"), None);
        assert_eq!(parse_color("+F00AA80"), None);
        assert_eq!(parse_color("GG00AA80"), None);
    }

    #[test]
    fn text_defaults() {
        let el = parse(&json!({"k":"text","x":0.5,"y":0.1,"text":"hi"}));
        assert_eq!(el, Some(Element::Text { x: 0.5, y: 0.1, text: "hi".into(), size: DEFAULT_SIZE, color: DEFAULT_COLOR, align: Align::Left }));
    }

    #[test]
    fn rejects_out_of_range_values() {
        assert_eq!(parse(&json!({"k":"text","x":1.5,"y":0.1,"text":"hi"})), None);
        assert_eq!(parse(&json!({"k":"text","x":-0.1,"y":0.1,"text":"hi"})), None);
        assert_eq!(parse(&json!({"k":"text","x":0.1,"y":0.1,"text":"hi","size":0.5})), None);
        assert_eq!(parse(&json!({"k":"text","x":0.1,"y":0.1,"text":"hi","color":"red"})), None);
        assert_eq!(parse(&json!({"k":"text","x":0.1,"y":0.1,"text":"hi","align":"x"})), None);
        assert_eq!(parse(&json!({"k":"text","x":0.1,"text":"hi"})), None);
        assert_eq!(parse(&json!({"k":"rect","x":0,"y":0,"w":1,"h":1})), None);
        assert_eq!(parse(&json!({"k":"bar","x":0,"y":0,"w":1,"h":1,"v":2})), None);
        assert_eq!(parse(&json!({"k":"toast","text":"a","ms":10})), None);
        assert_eq!(parse(&json!({"k":"toast","text":"a","ms":99999})), None);
        assert_eq!(parse(&json!({"k":"nope"})), None);
        assert_eq!(parse(&json!("text")), None);
    }

    #[test]
    fn bar_and_rect_and_toast() {
        assert_eq!(
            parse(&json!({"k":"bar","x":0.1,"y":0.2,"w":0.3,"h":0.02,"v":0.5})),
            Some(Element::Bar { x: 0.1, y: 0.2, w: 0.3, h: 0.02, v: 0.5, color: DEFAULT_BAR, back: DEFAULT_BACK })
        );
        assert_eq!(
            parse(&json!({"k":"rect","x":0,"y":0,"w":1,"h":1,"color":"11223344"})),
            Some(Element::Rect { x: 0.0, y: 0.0, w: 1.0, h: 1.0, color: 0x1122_3344 })
        );
        assert_eq!(
            parse(&json!({"k":"toast","text":"hey"})),
            Some(Element::Toast { text: "hey".into(), ms: DEFAULT_TOAST_MS, color: DEFAULT_COLOR })
        );
    }

    #[test]
    fn menus_are_bounded_and_clamped() {
        let ok = parse(&json!({"k":"menu","title":"T","items":["a","b"],"sel":9}));
        assert_eq!(ok, Some(Element::Menu { title: "T".into(), items: vec!["a".into(), "b".into()], sel: 1 }));
        assert_eq!(parse(&json!({"k":"menu","title":"T","items":[]})), None);
        assert_eq!(parse(&json!({"k":"menu","title":"T","items":[1]})), None);
        let many: Vec<String> = (0..21).map(|n| n.to_string()).collect();
        assert_eq!(parse(&json!({"k":"menu","title":"T","items":many})), None);
        assert_eq!(parse(&json!({"k":"menu","title":"T","items":["a"],"sel":20})), None);
    }

    #[test]
    fn text_is_cleaned_and_capped() {
        assert_eq!(clean("a\nb\u{0}c", 10), "abc");
        assert_eq!(clean(&"x".repeat(500), MAX_TEXT).chars().count(), MAX_TEXT);
    }
}
