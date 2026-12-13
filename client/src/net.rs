//! Non-blocking UDP connection to a VODKA-MP server. Everything runs on the
//! script fiber (no threads: the layer runs title callbacks on new threads).

use crate::proto::{self, In, Out, PlayerState};
use std::net::{SocketAddr, ToSocketAddrs, UdpSocket};
use std::time::{Duration, Instant};

const HELLO_EVERY: Duration = Duration::from_millis(1000);
const PING_EVERY: Duration = Duration::from_millis(2000);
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
    name: String,
    password: Option<String>,
    seq: u32,
    started: Instant,
    last_hello: Option<Instant>,
    last_ping: Instant,
    last_recv: Instant,
}

pub fn resolve(server: &str) -> Result<SocketAddr, String> {
    let with_port = if server.contains(':') { server.to_string() } else { format!("{server}:7788") };
    with_port
        .to_socket_addrs()
        .map_err(|e| format!("no se pudo resolver {server}: {e}"))?
        .find(|a| a.is_ipv4())
        .ok_or_else(|| format!("{server} no tiene IPv4"))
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
            name: name.to_string(),
            password,
            seq: 0,
            started: now,
            last_hello: None,
            last_ping: now,
            last_recv: now,
        })
    }

    fn send(&self, msg: &Out) {
        let _ = self.sock.send_to(&proto::encode(msg), self.addr);
    }

    /// Housekeeping: hello until welcomed, pings, timeouts.
    pub fn tick(&mut self, now: Instant) {
        match self.state {
            State::Connecting | State::Lost => {
                if self.last_hello.map_or(true, |t| now - t >= HELLO_EVERY) {
                    self.last_hello = Some(now);
                    self.send(&Out::Hello { v: proto::PROTOCOL_VERSION, name: &self.name, pw: self.password.as_deref() });
                }
                if self.state == State::Connecting && now - self.started > LOST_AFTER {
                    self.state = State::Lost;
                    self.message = Some("el servidor no responde".into());
                }
            }
            State::Connected => {
                if now - self.last_ping >= PING_EVERY {
                    self.last_ping = now;
                    self.send(&Out::Ping { c: (now - self.started).as_millis() as u64 });
                }
                if now - self.last_recv > LOST_AFTER {
                    self.state = State::Lost;
                    self.message = Some("conexion perdida, reintentando".into());
                    self.last_hello = None;
                }
            }
            State::Denied => {}
        }
    }

    pub fn send_state(&mut self, st: &PlayerState) {
        if self.state == State::Connected {
            self.seq = self.seq.wrapping_add(1);
            self.send(&Out::St { s: self.seq, st });
        }
    }

    /// Drain every packet from the server.
    pub fn receive(&mut self, now: Instant) -> Vec<In> {
        let mut out = Vec::new();
        let mut buf = [0u8; 65536];
        loop {
            match self.sock.recv_from(&mut buf) {
                Ok((n, from)) => {
                    if from != self.addr {
                        continue;
                    }
                    let Some(msg) = proto::decode(&buf[..n]) else { continue };
                    self.last_recv = now;
                    match &msg {
                        In::Welcome { id, server, motd } => {
                            self.state = State::Connected;
                            self.id = Some(*id);
                            self.server_name = Some(server.clone());
                            self.message = (!motd.is_empty()).then(|| motd.clone());
                        }
                        In::Deny { reason } => {
                            self.state = State::Denied;
                            self.message = Some(reason.clone());
                        }
                        In::Pong { c } => {
                            let sent = Duration::from_millis(*c);
                            self.ping_ms = Some((now - self.started).saturating_sub(sent).as_millis() as u32);
                        }
                        _ => {}
                    }
                    out.push(msg);
                }
                // WouldBlock = drained. Windows also reports ICMP "port unreachable"
                // from an earlier send as ConnectionReset here; skip it.
                Err(e) if e.kind() == std::io::ErrorKind::ConnectionReset => continue,
                Err(_) => break,
            }
        }
        out
    }

    pub fn close(&self) {
        if self.state == State::Connected {
            self.send(&Out::Bye);
        }
    }
}
