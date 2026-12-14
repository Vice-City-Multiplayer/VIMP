use super::bytes::{Reader, Writer};
use super::extras::{merge, read_extras, write_extras, Bag};

pub const MAGIC: u8 = 0xb2;
pub const MAX_DATAGRAM: usize = 1200;
pub const HEADER_BYTES: usize = 3;
pub const T_ST: u8 = 0x01;
pub const T_PING: u8 = 0x02;
pub const T_PONG: u8 = 0x03;
pub const T_CHAT_UP: u8 = 0x04;
pub const T_CHAT_DOWN: u8 = 0x05;
pub const T_SNAP: u8 = 0x10;
pub const T_NAMES: u8 = 0x11;
pub const T_ACK: u8 = 0x12;
pub const T_ROSTER: u8 = 0x13;
pub const F_EXT: u8 = 1;
pub const F_DELTA: u8 = 2;
const MAX_SAFE: f64 = 9_007_199_254_740_991.0;

pub fn is_binary(packet: &[u8]) -> bool {
    packet.len() >= HEADER_BYTES && packet[0] == MAGIC
}

pub fn start(kind: u8) -> Writer {
    let mut writer = Writer::new();
    writer.u8(MAGIC);
    writer.u8(kind);
    writer.u8(0);
    writer
}

pub fn finish(mut writer: Writer, flags: u8, extras: Option<&Bag>) -> Option<Vec<u8>> {
    let mut all = flags;
    if let Some(extras) = extras.filter(|e| !e.is_empty()) {
        write_extras(&mut writer, extras)?;
        all |= F_EXT;
    }
    writer.patch(2, all);
    (writer.len() <= MAX_DATAGRAM).then(|| writer.into_bytes())
}

pub struct Opened<'a> {
    pub kind: u8,
    pub flags: u8,
    pub reader: Reader<'a>,
}

pub fn open<'a>(packet: &'a [u8], allow: &[u8]) -> Option<Opened<'a>> {
    if !is_binary(packet) {
        return None;
    }
    let (kind, flags) = (packet[1], packet[2]);
    if !allow.contains(&kind) || flags & !(F_EXT | F_DELTA) != 0 {
        return None;
    }
    Some(Opened { kind, flags, reader: Reader::new(packet, HEADER_BYTES) })
}

pub fn close(mut reader: Reader, flags: u8, mut into: Bag) -> Option<Bag> {
    if flags & F_EXT != 0 {
        merge(&mut into, read_extras(&mut reader)?);
    }
    (reader.left() == 0).then_some(into)
}

pub fn safe_counter(value: Option<&serde_json::Value>) -> Option<u64> {
    let n = value?.as_f64().filter(|n| n.fract() == 0.0 && (0.0..=MAX_SAFE).contains(n))?;
    Some(n as u64)
}
