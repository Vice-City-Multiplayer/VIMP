use crate::proto::RosterEntry;
use crate::tp::{self, Miss};
use std::collections::{HashMap, HashSet};

const MIN_KEEP_MS: f64 = 6000.0;
const KEEP_PERIODS: f64 = 3.0;
pub const BLIP_CAP: usize = 64;
const UNKNOWN: f32 = f32::MAX;

pub struct Entry {
    pub name: String,
    pub pos: [f32; 3],
    pub g: u32,
    pub seen: f64,
}

#[derive(Default)]
pub struct Roster {
    entries: HashMap<u32, Entry>,
    me: Option<u32>,
    period_ms: f64,
    n: u32,
    n_at: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Listed {
    pub id: u32,
    pub name: String,
    pub dist: f32,
}

pub fn distance(a: [f32; 3], b: [f32; 3]) -> f32 {
    let (dx, dy, dz) = (a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    (dx * dx + dy * dy + dz * dz).sqrt()
}

impl Roster {
    pub fn set_me(&mut self, id: Option<u32>) {
        self.me = id;
        if let Some(id) = id {
            self.entries.remove(&id);
        }
    }

    pub fn clear(&mut self) {
        self.entries.clear();
        self.period_ms = 0.0;
        self.n = 0;
        self.n_at = 0.0;
    }

    pub fn remove(&mut self, id: u32) {
        self.entries.remove(&id);
    }

    fn keep_ms(&self) -> f64 {
        (self.period_ms * KEEP_PERIODS).max(MIN_KEEP_MS)
    }

    pub fn expire(&mut self, now: f64) {
        let keep = self.keep_ms();
        self.entries.retain(|_, e| now - e.seen <= keep);
    }

    pub fn apply(&mut self, g: u32, ms: u32, n: u32, pl: &[RosterEntry], now: f64) {
        self.period_ms = f64::from(ms);
        self.expire(now);
        if n >= self.n || now - self.n_at > self.keep_ms() {
            self.n = n;
            self.n_at = now;
        }
        for (id, name, x, y, z) in pl {
            if Some(*id) == self.me {
                continue;
            }
            if self.entries.get(id).is_some_and(|e| e.g > g) {
                continue;
            }
            self.entries.insert(*id, Entry { name: name.clone(), pos: [*x, *y, *z], g, seen: now });
        }
    }

    pub fn total(&self, now: f64) -> usize {
        if now - self.n_at > self.keep_ms() {
            return 0;
        }
        self.n as usize
    }

    #[cfg(test)]
    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn get(&self, id: u32) -> Option<&Entry> {
        self.entries.get(&id)
    }

    pub fn merged<'a>(&'a self, ghosts: &[(u32, &'a str)]) -> Vec<(u32, &'a str)> {
        let known: HashSet<u32> = ghosts.iter().map(|(id, _)| *id).collect();
        let mut rest: Vec<(u32, &str)> = self.entries.iter().filter(|(id, _)| !known.contains(id)).map(|(id, e)| (*id, e.name.as_str())).collect();
        rest.sort_by_key(|(id, _)| *id);
        ghosts.iter().copied().chain(rest).collect()
    }

    pub fn find(&self, query: &str, ghosts: &[(u32, &str)]) -> Result<u32, Miss> {
        tp::find_player(query, &self.merged(ghosts))
    }

    pub fn nearest(&self, from: [f32; 3], cap: usize, skip: impl Fn(u32) -> bool) -> Vec<u32> {
        let mut near: Vec<(u32, f32)> = self.entries.iter().filter(|(id, _)| !skip(**id)).map(|(id, e)| (*id, distance(from, e.pos))).collect();
        near.sort_by(|a, b| a.1.total_cmp(&b.1).then(a.0.cmp(&b.0)));
        near.into_iter().take(cap).map(|(id, _)| id).collect()
    }
}

pub fn listing(roster: &Roster, ghosts: &[(u32, &str, Option<[f32; 3]>)], from: [f32; 3]) -> Vec<Listed> {
    let known: HashSet<u32> = ghosts.iter().map(|(id, _, _)| *id).collect();
    let from_ghosts = ghosts.iter().map(|(id, name, pos)| {
        let pos = pos.or_else(|| roster.get(*id).map(|e| e.pos));
        Listed { id: *id, name: name.to_string(), dist: pos.map_or(UNKNOWN, |p| distance(from, p)) }
    });
    let from_roster = roster.entries.iter().filter(|(id, _)| !known.contains(id)).map(|(id, e)| Listed { id: *id, name: e.name.clone(), dist: distance(from, e.pos) });
    let mut all: Vec<Listed> = from_ghosts.chain(from_roster).collect();
    sort_by_distance(&mut all);
    all
}

pub fn sort_by_distance(list: &mut [Listed]) {
    list.sort_by(|a, b| a.dist.total_cmp(&b.dist).then(a.id.cmp(&b.id)));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: u32, name: &str, x: f32) -> RosterEntry {
        (id, name.to_string(), x, 0.0, 0.0)
    }

    fn filled() -> Roster {
        let mut r = Roster::default();
        r.apply(1, 2000, 4, &[entry(1, "Me", 0.0), entry(2, "Ana", 10.0), entry(3, "Bo", 5.0), entry(4, "bob", 50.0)], 0.0);
        r
    }

    #[test]
    fn stores_entries_and_skips_me() {
        let mut r = Roster::default();
        r.set_me(Some(1));
        r.apply(1, 2000, 2, &[entry(1, "Me", 0.0), entry(2, "Ana", 10.0)], 100.0);
        assert_eq!(r.len(), 1);
        assert_eq!(r.get(2).unwrap().name, "Ana");
        r.set_me(Some(2));
        assert_eq!(r.len(), 0);
    }

    #[test]
    fn drops_entries_after_three_periods() {
        let mut r = filled();
        r.apply(2, 2000, 4, &[entry(2, "Ana", 11.0)], 5000.0);
        r.expire(6001.0);
        assert_eq!(r.len(), 1);
        assert_eq!(r.get(2).unwrap().pos[0], 11.0);
        r.expire(11000.0);
        assert_eq!(r.len(), 1);
        r.expire(11000.1);
        assert_eq!(r.len(), 0);
    }

    #[test]
    fn keeps_longer_for_slow_periods() {
        let mut r = Roster::default();
        r.apply(1, 20000, 1, &[entry(2, "Ana", 1.0)], 0.0);
        r.expire(59000.0);
        assert_eq!(r.len(), 1);
        r.expire(60001.0);
        assert_eq!(r.len(), 0);
    }

    #[test]
    fn minimum_keep_is_six_seconds() {
        let mut r = Roster::default();
        r.apply(1, 100, 1, &[entry(2, "Ana", 1.0)], 0.0);
        r.expire(5999.0);
        assert_eq!(r.len(), 1);
        r.expire(6001.0);
        assert_eq!(r.len(), 0);
    }

    #[test]
    fn older_generation_does_not_overwrite() {
        let mut r = Roster::default();
        r.apply(5, 2000, 1, &[entry(2, "Ana", 9.0)], 0.0);
        r.apply(4, 2000, 1, &[entry(2, "Old", 1.0)], 10.0);
        assert_eq!((r.get(2).unwrap().name.as_str(), r.get(2).unwrap().pos[0], r.get(2).unwrap().seen), ("Ana", 9.0, 0.0));
        r.apply(5, 2000, 1, &[entry(2, "Ana", 8.0)], 20.0);
        assert_eq!(r.get(2).unwrap().pos[0], 8.0);
    }

    #[test]
    fn total_is_the_largest_recent_n() {
        let mut r = Roster::default();
        r.apply(1, 2000, 900, &[], 0.0);
        r.apply(1, 2000, 40, &[], 1000.0);
        assert_eq!(r.total(1000.0), 900);
        r.apply(2, 2000, 40, &[], 7000.0);
        assert_eq!(r.total(7000.0), 40);
        assert_eq!(r.total(20000.0), 0);
    }

    #[test]
    fn clear_forgets_everything() {
        let mut r = filled();
        r.clear();
        assert_eq!((r.len(), r.total(0.0)), (0, 0));
    }

    #[test]
    fn merges_candidates_with_ghosts_first() {
        let r = filled();
        let merged = r.merged(&[(3, "Bo")]);
        assert_eq!(merged, vec![(3, "Bo"), (1, "Me"), (2, "Ana"), (4, "bob")]);
    }

    #[test]
    fn finds_far_players_by_name_or_id() {
        let r = filled();
        let ghosts = [(3, "Bo")];
        assert_eq!(r.find("ANA", &ghosts), Ok(2));
        assert_eq!(r.find("4", &ghosts), Ok(4));
        assert_eq!(r.find("bo", &ghosts), Ok(3));
        assert_eq!(r.find("bob", &ghosts), Ok(4));
        assert_eq!(r.find("zed", &ghosts), Err(Miss::NotFound));
        assert_eq!(r.find("b", &ghosts), Err(Miss::Ambiguous(vec!["Bo".into(), "bob".into()])));
    }

    #[test]
    fn nearest_skips_and_caps() {
        let r = filled();
        assert_eq!(r.nearest([0.0; 3], 10, |_| false), vec![1, 3, 2, 4]);
        assert_eq!(r.nearest([0.0; 3], 2, |id| id == 1), vec![3, 2]);
        assert_eq!(r.nearest([49.0, 0.0, 0.0], 1, |_| false), vec![4]);
        assert!(r.nearest([0.0; 3], 0, |_| false).is_empty());
    }

    #[test]
    fn nearest_caps_a_crowd() {
        let mut r = Roster::default();
        let crowd: Vec<RosterEntry> = (1..=500).map(|i| entry(i, "p", i as f32)).collect();
        r.apply(1, 2000, 500, &crowd, 0.0);
        let near = r.nearest([0.0; 3], BLIP_CAP, |_| false);
        assert_eq!(near.len(), BLIP_CAP);
        assert_eq!((near[0], near[63]), (1, 64));
    }

    #[test]
    fn listing_merges_ghost_data_with_the_roster() {
        let r = filled();
        let ghosts = [(3, "Bo", Some([2.0, 0.0, 0.0])), (9, "New", None)];
        let list = listing(&r, &ghosts, [0.0; 3]);
        let order: Vec<(u32, &str)> = list.iter().map(|l| (l.id, l.name.as_str())).collect();
        assert_eq!(order, vec![(1, "Me"), (3, "Bo"), (2, "Ana"), (4, "bob"), (9, "New")]);
        assert_eq!(list[1].dist, 2.0);
        assert_eq!(list[4].dist, UNKNOWN);
    }

    #[test]
    fn ghost_without_a_position_uses_the_roster_one() {
        let r = filled();
        let list = listing(&r, &[(2, "Ana", None)], [0.0; 3]);
        assert_eq!(list.iter().find(|l| l.id == 2).unwrap().dist, 10.0);
    }

    #[test]
    fn sorts_by_distance_then_id() {
        let mut list = vec![
            Listed { id: 1, name: "bob".into(), dist: 1.0 },
            Listed { id: 2, name: "Ana".into(), dist: 3.0 },
            Listed { id: 3, name: "Bo".into(), dist: 2.0 },
        ];
        sort_by_distance(&mut list);
        assert_eq!(list.iter().map(|l| l.id).collect::<Vec<_>>(), vec![1, 3, 2]);
    }
}
