use crate::element::{Align, Element};

pub const CHAR_PER_SIZE: f32 = 0.325;

const PAD: f32 = 0.006;
const MUTED: u32 = 0x9AA0_A8FF;
const WHITE: u32 = 0xFFFF_FFFF;

const MENU_Y: f32 = 0.28;
const MENU_MIN_W: f32 = 0.2;
const MENU_MAX_W: f32 = 0.5;
const MENU_TITLE_H: f32 = 0.04;
const MENU_ROW: f32 = 0.028;
const MENU_SIZE: f32 = 0.017;
const MENU_TITLE_SIZE: f32 = 0.019;
const MENU_HINT_SIZE: f32 = 0.014;
const MENU_HINT_H: f32 = 0.03;
const MENU_BACK: u32 = 0x0B0C_0EE6;
const MENU_HEAD: u32 = 0x1A1B_1EF2;
const MENU_SEL: u32 = 0x3B82_F6C8;
const MENU_ITEM: u32 = 0xD0D4_DAFF;
pub const MENU_HINT: &str = "Up/Down  Enter select  Esc close";

const TOAST_RIGHT: f32 = 0.988;
const TOAST_TOP: f32 = 0.05;
const TOAST_STEP: f32 = 0.036;
const TOAST_H: f32 = 0.031;
const TOAST_SIZE: f32 = 0.016;
const TOAST_MIN_W: f32 = 0.12;
const TOAST_MAX_W: f32 = 0.4;
const TOAST_BACK: u32 = 0x0B0C_0EE0;
const TOAST_EDGE_W: f32 = 0.003;
const FADE_IN_MS: f32 = 200.0;
const FADE_OUT_MS: f32 = 500.0;

#[derive(Clone, Debug, PartialEq)]
pub enum Prim {
    Text { text: String, x: f32, y: f32, size: f32, rgba: u32, align: Align },
    Rect { x: f32, y: f32, w: f32, h: f32, rgba: u32 },
}

pub fn text_width(text: &str, size: f32) -> f32 {
    text.chars().count() as f32 * size * CHAR_PER_SIZE
}

pub fn room(width: f32, size: f32) -> usize {
    (width / (size * CHAR_PER_SIZE)).floor().max(1.0) as usize
}

pub fn truncate(text: &str, room: usize) -> String {
    let room = room.max(1);
    if text.chars().count() <= room {
        return text.to_string();
    }
    let mut cut: String = text.chars().take(room - 1).collect();
    cut.push('…');
    cut
}

pub fn wrap(text: &str, room: usize) -> Vec<String> {
    let room = room.max(1);
    let mut lines = Vec::new();
    let mut cur = String::new();
    let mut len = 0usize;
    for word in text.split_whitespace() {
        let mut chars: Vec<char> = word.chars().collect();
        if len > 0 && len + 1 + chars.len() <= room {
            cur.push(' ');
            cur.extend(chars.iter());
            len += 1 + chars.len();
            continue;
        }
        if len > 0 {
            lines.push(std::mem::take(&mut cur));
        }
        while chars.len() > room {
            let rest = chars.split_off(room);
            lines.push(chars.iter().collect());
            chars = rest;
        }
        len = chars.len();
        cur = chars.iter().collect();
    }
    if len > 0 || lines.is_empty() {
        lines.push(cur);
    }
    lines
}

pub fn fade(rgba: u32, k: f32) -> u32 {
    let alpha = ((rgba & 0xFF) as f32 * k.clamp(0.0, 1.0)).round() as u32;
    (rgba & !0xFF) | alpha
}

fn text_prim(text: &str, x: f32, y: f32, size: f32, rgba: u32, align: Align) -> Prim {
    let (x, align) = match align {
        Align::Right => (x - text_width(text, size), Align::Left),
        other => (x, other),
    };
    Prim::Text { text: text.to_string(), x, y, size, rgba, align }
}

fn menu(title: &str, items: &[String], sel: usize) -> Vec<Prim> {
    let widest = items.iter().map(|i| i.chars().count()).chain([title.chars().count(), MENU_HINT.chars().count()]).max().unwrap_or(0);
    let w = (widest as f32 * MENU_SIZE * CHAR_PER_SIZE + PAD * 4.0).clamp(MENU_MIN_W, MENU_MAX_W);
    let x = 0.5 - w / 2.0;
    let h = MENU_TITLE_H + MENU_ROW * items.len() as f32 + PAD + MENU_HINT_H;
    let inner = room(w - PAD * 4.0, MENU_SIZE);
    let mut out = vec![Prim::Rect { x, y: MENU_Y, w, h, rgba: MENU_BACK }, Prim::Rect { x, y: MENU_Y, w, h: MENU_TITLE_H, rgba: MENU_HEAD }];
    out.push(text_prim(&truncate(title, room(w - PAD * 2.0, MENU_TITLE_SIZE)), 0.5, MENU_Y + PAD * 1.2, MENU_TITLE_SIZE, WHITE, Align::Center));
    for (index, item) in items.iter().enumerate() {
        let y = MENU_Y + MENU_TITLE_H + PAD / 2.0 + MENU_ROW * index as f32;
        let picked = index == sel;
        if picked {
            out.push(Prim::Rect { x: x + PAD / 2.0, y: y - 0.002, w: w - PAD, h: MENU_ROW, rgba: MENU_SEL });
        }
        out.push(text_prim(&truncate(item, inner), x + PAD * 2.0, y + 0.002, MENU_SIZE, if picked { WHITE } else { MENU_ITEM }, Align::Left));
    }
    let hint_y = MENU_Y + MENU_TITLE_H + MENU_ROW * items.len() as f32 + PAD;
    out.push(text_prim(MENU_HINT, 0.5, hint_y, MENU_HINT_SIZE, MUTED, Align::Center));
    out
}

pub fn element(el: &Element) -> Vec<Prim> {
    match el {
        Element::Text { x, y, text, size, color, align } => vec![text_prim(text, *x, *y, *size, *color, *align)],
        Element::Rect { x, y, w, h, color } => vec![Prim::Rect { x: *x, y: *y, w: *w, h: *h, rgba: *color }],
        Element::Bar { x, y, w, h, v, color, back } => {
            let mut out = vec![Prim::Rect { x: *x, y: *y, w: *w, h: *h, rgba: *back }];
            if w * v > 0.0 {
                out.push(Prim::Rect { x: *x, y: *y, w: w * v, h: *h, rgba: *color });
            }
            out
        }
        Element::Menu { title, items, sel } => menu(title, items, *sel),
        Element::Toast { .. } => Vec::new(),
    }
}

pub fn toast_alpha(age_ms: u64, ttl_ms: u64) -> f32 {
    let age = age_ms as f32;
    let left = ttl_ms.saturating_sub(age_ms) as f32;
    ((age / FADE_IN_MS).min(1.0) * (left / FADE_OUT_MS).min(1.0)).clamp(0.0, 1.0)
}

pub fn toast(text: &str, rgba: u32, slot: usize, age_ms: u64, ttl_ms: u64) -> Vec<Prim> {
    let k = toast_alpha(age_ms, ttl_ms);
    let w = (text_width(text, TOAST_SIZE) + PAD * 3.0).clamp(TOAST_MIN_W, TOAST_MAX_W);
    let shown = truncate(text, room(w - PAD * 3.0, TOAST_SIZE));
    let x = TOAST_RIGHT - w;
    let y = TOAST_TOP + TOAST_STEP * slot as f32;
    vec![
        Prim::Rect { x, y, w, h: TOAST_H, rgba: fade(TOAST_BACK, k) },
        Prim::Rect { x, y, w: TOAST_EDGE_W, h: TOAST_H, rgba: fade(rgba | 0xFF, k) },
        text_prim(&shown, x + PAD * 1.5, y + PAD * 0.9, TOAST_SIZE, fade(rgba, k), Align::Left),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn width_uses_the_char_heuristic() {
        assert!((text_width("abcd", 0.016) - 4.0 * 0.0052).abs() < 1e-6);
    }

    #[test]
    fn alignment() {
        let l = element(&Element::Text { x: 0.5, y: 0.1, text: "abcd".into(), size: 0.016, color: 1, align: Align::Left });
        let c = element(&Element::Text { x: 0.5, y: 0.1, text: "abcd".into(), size: 0.016, color: 1, align: Align::Center });
        let r = element(&Element::Text { x: 0.5, y: 0.1, text: "abcd".into(), size: 0.016, color: 1, align: Align::Right });
        assert_eq!(l, vec![Prim::Text { text: "abcd".into(), x: 0.5, y: 0.1, size: 0.016, rgba: 1, align: Align::Left }]);
        assert!(matches!(&c[0], Prim::Text { x, align: Align::Center, .. } if *x == 0.5));
        match &r[0] {
            Prim::Text { x, align: Align::Left, .. } => assert!((x - (0.5 - 0.0208)).abs() < 1e-5),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn bar_is_back_plus_value() {
        let bar = Element::Bar { x: 0.1, y: 0.2, w: 0.4, h: 0.02, v: 0.25, color: 0xAABB_CCFF, back: 0x1111_1111 };
        assert_eq!(
            element(&bar),
            vec![
                Prim::Rect { x: 0.1, y: 0.2, w: 0.4, h: 0.02, rgba: 0x1111_1111 },
                Prim::Rect { x: 0.1, y: 0.2, w: 0.1, h: 0.02, rgba: 0xAABB_CCFF },
            ]
        );
        let empty = Element::Bar { x: 0.0, y: 0.0, w: 0.4, h: 0.02, v: 0.0, color: 1, back: 2 };
        assert_eq!(element(&empty).len(), 1);
    }

    #[test]
    fn rect_is_one_primitive() {
        assert_eq!(element(&Element::Rect { x: 0.0, y: 0.0, w: 1.0, h: 1.0, color: 7 }), vec![Prim::Rect { x: 0.0, y: 0.0, w: 1.0, h: 1.0, rgba: 7 }]);
    }

    #[test]
    fn menu_highlights_the_selection() {
        let prims = element(&Element::Menu { title: "T".into(), items: vec!["a".into(), "b".into(), "c".into()], sel: 1 });
        let highlights = prims.iter().filter(|p| matches!(p, Prim::Rect { rgba, .. } if *rgba == MENU_SEL)).count();
        assert_eq!(highlights, 1);
        let texts = prims.iter().filter(|p| matches!(p, Prim::Text { .. })).count();
        assert_eq!(texts, 5);
    }

    #[test]
    fn menu_stays_on_screen() {
        let long = "x".repeat(80);
        for p in element(&Element::Menu { title: long.clone(), items: vec![long], sel: 0 }) {
            if let Prim::Rect { x, w, .. } = p {
                assert!(x >= 0.0 && x + w <= 1.0);
            }
        }
    }

    #[test]
    fn toast_fades_in_and_out() {
        assert_eq!(toast_alpha(0, 4000), 0.0);
        assert_eq!(toast_alpha(1000, 4000), 1.0);
        assert!(toast_alpha(3800, 4000) < 0.5);
        assert_eq!(toast_alpha(4000, 4000), 0.0);
        assert_eq!(toast_alpha(9000, 4000), 0.0);
    }

    #[test]
    fn toasts_stack_downwards_at_the_right() {
        let a = toast("hello", 0xFFFF_FFFF, 0, 1000, 4000);
        let b = toast("hello", 0xFFFF_FFFF, 1, 1000, 4000);
        let (Prim::Rect { x: ax, y: ay, w: aw, .. }, Prim::Rect { y: by, .. }) = (&a[0], &b[0]) else { panic!() };
        assert!(by > ay);
        assert!((ax + aw - TOAST_RIGHT).abs() < 1e-5);
    }

    #[test]
    fn fades_the_alpha_byte() {
        assert_eq!(fade(0x1122_33FF, 0.5), 0x1122_3380);
        assert_eq!(fade(0x1122_33FF, 2.0), 0x1122_33FF);
    }

    #[test]
    fn truncates_with_an_ellipsis() {
        assert_eq!(truncate("short", 10), "short");
        let cut = truncate(&"x".repeat(50), 10);
        assert_eq!(cut.chars().count(), 10);
        assert!(cut.ends_with('…'));
    }

    #[test]
    fn wraps_on_words() {
        assert_eq!(wrap("one two three four", 9), vec!["one two", "three", "four"]);
        assert_eq!(wrap("short", 20), vec!["short"]);
        assert_eq!(wrap("", 20), vec![""]);
    }

    #[test]
    fn wraps_long_words_hard() {
        assert_eq!(wrap("abcdefghij", 4), vec!["abcd", "efgh", "ij"]);
        assert_eq!(wrap("ab abcdefghij", 4), vec!["ab", "abcd", "efgh", "ij"]);
    }

    #[test]
    fn wrapped_lines_fit() {
        let text = "the quick brown fox jumps over the lazy dog ".repeat(5);
        assert!(wrap(&text, 20).iter().all(|l| l.chars().count() <= 20));
    }
}
