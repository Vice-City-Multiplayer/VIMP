use super::extras::{rest_of, Bag};
use super::frame::{finish, safe_counter, start, T_ACK, T_CHAT_DOWN, T_NAMES, T_PONG, T_ROSTER, T_SNAP};
use super::quant::{counter_code, tenth_code};
use super::server::NameEntry;
use super::state::BIT_INTRO;

pub struct Slot {
    pub idx: u64,
    pub intro: Option<(u32, String)>,
    pub mask: u64,
    pub body: Vec<u8>,
}

pub fn write_snap(ack: u32, slots: &[Slot]) -> Option<Vec<u8>> {
    let mut writer = start(T_SNAP);
    writer.varint(u64::from(ack));
    writer.varint(slots.len() as u64);
    for slot in slots {
        writer.varint(slot.idx);
        writer.varint(slot.mask | if slot.intro.is_some() { BIT_INTRO } else { 0 });
        if let Some((id, name)) = &slot.intro {
            writer.varint(u64::from(*id));
            writer.text(name);
        }
        writer.raw(&slot.body);
    }
    finish(writer, 0, None)
}

pub fn write_server_message(message: &Bag) -> Option<Vec<u8>> {
    match message.get("t")?.as_str()? {
        "pong" => {
            let mut writer = start(T_PONG);
            writer.varint(safe_counter(message.get("c"))?);
            finish(writer, 0, Some(&rest_of(message, &["t", "c"])))
        }
        "chat" => {
            let mut writer = start(T_CHAT_DOWN);
            writer.varint(counter_code(message.get("id")?)?);
            writer.text(message.get("name")?.as_str()?);
            writer.text(message.get("text")?.as_str()?);
            finish(writer, 0, Some(&rest_of(message, &["t", "id", "name", "text"])))
        }
        "roster" => write_roster(message),
        _ => None,
    }
}

fn write_roster(message: &Bag) -> Option<Vec<u8>> {
    let entries = message.get("pl")?.as_array()?;
    let mut writer = start(T_ROSTER);
    for key in ["g", "ms", "n", "o"] {
        writer.varint(counter_code(message.get(key)?)?);
    }
    writer.varint(entries.len() as u64);
    for entry in entries {
        let parts = entry.as_array().filter(|a| a.len() == 5)?;
        writer.varint(counter_code(&parts[0])?);
        writer.text(parts[1].as_str()?);
        for part in &parts[2..] {
            writer.zigzag(tenth_code(part)?);
        }
    }
    finish(writer, 0, Some(&rest_of(message, &["t", "g", "ms", "n", "o", "pl"])))
}

pub fn write_names(entries: &[NameEntry]) -> Option<Vec<u8>> {
    let mut writer = start(T_NAMES);
    writer.varint(entries.len() as u64);
    for entry in entries {
        writer.varint(entry.idx);
        writer.varint(u64::from(entry.id));
        writer.text(&entry.n);
    }
    finish(writer, 0, None)
}

pub fn write_ack(ack: u32) -> Option<Vec<u8>> {
    let mut writer = start(T_ACK);
    writer.varint(u64::from(ack));
    finish(writer, 0, None)
}
