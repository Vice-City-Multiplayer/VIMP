use crate::proto::Spawn;

#[derive(Debug, PartialEq)]
pub enum Command {
    Position,
    Spawn,
    Help,
    Teleport(String),
    Scripts,
    UiTest,
    Look(String),
}

pub const HELP: [&str; 5] = [
    "* /tp <name> teleports you to a player, or into their vehicle as a passenger",
    "* /pos shows your position for server.json, /spawn takes you to the spawn point",
    "* /vote-kick <name or id> votes to kick a player",
    "* /ui-test shows a demo menu, bar and toast",
    "* /look opens the outfit menu; /look next, /look prev, /look <name or number> and /look reset also work",
];

pub fn command_of(text: &str) -> Option<Command> {
    let rest = text.trim().strip_prefix('/')?;
    let mut words = rest.split_whitespace();
    let name = words.next().unwrap_or("").to_ascii_lowercase();
    match name.as_str() {
        "pos" => Some(Command::Position),
        "spawn" => Some(Command::Spawn),
        "help" => Some(Command::Help),
        "scripts" => Some(Command::Scripts),
        "ui-test" => Some(Command::UiTest),
        "look" => Some(Command::Look(words.collect::<Vec<_>>().join(" "))),
        "tp" => Some(Command::Teleport(words.collect::<Vec<_>>().join(" "))),
        _ => None,
    }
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
        assert_eq!(command_of("/vote-kick Bo"), None);
        assert_eq!(command_of("/fly"), None);
        assert_eq!(command_of("/ui-test"), Some(Command::UiTest));
        assert_eq!(command_of("/tp  Ana Bo "), Some(Command::Teleport("Ana Bo".into())));
        assert_eq!(command_of("/TP"), Some(Command::Teleport(String::new())));
        assert_eq!(command_of("hola /pos"), None);
        assert_eq!(command_of("/look next"), Some(Command::Look("next".into())));
        assert_eq!(command_of("/LOOK"), Some(Command::Look(String::new())));
    }

    #[test]
    fn writes_a_server_json_line() {
        assert_eq!(spawn_json([-1034.512, 22.0, 13.776], -90.0), r#""spawn": { "p": [-1034.51, 22, 13.78], "h": 270 }"#);
    }
}
