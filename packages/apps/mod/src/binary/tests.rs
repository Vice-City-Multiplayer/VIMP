use super::client::{read_client_frame, write_client_message, write_state};
use super::extras::{rest_of, Bag};
use super::frame::MAGIC;
use super::link::Link;
use super::emit::{write_ack, write_names, write_server_message, write_snap, Slot};
use super::server::{read_server_frame, NameEntry, ServerFrame};
use super::state::prepare_state;
use serde_json::{json, Value};

const VECTORS: &str = include_str!("../../../../shared/udp/test-vectors/v2.json");

fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => x.as_f64() == y.as_f64(),
        (Value::Array(x), Value::Array(y)) => x.len() == y.len() && x.iter().zip(y).all(|(p, q)| same(p, q)),
        (Value::Object(x), Value::Object(y)) => x.len() == y.len() && x.iter().all(|(k, v)| y.get(k).is_some_and(|w| same(v, w))),
        _ => a == b,
    }
}

fn bag(value: &Value) -> Bag {
    value.as_object().cloned().unwrap_or_default()
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn unhex(text: &str) -> Vec<u8> {
    (0..text.len()).step_by(2).map(|at| u8::from_str_radix(&text[at..at + 2], 16).unwrap()).collect()
}

fn base_of(context: &Value) -> Option<(u32, Bag)> {
    let base = context.get("base")?;
    Some((base["seq"].as_u64()? as u32, bag(&base["st"])))
}

fn slots_of(vector: &Value) -> Vec<Slot> {
    let wanted = vector["context"]["slots"].as_array().unwrap();
    vector["message"]["pl"]
        .as_array()
        .unwrap()
        .iter()
        .zip(wanted)
        .map(|(player, slot)| {
            let mut state = bag(player);
            let id = state.remove("id").unwrap().as_u64().unwrap() as u32;
            let n = state.remove("n").unwrap().as_str().unwrap().to_string();
            let prepared = prepare_state(&state, None).unwrap();
            let intro = slot["intro"].as_bool().unwrap().then_some((id, n));
            Slot { idx: slot["idx"].as_u64().unwrap(), intro, mask: prepared.mask, body: prepared.body }
        })
        .collect()
}

fn names_of(value: &Value) -> Vec<NameEntry> {
    value
        .as_array()
        .unwrap()
        .iter()
        .map(|e| NameEntry { idx: e["idx"].as_u64().unwrap(), id: e["id"].as_u64().unwrap() as u32, n: e["n"].as_str().unwrap().to_string() })
        .collect()
}

fn encode(vector: &Value) -> Option<Vec<u8>> {
    let message = bag(&vector["message"]);
    match vector["kind"].as_str().unwrap() {
        "st" => {
            let base = base_of(&vector["context"]);
            let extras = rest_of(&message, &["t", "s", "st"]);
            write_state(message["s"].as_u64().unwrap() as u32, &bag(&message["st"]), base.as_ref().map(|(s, b)| (*s, b)), &extras)
        }
        "client" => write_client_message(&message),
        "server" => write_server_message(&message),
        "snap" => write_snap(vector["context"]["ack"].as_u64().unwrap() as u32, &slots_of(vector)),
        "names" => write_names(&names_of(&message["pl"])),
        _ => write_ack(message["ack"].as_u64().unwrap() as u32),
    }
}

fn decode(vector: &Value, packet: &[u8]) -> Option<Value> {
    let context = &vector["context"];
    match vector["kind"].as_str().unwrap() {
        "st" | "client" => {
            let base = base_of(context);
            read_client_frame(packet, &|seq| base.as_ref().filter(|(s, _)| *s == seq).map(|(_, b)| b.clone())).map(Value::Object)
        }
        "snap" => {
            let table = names_of(&context["table"]);
            let found = |idx: u64| table.iter().find(|e| e.idx == idx).map(|e| (e.id, e.n.clone()));
            match read_server_frame(packet, &found)? {
                ServerFrame::Snap { ack, pl, .. } => Some(json!({ "t": "snap", "pl": pl, "ack": ack })),
                _ => None,
            }
        }
        "names" => match read_server_frame(packet, &|_| None)? {
            ServerFrame::Names(pl) => Some(json!({ "t": "names", "pl": pl.iter().map(|e| json!({ "idx": e.idx, "id": e.id, "n": e.n })).collect::<Vec<_>>() })),
            _ => None,
        },
        "ack" => match read_server_frame(packet, &|_| None)? {
            ServerFrame::Ack(ack) => Some(json!({ "t": "ack", "ack": ack })),
            _ => None,
        },
        _ => match read_server_frame(packet, &|_| None)? {
            ServerFrame::Message(message) => Some(Value::Object(message)),
            _ => None,
        },
    }
}

fn expected(vector: &Value) -> Value {
    let mut message = vector["message"].clone();
    if vector["kind"] == "snap" {
        message["ack"] = vector["context"]["ack"].clone();
    }
    message
}

fn vectors() -> Vec<Value> {
    serde_json::from_str::<Vec<Value>>(VECTORS).unwrap()
}

#[test]
fn encodes_every_golden_vector_to_the_same_bytes() {
    for vector in vectors() {
        let name = vector["name"].as_str().unwrap();
        assert_eq!(hex(&encode(&vector).unwrap_or_else(|| panic!("{name} did not encode"))), vector["hex"].as_str().unwrap(), "{name}");
    }
}

#[test]
fn decodes_every_golden_vector_to_its_message() {
    for vector in vectors() {
        let name = vector["name"].as_str().unwrap();
        let got = decode(&vector, &unhex(vector["hex"].as_str().unwrap())).unwrap_or_else(|| panic!("{name} did not decode"));
        assert!(same(&got, &expected(&vector)), "{name}: {got} vs {}", expected(&vector));
    }
}

struct Lcg(u64);

impl Lcg {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        self.0 >> 33
    }
}

fn feed(packet: &[u8]) {
    let _ = read_client_frame(packet, &|_| None);
    let _ = read_server_frame(packet, &|_| Some((1, "x".into())));
    let _ = Link::new().read(packet);
}

#[test]
fn survives_random_garbage() {
    let mut rng = Lcg(7);
    for _ in 0..20_000 {
        let len = (rng.next() % 90) as usize;
        let mut bytes: Vec<u8> = (0..len).map(|_| rng.next() as u8).collect();
        if len > 1 && !rng.next().is_multiple_of(5) {
            bytes[0] = MAGIC;
            bytes[1] = [1, 2, 3, 4, 5, 0x10, 0x11, 0x12, 0x13][(rng.next() % 9) as usize];
        }
        if len > 2 && !rng.next().is_multiple_of(4) {
            bytes[2] = (rng.next() % 4) as u8;
        }
        feed(&bytes);
    }
}

#[test]
fn survives_truncated_and_flipped_vectors() {
    let mut rng = Lcg(11);
    for vector in vectors() {
        let good = unhex(vector["hex"].as_str().unwrap());
        for cut in 0..good.len() {
            feed(&good[..cut]);
        }
        for _ in 0..80 {
            let mut copy = good.clone();
            let at = (rng.next() as usize) % copy.len();
            copy[at] ^= 1 << (rng.next() % 8);
            feed(&copy);
        }
    }
}

#[test]
fn rejects_absurd_counts_and_overlong_varints() {
    assert!(read_server_frame(&[MAGIC, 0x10, 0, 0, 0xff, 0xff, 0xff, 0xff, 0x0f], &|_| None).is_none());
    assert!(read_server_frame(&[MAGIC, 0x11, 0, 0xff, 0xff, 0xff, 0x7f], &|_| None).is_none());
    assert!(read_server_frame(&[MAGIC, 0x13, 0, 1, 1, 1, 1, 0xff, 0xff, 0x7f], &|_| None).is_none());
    let mut long = vec![MAGIC, 0x02, 0];
    long.extend([0x80; 12]);
    long.push(1);
    assert!(read_client_frame(&long, &|_| None).is_none());
}

#[test]
fn does_not_trust_extras_that_are_not_objects() {
    let mut frame = write_client_message(&bag(&json!({ "t": "chat", "text": "hi" }))).unwrap();
    frame[2] = 1;
    frame.extend([2, b'[', b']']);
    assert!(read_client_frame(&frame, &|_| None).is_none());
}

fn state(step: f64) -> Bag {
    bag(&json!({ "p": [100.0 + step * 0.25, -50.0, 20.0], "h": 90.0, "m": "1f2e3d4c", "a": "run", "sp": 4.25, "hp": 100.0 }))
}

#[test]
fn link_moves_to_deltas_after_an_ack_and_keeps_decoding() {
    let mut link = Link::new();
    let mut ring: std::collections::HashMap<u32, Bag> = Default::default();
    let mut sizes = Vec::new();
    for seq in 1..=12u32 {
        let frame = link.write_state(seq, &state(f64::from(seq))).unwrap();
        sizes.push(frame.len());
        let got = read_client_frame(&frame, &|at| ring.get(&at).cloned()).unwrap();
        assert_eq!(got["s"], json!(seq));
        assert!(same(&got["st"], &Value::Object(state(f64::from(seq)))));
        ring.insert(seq, bag(&got["st"]));
        if seq == 4 {
            assert!(link.read(&write_ack(4).unwrap()).is_none());
        }
    }
    assert_eq!(link.base(), 4);
    assert!(sizes[11] < sizes[0]);
}

#[test]
fn link_learns_names_from_intros_and_names_frames() {
    let mut link = Link::new();
    let player = bag(&json!({ "p": [1.0, 2.0, 3.0], "h": 0.0, "m": "7" }));
    let prepared = prepare_state(&player, None).unwrap();
    let with_intro = vec![Slot { idx: 1, intro: Some((5, "Ana".into())), mask: prepared.mask, body: prepared.body.clone() }];
    let without = vec![Slot { idx: 1, intro: None, mask: prepared.mask, body: prepared.body.clone() }];
    let lost = Link::new().read(&write_snap(0, &without).unwrap()).unwrap();
    assert_eq!(lost["pl"].as_array().unwrap().len(), 0);
    let first = link.read(&write_snap(0, &with_intro).unwrap()).unwrap();
    assert_eq!(first["pl"][0]["n"], json!("Ana"));
    let later = link.read(&write_snap(0, &without).unwrap()).unwrap();
    assert_eq!(later["pl"][0]["id"], json!(5));
    let mut fresh = Link::new();
    assert!(fresh.read(&write_names(&[NameEntry { idx: 1, id: 5, n: "Ana".into() }]).unwrap()).is_none());
    assert_eq!(fresh.read(&write_snap(0, &without).unwrap()).unwrap()["pl"][0]["n"], json!("Ana"));
}

#[test]
fn unknown_fields_survive_in_the_extras_blob() {
    let mut with_extra = state(1.0);
    with_extra.insert("skin".into(), json!({ "hat": 3 }));
    with_extra.insert("sp".into(), json!(40));
    let frame = write_state(9, &with_extra, None, &Bag::new()).unwrap();
    let got = read_client_frame(&frame, &|_| None).unwrap();
    assert!(same(&got["st"], &Value::Object(with_extra)));
}

#[test]
fn negotiation_needs_bin_2_in_the_welcome() {
    assert!(super::negotiated(br#"{"t":"welcome","id":1,"server":"S","motd":"","bin":2}"#));
    assert!(!super::negotiated(br#"{"t":"welcome","id":1,"server":"S","motd":""}"#));
    assert!(!super::negotiated(br#"{"t":"welcome","bin":3}"#));
    assert!(!super::negotiated(b"junk"));
}

#[test]
fn hot_messages_only_cover_ping_and_chat() {
    assert!(super::hot_message(&json!({ "t": "ping", "c": 5 })).is_some());
    assert!(super::hot_message(&json!({ "t": "chat", "text": "x" })).is_some());
    assert!(super::hot_message(&json!({ "t": "hit", "id": 1, "w": "a", "dmg": 5 })).is_none());
    assert!(super::hot_message(&json!({ "t": "bye" })).is_none());
}
