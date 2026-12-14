use crate::look::Look;
use serde::Deserialize;
use std::fs;
use std::path::Path;

pub const MAX_PRESETS: usize = 19;
pub const NAME_LIMIT: usize = 40;
const DEFAULTS: &str = include_str!("../looks.json");
const SAVED: &str = "look.json";
const PRESETS: &str = "looks.json";

#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct Preset {
    #[serde(default)]
    pub name: String,
    #[serde(flatten)]
    pub look: Look,
}

#[derive(Debug, PartialEq)]
pub enum Choice {
    Menu,
    Next,
    Previous,
    Reset,
    Named(String),
}

pub fn choice_of(arg: &str) -> Choice {
    match arg.trim().to_ascii_lowercase().as_str() {
        "" => Choice::Menu,
        "next" => Choice::Next,
        "prev" | "previous" => Choice::Previous,
        "reset" => Choice::Reset,
        _ => Choice::Named(arg.trim().to_string()),
    }
}

pub fn parse_presets(raw: &str) -> Option<Vec<Preset>> {
    let list: Vec<Preset> = serde_json::from_str(raw.trim_start_matches('\u{feff}')).ok()?;
    Some(
        list.into_iter()
            .filter_map(|p| {
                let name: String = p.name.chars().filter(|c| !c.is_control()).take(NAME_LIMIT).collect();
                let look = p.look.sanitized()?;
                (!name.trim().is_empty()).then_some(Preset { name, look })
            })
            .take(MAX_PRESETS)
            .collect(),
    )
}

pub fn load_presets(dir: &Path) -> Vec<Preset> {
    let own = fs::read_to_string(dir.join(PRESETS)).ok().and_then(|raw| parse_presets(&raw)).filter(|l| !l.is_empty());
    own.or_else(|| parse_presets(DEFAULTS)).unwrap_or_default()
}

pub fn names(presets: &[Preset]) -> Vec<String> {
    presets.iter().map(|p| p.name.clone()).collect()
}

pub fn find(presets: &[Preset], query: &str) -> Option<usize> {
    let q = query.trim().to_ascii_lowercase();
    if let Ok(n) = q.parse::<usize>() {
        return n.checked_sub(1).filter(|i| *i < presets.len());
    }
    presets
        .iter()
        .position(|p| p.name.to_ascii_lowercase() == q)
        .or_else(|| {
            let mut starts = presets.iter().enumerate().filter(|(_, p)| p.name.to_ascii_lowercase().starts_with(&q));
            let first = starts.next()?;
            starts.next().is_none().then_some(first.0)
        })
}

pub fn step(current: Option<usize>, len: usize, forward: bool) -> Option<usize> {
    if len == 0 {
        return None;
    }
    Some(match (current, forward) {
        (None, true) => 0,
        (None, false) => len - 1,
        (Some(i), true) => (i + 1) % len,
        (Some(i), false) => (i + len - 1) % len,
    })
}

pub fn load_saved(dir: &Path) -> Option<Look> {
    let raw = fs::read_to_string(dir.join(SAVED)).ok()?;
    serde_json::from_str::<Look>(raw.trim_start_matches('\u{feff}')).ok()?.sanitized()
}

pub fn save(dir: &Path, look: &Look) -> bool {
    serde_json::to_vec_pretty(look).is_ok_and(|json| fs::write(dir.join(SAVED), json).is_ok())
}

pub fn forget(dir: &Path) {
    let _ = fs::remove_file(dir.join(SAVED));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Vec<Preset> {
        parse_presets(r#"[{"name":"Beach","c":[1,2]},{"name":"Business","m":"ab"},{"name":"Night"}]"#).unwrap()
    }

    #[test]
    fn shipped_presets_are_valid() {
        let list = parse_presets(DEFAULTS).unwrap();
        assert!(list.len() >= 3);
        assert!(list.iter().all(|p| p.look.m.is_empty() && p.look.c.len() % 2 == 0));
    }

    #[test]
    fn invalid_entries_are_dropped_and_the_list_is_capped() {
        let list = parse_presets(r#"[{"name":"A","m":"zz"},{"name":"  "},{"name":"B","c":[1,2,3]},{"c":[1,2]}]"#);
        assert_eq!(list.unwrap().iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), vec!["B"]);
        assert_eq!(parse_presets("nope"), None);
        let many = format!("[{}]", (0..40).map(|i| format!(r#"{{"name":"n{i}"}}"#)).collect::<Vec<_>>().join(","));
        assert_eq!(parse_presets(&many).unwrap().len(), MAX_PRESETS);
    }

    #[test]
    fn choices() {
        assert_eq!(choice_of(" "), Choice::Menu);
        assert_eq!(choice_of("NEXT"), Choice::Next);
        assert_eq!(choice_of("prev"), Choice::Previous);
        assert_eq!(choice_of("reset"), Choice::Reset);
        assert_eq!(choice_of(" Night out "), Choice::Named("Night out".into()));
    }

    #[test]
    fn finds_by_number_name_or_unique_prefix() {
        let l = sample();
        assert_eq!(find(&l, "2"), Some(1));
        assert_eq!(find(&l, "0"), None);
        assert_eq!(find(&l, "4"), None);
        assert_eq!(find(&l, "beach"), Some(0));
        assert_eq!(find(&l, "ni"), Some(2));
        assert_eq!(find(&l, "b"), None);
        assert_eq!(find(&l, "zzz"), None);
    }

    #[test]
    fn stepping_wraps() {
        assert_eq!(step(None, 3, true), Some(0));
        assert_eq!(step(None, 3, false), Some(2));
        assert_eq!(step(Some(2), 3, true), Some(0));
        assert_eq!(step(Some(0), 3, false), Some(2));
        assert_eq!(step(Some(0), 0, true), None);
    }

    #[test]
    fn saved_look_round_trips() {
        let dir = std::env::temp_dir().join(format!("vimp-look-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        assert_eq!(load_saved(&dir), None);
        let look = Look { m: "ab".into(), c: vec![1, 2], p: vec![] };
        assert!(save(&dir, &look));
        assert_eq!(load_saved(&dir), Some(look));
        assert_eq!(load_presets(&dir).len(), parse_presets(DEFAULTS).unwrap().len());
        fs::write(dir.join(PRESETS), r#"[{"name":"Mine"}]"#).unwrap();
        assert_eq!(load_presets(&dir)[0].name, "Mine");
        forget(&dir);
        assert_eq!(load_saved(&dir), None);
        let _ = fs::remove_dir_all(dir);
    }
}
