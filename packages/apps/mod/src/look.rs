use crate::proto::parse_model;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::{Duration, Instant};

pub const MAX_COMPONENTS: usize = 12;
pub const MAX_PROPS: usize = 8;
pub const VALUE_MIN: i32 = -1;
pub const VALUE_MAX: i32 = 1000;
pub const POLL_EVERY: Duration = Duration::from_millis(500);
pub const REFRESH_EVERY: Duration = Duration::from_secs(10);
pub const ASK_AGAIN: Duration = Duration::from_millis(1500);
pub const TRACKED_MAX: usize = 512;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Look {
    #[serde(default)]
    pub m: String,
    #[serde(default)]
    pub c: Vec<i32>,
    #[serde(default)]
    pub p: Vec<i32>,
}

fn clean(values: &[i32], pairs: usize) -> Vec<i32> {
    let even = values.len() - values.len() % 2;
    values[..even.min(pairs * 2)].iter().map(|v| (*v).clamp(VALUE_MIN, VALUE_MAX)).collect()
}

fn is_hex_key(text: &str) -> bool {
    (1..=16).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_hexdigit())
}

impl Look {
    pub fn model(&self) -> u64 {
        parse_model(&self.m)
    }

    pub fn sanitized(&self) -> Option<Look> {
        let m = self.m.trim_start_matches("0x").to_ascii_lowercase();
        let empty = m.is_empty();
        if !empty && !is_hex_key(&m) {
            return None;
        }
        Some(Look { m, c: clean(&self.c, MAX_COMPONENTS), p: clean(&self.p, MAX_PROPS) })
    }
}

pub fn pairs(values: &[i32]) -> impl Iterator<Item = (usize, i32, i32)> + '_ {
    values.as_chunks::<2>().0.iter().enumerate().map(|(slot, pair)| (slot, pair[0], pair[1]))
}

pub fn differs(wanted: &Look, actual: &Look) -> bool {
    let off = |wanted: &[i32], actual: &[i32]| {
        pairs(wanted).any(|(slot, drawable, texture)| {
            drawable >= 0 && pairs(actual).nth(slot).is_none_or(|(_, d, t)| d != drawable || (texture >= 0 && t != texture))
        })
    };
    off(&wanted.c, &actual.c) || off(&wanted.p, &actual.p)
}

pub fn effective(read: Look, supported: bool, wanted: Option<&Look>) -> Look {
    match wanted {
        Some(w) if !supported && (w.m.is_empty() || w.model() == read.model()) => Look { m: read.m, c: w.c.clone(), p: w.p.clone() },
        _ => read,
    }
}

#[derive(Default)]
pub struct Watch {
    next_poll: Option<Instant>,
    pending: Option<Look>,
    sent: Option<Look>,
    sent_at: Option<Instant>,
}

impl Watch {
    pub fn due(&mut self, now: Instant) -> bool {
        if self.next_poll.is_some_and(|t| now < t) {
            return false;
        }
        self.next_poll = Some(now + POLL_EVERY);
        true
    }

    pub fn observe(&mut self, current: Look, now: Instant) -> Option<Look> {
        let refresh = self.sent_at.is_some_and(|t| now - t >= REFRESH_EVERY);
        if self.sent.as_ref() == Some(&current) {
            self.pending = None;
            return refresh.then(|| self.mark(current, now));
        }
        if self.pending.as_ref() == Some(&current) {
            self.pending = None;
            return Some(self.mark(current, now));
        }
        self.pending = Some(current);
        None
    }

    fn mark(&mut self, look: Look, now: Instant) -> Look {
        self.sent = Some(look.clone());
        self.sent_at = Some(now);
        look
    }

    pub fn reset(&mut self) {
        *self = Watch::default();
    }
}

#[derive(Default)]
pub struct Requests {
    known: HashMap<u32, u32>,
    asked: HashMap<u32, Instant>,
}

impl Requests {
    pub fn needs(&mut self, id: u32, lv: Option<u32>, now: Instant) -> bool {
        let Some(lv) = lv.filter(|lv| *lv > 0) else { return false };
        if self.known.get(&id) == Some(&lv) || self.asked.get(&id).is_some_and(|t| now - *t < ASK_AGAIN) {
            return false;
        }
        if self.asked.len() >= TRACKED_MAX {
            self.asked.clear();
        }
        self.asked.insert(id, now);
        true
    }

    pub fn got(&mut self, id: u32, lv: u32) {
        if self.known.len() >= TRACKED_MAX {
            self.known.clear();
        }
        self.known.insert(id, lv);
    }

    pub fn forget(&mut self, id: u32) {
        self.known.remove(&id);
        self.asked.remove(&id);
    }

    pub fn clear(&mut self) {
        self.known.clear();
        self.asked.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn look(m: &str, c: &[i32], p: &[i32]) -> Look {
        Look { m: m.into(), c: c.to_vec(), p: p.to_vec() }
    }

    #[test]
    fn sanitizing_clamps_trims_and_rejects() {
        let long = vec![5; 40];
        let s = look("0xAB", &long, &long).sanitized().unwrap();
        assert_eq!((s.m.as_str(), s.c.len(), s.p.len()), ("ab", MAX_COMPONENTS * 2, MAX_PROPS * 2));
        assert_eq!(look("ab", &[1, 2, 3], &[]).sanitized().unwrap().c, vec![1, 2]);
        assert_eq!(look("ab", &[-50, 5000], &[]).sanitized().unwrap().c, vec![VALUE_MIN, VALUE_MAX]);
        assert_eq!(look("zz", &[], &[]).sanitized(), None);
        assert_eq!(look("12345678901234567", &[], &[]).sanitized(), None);
        assert_eq!(look("", &[1, 2], &[]).sanitized().unwrap().m, "");
    }

    #[test]
    fn serde_shape() {
        let json = serde_json::to_string(&look("ab", &[1, 2], &[-1, 0])).unwrap();
        assert_eq!(json, r#"{"m":"ab","c":[1,2],"p":[-1,0]}"#);
        let back: Look = serde_json::from_str(r#"{"m":"ab"}"#).unwrap();
        assert_eq!(back, look("ab", &[], &[]));
    }

    #[test]
    fn differs_ignores_skipped_slots() {
        let wanted = look("a", &[-1, -1, 4, 2], &[0, 1]);
        assert!(!differs(&wanted, &look("a", &[9, 9, 4, 2], &[0, 1])));
        assert!(differs(&wanted, &look("a", &[9, 9, 4, 3], &[0, 1])));
        assert!(differs(&wanted, &look("a", &[9, 9, 5, 2], &[0, 1])));
        assert!(differs(&wanted, &look("a", &[], &[0, 1])));
        assert!(differs(&wanted, &look("a", &[9, 9, 4, 2], &[1, 1])));
        assert!(!differs(&look("a", &[4, -1], &[]), &look("a", &[4, 7], &[])));
    }

    #[test]
    fn effective_prefers_the_game_when_it_can_be_read() {
        let read = look("a", &[1, 1], &[]);
        let wanted = look("a", &[7, 7], &[2, 2]);
        assert_eq!(effective(read.clone(), true, Some(&wanted)), read);
        assert_eq!(effective(read.clone(), false, Some(&wanted)), look("a", &[7, 7], &[2, 2]));
        assert_eq!(effective(read.clone(), false, Some(&look("b", &[7, 7], &[]))), read);
        assert_eq!(effective(read.clone(), false, None), read);
    }

    #[test]
    fn watch_sends_after_two_equal_polls_and_refreshes() {
        let t0 = Instant::now();
        let mut w = Watch::default();
        assert!(w.due(t0));
        assert!(!w.due(t0 + Duration::from_millis(100)));
        assert!(w.due(t0 + POLL_EVERY));
        let a = look("a", &[1, 1], &[]);
        let b = look("a", &[2, 1], &[]);
        assert_eq!(w.observe(a.clone(), t0), None);
        assert_eq!(w.observe(b.clone(), t0), None);
        assert_eq!(w.observe(b.clone(), t0), Some(b.clone()));
        assert_eq!(w.observe(b.clone(), t0 + Duration::from_secs(1)), None);
        assert_eq!(w.observe(a.clone(), t0 + Duration::from_secs(2)), None);
        assert_eq!(w.observe(b.clone(), t0 + Duration::from_secs(3)), None);
        assert_eq!(w.observe(b.clone(), t0 + REFRESH_EVERY + Duration::from_secs(1)), Some(b.clone()));
        w.reset();
        assert_eq!(w.observe(b.clone(), t0), None);
        assert_eq!(w.observe(b.clone(), t0), Some(b));
    }

    #[test]
    fn requests_follow_the_version() {
        let t0 = Instant::now();
        let mut r = Requests::default();
        assert!(!r.needs(2, None, t0));
        assert!(!r.needs(2, Some(0), t0));
        assert!(r.needs(2, Some(1), t0));
        assert!(!r.needs(2, Some(1), t0 + Duration::from_millis(500)));
        assert!(r.needs(2, Some(1), t0 + ASK_AGAIN));
        r.got(2, 1);
        assert!(!r.needs(2, Some(1), t0 + Duration::from_secs(9)));
        assert!(r.needs(2, Some(2), t0 + Duration::from_secs(9)));
        r.forget(2);
        assert!(r.needs(2, Some(1), t0 + Duration::from_secs(20)));
    }

    #[test]
    fn requests_are_bounded() {
        let t0 = Instant::now();
        let mut r = Requests::default();
        for id in 0..(TRACKED_MAX as u32 * 3) {
            r.needs(id, Some(1), t0);
            r.got(id, 1);
        }
        assert!(r.known.len() <= TRACKED_MAX && r.asked.len() <= TRACKED_MAX);
    }
}
