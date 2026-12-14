use crate::cfg::{self, Connect, Files, Status};
use crate::chat::{self, ChatLog};
use crate::hud::{self, BoardRow};
use crate::input::{self, Snapshot};
use crate::ui;
use crate::entities::{Entities, Made, Outgoing};
use crate::interp::{Buffer, Smooth};
use crate::motion::{self, Candidate, Ride, Step, DRIVER};
use crate::nat::{self, V3};
use crate::net::{self, Conn};
use crate::proto::{self, Action, In, Out, PlayerState, Spawn, VehState};
use crate::roster::{self, Roster};
use crate::spawn::{self, Command};
use crate::perf::Perf;
use crate::pose::GhostPose;
use crate::story::Story;
use crate::tp::{self, Miss};
use crate::vh::Ent;
use crate::vehseat;
use crate::world::{self, World};
mod pose_sync;
mod appearance;
mod sync;
mod vehsync;

use std::collections::HashMap;
use std::time::{Duration, Instant};

const SEND_EVERY: Duration = Duration::from_millis(33);
const FILES_EVERY: Duration = Duration::from_millis(1000);
const SPAWN_RETRY: Duration = Duration::from_secs(5);
const STALE_MS: f64 = 5000.0;
const TAG_RANGE: f32 = 120.0;
const ENTER_RANGE: f32 = 8.0;
const RADAR_EDGE: f32 = 45.0;
const ROSTER_BLIPS_EVERY: Duration = Duration::from_millis(500);

fn radar_edge(me: Option<V3>, at: V3) -> V3 {
    let Some(m) = me else { return at };
    let (dx, dy) = (at.x - m.x, at.y - m.y);
    let len = (dx * dx + dy * dy).sqrt();
    if len <= RADAR_EDGE {
        return at;
    }
    let k = RADAR_EDGE / len;
    V3::new(m.x + dx * k, m.y + dy * k, at.z)
}
const SPAWN_LOAD_FOR: Duration = Duration::from_secs(8);
const SPAWN_LOAD_RADIUS: f32 = 120.0;
const RETASK_EVERY: Duration = Duration::from_millis(250);
const MAX_SPEED: f32 = 999.0;
const SPEED_STEPS: f32 = 100.0;

struct SpawnJob {
    target: Ent,
    at: V3,
    heading: f32,
    deadline: Instant,
}
const BLIP_STYLES: [(&str, bool); 5] = [
    ("BLIP_STYLE_OBJECTIVE", true),
    ("BLIP_STYLE_WAYPOINT", true),
    ("BLIP_STYLE_FRIENDLY", false),
    ("BLIP_STYLE_PLAYER", false),
    ("BLIP_STYLE_COOP_PLAYER", false),
];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Blips {
    Unknown,
    Style(u32, bool),
    Off,
}

struct Ghost {
    name: String,
    buf: Buffer,
    ped: Ent,
    ped_model: u64,
    veh: Ent,
    veh_model: u64,
    seated: bool,
    retry_at: Option<Instant>,
    blip: u64,
    motion: Option<Action>,
    task_at: Option<Instant>,
    shared: Option<(Ent, i32)>,
    probe_at: Option<Instant>,
    fx: sync::GhostFx,
    pose: GhostPose,
    vx: vehsync::GhostVeh,
    smooth: Smooth,
}

impl Ghost {
    fn new(name: String) -> Self {
        Ghost { name, buf: Buffer::default(), ped: Ent::NULL, ped_model: 0, veh: Ent::NULL, veh_model: 0, seated: false, retry_at: None, blip: 0, motion: None, task_at: None, shared: None, probe_at: None, fx: sync::GhostFx::default(), pose: GhostPose::default(), vx: vehsync::GhostVeh::default(), smooth: Smooth::default() }
    }

    fn remove(&mut self) {
        nat::remove_blip(&mut self.blip);
        nat::delete(&mut self.veh);
        nat::delete(&mut self.ped);
        self.seated = false;
        self.motion = None;
        self.task_at = None;
        self.shared = None;
        self.pose.reset();
    }

    fn leave_shared(&mut self) {
        if self.shared.take().is_some() {
            nat::clear_tasks_now(self.ped);
        }
    }
}

pub struct App {
    files: Files,
    connect: Connect,
    conn: Option<Conn>,
    ghosts: HashMap<u32, Ghost>,
    ents: Entities,
    roster: Roster,
    roster_blips: HashMap<u32, u64>,
    roster_blips_at: Instant,
    board_scroll: usize,
    epoch: Instant,
    last_send: Instant,
    last_files: Instant,
    local_model: u64,
    local_veh: Ent,
    in_world: bool,
    spawned_this_tick: bool,
    warned_build: bool,
    chat: ChatLog,
    blips: Blips,
    want_spawn: bool,
    welcomed: bool,
    was_dead: bool,
    spawn_job: Option<SpawnJob>,
    world: World,
    story: Story,
    perf: Perf,
    sync: sync::Local,
    pose: pose_sync::Local,
    look: appearance::Appearance,
    vx: vehsync::LocalVeh,
    pub panics: u32,
}

impl App {
    pub fn new(dir: std::path::PathBuf) -> Self {
        let now = Instant::now();
        let look = appearance::Appearance::load(&dir);
        let app = App {
            files: Files::new(dir),
            connect: Connect::default(),
            conn: None,
            ghosts: HashMap::new(),
            ents: Entities::default(),
            roster: Roster::default(),
            roster_blips: HashMap::new(),
            roster_blips_at: now,
            board_scroll: 0,
            epoch: now,
            last_send: now,
            last_files: now - FILES_EVERY,
            local_model: 0,
            local_veh: Ent::NULL,
            in_world: false,
            spawned_this_tick: false,
            warned_build: false,
            chat: ChatLog::default(),
            blips: Blips::Unknown,
            want_spawn: false,
            welcomed: false,
            was_dead: false,
            spawn_job: None,
            world: World::default(),
            story: Story::default(),
            perf: Perf::new(now),
            sync: sync::Local::default(),
            pose: pose_sync::Local::default(),
            look,
            vx: vehsync::LocalVeh::default(),
            panics: 0,
        };
        app.log(&format!("VIMP {} loaded, files in {}", env!("CARGO_PKG_VERSION"), app.files.dir.display()));
        app
    }

    pub fn log(&self, line: &str) {
        self.files.log(line);
        nat::log_line(&format!("[VIMP] {line}"));
    }

    fn now_ms(&self, now: Instant) -> f64 {
        (now - self.epoch).as_secs_f64() * 1000.0
    }

    pub fn tick(&mut self) {
        let now = Instant::now();
        self.perf.begin(now);
        self.spawned_this_tick = false;
        if now - self.last_files >= FILES_EVERY {
            self.last_files = now;
            if let Some(c) = self.files.poll_connect() {
                self.apply_connect(c);
            }
            self.files.write_status(&self.status());
        }

        self.perf.mark("files", Instant::now());
        let me = nat::player_ped();
        let was_in_world = self.in_world;
        self.in_world = nat::exists(me);
        if self.in_world && !was_in_world {
            self.want_spawn = true;
        }
        let local = if self.in_world { Some(self.read_local(me)) } else { None };

        self.perf.mark("local", Instant::now());
        let mut msgs = Vec::new();
        if let Some(conn) = self.conn.as_mut() {
            conn.tick(now);
            msgs = conn.receive(now);
            if let Some(st) = &local {
                if now - self.last_send >= SEND_EVERY {
                    self.last_send = now;
                    conn.send_state(st);
                    self.sync.sent();
                }
            }
        }
        self.perf.mark("net", Instant::now());
        for m in msgs {
            self.on_message(m, now);
        }
        self.perf.mark("messages", Instant::now());
        self.roster.expire(self.now_ms(now));
        if self.connected().is_none() {
            self.world.release();
            self.story.release(nat::set_mission_flag);
        } else if self.in_world {
            self.world.apply(now);
            for id in self.story.hold(now, nat::set_mission_flag, nat::script_threads) {
                self.log(&format!("script thread {id} started while connected"));
            }
        }

        self.perf.mark("world", Instant::now());
        input::set_menu_open(ui::menu_open());
        let keys = input::take();
        let mut looks = Vec::new();
        for nav in keys.nav.iter().copied() {
            let conn = self.conn.as_ref();
            ui::dispatch(nav, |event| match event {
                ui::Event::Pick { id, item } if id == ui::LOOK_MENU => looks.push(*item),
                ui::Event::Close { id } if id == ui::LOOK_MENU => {}
                ui::Event::Pick { id, item } => conn.iter().for_each(|c| c.send_ui_event(id, Some(*item as u32), false)),
                ui::Event::Close { id } => conn.iter().for_each(|c| c.send_ui_event(id, None, true)),
            });
        }
        for item in looks {
            self.look_menu_pick(item);
        }
        for said in &keys.sent {
            self.say(said);
        }
        if keys.enter {
            self.ride_with_nearest();
        }

        self.perf.mark("keys", Instant::now());
        if self.in_world {
            self.draw_hud(&keys, now);
            self.perf.mark("hud", Instant::now());
            self.update_spawn(me, now);
            self.update_ghosts(now, local.as_ref().map(|s| V3::from_arr(s.p)));
            self.look_tick(me, now);
            self.dress_ghosts(now);
            self.update_entities(now, me);
            self.perf.mark("ghosts", Instant::now());
            self.update_roster_blips(now, local.as_ref().map(|s| V3::from_arr(s.p)));
            self.perf.mark("blips", Instant::now());
        }
        if let Some(line) = self.perf.finish(Instant::now()) {
            self.log(&line);
        }
    }

    fn connected(&self) -> Option<&Conn> {
        self.conn.as_ref().filter(|c| c.state == net::State::Connected)
    }

    fn server_spawn(&self) -> Option<Spawn> {
        self.connected().and_then(|c| c.spawn.clone())
    }

    fn update_spawn(&mut self, me: Ent, now: Instant) {
        if let Some(job) = self.spawn_job.take() {
            if nat::load_scene_loaded() || now >= job.deadline {
                nat::set_coords(job.target, job.at);
                nat::set_heading(job.target, job.heading);
                nat::load_scene_stop();
                nat::freeze(job.target, false);
            } else {
                self.spawn_job = Some(job);
            }
            return;
        }
        if nat::is_dead(me) {
            self.was_dead = true;
            return;
        }
        if self.was_dead {
            self.was_dead = false;
            self.want_spawn = true;
        }
        if !self.want_spawn || self.connected().is_none() {
            return;
        }
        self.want_spawn = false;
        let Some(spawn) = self.server_spawn() else { return };
        self.warp(me, V3::from_arr(spawn::lifted(&spawn)), spawn.h, now);
    }

    fn warp(&mut self, me: Ent, at: V3, heading: f32, now: Instant) {
        let target = if nat::on_foot(me) { me } else { Some(nat::vehicle_using(me)).filter(|v| nat::exists(*v)).unwrap_or(me) };
        nat::freeze(target, true);
        nat::set_coords(target, at);
        nat::set_heading(target, heading);
        nat::load_scene_start(at, SPAWN_LOAD_RADIUS);
        self.spawn_job = Some(SpawnJob { target, at, heading, deadline: now + SPAWN_LOAD_FOR });
    }

    fn ride_with_nearest(&mut self) {
        let me = nat::player_ped();
        if !self.in_world || !nat::exists(me) || self.connected().is_none() {
            return;
        }
        if !nat::on_foot(me) {
            let car = nat::vehicle_using(me);
            if nat::exists(car) && self.ghosts.values().any(|g| g.veh == car) {
                let out = V3::from_arr(tp::beside(nat::coords(car).arr(), nat::heading(car)));
                nat::clear_tasks_now(me);
                nat::set_coords(me, out);
            }
            return;
        }
        let here = nat::coords(me);
        let nearest = self
            .ghosts
            .values()
            .filter(|g| !g.veh.is_null() && nat::exists(g.veh))
            .map(|g| (g.veh, nat::coords(g.veh).dist(here)))
            .filter(|(_, d)| *d <= ENTER_RANGE)
            .min_by(|a, b| a.1.total_cmp(&b.1));
        let Some((car, _)) = nearest else {
            self.system("* No vehicle within reach".to_string());
            return;
        };
        match tp::free_seat(nat::max_passengers(car), |s| nat::seat_free(car, s)) {
            Some(seat) => nat::put_in_vehicle(me, car, seat),
            None => self.system("* That vehicle is full".to_string()),
        }
    }

    fn teleport_to(&mut self, query: &str) {
        let me = nat::player_ped();
        if !nat::exists(me) || self.connected().is_none() {
            self.chat.push("* Join a server and enter the world first".into(), chat::ERROR);
            return;
        }
        let names: Vec<(u32, &str)> = self.ghosts.iter().map(|(id, g)| (*id, g.name.as_str())).collect();
        let id = match self.roster.find(query, &names) {
            Ok(id) => id,
            Err(miss) => {
                let line = match miss {
                    Miss::Empty => "* Usage: /tp <name or id>".to_string(),
                    Miss::NotFound => format!("* No player named {}", query.trim()),
                    Miss::Ambiguous(names) => format!("* More than one player matches: {}", names.join(", ")),
                };
                self.chat.push(line, chat::ERROR);
                return;
            }
        };
        let now = Instant::now();
        let t = self.now_ms(now);
        let Some(g) = self.ghosts.get(&id) else {
            self.teleport_far(me, id, now);
            return;
        };
        let name = g.name.clone();
        let car = g.shared.map(|(veh, _)| veh).or(g.seated.then_some(g.veh)).filter(|v| !v.is_null() && nat::exists(*v));
        if let Some(car) = car {
            if let Some(seat) = tp::free_seat(nat::max_passengers(car), |s| nat::seat_free(car, s)) {
                nat::put_in_vehicle(me, car, seat);
                self.system(format!("* Riding with {name}"));
                return;
            }
        }
        let Some(sample) = g.buf.sample(t) else {
            self.chat.push(format!("* {name} has no position yet"), chat::ERROR);
            return;
        };
        let at = V3::from_arr(tp::beside(sample.st.p, sample.st.h));
        self.warp(me, at, sample.st.h, now);
        let full = if car.is_some() { " (their vehicle is full)" } else { "" };
        self.system(format!("* Teleported to {name}{full}"));
    }

    fn teleport_far(&mut self, me: Ent, id: u32, now: Instant) {
        let Some((name, pos)) = self.roster.get(id).map(|e| (e.name.clone(), e.pos)) else { return };
        let at = V3::from_arr(tp::far_target(pos));
        self.warp(me, at, nat::heading(me), now);
        self.system(format!("* Teleporting to {name} (far away)"));
    }

    fn run_command(&mut self, command: Command) {
        match command {
            Command::Position => {
                let me = nat::player_ped();
                if !nat::exists(me) {
                    self.chat.push("* You are not in the world yet".into(), chat::ERROR);
                    return;
                }
                let line = spawn::spawn_json(nat::coords(me).arr(), nat::heading(me));
                self.log(&format!("position: {line}"));
                self.system(format!("* {line} (also in VIMP.log)"));
            }
            Command::Spawn => {
                if self.server_spawn().is_some() {
                    self.want_spawn = true;
                } else {
                    self.chat.push("* This server has no spawn point".into(), chat::ERROR);
                }
            }
            Command::Scripts => {
                let line = format!("* {} script threads at join, {} started since: {:?} (also in VIMP.log)", self.story.baseline_len(), self.story.started().len(), self.story.started());
                self.log(&line);
                self.system(line);
            }
            Command::UiTest => ui::demo(),
            Command::Look(arg) => self.run_look_command(&arg),
            Command::Teleport(query) => self.teleport_to(&query),
            Command::Help => {
                for line in spawn::HELP {
                    self.system(line.into());
                }
            }
        }
    }

    fn say(&mut self, text: &str) {
        if let Some(command) = spawn::command_of(text) {
            self.run_command(command);
            return;
        }
        let sent = self.conn.as_ref().is_some_and(|c| c.send_chat(text));
        if !sent {
            self.chat.push("* You are not connected to a server".into(), chat::ERROR);
        }
    }

    fn system(&mut self, text: String) {
        self.chat.push(text, chat::SYSTEM);
    }

    fn draw_hud(&mut self, keys: &Snapshot, now: Instant) {
        let lines = self.chat.visible();
        let clock = (now - self.epoch).as_millis();
        hud::draw_mark();
        ui::draw();
        hud::draw_chat(&lines, keys.chat_open.then_some(keys.draft.as_str()), clock);
        self.draw_connection(clock);
        let t = self.now_ms(now);
        let Some(conn) = self.conn.as_ref().filter(|c| c.state == net::State::Connected) else { return };
        let my_id = conn.id.unwrap_or(0);
        let my_ping = conn.ping_ms;
        let server = conn.server_name.clone().unwrap_or_else(|| "Server".into());
        let here = nat::coords(nat::player_ped()).arr();
        let ghost_info: Vec<(u32, &str, Option<[f32; 3]>)> = self.ghosts.iter().map(|(id, g)| (*id, g.name.as_str(), g.buf.sample(t).map(|s| s.st.p))).collect();
        let listing = roster::listing(&self.roster, &ghost_info, here);
        let players = (listing.len() + 1).max(self.roster.total(t));
        hud::draw_status(my_ping, players);
        if !keys.scoreboard {
            self.board_scroll = 0;
            return;
        }
        self.board_scroll = input::scroll(self.board_scroll, keys.scroll, listing.len(), hud::BOARD_OTHERS);
        let me = BoardRow { id: my_id, name: self.connect.name.trim().to_string(), ping: my_ping.map(|ms| format!("{ms} ms")), is_me: true };
        let others = listing.into_iter().map(|l| BoardRow { id: l.id, name: l.name, ping: None, is_me: false });
        let rows: Vec<BoardRow> = std::iter::once(me).chain(others).collect();
        hud::draw_scoreboard(&server, &rows, players, self.board_scroll);
    }

    fn draw_connection(&self, clock: u128) {
        let Some(conn) = self.conn.as_ref() else { return };
        let server = conn.server_name.clone().or_else(|| self.connect.server.clone()).unwrap_or_else(|| "the server".into());
        let dots = hud::dots(clock);
        match conn.state {
            net::State::Connected => {}
            net::State::Connecting => hud::draw_notice(&format!("Connecting{dots}"), &server, None),
            net::State::Lost => hud::draw_notice("Connection lost", &format!("Trying to reconnect to {server}{dots}"), None),
            net::State::Denied => hud::draw_notice(
                "The server refused you",
                conn.message.as_deref().unwrap_or("no reason given"),
                Some(chat::ERROR),
            ),
        }
    }

    fn read_local(&mut self, me: Ent) -> PlayerState {
        let p = nat::coords(me);
        self.local_model = nat::model(me);
        self.local_veh = Ent::NULL;
        let mut veh = None;
        let mut action = None;
        let mut sp = None;
        if nat::on_foot(me) {
            let speed = wire_speed(nat::speed(me));
            self.vx.leave();
            action = Some(motion::choose_action(nat::move_flags(me), speed));
            sp = Some(speed);
        } else {
            let v = nat::vehicle_using(me);
            if nat::exists(v) {
                self.local_veh = v;
                let vp = nat::coords(v);
                let vm = nat::model(v);
                let seat = motion::find_seat(nat::max_passengers(v), |s| nat::ped_in_seat(v, s) == me);
                let owner = seat.filter(|s| *s != DRIVER).and_then(|_| motion::owner_of(v, vp, vm, &self.ghost_vehicles()));
                let x = self.vehicle_extras(v, seat, Instant::now());
                let (o, s) = motion::seat_report(seat, owner);
                veh = Some(VehState { m: proto::model_hex(vm), p: vp.arr(), r: nat::rotation(v).arr(), o, s, x });
            }
        }
        let mut st = PlayerState { p: p.arr(), h: nat::heading(me), m: proto::model_hex(self.local_model), veh, a: action, sp, ..Default::default() };
        if self.connected().is_some() {
            let now = Instant::now();
            self.sync_fill(me, &mut st, now);
            self.pose_fill(me, &mut st, now);
        }
        st
    }

    fn ghost_vehicles(&self) -> Vec<Candidate> {
        self.ghosts
            .iter()
            .filter(|(_, g)| !g.veh.is_null())
            .map(|(id, g)| Candidate { id: *id, veh: g.veh, pos: nat::coords(g.veh), model: g.veh_model })
            .collect()
    }

    fn hosts(&self) -> HashMap<u32, Ent> {
        let mut hosts: HashMap<u32, Ent> = self.ghosts.iter().filter(|(_, g)| !g.veh.is_null()).map(|(id, g)| (*id, g.veh)).collect();
        if let Some(my_id) = self.conn.as_ref().and_then(|c| c.id).filter(|_| !self.local_veh.is_null()) {
            hosts.insert(my_id, self.local_veh);
        }
        hosts
    }

    fn apply_connect(&mut self, c: Connect) {
        let same = c == self.connect;
        self.connect = c;
        if same {
            return;
        }
        self.disconnect();
        let Some(server) = self.connect.server.clone().filter(|s| !s.trim().is_empty()) else {
            self.log("disconnected (no server in connect.json)");
            return;
        };
        let name = if self.connect.name.trim().is_empty() { "Player".to_string() } else { self.connect.name.trim().to_string() };
        match Conn::open(server.trim(), &name, self.connect.password.clone()) {
            Ok(conn) => {
                self.log(&format!("connecting to {server} as {name}"));
                self.conn = Some(conn);
            }
            Err(e) => {
                self.log(&format!("cannot connect: {e}"));
                nat::notify(&format!("VIMP: {e}"));
            }
        }
    }

    fn disconnect(&mut self) {
        ui::clear();
        self.look_disconnected();
        self.welcomed = false;
        self.world.clear();
        self.story.release(nat::set_mission_flag);
        if let Some(c) = self.conn.take() {
            c.close();
        }
        for g in self.ghosts.values_mut() {
            g.remove();
        }
        self.ghosts.clear();
        self.ents.clear();
        self.clear_roster();
    }

    fn clear_roster(&mut self) {
        self.roster.clear();
        for blip in self.roster_blips.values_mut() {
            nat::remove_blip(blip);
        }
        self.roster_blips.clear();
    }

    fn on_message(&mut self, m: In, now: Instant) {
        let t = self.now_ms(now);
        match m {
            In::Ui { op, id, el } => ui::apply(&op, id.as_deref(), el.as_ref()),
            In::Welcome { id, server, motd, spawn } => {
                ui::clear();
                self.clear_roster();
                self.roster.set_me(Some(id));
                self.log(&format!("joined {server}"));
                if spawn.is_some() && !self.welcomed {
                    self.want_spawn = true;
                }
                self.welcomed = true;
                self.look_welcomed();
                self.system(format!("* Connected to {server}. Press T to chat, hold Shift for players"));
                if !motd.is_empty() {
                    self.system(motd);
                }
            }
            In::Deny { reason } => {
                self.log(&format!("denied: {reason}"));
                nat::notify(&format!("VIMP: refused ({reason})"));
                self.chat.push(format!("* Refused: {reason}"), chat::ERROR);
                for g in self.ghosts.values_mut() {
                    g.remove();
                }
                self.ghosts.clear();
                self.ents.clear();
                self.clear_roster();
            }
            In::Join { name, .. } => self.system(format!("* {name} joined the game")),
            In::Chat { name, text, .. } => self.chat.push(format!("{name}: {text}"), chat::WHITE),
            In::Sys { text } => self.system(format!("* {text}")),
            In::Left { id, name } => {
                self.system(format!("* {name} left the game"));
                if let Some(mut g) = self.ghosts.remove(&id) {
                    g.remove();
                }
                self.roster.remove(id);
                self.forget_hits(id);
                self.look_forget(id);
            }
            In::Roster { g, ms, n, pl, .. } => self.roster.apply(g, ms, n, &pl, t),
            In::Snap { ts, pl } => {
                let my_id = self.conn.as_ref().and_then(|c| c.id);
                for p in pl {
                    if Some(p.id) == my_id {
                        continue;
                    }
                    let (pid, lv) = (p.id, p.st.lv);
                    let g = self.ghosts.entry(p.id).or_insert_with(|| Ghost::new(p.n.clone()));
                    g.name = p.n;
                    if let Some(v) = p.st.veh.as_ref() {
                        g.vx.learn(&v.m, v.x.as_ref());
                    }
                    g.buf.push(t, ts, p.st);
                    self.look_seen(pid, lv, now);
                }
            }
            In::World { clock, rate, weather } => {
                if self.world.set(clock, rate, weather.as_deref(), now) {
                    let time = clock.map(world::hms).map_or("left alone".to_string(), |(h, m, _)| format!("{h:02}:{m:02} at x{rate}"));
                    self.log(&format!("world: time {time}, weather {}", weather.as_deref().unwrap_or("left alone")));
                }
            }
            In::Dmg { by, w, dmg, .. } => self.on_damage(by, w, dmg, now),
            In::Kill { id, by, w } => self.on_kill(id, by, w),
            In::Look { id, lv, look } => self.look_received(id, lv, look),
            In::Act { rest } => self.on_act(&rest, now),
            In::EntCreate { id, ty, m, p, r, fx, dr } => self.ents.create(Made { id, ty: &ty, m: &m, p, r, fixed: fx, driver: dr }),
            In::EntDel { id } => self.ents.delete(id),
            In::Ent { ts, es } => self.ents.snaps(ts, es, t),
            In::Ctrl { id, own, g } => self.ents.control(id, own, g, t),
            In::Pong { .. } | In::Other => {}
        }
    }

    fn update_ghosts(&mut self, now: Instant, me: Option<V3>) {
        let t = self.now_ms(now);
        let stale: Vec<u32> = self
            .ghosts
            .iter()
            .filter(|(_, g)| g.buf.last_time().is_none_or(|lt| t - lt > STALE_MS))
            .map(|(id, _)| *id)
            .collect();
        for id in stale {
            if let Some(mut g) = self.ghosts.remove(&id) {
                g.remove();
            }
        }
        let can_spawn = nat::can_spawn();
        if !can_spawn && !self.ghosts.is_empty() && !self.warned_build {
            self.warned_build = true;
            self.log(&crate::host::spawn_warning(crate::host::current()));
            nat::notify("VIMP: this game build cannot spawn players");
        }
        let ids: Vec<u32> = self.ghosts.keys().copied().collect();
        let hosts = self.hosts();
        for id in ids {
            let Some(mut s) = self.ghosts.get(&id).and_then(|g| g.buf.sample(t)) else { continue };
            if let Some(g) = self.ghosts.get_mut(&id) {
                g.smooth.apply(&mut s, t);
            }
            let raw = V3::from_arr(s.st.p);
            let blip_at = if matches!(self.blips, Blips::Style(_, true)) { raw } else { radar_edge(me, raw) };
            self.update_blip(id, blip_at);
            let fallback = self.local_model;
            let mut spawned = self.spawned_this_tick;
            let g = self.ghosts.get_mut(&id).unwrap();
            if can_spawn && !s.st.dead {
                let ride = s.st.veh.as_ref().map(|v| motion::ride_of(v, id));
                update_ghost(g, &s.st, ride, &hosts, V3::from_arr(s.vel), fallback, now, &mut spawned);
            }
            self.spawned_this_tick = spawned;
            if self.connect.nametags && !g.ped.is_null() {
                let at = nat::coords(g.ped);
                if let Some(dist) = me.map(|m| m.dist(at)).filter(|d| *d < TAG_RANGE) {
                    let lift = if g.seated || g.shared.is_some() { 1.15 } else { 0.95 };
                    if let Some((x, y)) = nat::to_screen(V3::new(at.x, at.y, at.z + lift)) {
                        hud::draw_nametag(&g.name, x, y, dist);
                    }
                }
            }
        }
        self.sync_ghosts(now);
    }

    fn update_entities(&mut self, now: Instant, me: Ent) {
        let t = self.now_ms(now);
        let driving = if !self.local_veh.is_null() && nat::ped_in_seat(self.local_veh, DRIVER) == me { self.local_veh } else { Ent::NULL };
        let mut out = Vec::new();
        let mut spawned = self.spawned_this_tick;
        self.ents.tick(now, t, driving, &mut spawned, &mut out);
        self.spawned_this_tick = spawned;
        let Some(conn) = self.conn.as_ref() else { return };
        for message in out {
            match message {
                Outgoing::State { id, g, st } => conn.send(&Out::EntSt { id, g: Some(g), st: &st }),
                Outgoing::Drive { id, on } => conn.send(&Out::EntDrv { id, on }),
            }
        }
    }

    fn update_blip(&mut self, id: u32, at: V3) {
        if self.blips == Blips::Off {
            return;
        }
        if self.blips == Blips::Unknown {
            self.blips = self.find_blip_style(at);
        }
        let Blips::Style(style, _) = self.blips else { return };
        let Some(g) = self.ghosts.get_mut(&id) else { return };
        if g.blip != 0 && nat::blip_exists(g.blip) {
            nat::move_blip(g.blip, at);
            return;
        }
        g.blip = nat::blip_for_coords(style, at);
    }

    fn update_roster_blips(&mut self, now: Instant, me: Option<V3>) {
        if now.duration_since(self.roster_blips_at) < ROSTER_BLIPS_EVERY {
            return;
        }
        self.roster_blips_at = now;
        let wanted = match (me, self.blips) {
            (Some(me), blips) if blips != Blips::Off && self.connected().is_some() => self.roster.nearest(me.arr(), roster::BLIP_CAP, |id| self.ghosts.contains_key(&id)),
            _ => Vec::new(),
        };
        let gone: Vec<u32> = self.roster_blips.keys().filter(|id| !wanted.contains(id)).copied().collect();
        for id in gone {
            if let Some(mut blip) = self.roster_blips.remove(&id) {
                nat::remove_blip(&mut blip);
            }
        }
        let Some(me) = me else { return };
        for id in wanted {
            let Some(pos) = self.roster.get(id).map(|e| V3::from_arr(e.pos)) else { continue };
            let Some((style, sticks)) = self.blip_style(pos) else { return };
            let at = if sticks { pos } else { radar_edge(Some(me), pos) };
            match self.roster_blips.get_mut(&id) {
                Some(blip) if *blip != 0 && nat::blip_exists(*blip) => nat::move_blip(*blip, at),
                Some(blip) => *blip = nat::blip_for_coords(style, at),
                None => {
                    self.roster_blips.insert(id, nat::blip_for_coords(style, at));
                }
            }
        }
    }

    fn blip_style(&mut self, at: V3) -> Option<(u32, bool)> {
        if self.blips == Blips::Unknown {
            self.blips = self.find_blip_style(at);
        }
        match self.blips {
            Blips::Style(style, sticks) => Some((style, sticks)),
            _ => None,
        }
    }

    fn find_blip_style(&self, at: V3) -> Blips {
        for (name, sticks) in BLIP_STYLES {
            let style = nat::joaat(name);
            let mut blip = nat::blip_for_coords(style, at);
            if nat::blip_exists(blip) {
                nat::remove_blip(&mut blip);
                self.log(&format!("minimap blips use {name}"));
                return Blips::Style(style, sticks);
            }
            nat::remove_blip(&mut blip);
        }
        self.log("no blip style worked: players are not shown on the minimap");
        Blips::Off
    }

    pub fn status(&self) -> Status {
        let (state, server_name, message, ping_ms) = match &self.conn {
            None => ("idle", None, None, None),
            Some(c) => (
                match c.state {
                    net::State::Connecting => "connecting",
                    net::State::Connected => "connected",
                    net::State::Denied => "denied",
                    net::State::Lost => "lost",
                },
                c.server_name.clone(),
                c.message.clone(),
                c.ping_ms,
            ),
        };
        Status {
            mod_version: env!("CARGO_PKG_VERSION"),
            state,
            server: self.connect.server.clone(),
            server_name,
            message,
            players: self.ghosts.len() + usize::from(state == "connected"),
            ping_ms,
            in_world: self.in_world,
            can_spawn: nat::can_spawn(),
            time: cfg::unix_time(),
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn update_ghost(g: &mut Ghost, st: &PlayerState, ride: Option<Ride>, hosts: &HashMap<u32, Ent>, vel: V3, fallback_model: u64, now: Instant, spawned: &mut bool) {
    let waiting = g.retry_at.is_some_and(|t| now < t);
    let pos = V3::from_arr(st.p);

    let mut want = proto::parse_model(&st.m);
    if want == 0 {
        want = fallback_model;
    }
    if !g.ped.is_null() && (!nat::exists(g.ped) || g.ped_model != want) {
        g.remove();
    }
    if g.ped.is_null() {
        if waiting || *spawned || want == 0 {
            return;
        }
        *spawned = true;
        let got = nat::spawn_ped(want, pos, st.h).or_else(|| (want != fallback_model && fallback_model != 0).then(|| nat::spawn_ped(fallback_model, pos, st.h)).flatten());
        match got {
            Some(p) => {
                nat::make_ghost(p, true);
                g.ped = p;
                g.ped_model = want;
                g.retry_at = None;
                g.probe_at = Some(now + Duration::from_secs(3));
                nat::log_line(&format!("VIMP ghost {} spawned: model {want:x} at {:.1},{:.1},{:.1}", g.name, pos.x, pos.y, pos.z));
            }
            None => {
                g.retry_at = Some(now + SPAWN_RETRY);
                return;
            }
        }
    }

    if g.probe_at.is_some_and(|t| now >= t) {
        g.probe_at = None;
        let at = nat::coords(g.ped);
        nat::log_line(&format!(
            "VIMP ghost {} probe: exists {} visible {} on_screen {} at {:.1},{:.1},{:.1} (wanted {:.1},{:.1},{:.1})",
            g.name, nat::exists(g.ped), nat::visible(g.ped), nat::on_screen(g.ped), at.x, at.y, at.z, pos.x, pos.y, pos.z
        ));
    }

    match (&st.veh, ride) {
        (Some(v), Some(Ride::Shared { owner, seat })) => {
            if !g.veh.is_null() {
                nat::delete(&mut g.veh);
                g.seated = false;
            }
            g.motion = None;
            if let Some(host) = hosts.get(&owner).copied().filter(|h| nat::exists(*h)) {
                let ped = g.ped;
                let usable = |s: i32| nat::seat_free(host, s) || nat::ped_in_seat(host, s) == ped;
                if let Some(actual) = vehseat::choose(seat, nat::max_passengers(host), usable) {
                    if g.shared != Some((host, actual)) {
                        if g.shared.is_some_and(|(h, _)| h != host) {
                            g.leave_shared();
                        }
                        nat::put_in_vehicle(g.ped, host, actual);
                        g.shared = Some((host, actual));
                    }
                    return;
                }
            }
            g.leave_shared();
            nat::set_coords(g.ped, V3::from_arr(v.p));
            return;
        }
        (Some(v), ride) => {
            g.leave_shared();
            g.motion = None;
            let seat = match ride {
                Some(Ride::Own { seat }) => seat,
                _ => DRIVER,
            };
            let vm = proto::parse_model(&v.m);
            if !g.veh.is_null() && (!nat::exists(g.veh) || g.veh_model != vm) {
                nat::delete(&mut g.veh);
                g.seated = false;
            }
            let vp = V3::from_arr(v.p);
            if g.veh.is_null() && vm != 0 && !waiting && !*spawned {
                *spawned = true;
                match nat::spawn_vehicle(vm, vp, v.r[2]) {
                    Some(e) => {
                        nat::make_ghost(e, false);
                        nat::open_for_passengers(e);
                        g.veh = e;
                        g.veh_model = vm;
                    }
                    None => g.retry_at = Some(now + SPAWN_RETRY),
                }
            }
            if !g.veh.is_null() {
                if nat::ped_in_seat(g.veh, seat) != g.ped {
                    nat::put_in_vehicle(g.ped, g.veh, seat);
                }
                g.seated = true;
                nat::set_coords(g.veh, vp);
                nat::set_rotation(g.veh, V3::from_arr(v.r));
                nat::set_velocity(g.veh, vel);
                g.vx.drive(g.veh);
                return;
            }
        }
        (None, _) => {
            if st.a == Some(Action::Exit) && pose_sync::leave(g, now) {
                return;
            }
            g.pose.leaving = None;
            g.leave_shared();
            if !g.veh.is_null() {
                nat::delete(&mut g.veh);
                g.seated = false;
            }
        }
    }
    move_on_foot(g, st, vel, hosts, now);
}

fn move_on_foot(g: &mut Ghost, st: &PlayerState, vel: V3, hosts: &HashMap<u32, Ent>, now: Instant) {
    let pos = V3::from_arr(st.p);
    let Some(action) = st.a else {
        nat::set_coords(g.ped, pos);
        nat::set_heading(g.ped, st.h);
        return;
    };
    let speed = st.sp.unwrap_or_else(|| (vel.x * vel.x + vel.y * vel.y).sqrt());
    let error = nat::coords(g.ped).dist(pos);
    if pose_sync::apply(g, st, action, hosts, speed, error, now) {
        return;
    }
    let due = g.task_at.is_none_or(|t| now >= t);
    let step = motion::plan(action, g.motion, error, speed, due);
    g.motion = Some(action);
    match step {
        Step::Teleport => {
            nat::set_coords(g.ped, pos);
            nat::set_heading(g.ped, st.h);
            g.task_at = g.task_at.map(|_| now);
        }
        Step::Stand { snap } => {
            if g.task_at.take().is_some() {
                nat::clear_tasks(g.ped);
            }
            if snap {
                nat::set_coords(g.ped, pos);
            }
            nat::set_heading(g.ped, st.h);
        }
        Step::Move { blend, retask } => {
            if retask {
                nat::go_to(g.ped, motion::lead_target(pos, vel), blend);
                g.task_at = Some(now + RETASK_EVERY);
            }
            nat::set_move_blend(g.ped, blend);
        }
        Step::Jump => {
            nat::jump(g.ped);
            g.task_at = None;
        }
        Step::Climb => {
            nat::climb(g.ped);
            g.task_at = None;
        }
        Step::Airborne => {}
    }
}

fn wire_speed(speed: f32) -> f32 {
    if !speed.is_finite() {
        return 0.0;
    }
    (speed.clamp(0.0, MAX_SPEED) * SPEED_STEPS).round() / SPEED_STEPS
}

impl Drop for App {
    fn drop(&mut self) {
        self.disconnect();
    }
}
