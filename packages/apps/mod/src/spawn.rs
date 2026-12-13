use crate::proto::Spawn;

#[derive(Debug, PartialEq)]
pub enum Command {
    Position,
    Spawn,
    Help,
    Unknown(String),
}

pub fn command_of(text: &str) -> Option<Command> {
    let rest = text.trim().strip_prefix('/')?;
    let name = rest.split_whitespace().next().unwrap_or("").to_ascii_lowercase();
    Some(match name.as_str() {
        "pos" => Command::Position,
        "spawn" => Command::Spawn,
        "help" => Command::Help,
        _ => Command::Unknown(name),
    })
}

fn round(v: f32) -> f32 {
    (v * 100.0).round() / 100.0
}

pub fn spawn_json(p: [f32; 3], heading: f32) -> String {
    let h = round(heading.rem_euclid(360.0));
    format!("\"spawn\": {{ \"p\": [{}, {}, {}], \"h\": {} }}", round(p[0]), round(p[1]), round(p[2]), h)
}

pub fn lifted(spawn: &Spawn) -> [f32; 3] {
    [spawn.p[0], spawn.p[1], spawn.p[2] + 0.5]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_commands() {
        assert_eq!(command_of("/pos"), Some(Command::Position));
        assert_eq!(command_of("  /SPAWN now"), Some(Command::Spawn));
        assert_eq!(command_of("/fly"), Some(Command::Unknown("fly".into())));
        assert_eq!(command_of("hola /pos"), None);
    }

    #[test]
    fn writes_a_server_json_line() {
        assert_eq!(spawn_json([-1034.512, 22.0, 13.776], -90.0), r#""spawn": { "p": [-1034.51, 22, 13.78], "h": 270 }"#);
    }
}
