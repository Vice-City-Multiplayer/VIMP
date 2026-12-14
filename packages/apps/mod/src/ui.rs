use crate::element::{self, Align, Element, DEFAULT_COLOR};
use crate::input::Nav;
use crate::layout::{self, Prim};
use serde_json::Value;
use std::sync::{Mutex, OnceLock};
use std::time::Instant;

pub const MAX_ELEMENTS: usize = 64;
pub const MAX_TOASTS_SHOWN: usize = 6;

const LOCAL: &str = "~";
pub const LOOK_MENU: &str = "~look.menu";
const DEMO_MENU: &str = "~demo.menu";
const DEMO_BAR: &str = "~demo.bar";

#[derive(Debug, PartialEq)]
pub enum Event {
    Pick { id: String, item: usize },
    Close { id: String },
}

struct Entry {
    id: String,
    el: Element,
    born: u64,
    expires: Option<u64>,
}

#[derive(Default)]
pub struct Store {
    entries: Vec<Entry>,
    local: u32,
}

impl Store {
    #[cfg(test)]
    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn set(&mut self, id: &str, el: Element, now: u64) -> bool {
        let expires = match &el {
            Element::Toast { ms, .. } => Some(now + ms),
            _ => None,
        };
        let entry = Entry { id: id.to_string(), el, born: now, expires };
        if let Some(slot) = self.entries.iter_mut().find(|e| e.id == id) {
            *slot = entry;
            return true;
        }
        if self.entries.len() >= MAX_ELEMENTS {
            return false;
        }
        self.entries.push(entry);
        true
    }

    pub fn del(&mut self, id: &str) {
        self.entries.retain(|e| e.id != id);
    }

    pub fn clear(&mut self) {
        self.entries.clear();
    }

    pub fn expire(&mut self, now: u64) {
        self.entries.retain(|e| e.expires.is_none_or(|t| t > now));
    }

    pub fn toast(&mut self, text: &str, ms: u64, color: u32, now: u64) {
        if self.entries.len() >= MAX_ELEMENTS {
            match self.entries.iter().position(|e| matches!(e.el, Element::Toast { .. })) {
                Some(oldest) => {
                    self.entries.remove(oldest);
                }
                None => return,
            }
        }
        self.local = self.local.wrapping_add(1);
        let id = format!("{LOCAL}toast.{}", self.local);
        let el = Element::Toast { text: element::clean(text, element::MAX_TEXT), ms: ms.clamp(element::MIN_MS, element::MAX_MS), color };
        self.set(&id, el, now);
    }

    pub fn apply(&mut self, op: &str, id: Option<&str>, el: Option<&Value>, now: u64) {
        match op {
            "clear" => self.clear(),
            "del" => {
                if let Some(id) = id.filter(|id| element::valid_id(id)) {
                    self.del(id);
                }
            }
            "set" => {
                let Some(id) = id.filter(|id| element::valid_id(id)) else { return };
                if let Some(el) = el.and_then(element::parse) {
                    self.set(id, el, now);
                }
            }
            _ => {}
        }
    }

    pub fn menu_open(&self) -> bool {
        self.entries.iter().any(|e| matches!(e.el, Element::Menu { .. }))
    }

    pub fn navigate(&mut self, nav: Nav) -> Option<Event> {
        let index = self.entries.iter().rposition(|e| matches!(e.el, Element::Menu { .. }))?;
        match nav {
            Nav::Up | Nav::Down => {
                if let Element::Menu { items, sel, .. } = &mut self.entries[index].el {
                    let n = items.len();
                    *sel = if nav == Nav::Up { (*sel + n - 1) % n } else { (*sel + 1) % n };
                }
                None
            }
            Nav::Enter => {
                let entry = self.entries.remove(index);
                let Element::Menu { sel, .. } = entry.el else { return None };
                Some(Event::Pick { id: entry.id, item: sel })
            }
            Nav::Esc => Some(Event::Close { id: self.entries.remove(index).id }),
        }
    }

    pub fn prims(&self, now: u64) -> Vec<Prim> {
        let mut out: Vec<Prim> = self.entries.iter().flat_map(|e| layout::element(&e.el)).collect();
        let toasts: Vec<&Entry> = self.entries.iter().filter(|e| matches!(e.el, Element::Toast { .. })).collect();
        let first = toasts.len().saturating_sub(MAX_TOASTS_SHOWN);
        for (slot, entry) in toasts.iter().skip(first).enumerate() {
            if let Element::Toast { text, ms, color } = &entry.el {
                out.extend(layout::toast(text, *color, slot, now.saturating_sub(entry.born), *ms));
            }
        }
        out
    }
}

fn store() -> &'static Mutex<Store> {
    static STORE: OnceLock<Mutex<Store>> = OnceLock::new();
    STORE.get_or_init(|| Mutex::new(Store::default()))
}

fn now_ms() -> u64 {
    static START: OnceLock<Instant> = OnceLock::new();
    START.get_or_init(Instant::now).elapsed().as_millis() as u64
}

fn with(f: impl FnOnce(&mut Store, u64)) {
    if let Ok(mut s) = store().lock() {
        f(&mut s, now_ms());
    }
}

pub fn apply(op: &str, id: Option<&str>, el: Option<&Value>) {
    with(|s, now| s.apply(op, id, el, now));
}

pub fn clear() {
    with(|s, _| s.clear());
}

pub fn toast(text: &str, ms: u64, color: u32) {
    with(|s, now| s.toast(text, ms, color, now));
}

pub fn menu_open() -> bool {
    store().lock().map(|s| s.menu_open()).unwrap_or(false)
}

pub fn demo() {
    with(|s, now| {
        let menu = Element::Menu { title: "VIMP UI test".into(), items: vec!["First choice".into(), "Second choice".into(), "Third choice".into()], sel: 0 };
        s.set(DEMO_MENU, menu, now);
        let bar = Element::Bar { x: 0.4, y: 0.92, w: 0.2, h: 0.014, v: 0.65, color: 0x3B82_F6FF, back: 0x0000_0099 };
        s.set(DEMO_BAR, bar, now);
        s.toast("UI test: menu, bar and toast", 5000, DEFAULT_COLOR, now);
    });
}

pub fn open_menu(id: &str, title: &str, items: Vec<String>) {
    if items.is_empty() {
        return;
    }
    with(|s, now| {
        s.set(id, Element::Menu { title: element::clean(title, element::MAX_TEXT), items, sel: 0 }, now);
    });
}

pub fn dispatch(nav: Nav, mut send: impl FnMut(&Event)) {
    let event = store().lock().ok().and_then(|mut s| s.navigate(nav));
    let Some(event) = event else { return };
    let (Event::Pick { id, .. } | Event::Close { id }) = &event;
    if !id.starts_with(LOCAL) || id == LOOK_MENU {
        send(&event);
        return;
    }
    with(|s, _| s.del(DEMO_BAR));
    match event {
        Event::Pick { item, .. } => toast(&format!("You picked choice {}", item + 1), 3000, 0x7CFC_8AFF),
        Event::Close { .. } => toast("Menu closed", 2000, 0xFFD5_4FFF),
    }
}

pub fn draw() {
    let prims = {
        let Ok(mut s) = store().lock() else { return };
        let now = now_ms();
        s.expire(now);
        s.prims(now)
    };
    for prim in prims {
        match prim {
            Prim::Text { text, x, y, size, rgba, align } => crate::nat::draw_text_at(&text, x, y, size, rgba, align == Align::Center),
            Prim::Rect { x, y, w, h, rgba } => crate::nat::draw_rect(x, y, w, h, rgba),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn menu(n: usize) -> Element {
        Element::Menu { title: "T".into(), items: (0..n).map(|i| i.to_string()).collect(), sel: 0 }
    }

    #[test]
    fn set_replaces_by_id() {
        let mut s = Store::default();
        assert!(s.set("a", menu(2), 0));
        assert!(s.set("a", menu(3), 0));
        assert_eq!(s.len(), 1);
        s.del("a");
        assert_eq!(s.len(), 0);
    }

    #[test]
    fn is_bounded() {
        let mut s = Store::default();
        for n in 0..MAX_ELEMENTS {
            assert!(s.set(&format!("e{n}"), menu(1), 0));
        }
        assert!(!s.set("extra", menu(1), 0));
        assert!(s.set("e0", menu(2), 0));
        assert_eq!(s.len(), MAX_ELEMENTS);
        s.toast("local", 1000, 1, 0);
        assert_eq!(s.len(), MAX_ELEMENTS);
    }

    #[test]
    fn local_toast_evicts_the_oldest_toast() {
        let mut s = Store::default();
        for n in 0..MAX_ELEMENTS - 1 {
            s.set(&format!("e{n}"), menu(1), 0);
        }
        s.toast("one", 1000, 1, 0);
        s.toast("two", 1000, 1, 0);
        assert_eq!(s.len(), MAX_ELEMENTS);
        assert_eq!(s.entries.iter().filter(|e| matches!(&e.el, Element::Toast { text, .. } if text == "two")).count(), 1);
        assert_eq!(s.entries.iter().filter(|e| matches!(&e.el, Element::Toast { text, .. } if text == "one")).count(), 0);
    }

    #[test]
    fn toasts_expire() {
        let mut s = Store::default();
        s.apply("set", Some("t"), Some(&json!({"k":"toast","text":"x","ms":1000})), 100);
        s.expire(1099);
        assert_eq!(s.len(), 1);
        s.expire(1100);
        assert_eq!(s.len(), 0);
    }

    #[test]
    fn apply_validates() {
        let mut s = Store::default();
        s.apply("set", Some("bad id"), Some(&json!({"k":"rect","x":0,"y":0,"w":1,"h":1,"color":"ffffffff"})), 0);
        s.apply("set", Some("ok"), Some(&json!({"k":"rect","x":0,"y":0,"w":2,"h":1,"color":"ffffffff"})), 0);
        s.apply("set", None, Some(&json!({"k":"rect","x":0,"y":0,"w":1,"h":1,"color":"ffffffff"})), 0);
        s.apply("set", Some("ok"), None, 0);
        s.apply("nope", Some("ok"), None, 0);
        assert_eq!(s.len(), 0);
        s.apply("set", Some("ok"), Some(&json!({"k":"rect","x":0,"y":0,"w":1,"h":1,"color":"ffffffff"})), 0);
        assert_eq!(s.len(), 1);
        s.apply("del", Some("ok"), None, 0);
        assert_eq!(s.len(), 0);
        s.apply("set", Some("a"), Some(&json!({"k":"rect","x":0,"y":0,"w":1,"h":1,"color":"ffffffff"})), 0);
        s.apply("clear", None, None, 0);
        assert_eq!(s.len(), 0);
    }

    #[test]
    fn menu_navigation_wraps_and_picks() {
        let mut s = Store::default();
        s.set("m", menu(3), 0);
        assert!(s.menu_open());
        assert_eq!(s.navigate(Nav::Up), None);
        assert_eq!(s.navigate(Nav::Up), None);
        assert_eq!(s.navigate(Nav::Down), None);
        assert_eq!(s.navigate(Nav::Enter), Some(Event::Pick { id: "m".into(), item: 2 }));
        assert!(!s.menu_open());
        assert_eq!(s.navigate(Nav::Enter), None);
    }

    #[test]
    fn escape_closes() {
        let mut s = Store::default();
        s.set("m", menu(2), 0);
        assert_eq!(s.navigate(Nav::Esc), Some(Event::Close { id: "m".into() }));
        assert_eq!(s.len(), 0);
    }

    #[test]
    fn newest_menu_has_the_keys() {
        let mut s = Store::default();
        s.set("a", menu(2), 0);
        s.set("b", menu(2), 0);
        assert_eq!(s.navigate(Nav::Esc), Some(Event::Close { id: "b".into() }));
        assert_eq!(s.navigate(Nav::Esc), Some(Event::Close { id: "a".into() }));
    }

    #[test]
    fn shows_only_the_newest_toasts() {
        let mut s = Store::default();
        for n in 0..10 {
            s.toast(&format!("t{n}"), 5000, 1, 0);
        }
        let texts = s.prims(1000).iter().filter(|p| matches!(p, Prim::Text { .. })).count();
        assert_eq!(texts, MAX_TOASTS_SHOWN);
    }

    #[test]
    fn toast_ms_is_clamped() {
        let mut s = Store::default();
        s.toast("x", 5, 1, 0);
        assert!(matches!(s.entries[0].el, Element::Toast { ms: 500, .. }));
    }
}
