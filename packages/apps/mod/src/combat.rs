use crate::nat;
use std::collections::HashMap;
use std::time::{Duration, Instant};

pub const WIRE_MAX: f32 = 1000.0;
pub const HIT_COOLDOWN: Duration = Duration::from_millis(60);
pub const SHOT_GAP: Duration = Duration::from_millis(70);
pub const KILLER_WINDOW: Duration = Duration::from_secs(10);
pub const CORPSE_FOR: Duration = Duration::from_secs(6);
const DEFAULT_MAX_HEALTH: i32 = 100;
const WEAPONS: [(&str, &str); 14] = [
    ("WEAPON_UNARMED", "Fists"),
    ("WEAPON_KNIFE", "Knife"),
    ("WEAPON_BAT", "Bat"),
    ("WEAPON_PISTOL", "Pistol"),
    ("WEAPON_COMBATPISTOL", "Combat Pistol"),
    ("WEAPON_MICROSMG", "Micro SMG"),
    ("WEAPON_SMG", "SMG"),
    ("WEAPON_ASSAULTRIFLE", "Assault Rifle"),
    ("WEAPON_CARBINERIFLE", "Carbine Rifle"),
    ("WEAPON_PUMPSHOTGUN", "Shotgun"),
    ("WEAPON_SNIPERRIFLE", "Sniper Rifle"),
    ("WEAPON_RPG", "RPG"),
    ("WEAPON_GRENADE", "Grenade"),
    ("WEAPON_MOLOTOV", "Molotov"),
];

fn sane_max(max: i32) -> i32 {
    if max > 0 {
        max
    } else {
        DEFAULT_MAX_HEALTH
    }
}

pub fn to_wire(health: i32, max: i32) -> f32 {
    let ratio = health.max(0) as f32 / sane_max(max) as f32;
    (ratio * WIRE_MAX).round().clamp(0.0, WIRE_MAX)
}

pub fn from_wire(wire: f32, max: i32) -> i32 {
    if !wire.is_finite() {
        return 0;
    }
    let wire = wire.clamp(0.0, WIRE_MAX);
    let health = (wire / WIRE_MAX * sane_max(max) as f32).round() as i32;
    if wire > 0.0 {
        health.max(1)
    } else {
        0
    }
}

pub fn clean(v: f32) -> f32 {
    if v.is_finite() {
        v.clamp(0.0, WIRE_MAX)
    } else {
        0.0
    }
}

pub fn apply_damage(hp: f32, ar: f32, dmg: f32) -> (f32, f32) {
    let (hp, ar, dmg) = (clean(hp), clean(ar), clean(dmg));
    let absorbed = ar.min(dmg);
    (clean(hp - (dmg - absorbed)), clean(ar - absorbed))
}

pub fn damage_from_drop(drop: i32, reference_max: i32) -> f32 {
    if drop <= 0 {
        return 0.0;
    }
    clean((drop as f32 / sane_max(reference_max) as f32 * WIRE_MAX).round())
}

#[derive(Default)]
pub struct HitGate {
    last: HashMap<u32, Instant>,
}

impl HitGate {
    pub fn ready(&self, id: u32, now: Instant) -> bool {
        self.last.get(&id).is_none_or(|t| now.saturating_duration_since(*t) >= HIT_COOLDOWN)
    }

    pub fn mark(&mut self, id: u32, now: Instant) {
        self.last.insert(id, now);
    }

    pub fn forget(&mut self, id: u32) {
        self.last.remove(&id);
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Blow {
    pub by: u32,
    pub w: String,
    pub at: Instant,
}

pub fn killer_of(last: Option<&Blow>, now: Instant) -> Option<(u32, String)> {
    last.filter(|b| now.saturating_duration_since(b.at) <= KILLER_WINDOW).map(|b| (b.by, b.w.clone()))
}

pub fn aim_point(cam: [f32; 3], rot: [f32; 3], dist: f32) -> [f32; 3] {
    let (pitch, yaw) = (rot[0].to_radians(), rot[2].to_radians());
    let dir = [-yaw.sin() * pitch.cos(), yaw.cos() * pitch.cos(), pitch.sin()];
    [cam[0] + dir[0] * dist, cam[1] + dir[1] * dist, cam[2] + dir[2] * dist]
}

pub fn forward_point(at: [f32; 3], heading: f32, dist: f32) -> [f32; 3] {
    let h = heading.to_radians();
    [at[0] - h.sin() * dist, at[1] + h.cos() * dist, at[2]]
}

pub fn shot_due(last: Option<Instant>, now: Instant) -> bool {
    last.is_none_or(|t| now.saturating_duration_since(t) >= SHOT_GAP)
}

pub fn muzzle(at: [f32; 3], aim: [f32; 3]) -> [f32; 3] {
    let (dx, dy) = (aim[0] - at[0], aim[1] - at[1]);
    let len = (dx * dx + dy * dy).sqrt();
    if len < 0.01 {
        return [at[0], at[1], at[2] + 0.55];
    }
    [at[0] + dx / len * 0.6, at[1] + dy / len * 0.6, at[2] + 0.55]
}

pub fn weapon_name(hash: u64) -> Option<&'static str> {
    WEAPONS.iter().find(|(key, _)| u64::from(nat::joaat(key)) == hash).map(|(_, name)| *name)
}

pub fn kill_text(killer: Option<&str>, victim: &str, weapon: Option<&str>) -> String {
    let tag = weapon.map(|w| format!(" [{w}]")).unwrap_or_default();
    match killer {
        Some(k) if k != victim => format!("{k} killed {victim}{tag}"),
        _ => format!("{victim} died{tag}"),
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Phase {
    Alive,
    Dying(Instant),
    Gone,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Step {
    Nothing,
    Kill,
    Remove,
}

pub fn death_step(phase: Phase, dead: bool, now: Instant) -> (Phase, Step) {
    match (phase, dead) {
        (Phase::Alive, true) => (Phase::Dying(now), Step::Kill),
        (Phase::Dying(since), true) if now.saturating_duration_since(since) >= CORPSE_FOR => (Phase::Gone, Step::Remove),
        (Phase::Dying(_), false) => (Phase::Alive, Step::Remove),
        (Phase::Alive, false) => (Phase::Alive, Step::Nothing),
        (phase, true) => (phase, Step::Nothing),
        (Phase::Gone, false) => (Phase::Alive, Step::Nothing),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalises_health() {
        assert_eq!(to_wire(100, 100), 1000.0);
        assert_eq!(to_wire(50, 200), 250.0);
        assert_eq!(to_wire(-5, 100), 0.0);
        assert_eq!(to_wire(500, 100), 1000.0);
        assert_eq!(to_wire(50, 0), 500.0);
        assert_eq!(from_wire(500.0, 200), 100);
        assert_eq!(from_wire(0.0, 100), 0);
        assert_eq!(from_wire(0.1, 100), 1);
        assert_eq!(from_wire(f32::NAN, 100), 0);
        assert_eq!(from_wire(5000.0, 100), 100);
    }

    #[test]
    fn armour_goes_first() {
        assert_eq!(apply_damage(1000.0, 300.0, 100.0), (1000.0, 200.0));
        assert_eq!(apply_damage(1000.0, 100.0, 250.0), (850.0, 0.0));
        assert_eq!(apply_damage(100.0, 0.0, 400.0), (0.0, 0.0));
        assert_eq!(apply_damage(500.0, 500.0, f32::NAN), (500.0, 500.0));
        assert_eq!(apply_damage(500.0, 0.0, -20.0), (500.0, 0.0));
    }

    #[test]
    fn damage_follows_the_health_drop() {
        assert_eq!(damage_from_drop(25, 100), 250.0);
        assert_eq!(damage_from_drop(0, 100), 0.0);
        assert_eq!(damage_from_drop(-3, 100), 0.0);
        assert_eq!(damage_from_drop(5000, 100), 1000.0);
    }

    #[test]
    fn hits_wait_for_the_cooldown() {
        let t0 = Instant::now();
        let mut gate = HitGate::default();
        assert!(gate.ready(2, t0));
        gate.mark(2, t0);
        assert!(!gate.ready(2, t0 + Duration::from_millis(30)));
        assert!(gate.ready(3, t0 + Duration::from_millis(30)));
        assert!(gate.ready(2, t0 + HIT_COOLDOWN));
        gate.forget(2);
        assert!(gate.ready(2, t0));
    }

    #[test]
    fn killer_is_the_recent_attacker() {
        let t0 = Instant::now();
        let blow = Blow { by: 4, w: "ab".into(), at: t0 };
        assert_eq!(killer_of(Some(&blow), t0 + Duration::from_secs(9)), Some((4, "ab".into())));
        assert_eq!(killer_of(Some(&blow), t0 + Duration::from_secs(11)), None);
        assert_eq!(killer_of(None, t0), None);
    }

    #[test]
    fn aims_along_the_camera() {
        let p = aim_point([0.0, 0.0, 0.0], [0.0, 0.0, 0.0], 10.0);
        assert!((p[1] - 10.0).abs() < 1e-4 && p[0].abs() < 1e-4 && p[2].abs() < 1e-4);
        let p = aim_point([1.0, 1.0, 1.0], [90.0, 0.0, 0.0], 5.0);
        assert!((p[2] - 6.0).abs() < 1e-3);
        let p = aim_point([0.0, 0.0, 0.0], [0.0, 0.0, 90.0], 10.0);
        assert!((p[0] + 10.0).abs() < 1e-3);
    }

    #[test]
    fn shots_are_spaced() {
        let t0 = Instant::now();
        assert!(shot_due(None, t0));
        assert!(!shot_due(Some(t0), t0 + Duration::from_millis(33)));
        assert!(shot_due(Some(t0), t0 + SHOT_GAP));
        let f = forward_point([0.0, 0.0, 1.0], 90.0, 10.0);
        assert!((f[0] + 10.0).abs() < 1e-3 && f[1].abs() < 1e-3 && f[2] == 1.0);
    }

    #[test]
    fn muzzle_leads_towards_the_aim() {
        let m = muzzle([0.0, 0.0, 0.0], [10.0, 0.0, 0.0]);
        assert!((m[0] - 0.6).abs() < 1e-4 && m[1].abs() < 1e-4 && (m[2] - 0.55).abs() < 1e-4);
        assert_eq!(muzzle([1.0, 1.0, 1.0], [1.0, 1.0, 5.0]), [1.0, 1.0, 1.55]);
    }

    #[test]
    fn kill_lines() {
        assert_eq!(kill_text(Some("Ana"), "Bo", Some("Pistol")), "Ana killed Bo [Pistol]");
        assert_eq!(kill_text(Some("Ana"), "Bo", None), "Ana killed Bo");
        assert_eq!(kill_text(None, "Bo", None), "Bo died");
        assert_eq!(kill_text(Some("Bo"), "Bo", None), "Bo died");
    }

    #[test]
    fn names_known_weapons() {
        assert_eq!(weapon_name(u64::from(nat::joaat("WEAPON_PISTOL"))), Some("Pistol"));
        assert_eq!(weapon_name(1), None);
    }

    #[test]
    fn ghost_death_runs_its_course() {
        let t0 = Instant::now();
        let (p, s) = death_step(Phase::Alive, true, t0);
        assert_eq!((p, s), (Phase::Dying(t0), Step::Kill));
        let (p, s) = death_step(p, true, t0 + Duration::from_secs(2));
        assert_eq!((p, s), (Phase::Dying(t0), Step::Nothing));
        let (p, s) = death_step(p, true, t0 + CORPSE_FOR);
        assert_eq!((p, s), (Phase::Gone, Step::Remove));
        assert_eq!(death_step(p, true, t0 + Duration::from_secs(60)), (Phase::Gone, Step::Nothing));
        assert_eq!(death_step(p, false, t0), (Phase::Alive, Step::Nothing));
        assert_eq!(death_step(Phase::Dying(t0), false, t0), (Phase::Alive, Step::Remove));
        assert_eq!(death_step(Phase::Alive, false, t0), (Phase::Alive, Step::Nothing));
    }
}
