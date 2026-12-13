//! Files shared with the VODKA-MP launcher, in `<VODKA>\mods\VodkaMP\`:
//! - `connect.json`: written by the launcher (which server to join, nickname).
//!   The mod re-reads it every second, so joining works while the game runs.
//! - `status.json`: written by the mod every second, shown by the launcher.
//! - `VodkaMP.log`: the mod's log.

use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

fn yes() -> bool {
    true
}

#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct Connect {
    #[serde(default)]
    pub server: Option<String>,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default = "yes")]
    pub nametags: bool,
    /// Bumped by the launcher on every "Join" so the same server reconnects.
    #[serde(default)]
    pub session: u64,
}

impl Default for Connect {
    fn default() -> Self {
        Connect { server: None, name: String::new(), password: None, nametags: true, session: 0 }
    }
}

#[derive(Serialize, Default, Clone, Debug)]
pub struct Status {
    pub mod_version: &'static str,
    /// idle | connecting | connected | denied | lost
    pub state: &'static str,
    pub server: Option<String>,
    pub server_name: Option<String>,
    pub message: Option<String>,
    pub players: usize,
    pub ping_ms: Option<u32>,
    pub in_world: bool,
    pub can_spawn: bool,
    pub time: u64,
}

pub struct Files {
    pub dir: PathBuf,
    last_raw: Option<String>,
}

impl Files {
    pub fn new(dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&dir);
        Files { dir, last_raw: None }
    }

    /// The connect file, if it changed since the last call.
    pub fn poll_connect(&mut self) -> Option<Connect> {
        let raw = fs::read_to_string(self.dir.join("connect.json")).unwrap_or_default();
        if self.last_raw.as_deref() == Some(raw.as_str()) {
            return None;
        }
        self.last_raw = Some(raw.clone());
        Some(serde_json::from_str(raw.trim_start_matches('\u{feff}')).unwrap_or_default())
    }

    pub fn write_status(&self, st: &Status) {
        if let Ok(json) = serde_json::to_vec_pretty(st) {
            write_atomic(&self.dir.join("status.json"), &json);
        }
    }

    pub fn log(&self, line: &str) {
        let path = self.dir.join("VodkaMP.log");
        if fs::metadata(&path).map(|m| m.len() > 4 << 20).unwrap_or(false) {
            let _ = fs::rename(&path, self.dir.join("VodkaMP.previous.log"));
        }
        if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(f, "[{}] {}", unix_time(), line);
        }
    }
}

fn write_atomic(path: &Path, data: &[u8]) {
    let tmp = path.with_extension("tmp");
    if fs::write(&tmp, data).is_ok() {
        let _ = fs::rename(&tmp, path);
    }
}

pub fn unix_time() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn connect_defaults() {
        let c: Connect = serde_json::from_str(r#"{"server":"1.2.3.4:7788","name":"Ana"}"#).unwrap();
        assert!(c.nametags);
        assert_eq!(c.server.as_deref(), Some("1.2.3.4:7788"));
    }

    #[test]
    fn poll_detects_changes() {
        let dir = std::env::temp_dir().join(format!("vmp-test-{}", std::process::id()));
        let mut f = Files::new(dir.clone());
        fs::write(dir.join("connect.json"), r#"{"server":"a:1","name":"x"}"#).unwrap();
        assert_eq!(f.poll_connect().unwrap().server.as_deref(), Some("a:1"));
        assert!(f.poll_connect().is_none());
        fs::write(dir.join("connect.json"), r#"{"server":null,"name":"x"}"#).unwrap();
        assert_eq!(f.poll_connect().unwrap().server, None);
        let _ = fs::remove_dir_all(dir);
    }
}
