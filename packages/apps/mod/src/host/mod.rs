pub mod types;
pub mod vicehook;

#[cfg(test)]
pub mod fake;

use std::ffi::c_void;
use std::sync::OnceLock;

pub use types::{Ent, V4};

#[derive(Clone, Copy, Default, Debug, PartialEq, Eq)]
pub struct Caps {
    pub spawn: bool,
    pub draw_text: bool,
    pub draw_rect: bool,
    pub notify: bool,
    pub log: bool,
    pub block_input: bool,
    pub keyboard: bool,
    pub pad: bool,
    pub in_view: bool,
    pub game_base: bool,
}

pub trait Host: Send + Sync {
    fn name(&self) -> &'static str;
    fn caps(&self) -> Caps;
    fn missing(&self) -> Vec<&'static str> {
        Vec::new()
    }
    fn hook_version(&self) -> Option<u32> {
        None
    }
    fn game_version(&self) -> u32;

    fn script_register(&self, module: *mut c_void, main: extern "C" fn());
    fn script_unregister(&self, module: *mut c_void);
    fn script_wait(&self, ms: u32);

    fn native_init(&self, hash: u64);
    fn native_push(&self, value: u64);
    fn native_call(&self) -> *mut u64;

    fn log_line(&self, text: &str);
    fn notify(&self, text: &str);
    fn can_spawn(&self) -> bool;
    fn spawn_ped(&self, model: u64, pos: &V4, heading: f32) -> Option<Ent>;
    fn spawn_vehicle(&self, model: u64, pos: &V4, heading: f32) -> Option<Ent>;
    fn draw_text(&self, text: &str, x: f32, y: f32, scale: f32, rgba: u32, centered: bool);
    fn draw_rect(&self, x: f32, y: f32, w: f32, h: f32, rgba: u32);

    #[allow(dead_code)]
    fn block_game_input(&self, _block: bool) {}
    #[allow(dead_code)]
    fn game_in_view(&self) -> Option<bool> {
        None
    }
    #[allow(dead_code)]
    fn game_base(&self) -> Option<usize> {
        None
    }
}

pub struct Null;

impl Host for Null {
    fn name(&self) -> &'static str {
        "none"
    }
    fn caps(&self) -> Caps {
        Caps::default()
    }
    fn game_version(&self) -> u32 {
        0
    }
    fn script_register(&self, _: *mut c_void, _: extern "C" fn()) {}
    fn script_unregister(&self, _: *mut c_void) {}
    fn script_wait(&self, _: u32) {}
    fn native_init(&self, _: u64) {}
    fn native_push(&self, _: u64) {}
    fn native_call(&self) -> *mut u64 {
        std::ptr::null_mut()
    }
    fn log_line(&self, _: &str) {}
    fn notify(&self, _: &str) {}
    fn can_spawn(&self) -> bool {
        false
    }
    fn spawn_ped(&self, _: u64, _: &V4, _: f32) -> Option<Ent> {
        None
    }
    fn spawn_vehicle(&self, _: u64, _: &V4, _: f32) -> Option<Ent> {
        None
    }
    fn draw_text(&self, _: &str, _: f32, _: f32, _: f32, _: u32, _: bool) {}
    fn draw_rect(&self, _: f32, _: f32, _: f32, _: f32, _: u32) {}
}

static NULL: Null = Null;
static HOST: OnceLock<Box<dyn Host>> = OnceLock::new();

pub fn install(host: Box<dyn Host>) -> bool {
    HOST.set(host).is_ok()
}

#[cfg(not(test))]
pub fn current() -> &'static dyn Host {
    HOST.get().map(|h| h.as_ref()).unwrap_or(&NULL)
}

#[cfg(test)]
pub fn current() -> &'static dyn Host {
    fake::override_host().or_else(|| HOST.get().map(|h| h.as_ref())).unwrap_or(&NULL)
}

pub fn handshake_lines(h: &dyn Host) -> Vec<String> {
    let version = h.hook_version().map(|v| format!("{v:#x}")).unwrap_or_else(|| "unknown".into());
    let mut lines = vec![format!("host {}: version {version}, game build {:#x}", h.name(), h.game_version())];
    let missing = h.missing();
    if !missing.is_empty() {
        lines.push(format!("host {} lacks optional exports: {}", h.name(), missing.join(", ")));
    }
    if !h.can_spawn() {
        lines.push(spawn_warning(h));
    }
    lines
}

pub fn spawn_warning(h: &dyn Host) -> String {
    format!("host {} cannot spawn players on game build {:#x}: remote players stay invisible", h.name(), h.game_version())
}

#[cfg(test)]
mod tests {
    use super::fake::Fake;
    use super::*;

    #[test]
    fn null_host_is_inert() {
        let h = Null;
        assert!(!h.can_spawn());
        assert_eq!(h.spawn_ped(1, &V4::default(), 0.0), None);
        assert!(h.native_call().is_null());
        assert_eq!(h.caps(), Caps::default());
    }

    #[test]
    fn handshake_names_version_and_build() {
        let fake = Fake::new().with_version(0x6af7_83d4).with_hook_version(7);
        let lines = handshake_lines(&fake);
        assert_eq!(lines.len(), 1);
        assert!(lines[0].contains("version 0x7") && lines[0].contains("0x6af783d4"));
    }

    #[test]
    fn handshake_reports_missing_and_no_spawn() {
        let fake = Fake::new().without_spawn().with_missing(&["getPadState"]);
        let lines = handshake_lines(&fake);
        assert!(lines.iter().any(|l| l.contains("getPadState")));
        assert!(lines.iter().any(|l| l.contains("cannot spawn")));
        assert!(lines[0].contains("version unknown"));
    }

    #[test]
    fn hosts_doc_lists_every_native() {
        let nat = include_str!("../nat.rs");
        let doc = include_str!("../../../../../docs/hosts.md").replace("\r\n", "\n");
        let ids = &nat[nat.find("mod id {").unwrap()..];
        let mut count = 0;
        for line in ids.lines().filter_map(|l| l.trim().strip_prefix("pub const ")) {
            let (name, rest) = line.split_once(':').unwrap();
            let hash = rest.split('=').nth(1).unwrap().trim().trim_end_matches(';');
            assert!(doc.contains(&format!("| {name} | {hash} |")), "docs/hosts.md lacks {name}: run node scripts/natives-doc.mjs");
            count += 1;
        }
        assert!(count > 40);
    }
}
