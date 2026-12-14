use super::extras::{rest_of, Bag};
use super::frame::{close, finish, open, safe_counter, start, F_DELTA, T_CHAT_UP, T_PING, T_ST};
use super::state::{is_complete, prepare_state, read_state};
use serde_json::{json, Value};

pub fn write_state(seq: u32, state: &Bag, base: Option<(u32, &Bag)>, extras: &Bag) -> Option<Vec<u8>> {
    let base = base.filter(|(at, _)| *at != seq);
    let prepared = prepare_state(state, base.map(|(_, b)| b))?;
    let mut writer = start(T_ST);
    writer.varint(u64::from(seq));
    if let Some((at, _)) = base {
        writer.varint(u64::from(seq.wrapping_sub(at)));
    }
    writer.varint(prepared.mask);
    if base.is_some() {
        writer.varint(prepared.same);
    }
    writer.raw(&prepared.body);
    finish(writer, if base.is_some() { F_DELTA } else { 0 }, Some(extras))
}

pub fn write_client_message(message: &Bag) -> Option<Vec<u8>> {
    match message.get("t")?.as_str()? {
        "ping" => {
            let mut writer = start(T_PING);
            writer.varint(safe_counter(message.get("c"))?);
            finish(writer, 0, Some(&rest_of(message, &["t", "c"])))
        }
        "chat" => {
            let mut writer = start(T_CHAT_UP);
            writer.text(message.get("text")?.as_str()?);
            finish(writer, 0, Some(&rest_of(message, &["t", "text"])))
        }
        _ => None,
    }
}

pub fn read_client_frame(packet: &[u8], lookup: &dyn Fn(u32) -> Option<Bag>) -> Option<Bag> {
    let mut opened = open(packet, &[T_ST, T_PING, T_CHAT_UP])?;
    let flags = opened.flags;
    let mut head = Bag::new();
    match opened.kind {
        T_PING => {
            head.insert("t".into(), json!("ping"));
            head.insert("c".into(), json!(opened.reader.small()?));
            close(opened.reader, flags, head)
        }
        T_CHAT_UP => {
            head.insert("t".into(), json!("chat"));
            head.insert("text".into(), json!(opened.reader.text(512)?));
            close(opened.reader, flags, head)
        }
        _ => {
            let s = opened.reader.u32()?;
            let base = if flags & F_DELTA != 0 {
                let back = opened.reader.u32()?;
                if back == 0 {
                    return None;
                }
                Some(lookup(s.wrapping_sub(back))?)
            } else {
                None
            };
            let st = read_state(&mut opened.reader, base.as_ref(), None)?;
            if !is_complete(&st) {
                return None;
            }
            head.insert("t".into(), json!("st"));
            head.insert("s".into(), json!(s));
            head.insert("st".into(), Value::Object(st));
            close(opened.reader, flags & !F_DELTA, head)
        }
    }
}
