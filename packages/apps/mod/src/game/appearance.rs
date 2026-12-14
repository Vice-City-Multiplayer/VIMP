use super::App;
use crate::chat;
use crate::dress::{self, Hashes};
use crate::look::{self, Look, Requests, Watch};
use crate::outfits::{self, Choice, Preset};
use crate::proto;
use crate::swap::{self, Progress};
use crate::ui;
use crate::vh::Ent;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const RECHECK_EVERY: Duration = Duration::from_secs(2);
const REAPPLY_EVERY: Duration = Duration::from_secs(2);
const MENU_TITLE: &str = "Choose your look";

pub(super) struct Appearance {
    dir: PathBuf,
    hashes: Hashes,
    presets: Vec<Preset>,
    cursor: Option<usize>,
    wanted: Option<Look>,
    apply_pending: bool,
    applied_at: Option<Instant>,
    swap: Option<(u64, Instant)>,
    watch: Watch,
    requests: Requests,
    remote: HashMap<u32, Look>,
    dressed: HashMap<u32, (Ent, Look, Instant)>,
    reported: bool,
}

impl Appearance {
    pub(super) fn load(dir: &Path) -> Self {
        Appearance {
            dir: dir.to_path_buf(),
            hashes: Hashes::load(dir),
            presets: outfits::load_presets(dir),
            cursor: None,
            wanted: outfits::load_saved(dir),
            apply_pending: false,
            applied_at: None,
            swap: None,
            watch: Watch::default(),
            requests: Requests::default(),
            remote: HashMap::new(),
            dressed: HashMap::new(),
            reported: false,
        }
    }
}

impl App {
    pub(super) fn look_welcomed(&mut self) {
        self.look.watch.reset();
        self.look.apply_pending = self.look.wanted.is_some();
    }

    pub(super) fn look_disconnected(&mut self) {
        self.look.requests.clear();
        self.look.remote.clear();
        self.look.dressed.clear();
        self.look.swap = None;
    }

    pub(super) fn look_forget(&mut self, id: u32) {
        self.look.requests.forget(id);
        self.look.remote.remove(&id);
        self.look.dressed.remove(&id);
    }

    pub(super) fn look_seen(&mut self, id: u32, lv: Option<u32>, now: Instant) {
        if self.look.requests.needs(id, lv, now) {
            if let Some(conn) = self.connected() {
                conn.send_lookreq(id);
            }
        }
    }

    pub(super) fn look_received(&mut self, id: u32, lv: u32, look: Look) {
        let Some(look) = look.sanitized() else { return };
        if !self.ghosts.contains_key(&id) {
            return;
        }
        self.look.requests.got(id, lv);
        self.look.remote.insert(id, look);
    }

    pub(super) fn look_forced(&mut self, look: Look) {
        self.log(&format!("look forced by the server: model {}, {} components, {} props", look.m, look.c.len() / 2, look.p.len() / 2));
        self.look.wanted = Some(look);
        self.look.apply_pending = true;
    }

    pub(super) fn look_tick(&mut self, me: Ent, now: Instant) {
        if self.connected().is_none() {
            return;
        }
        if !self.look.reported {
            self.look.reported = true;
            let line = if self.look.hashes.any() { "appearance: component natives from dress.json" } else { "appearance: no component natives configured (dress.json), only the ped model is synced" };
            self.log(line);
        }
        self.advance_swap(now);
        if self.look.swap.is_none() && self.look.apply_pending {
            self.apply_wanted(me, now);
        }
        if self.look.watch.due(now) {
            self.report_look(me, now);
        }
    }

    fn advance_swap(&mut self, now: Instant) {
        let Some((model, started)) = self.look.swap else { return };
        match swap::progress(swap::loaded(model), started, now) {
            Progress::Waiting => swap::request(model),
            Progress::Ready => {
                swap::set_player_model(model);
                self.look.swap = None;
                self.log(&format!("appearance: player model changed to {model:x}"));
            }
            Progress::TimedOut => {
                self.look.swap = None;
                self.look.apply_pending = false;
                self.log(&format!("appearance: model {model:x} did not load, look not applied"));
            }
        }
    }

    fn apply_wanted(&mut self, me: Ent, now: Instant) {
        let Some(wanted) = self.look.wanted.clone() else {
            self.look.apply_pending = false;
            return;
        };
        let model = wanted.model();
        if model != 0 && model != crate::nat::model(me) {
            if swap::usable(model) {
                swap::request(model);
                self.look.swap = Some((model, now));
            } else {
                self.look.apply_pending = false;
                self.log(&format!("appearance: model {model:x} is not a usable ped model"));
            }
            return;
        }
        dress::apply(&self.look.hashes, me, &wanted);
        self.look.apply_pending = false;
        self.look.applied_at = Some(now);
    }

    fn report_look(&mut self, me: Ent, now: Instant) {
        let model = proto::model_hex(crate::nat::model(me));
        let read = dress::read(&self.look.hashes, me, model);
        let supported = self.look.hashes.any();
        if supported && self.look.swap.is_none() && !self.look.apply_pending {
            let stale = self.look.applied_at.is_none_or(|t| now - t >= REAPPLY_EVERY);
            if stale && self.look.wanted.as_ref().is_some_and(|w| look::differs(w, &read)) {
                self.look.apply_pending = true;
            }
        }
        let current = look::effective(read, supported, self.look.wanted.as_ref());
        if let Some(send) = self.look.watch.observe(current, now) {
            if let Some(conn) = self.connected() {
                conn.send_look(&send);
            }
        }
    }

    pub(super) fn dress_ghosts(&mut self, now: Instant) {
        let gone: Vec<u32> = self.look.remote.keys().filter(|id| !self.ghosts.contains_key(id)).copied().collect();
        for id in gone {
            self.look_forget(id);
        }
        if !self.look.hashes.any() {
            return;
        }
        for (id, g) in &self.ghosts {
            let Some(look) = self.look.remote.get(id) else { continue };
            if g.ped.is_null() || (look.model() != 0 && look.model() != g.ped_model) {
                continue;
            }
            let fresh = match self.look.dressed.get(id) {
                Some((ped, applied, at)) if *ped == g.ped && applied == look => {
                    if now - *at < RECHECK_EVERY {
                        continue;
                    }
                    !look::differs(look, &dress::read(&self.look.hashes, g.ped, look.m.clone()))
                }
                _ => false,
            };
            if !fresh {
                dress::apply(&self.look.hashes, g.ped, look);
            }
            self.look.dressed.insert(*id, (g.ped, look.clone(), now));
            return;
        }
    }

    pub(super) fn run_look_command(&mut self, arg: &str) {
        if self.connected().is_none() {
            self.chat.push("* Join a server first".into(), chat::ERROR);
            return;
        }
        let presets = &self.look.presets;
        let picked = match outfits::choice_of(arg) {
            Choice::Menu => {
                ui::open_menu(ui::LOOK_MENU, MENU_TITLE, outfits::names(presets));
                return;
            }
            Choice::Reset => {
                outfits::forget(&self.look.dir);
                self.look.wanted = None;
                self.look.cursor = None;
                self.chat.push("* Saved look forgotten; it is what the game gives you now".into(), chat::SYSTEM);
                return;
            }
            Choice::Next => outfits::step(self.look.cursor, presets.len(), true),
            Choice::Previous => outfits::step(self.look.cursor, presets.len(), false),
            Choice::Named(name) => outfits::find(presets, &name),
        };
        match picked {
            Some(index) => self.pick_preset(index),
            None => self.chat.push("* No such look. Type /look to see the list".into(), chat::ERROR),
        }
    }

    pub(super) fn look_menu_pick(&mut self, item: usize) {
        if item < self.look.presets.len() {
            self.pick_preset(item);
        }
    }

    fn pick_preset(&mut self, index: usize) {
        let Some(preset) = self.look.presets.get(index).cloned() else { return };
        self.look.cursor = Some(index);
        let mut look = preset.look;
        if look.m.is_empty() {
            look.m = proto::model_hex(self.local_model);
        }
        if !outfits::save(&self.look.dir, &look) {
            self.log("appearance: could not save look.json");
        }
        self.look.wanted = Some(look);
        self.look.apply_pending = true;
        self.chat.push(format!("* Look: {}", preset.name), chat::SYSTEM);
        if !self.look.hashes.any() {
            self.chat.push("* Only the model can change until dress.json lists the clothing natives".into(), chat::SYSTEM);
        }
    }
}
