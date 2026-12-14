use crate::binary::{self, Link};
use crate::proto::{self, In, Out, PlayerState, Spawn};
use crate::timeline::ClockSync;
use std::net::{SocketAddr, ToSocketAddrs, UdpSocket};
use std::time::{Duration, Instant};

const HELLO_EVERY: Duration = Duration::from_millis(1000);
const PING_EVERY: Duration = Duration::from_millis(2000);
const PING_BURST_EVERY: Duration = Duration::from_millis(300);
const PING_BURST: u32 = 6;
const LOST_AFTER: Duration = Duration::from_secs(10);

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum State {
    Connecting,
    Connected,
    Denied,
    Lost,
}

pub struct Conn {
    sock: UdpSocket,
    addr: SocketAddr,
    pub state: State,
    pub id: Option<u32>,
    pub server_name: Option<String>,
    pub message: Option<String>,
    pub ping_ms: Option<u32>,
    pub spawn: Option<Spawn>,
    pub clock: ClockSync,
    name: String,
    password: Option<String>,
    seq: u32,
    link: Option<Link>,
    started: Instant,
    last_hello: Option<Instant>,
    last_ping: Instant,
    pings: u32,
    last_recv: Instant,
}

fn binary_frame(msg: &Out) -> Option<Vec<u8>> {
    binary::hot_message(&serde_json::to_value(msg).ok()?)
}

fn state_frame(link: &mut Link, seq: u32, st: &PlayerState) -> Option<Vec<u8>> {
    link.write_state(seq, serde_json::to_value(st).ok()?.as_object()?)
}

pub fn resolve(server: &str) -> Result<SocketAddr, String> {
    let with_port = if server.contains(':') { server.to_string() } else { format!("{server}:7788") };
    with_port
        .to_socket_addrs()
        .map_err(|e| format!("cannot resolve {server}: {e}"))?
        .find(|a| a.is_ipv4())
        .ok_or_else(|| format!("{server} has no IPv4 address"))
}

impl Conn {
    pub fn open(server: &str, name: &str, password: Option<String>) -> Result<Conn, String> {
        let addr = resolve(server)?;
        let sock = UdpSocket::bind("0.0.0.0:0").map_err(|e| e.to_string())?;
        sock.set_nonblocking(true).map_err(|e| e.to_string())?;
        let now = Instant::now();
        Ok(Conn {
            sock,
            addr,
            state: State::Connecting,
            id: None,
            server_name: None,
            message: None,
            ping_ms: None,
            spawn: None,
            clock: ClockSync::default(),
            name: name.to_string(),
            password,
            seq: 0,
            link: None,
            started: now,
            last_hello: None,
            last_ping: now,
            pings: 0,
            last_recv: now,
        })
    }

    pub fn send(&self, msg: &Out) {
        let bytes = self.link.as_ref().and_then(|_| binary_frame(msg)).unwrap_or_else(|| proto::encode(msg));
        let _ = self.sock.send_to(&bytes, self.addr);
    }

    pub fn tick(&mut self, now: Instant) {
        match self.state {
            State::Connecting | State::Lost => {
                if self.last_hello.is_none_or(|t| now - t >= HELLO_EVERY) {
                    self.last_hello = Some(now);
                    self.send(&Out::Hello { v: proto::PROTOCOL_VERSION, name: &self.name, pw: self.password.as_deref(), v2: true });
                }
                if self.state == State::Connecting && now - self.started > LOST_AFTER {
                    self.state = State::Lost;
                    self.message = Some("the server does not answer".into());
                }
            }
            State::Connected => {
                let every = if self.pings < PING_BURST { PING_BURST_EVERY } else { PING_EVERY };
                if now - self.last_ping >= every {
                    self.last_ping = now;
                    self.pings = self.pings.saturating_add(1);
                    self.send(&Out::Ping { c: (now - self.started).as_millis() as u64, rtt: self.clock.rtt().map(|r| r.round() as u32) });
                }
                if now - self.last_recv > LOST_AFTER {
                    self.state = State::Lost;
                    self.link = None;
                    self.message = Some("connection lost, retrying".into());
                    self.last_hello = None;
                }
            }
            State::Denied => {}
        }
    }

    pub fn send_state(&mut self, st: &PlayerState) {
        if self.state == State::Connected {
            self.seq = self.seq.wrapping_add(1);
            if let Some(frame) = self.link.as_mut().and_then(|link| state_frame(link, self.seq, st)) {
                let _ = self.sock.send_to(&frame, self.addr);
                return;
            }
            self.send(&Out::St { s: self.seq, st });
        }
    }

    pub fn local_ms(&self, now: Instant) -> f64 {
        (now - self.started).as_secs_f64() * 1000.0
    }

    pub fn bound_shot(&self, now: Instant, shot: f64) -> f64 {
        self.clock.bound_shot(self.local_ms(now), shot)
    }

    pub fn send_chat(&self, text: &str) -> bool {
        if self.state != State::Connected {
            return false;
        }
        self.send(&Out::Chat { text });
        true
    }

    pub fn send_look(&self, look: &crate::look::Look) {
        if self.state == State::Connected {
            self.send(&Out::Look { look });
        }
    }

    pub fn send_lookreq(&self, id: u32) {
        if self.state == State::Connected {
            self.send(&Out::Lookreq { id });
        }
    }

    pub fn send_ui_event(&self, id: &str, item: Option<u32>, closed: bool) {
        if self.state == State::Connected {
            self.send(&Out::Uie { id, item, closed: closed.then_some(true) });
        }
    }

    pub fn receive(&mut self, now: Instant) -> Vec<In> {
        let mut out = Vec::new();
        let mut buf = [0u8; 65536];
        loop {
            match self.sock.recv_from(&mut buf) {
                Ok((n, from)) => {
                    if from != self.addr {
                        continue;
                    }
                    let Some(msg) = self.decode(&buf[..n]) else { continue };
                    self.last_recv = now;
                    match &msg {
                        In::Welcome { id, server, motd, spawn } => {
                            if self.link.is_none() && binary::negotiated(&buf[..n]) {
                                self.link = Some(Link::new());
                            }
                            self.state = State::Connected;
                            self.spawn = spawn.clone();
                            self.id = Some(*id);
                            self.server_name = Some(server.clone());
                            self.message = (!motd.is_empty()).then(|| motd.clone());
                        }
                        In::Deny { reason } => {
                            self.state = State::Denied;
                            self.message = Some(reason.clone());
                        }
                        In::Pong { c, ts } => {
                            let sent = Duration::from_millis(*c);
                            let elapsed = (now - self.started).saturating_sub(sent);
                            self.ping_ms = Some(elapsed.as_millis() as u32);
                            self.clock.observe(*c as f64, (now - self.started).as_secs_f64() * 1000.0, *ts);
                        }
                        _ => {}
                    }
                    out.push(msg);
                }
                Err(e) if e.kind() == std::io::ErrorKind::ConnectionReset => continue,
                Err(_) => break,
            }
        }
        out
    }

    fn decode(&mut self, bytes: &[u8]) -> Option<In> {
        if !binary::is_binary(bytes) {
            return proto::decode(bytes);
        }
        serde_json::from_value(self.link.as_mut()?.read(bytes)?).ok()
    }

    pub fn close(&self) {
        if self.state == State::Connected {
            self.send(&Out::Bye);
        }
    }
}
