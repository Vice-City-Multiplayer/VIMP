//! The script loop: reads the local player, talks to the server and keeps one
//! "ghost" ped (and vehicle) per remote player in the world.

use crate::cfg::{self, Connect, Files, Status};
use crate::interp::Buffer;
use crate::nat::{self, V3};
use crate::net::{self, Conn};
use crate::proto::{self, In, PlayerState, VehState};
use crate::vh::Ent;
use std::collections::HashMap;
use std::time::{Duration, Instant};

const SEND_EVERY: Duration = Duration::from_millis(66);
const FILES_EVERY: Duration = Duration::from_millis(1000);
/// Spawning waits for models inside ViceHook; one per tick keeps frames smooth.
const SPAWN_RETRY: Duration = Duration::from_secs(5);
/// Remote players we stop hearing about are removed after this.
const STALE_MS: f64 = 5000.0;
const TAG_RANGE: f32 = 120.0;

struct Ghost {
    name: String,
    buf: Buffer,
    ped: Ent,
    ped_model: u64,
    veh: Ent,
    veh_model: u64,
    seated: bool,
    retry_at: Option<Instant>,
}

impl Ghost {
    fn new(name: String) -> Self {
        Ghost { name, buf: Buffer::default(), ped: Ent::NULL, ped_model: 0, veh: Ent::NULL, veh_model: 0, seated: false, retry_at: None }
    }

    fn remove(&mut self) {
        nat::delete(&mut self.veh);
        nat::delete(&mut self.ped);
        self.seated = false;
    }
}

pub struct App {
    files: Files,
    connect: Connect,
    conn: Option<Conn>,
    ghosts: HashMap<u32, Ghost>,
    epoch: Instant,
    last_send: Instant,
    last_files: Instant,
    local_model: u64,
    in_world: bool,
    spawned_this_tick: bool,
    warned_build: bool,
    pub panics: u32,
}

impl App {
    pub fn new(dir: std::path::PathBuf) -> Self {
        let now = Instant::now();
        let app = App {
            files: Files::new(dir),
            connect: Connect::default(),
            conn: None,
            ghosts: HashMap::new(),
            epoch: now,
            last_send: now,
            last_files: now - FILES_EVERY,
            local_model: 0,
            in_world: false,
            spawned_this_tick: false,
            warned_build: false,
            panics: 0,
        };
        app.log(&format!("VODKA-MP {} loaded, files in {}", env!("CARGO_PKG_VERSION"), app.files.dir.display()));
        app
    }

    pub fn log(&self, line: &str) {
        self.files.log(line);
        nat::log_line(&format!("[VODKA-MP] {line}"));
    }

    fn now_ms(&self, now: Instant) -> f64 {
        (now - self.epoch).as_secs_f64() * 1000.0
    }

    pub fn tick(&mut self) {
        let now = Instant::now();
        self.spawned_this_tick = false;
        if now - self.last_files >= FILES_EVERY {
            self.last_files = now;
            if let Some(c) = self.files.poll_connect() {
                self.apply_connect(c);
            }
            self.files.write_status(&self.status());
        }

        let me = nat::player_ped();
        self.in_world = nat::exists(me);
        let local = if self.in_world { Some(self.read_local(me)) } else { None };

        let mut msgs = Vec::new();
        if let Some(conn) = self.conn.as_mut() {
            conn.tick(now);
            msgs = conn.receive(now);
            if let Some(st) = &local {
                if now - self.last_send >= SEND_EVERY {
                    self.last_send = now;
                    conn.send_state(st);
                }
            }
        }
        for m in msgs {
            self.on_message(m, now);
        }

        if self.in_world {
            self.update_ghosts(now, local.as_ref().map(|s| V3::from_arr(s.p)));
        }
    }

    fn read_local(&mut self, me: Ent) -> PlayerState {
        let p = nat::coords(me);
        self.local_model = nat::model(me);
        let mut veh = None;
        if !nat::on_foot(me) {
            let v = nat::vehicle_using(me);
            if nat::exists(v) {
                veh = Some(VehState { m: proto::model_hex(nat::model(v)), p: nat::coords(v).arr(), r: nat::rotation(v).arr() });
            }
        }
        PlayerState { p: p.arr(), h: nat::heading(me), m: proto::model_hex(self.local_model), veh }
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
        let name = if self.connect.name.trim().is_empty() { "Jugador".to_string() } else { self.connect.name.trim().to_string() };
        match Conn::open(server.trim(), &name, self.connect.password.clone()) {
            Ok(conn) => {
                self.log(&format!("connecting to {server} as {name}"));
                self.conn = Some(conn);
            }
            Err(e) => {
                self.log(&format!("cannot connect: {e}"));
                nat::notify(&format!("VODKA-MP: {e}"));
            }
        }
    }

    fn disconnect(&mut self) {
        if let Some(c) = self.conn.take() {
            c.close();
        }
        for g in self.ghosts.values_mut() {
            g.remove();
        }
        self.ghosts.clear();
    }

    fn on_message(&mut self, m: In, now: Instant) {
        let t = self.now_ms(now);
        match m {
            In::Welcome { server, motd, .. } => {
                self.log(&format!("joined {server}"));
                nat::notify(&format!("VODKA-MP: conectado a {server}"));
                if !motd.is_empty() {
                    nat::notify(&motd);
                }
            }
            In::Deny { reason } => {
                self.log(&format!("denied: {reason}"));
                nat::notify(&format!("VODKA-MP: rechazado ({reason})"));
            }
            In::Join { name, .. } => nat::notify(&format!("{name} se unio")),
            In::Left { id, name } => {
                nat::notify(&format!("{name} salio"));
                if let Some(mut g) = self.ghosts.remove(&id) {
                    g.remove();
                }
            }
            In::Snap { pl } => {
                let my_id = self.conn.as_ref().and_then(|c| c.id);
                for p in pl {
                    if Some(p.id) == my_id {
                        continue;
                    }
                    let g = self.ghosts.entry(p.id).or_insert_with(|| Ghost::new(p.n.clone()));
                    g.name = p.n;
                    g.buf.push(t, p.st);
                }
            }
            In::Pong { .. } | In::Other => {}
        }
    }

    fn update_ghosts(&mut self, now: Instant, me: Option<V3>) {
        let t = self.now_ms(now);
        let stale: Vec<u32> = self
            .ghosts
            .iter()
            .filter(|(_, g)| g.buf.last_time().map_or(true, |lt| t - lt > STALE_MS))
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
            self.log("this game build is not 1.0.2.1: ViceHook cannot spawn players");
            nat::notify("VODKA-MP: este build del juego no permite crear jugadores (hace falta 1.0.2.1)");
        }
        let ids: Vec<u32> = self.ghosts.keys().copied().collect();
        for id in ids {
            let Some(s) = self.ghosts.get(&id).and_then(|g| g.buf.sample(t)) else { continue };
            let fallback = self.local_model;
            let mut spawned = self.spawned_this_tick;
            let g = self.ghosts.get_mut(&id).unwrap();
            if can_spawn {
                update_ghost(g, &s.st, V3::from_arr(s.vel), fallback, now, &mut spawned);
            }
            self.spawned_this_tick = spawned;
            if self.connect.nametags && !g.ped.is_null() {
                let head = V3::from_arr(s.st.p);
                if me.map_or(false, |m| m.dist(head) < TAG_RANGE) {
                    if let Some((x, y)) = nat::to_screen(V3::new(head.x, head.y, head.z + 1.1)) {
                        nat::draw_text(&g.name, x, y, 0.35, 0xFFFF_FFE6);
                    }
                }
            }
        }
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

fn update_ghost(g: &mut Ghost, st: &PlayerState, vel: V3, fallback_model: u64, now: Instant, spawned: &mut bool) {
    let waiting = g.retry_at.map_or(false, |t| now < t);
    let pos = V3::from_arr(st.p);

    // The ped.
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
            }
            None => {
                g.retry_at = Some(now + SPAWN_RETRY);
                return;
            }
        }
    }

    // The vehicle, if they are in one.
    match &st.veh {
        Some(v) => {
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
                        g.veh = e;
                        g.veh_model = vm;
                    }
                    None => g.retry_at = Some(now + SPAWN_RETRY),
                }
            }
            if !g.veh.is_null() {
                if !g.seated {
                    nat::put_in_vehicle(g.ped, g.veh);
                    g.seated = true;
                }
                nat::set_coords(g.veh, vp);
                nat::set_rotation(g.veh, V3::from_arr(v.r));
                nat::set_velocity(g.veh, vel);
                return;
            }
        }
        None => {
            if !g.veh.is_null() {
                nat::delete(&mut g.veh);
                g.seated = false;
            }
        }
    }
    nat::set_coords(g.ped, pos);
    nat::set_heading(g.ped, st.h);
}

impl Drop for App {
    fn drop(&mut self) {
        self.disconnect();
    }
}
