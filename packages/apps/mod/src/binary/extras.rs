use super::bytes::{Reader, Writer};
use serde_json::{Map, Value};

pub type Bag = Map<String, Value>;

const MAX_EXTRAS_BYTES: usize = 1024;

pub fn write_extras(writer: &mut Writer, extras: &Bag) -> Option<()> {
    let text = serde_json::to_string(extras).ok()?;
    writer.text(&text);
    Some(())
}

pub fn read_extras(reader: &mut Reader) -> Option<Bag> {
    match serde_json::from_str::<Value>(&reader.text(MAX_EXTRAS_BYTES)?).ok()? {
        Value::Object(map) => Some(map),
        _ => None,
    }
}

pub fn merge(target: &mut Bag, extras: Bag) {
    for (key, value) in extras {
        if key != "__proto__" {
            target.insert(key, value);
        }
    }
}

pub fn rest_of(message: &Bag, known: &[&str]) -> Bag {
    message.iter().filter(|(key, _)| !known.contains(&key.as_str())).map(|(k, v)| (k.clone(), v.clone())).collect()
}
