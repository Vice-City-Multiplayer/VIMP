use super::bytes::Reader;
use super::extras::Bag;
use super::frame::{close, open, T_ACK, T_CHAT_DOWN, T_NAMES, T_PONG, T_ROSTER, T_SNAP};
use super::quant::tenth_value;
use super::state::read_state;
use serde_json::{json, Value};

const NAME_BYTES: usize = 128;
const CHAT_BYTES: usize = 512;

#[derive(Clone, Debug, PartialEq)]
pub struct NameEntry {
    pub idx: u64,
    pub id: u32,
    pub n: String,
}

#[derive(Debug, PartialEq)]
pub enum ServerFrame {
    Snap { ack: u32, pl: Vec<Bag>, learned: Vec<NameEntry> },
    Names(Vec<NameEntry>),
    Ack(u32),
    Message(Bag),
}

fn read_snap(mut reader: Reader, flags: u8, resolve: &dyn Fn(u64) -> Option<(u32, String)>) -> Option<ServerFrame> {
    let ack = reader.u32()?;
    let count = usize::try_from(reader.small()?).ok()?;
    if count > reader.left() {
        return None;
    }
    let (mut pl, mut learned) = (Vec::new(), Vec::new());
    for _ in 0..count {
        let idx = reader.small()?;
        let mut intro = None;
        let mut take = |inner: &mut Reader| -> Option<()> {
            intro = Some((inner.u32()?, inner.text(NAME_BYTES)?));
            Some(())
        };
        let state = read_state(&mut reader, None, Some(&mut take))?;
        if let Some((id, n)) = &intro {
            learned.push(NameEntry { idx, id: *id, n: n.clone() });
        }
        if let Some((id, n)) = intro.or_else(|| resolve(idx)) {
            let mut player = Bag::new();
            player.insert("id".into(), json!(id));
            player.insert("n".into(), json!(n));
            player.extend(state);
            pl.push(player);
        }
    }
    close(reader, flags, Bag::new())?;
    Some(ServerFrame::Snap { ack, pl, learned })
}

fn read_names(mut reader: Reader, flags: u8) -> Option<ServerFrame> {
    let count = usize::try_from(reader.small()?).ok()?;
    if count > reader.left() {
        return None;
    }
    let mut pl = Vec::new();
    for _ in 0..count {
        pl.push(NameEntry { idx: reader.small()?, id: reader.u32()?, n: reader.text(NAME_BYTES)? });
    }
    close(reader, flags, Bag::new())?;
    Some(ServerFrame::Names(pl))
}

fn read_roster(mut reader: Reader, flags: u8) -> Option<ServerFrame> {
    let (g, ms, n, o) = (reader.u32()?, reader.u32()?, reader.u32()?, reader.u32()?);
    let count = usize::try_from(reader.small()?).ok()?;
    if count > reader.left() {
        return None;
    }
    let mut pl = Vec::new();
    for _ in 0..count {
        let id = reader.u32()?;
        let name = reader.text(NAME_BYTES)?;
        let (x, y, z) = (tenth_value(reader.zigzag()?), tenth_value(reader.zigzag()?), tenth_value(reader.zigzag()?));
        pl.push(Value::from(vec![json!(id), json!(name), x, y, z]));
    }
    let head = Bag::from_iter([("t".to_string(), json!("roster")), ("g".into(), json!(g)), ("ms".into(), json!(ms)), ("n".into(), json!(n)), ("o".into(), json!(o)), ("pl".into(), Value::from(pl))]);
    Some(ServerFrame::Message(close(reader, flags, head)?))
}

pub fn read_server_frame(packet: &[u8], resolve: &dyn Fn(u64) -> Option<(u32, String)>) -> Option<ServerFrame> {
    let mut opened = open(packet, &[T_SNAP, T_NAMES, T_ACK, T_PONG, T_CHAT_DOWN, T_ROSTER])?;
    let flags = opened.flags;
    match opened.kind {
        T_SNAP => read_snap(opened.reader, flags, resolve),
        T_NAMES => read_names(opened.reader, flags),
        T_ACK => {
            let ack = opened.reader.u32()?;
            close(opened.reader, flags, Bag::new())?;
            Some(ServerFrame::Ack(ack))
        }
        T_PONG => {
            let head = Bag::from_iter([("t".to_string(), json!("pong")), ("c".into(), json!(opened.reader.small()?))]);
            Some(ServerFrame::Message(close(opened.reader, flags, head)?))
        }
        T_CHAT_DOWN => {
            let (id, name, text) = (opened.reader.u32()?, opened.reader.text(NAME_BYTES)?, opened.reader.text(CHAT_BYTES)?);
            let head = Bag::from_iter([("t".to_string(), json!("chat")), ("id".into(), json!(id)), ("name".into(), json!(name)), ("text".into(), json!(text))]);
            Some(ServerFrame::Message(close(opened.reader, flags, head)?))
        }
        _ => read_roster(opened.reader, flags),
    }
}

