use super::client::{read_client_frame, write_state};
use super::extras::Bag;
use super::server::{read_server_frame, NameEntry, ServerFrame};
use serde_json::Value;
use std::collections::{HashMap, VecDeque};

const RING: usize = 64;
const MAX_BACK: u32 = 30;
const TABLE_LIMIT: usize = 4096;
const HALF: u32 = 0x7fff_ffff;

#[derive(Default)]
pub struct Link {
    sent: HashMap<u32, Bag>,
    order: VecDeque<u32>,
    base: u32,
    table: HashMap<u64, (u32, String)>,
    table_order: VecDeque<u64>,
}

impl Link {
    pub fn new() -> Link {
        Link::default()
    }

    #[cfg(test)]
    pub fn base(&self) -> u32 {
        self.base
    }

    pub fn write_state(&mut self, seq: u32, state: &Bag) -> Option<Vec<u8>> {
        let base = (self.base != 0 && seq.wrapping_sub(self.base) <= MAX_BACK).then(|| self.sent.get(&self.base)).flatten();
        let frame = write_state(seq, state, base.map(|b| (self.base, b)), &Bag::new())?;
        let echoed = read_client_frame(&frame, &|at| self.sent.get(&at).cloned())?;
        if let Some(Value::Object(canonical)) = echoed.get("st") {
            self.sent.insert(seq, canonical.clone());
            self.order.push_back(seq);
        }
        while self.order.len() > RING {
            if let Some(old) = self.order.pop_front() {
                self.sent.remove(&old);
            }
        }
        Some(frame)
    }

    pub fn read(&mut self, packet: &[u8]) -> Option<Value> {
        let table = &self.table;
        let frame = read_server_frame(packet, &|idx| table.get(&idx).cloned())?;
        match frame {
            ServerFrame::Snap { ack, pl, learned } => {
                self.learn(learned);
                self.acked(ack);
                let mut out = Bag::new();
                out.insert("t".into(), Value::from("snap"));
                out.insert("pl".into(), Value::from(pl.into_iter().map(Value::Object).collect::<Vec<_>>()));
                Some(Value::Object(out))
            }
            ServerFrame::Names(entries) => {
                self.learn(entries);
                None
            }
            ServerFrame::Ack(ack) => {
                self.acked(ack);
                None
            }
            ServerFrame::Message(message) => Some(Value::Object(message)),
        }
    }

    fn learn(&mut self, entries: Vec<NameEntry>) {
        for entry in entries {
            if self.table.insert(entry.idx, (entry.id, entry.n)).is_none() {
                self.table_order.push_back(entry.idx);
            }
        }
        while self.table.len() > TABLE_LIMIT {
            match self.table_order.pop_front() {
                Some(old) => self.table.remove(&old),
                None => break,
            };
        }
    }

    fn acked(&mut self, ack: u32) {
        if ack == 0 || !self.sent.contains_key(&ack) {
            return;
        }
        if self.base == 0 || ack.wrapping_sub(self.base) <= HALF {
            self.base = ack;
        }
    }
}
