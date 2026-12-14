use crate::look::Look;
use serde::{Deserialize, Serialize};

pub const PROTOCOL_VERSION: u32 = 1;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct VehState {
    pub m: String,
    pub p: [f32; 3],
    pub r: [f32; 3],
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub o: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub s: Option<i32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub x: Option<crate::vehx::VehExtras>,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Idle,
    Walk,
    Run,
    Sprint,
    Jump,
    Fall,
    Swim,
    Climb,
    Crouch,
    Aim,
    Cover,
    Enter,
    Exit,
    Ragdoll,
    Roll,
    Reload,
    Melee,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Cover {
    Left,
    Right,
    High,
    Low,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct Boarding {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub v: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub s: Option<i32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub d: Option<u32>,
}

fn is_false(b: &bool) -> bool {
    !*b
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct PlayerState {
    pub p: [f32; 3],
    pub h: f32,
    pub m: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub veh: Option<VehState>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub a: Option<Action>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sp: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hp: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ar: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub w: Option<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub dead: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub aim: Option<[f32; 3]>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub fire: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cv: Option<Cover>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ab: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bd: Option<Boarding>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lv: Option<u32>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct EntState {
    pub p: [f32; 3],
    pub r: [f32; 3],
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub v: Option<[f32; 3]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub w: Option<[f32; 3]>,
}

#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct EntSnap {
    pub id: u32,
    #[serde(flatten)]
    pub st: EntState,
    #[serde(default)]
    pub tp: bool,
    #[serde(default)]
    pub g: Option<u32>,
    #[serde(default)]
    pub dr: Option<u32>,
}

#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct Spawn {
    pub p: [f32; 3],
    pub h: f32,
}

#[derive(Serialize, Debug)]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum Out<'a> {
    Hello {
        v: u32,
        name: &'a str,
        #[serde(skip_serializing_if = "Option::is_none")]
        pw: Option<&'a str>,
        #[serde(skip_serializing_if = "is_false")]
        v2: bool,
    },
    St {
        s: u32,
        st: &'a PlayerState,
    },
    Ping {
        c: u64,
        #[serde(skip_serializing_if = "Option::is_none")]
        rtt: Option<u32>,
    },
    Chat {
        text: &'a str,
    },
    Bye,
    Uie {
        id: &'a str,
        #[serde(skip_serializing_if = "Option::is_none")]
        item: Option<u32>,
        #[serde(skip_serializing_if = "Option::is_none")]
        closed: Option<bool>,
    },
    Hit {
        id: u32,
        w: &'a str,
        dmg: f32,
        #[serde(skip_serializing_if = "is_false")]
        head: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        ts: Option<f64>,
    },
    EntSt {
        id: u32,
        #[serde(skip_serializing_if = "Option::is_none")]
        g: Option<u32>,
        st: &'a EntState,
    },
    EntDrv {
        id: u32,
        on: bool,
    },
    Look {
        look: &'a Look,
    },
    Lookreq {
        id: u32,
    },
    Dead {
        #[serde(skip_serializing_if = "Option::is_none")]
        by: Option<u32>,
        #[serde(skip_serializing_if = "Option::is_none")]
        w: Option<&'a str>,
    },
}

#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct SnapPlayer {
    pub id: u32,
    pub n: String,
    #[serde(flatten)]
    pub st: PlayerState,
}

pub type RosterEntry = (u32, String, f32, f32, f32);

fn roster_entry(v: &serde_json::Value) -> Option<RosterEntry> {
    let a = v.as_array().filter(|a| a.len() >= 5)?;
    let id = u32::try_from(a[0].as_u64()?).ok()?;
    let coord = |i: usize| a[i].as_f64().map(|c| c as f32);
    Some((id, a[1].as_str()?.to_string(), coord(2)?, coord(3)?, coord(4)?))
}

fn roster_entries<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Vec<RosterEntry>, D::Error> {
    let raw = Vec::<serde_json::Value>::deserialize(d)?;
    Ok(raw.iter().filter_map(roster_entry).collect())
}

#[derive(Deserialize, Debug, PartialEq)]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum In {
    Welcome {
        id: u32,
        server: String,
        #[serde(default)]
        motd: String,
        #[serde(default)]
        spawn: Option<Spawn>,
    },
    Deny {
        reason: String,
    },
    Snap {
        #[serde(default)]
        ts: Option<f64>,
        pl: Vec<SnapPlayer>,
    },
    Join {
        id: u32,
        name: String,
    },
    Left {
        id: u32,
        name: String,
    },
    Pong {
        c: u64,
        #[serde(default)]
        ts: Option<f64>,
    },
    Chat {
        id: u32,
        name: String,
        text: String,
    },
    World {
        #[serde(default)]
        clock: Option<f64>,
        #[serde(default)]
        rate: f64,
        #[serde(default)]
        weather: Option<String>,
    },
    Sys {
        text: String,
    },
    Ui {
        op: String,
        #[serde(default)]
        id: Option<String>,
        #[serde(default)]
        el: Option<serde_json::Value>,
    },
    Dmg {
        by: u32,
        #[serde(default)]
        w: String,
        dmg: f32,
        #[serde(default)]
        head: bool,
    },
    Kill {
        id: u32,
        #[serde(default)]
        by: Option<u32>,
        #[serde(default)]
        w: Option<String>,
    },
    Roster {
        #[serde(default)]
        g: u32,
        #[serde(default)]
        ms: u32,
        #[serde(default)]
        n: u32,
        #[serde(default)]
        o: u32,
        #[serde(default, deserialize_with = "roster_entries")]
        pl: Vec<RosterEntry>,
    },
    Look {
        id: u32,
        #[serde(default)]
        lv: u32,
        look: Look,
    },
    EntCreate {
        id: u32,
        ty: String,
        m: String,
        p: [f32; 3],
        #[serde(default)]
        r: [f32; 3],
        #[serde(default)]
        fx: bool,
        #[serde(default)]
        dr: Option<u32>,
    },
    EntDel {
        id: u32,
    },
    Ent {
        #[serde(default)]
        ts: Option<f64>,
        es: Vec<EntSnap>,
    },
    Ctrl {
        id: u32,
        own: bool,
        #[serde(default)]
        g: u32,
    },
    Act {
        #[serde(flatten)]
        rest: serde_json::Map<String, serde_json::Value>,
    },
    #[serde(other)]
    Other,
}

pub fn encode(msg: &Out) -> Vec<u8> {
    serde_json::to_vec(msg).unwrap_or_default()
}

pub fn decode(bytes: &[u8]) -> Option<In> {
    serde_json::from_slice(bytes).ok()
}

pub fn model_hex(m: u64) -> String {
    format!("{m:x}")
}

pub fn parse_model(s: &str) -> u64 {
    u64::from_str_radix(s.trim_start_matches("0x"), 16).unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hello_shape() {
        let b = encode(&Out::Hello { v: 1, name: "Ana", pw: None, v2: false });
        assert_eq!(std::str::from_utf8(&b).unwrap(), r#"{"t":"hello","v":1,"name":"Ana"}"#);
    }

    #[test]
    fn hello_advertises_v2_only_when_asked() {
        let b = encode(&Out::Hello { v: 1, name: "Ana", pw: None, v2: true });
        assert_eq!(std::str::from_utf8(&b).unwrap(), r#"{"t":"hello","v":1,"name":"Ana","v2":true}"#);
    }

    #[test]
    fn state_shape() {
        let st = PlayerState { p: [1.0, 2.0, 3.0], h: 90.0, m: "ab".into(), veh: None, a: None, sp: None, ..Default::default() };
        let b = encode(&Out::St { s: 7, st: &st });
        assert_eq!(
            std::str::from_utf8(&b).unwrap(),
            r#"{"t":"st","s":7,"st":{"p":[1.0,2.0,3.0],"h":90.0,"m":"ab"}}"#
        );
    }

    #[test]
    fn pose_fields_round_trip() {
        let st = PlayerState {
            p: [0.0; 3],
            h: 0.0,
            m: "a".into(),
            a: Some(Action::Cover),
            cv: Some(Cover::Low),
            ab: Some(-12.5),
            bd: Some(Boarding { v: Some(3), s: Some(1), d: None }),
            ..Default::default()
        };
        let b = encode(&Out::St { s: 1, st: &st });
        let text = std::str::from_utf8(&b).unwrap();
        assert!(text.contains(r#""a":"cover","#) && text.contains(r#""cv":"low""#) && text.contains(r#""bd":{"v":3,"s":1}"#));
        let snap = r#"{"t":"snap","pl":[{"id":1,"n":"A","p":[0,0,0],"h":0,"m":"a","a":"exit","cv":"left","ab":4.5,"bd":{"s":-1}}]}"#;
        match decode(snap.as_bytes()) {
            Some(In::Snap { pl, .. }) => {
                assert_eq!(pl[0].st.a, Some(Action::Exit));
                assert_eq!(pl[0].st.cv, Some(Cover::Left));
                assert_eq!(pl[0].st.ab, Some(4.5));
                assert_eq!(pl[0].st.bd, Some(Boarding { v: None, s: Some(-1), d: None }));
            }
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn snap_parse() {
        let m = decode(br#"{"t":"snap","pl":[{"id":2,"n":"Bo","p":[1,2,3],"h":5,"m":"ff","veh":{"m":"1","p":[0,0,0],"r":[0,0,90]}}]}"#);
        match m {
            Some(In::Snap { pl, .. }) => {
                assert_eq!(pl[0].id, 2);
                assert_eq!(pl[0].st.veh.as_ref().unwrap().r[2], 90.0);
            }
            other => panic!("{other:?}"),
        }
        assert_eq!(decode(br#"{"t":"future","x":1}"#), Some(In::Other));
        assert_eq!(decode(b"junk"), None);
    }

    #[test]
    fn vehicle_extras_roundtrip_in_a_snapshot() {
        let m = decode(br#"{"t":"snap","pl":[{"id":2,"n":"Bo","p":[1,2,3],"h":5,"m":"ff","veh":{"m":"1","p":[0,0,0],"r":[0,0,0],"x":{"c":[3,4],"l":5,"pl":"VIMP","sa":-0.5}}}]}"#);
        match m {
            Some(In::Snap { pl, .. }) => {
                let x = pl[0].st.veh.as_ref().unwrap().x.clone().unwrap();
                assert_eq!((x.c, x.l, x.pl.as_deref(), x.sa), (Some([3, 4]), Some(5), Some("VIMP"), Some(-0.5)));
            }
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn movement_and_seat_shape() {
        let veh = VehState { m: "f".into(), p: [0.0; 3], r: [0.0; 3], o: Some(4), s: Some(0), x: None };
        let st = PlayerState { p: [0.0; 3], h: 0.0, m: "a".into(), veh: Some(veh), a: Some(Action::Sprint), sp: Some(6.5), ..Default::default() };
        assert_eq!(
            std::str::from_utf8(&encode(&Out::St { s: 1, st: &st })).unwrap(),
            r#"{"t":"st","s":1,"st":{"p":[0.0,0.0,0.0],"h":0.0,"m":"a","veh":{"m":"f","p":[0.0,0.0,0.0],"r":[0.0,0.0,0.0],"o":4,"s":0},"a":"sprint","sp":6.5}}"#
        );
    }

    #[test]
    fn snap_with_and_without_movement() {
        let new = br#"{"t":"snap","pl":[{"id":2,"n":"Bo","p":[1,2,3],"h":5,"m":"ff","a":"swim","sp":1.5,"veh":{"m":"1","p":[0,0,0],"r":[0,0,0],"o":7,"s":2}}]}"#;
        match decode(new) {
            Some(In::Snap { pl, .. }) => {
                assert_eq!(pl[0].st.a, Some(Action::Swim));
                assert_eq!(pl[0].st.sp, Some(1.5));
                let v = pl[0].st.veh.as_ref().unwrap();
                assert_eq!((v.o, v.s), (Some(7), Some(2)));
            }
            other => panic!("{other:?}"),
        }
        match decode(br#"{"t":"snap","pl":[{"id":2,"n":"Bo","p":[1,2,3],"h":5,"m":"ff","veh":{"m":"1","p":[0,0,0],"r":[0,0,0]}}]}"#) {
            Some(In::Snap { pl, .. }) => {
                assert_eq!((pl[0].st.a, pl[0].st.sp), (None, None));
                let v = pl[0].st.veh.as_ref().unwrap();
                assert_eq!((v.o, v.s), (None, None));
            }
            other => panic!("{other:?}"),
        }
        for a in ["idle", "walk", "run", "sprint", "jump", "fall", "swim", "climb"] {
            let json = format!(r#"{{"t":"snap","pl":[{{"id":1,"n":"A","p":[0,0,0],"h":0,"m":"1","a":"{a}"}}]}}"#);
            assert!(matches!(decode(json.as_bytes()), Some(In::Snap { pl, .. }) if pl[0].st.a.is_some()), "{a}");
        }
    }

    #[test]
    fn welcome_spawn() {
        match decode(br#"{"t":"welcome","id":1,"server":"S","motd":"","spawn":{"p":[1,2,3],"h":90}}"#) {
            Some(In::Welcome { spawn, .. }) => assert_eq!(spawn, Some(Spawn { p: [1.0, 2.0, 3.0], h: 90.0 })),
            other => panic!("{other:?}"),
        }
        assert!(matches!(decode(br#"{"t":"welcome","id":1,"server":"S"}"#), Some(In::Welcome { spawn: None, .. })));
    }

    #[test]
    fn chat_shapes() {
        assert_eq!(std::str::from_utf8(&encode(&Out::Chat { text: "hola" })).unwrap(), r#"{"t":"chat","text":"hola"}"#);
        assert_eq!(
            decode(br#"{"t":"chat","id":3,"name":"Bo","text":"hi"}"#),
            Some(In::Chat { id: 3, name: "Bo".into(), text: "hi".into() })
        );
    }

    #[test]
    fn world_shapes() {
        assert_eq!(
            decode(br#"{"t":"world","clock":43200,"rate":30,"weather":"RAIN"}"#),
            Some(In::World { clock: Some(43200.0), rate: 30.0, weather: Some("RAIN".into()) })
        );
        assert_eq!(decode(br#"{"t":"world","rate":0}"#), Some(In::World { clock: None, rate: 0.0, weather: None }));
    }

    #[test]
    fn system_lines() {
        assert_eq!(decode(br#"{"t":"sys","text":"Ana wants to kick Bo (1/2)"}"#), Some(In::Sys { text: "Ana wants to kick Bo (1/2)".into() }));
    }

    #[test]
    fn ui_shapes() {
        match decode(br#"{"t":"ui","op":"set","id":"a","el":{"k":"toast","text":"x"}}"#) {
            Some(In::Ui { op, id, el }) => {
                assert_eq!((op.as_str(), id.as_deref()), ("set", Some("a")));
                assert_eq!(el.unwrap()["k"], "toast");
            }
            other => panic!("{other:?}"),
        }
        assert_eq!(decode(br#"{"t":"ui","op":"clear"}"#), Some(In::Ui { op: "clear".into(), id: None, el: None }));
        assert_eq!(std::str::from_utf8(&encode(&Out::Uie { id: "m", item: Some(2), closed: None })).unwrap(), r#"{"t":"uie","id":"m","item":2}"#);
        assert_eq!(std::str::from_utf8(&encode(&Out::Uie { id: "m", item: None, closed: Some(true) })).unwrap(), r#"{"t":"uie","id":"m","closed":true}"#);
    }

    #[test]
    fn combat_fields_roundtrip() {
        let st = PlayerState {
            p: [0.0; 3],
            h: 0.0,
            m: "a".into(),
            hp: Some(750.0),
            ar: Some(0.0),
            w: Some("ff".into()),
            dead: true,
            aim: Some([1.0, 2.0, 3.0]),
            fire: true,
            ..Default::default()
        };
        let b = encode(&Out::St { s: 1, st: &st });
        assert_eq!(
            std::str::from_utf8(&b).unwrap(),
            r#"{"t":"st","s":1,"st":{"p":[0.0,0.0,0.0],"h":0.0,"m":"a","hp":750.0,"ar":0.0,"w":"ff","dead":true,"aim":[1.0,2.0,3.0],"fire":true}}"#
        );
        let back: PlayerState = serde_json::from_slice(br#"{"p":[0,0,0],"h":0,"m":"a","hp":750,"ar":0,"w":"ff","dead":true,"aim":[1,2,3],"fire":true}"#).unwrap();
        assert_eq!((back.hp, back.w.as_deref(), back.dead, back.fire, back.aim), (Some(750.0), Some("ff"), true, true, Some([1.0, 2.0, 3.0])));
        let plain: PlayerState = serde_json::from_slice(br#"{"p":[0,0,0],"h":0,"m":"a"}"#).unwrap();
        assert!(!plain.dead && !plain.fire && plain.hp.is_none() && plain.aim.is_none());
    }

    #[test]
    fn combat_messages() {
        assert_eq!(std::str::from_utf8(&encode(&Out::Hit { id: 2, w: "ab", dmg: 25.0, head: true, ts: None })).unwrap(), r#"{"t":"hit","id":2,"w":"ab","dmg":25.0,"head":true}"#);
        assert_eq!(std::str::from_utf8(&encode(&Out::Hit { id: 2, w: "ab", dmg: 5.5, head: false, ts: None })).unwrap(), r#"{"t":"hit","id":2,"w":"ab","dmg":5.5}"#);
        assert_eq!(std::str::from_utf8(&encode(&Out::Dead { by: None, w: None })).unwrap(), r#"{"t":"dead"}"#);
        assert_eq!(std::str::from_utf8(&encode(&Out::Dead { by: Some(3), w: Some("ff") })).unwrap(), r#"{"t":"dead","by":3,"w":"ff"}"#);
        assert_eq!(decode(br#"{"t":"dmg","by":3,"w":"ff","dmg":40}"#), Some(In::Dmg { by: 3, w: "ff".into(), dmg: 40.0, head: false }));
        assert_eq!(decode(br#"{"t":"kill","id":3,"by":1}"#), Some(In::Kill { id: 3, by: Some(1), w: None }));
        match decode(br#"{"t":"act","a":"weapon","w":"ff","ammo":30}"#) {
            Some(In::Act { rest }) => assert_eq!(rest.get("a").and_then(|v| v.as_str()), Some("weapon")),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn look_messages() {
        let look = Look { m: "ab".into(), c: vec![1, 2], p: vec![] };
        assert_eq!(std::str::from_utf8(&encode(&Out::Look { look: &look })).unwrap(), r#"{"t":"look","look":{"m":"ab","c":[1,2],"p":[]}}"#);
        assert_eq!(std::str::from_utf8(&encode(&Out::Lookreq { id: 4 })).unwrap(), r#"{"t":"lookreq","id":4}"#);
        assert_eq!(decode(br#"{"t":"look","id":4,"lv":2,"look":{"m":"ab","c":[1,2],"p":[0,1]}}"#), Some(In::Look { id: 4, lv: 2, look: Look { m: "ab".into(), c: vec![1, 2], p: vec![0, 1] } }));
        let st: PlayerState = serde_json::from_slice(br#"{"p":[0,0,0],"h":0,"m":"a","lv":3}"#).unwrap();
        assert_eq!(st.lv, Some(3));
        assert!(!String::from_utf8(encode(&Out::St { s: 1, st: &PlayerState::default() })).unwrap().contains("lv"));
    }

    #[test]
    fn roster_parse() {
        let m = decode(br#"{"t":"roster","g":3,"ms":2000,"n":900,"o":40,"extra":1,"pl":[[5,"Ana",1.5,-2,30.1],[6,"Bo",0,0,0,"more"]]}"#);
        assert_eq!(
            m,
            Some(In::Roster { g: 3, ms: 2000, n: 900, o: 40, pl: vec![(5, "Ana".into(), 1.5, -2.0, 30.1), (6, "Bo".into(), 0.0, 0.0, 0.0)] })
        );
    }

    #[test]
    fn roster_ignores_malformed_entries() {
        let m = decode(br#"{"t":"roster","g":1,"ms":2000,"n":3,"o":0,"pl":[[1,"A",1,2],["x","B",1,2,3],[2,7,1,2,3],[-4,"C",1,2,3],"junk",[3,"D",1,2,3]]}"#);
        assert_eq!(m, Some(In::Roster { g: 1, ms: 2000, n: 3, o: 0, pl: vec![(3, "D".into(), 1.0, 2.0, 3.0)] }));
        assert_eq!(decode(br#"{"t":"roster"}"#), Some(In::Roster { g: 0, ms: 0, n: 0, o: 0, pl: vec![] }));
    }

    #[test]
    fn time_fields_are_additive() {
        assert_eq!(decode(br#"{"t":"pong","c":5,"ts":1234}"#), Some(In::Pong { c: 5, ts: Some(1234.0) }));
        assert_eq!(decode(br#"{"t":"pong","c":5}"#), Some(In::Pong { c: 5, ts: None }));
        assert!(matches!(decode(br#"{"t":"snap","ts":99,"pl":[]}"#), Some(In::Snap { ts: Some(t), .. }) if t == 99.0));
        assert_eq!(std::str::from_utf8(&encode(&Out::Ping { c: 7, rtt: Some(42) })).unwrap(), r#"{"t":"ping","c":7,"rtt":42}"#);
        assert_eq!(std::str::from_utf8(&encode(&Out::Ping { c: 7, rtt: None })).unwrap(), r#"{"t":"ping","c":7}"#);
        assert_eq!(
            std::str::from_utf8(&encode(&Out::Hit { id: 2, w: "ab", dmg: 5.0, head: false, ts: Some(1500.5) })).unwrap(),
            r#"{"t":"hit","id":2,"w":"ab","dmg":5.0,"ts":1500.5}"#
        );
    }

    #[test]
    fn entity_messages() {
        match decode(br#"{"t":"entcreate","id":7,"ty":"veh","m":"abc","p":[1,2,3],"r":[0,0,90],"fx":true,"dr":4}"#) {
            Some(In::EntCreate { id, ty, m, p, r, fx, dr }) => assert_eq!((id, ty.as_str(), m.as_str(), p, r, fx, dr), (7, "veh", "abc", [1.0, 2.0, 3.0], [0.0, 0.0, 90.0], true, Some(4))),
            other => panic!("{other:?}"),
        }
        assert_eq!(decode(br#"{"t":"entdel","id":7}"#), Some(In::EntDel { id: 7 }));
        assert_eq!(decode(br#"{"t":"ctrl","id":7,"own":true,"g":2}"#), Some(In::Ctrl { id: 7, own: true, g: 2 }));
        assert_eq!(decode(br#"{"t":"ctrl","id":7,"own":false}"#), Some(In::Ctrl { id: 7, own: false, g: 0 }));
        match decode(br#"{"t":"ent","ts":10,"es":[{"id":7,"p":[1,2,3],"r":[0,0,5],"v":[1,0,0],"tp":true,"g":3},{"id":8,"p":[0,0,0],"r":[0,0,0]}]}"#) {
            Some(In::Ent { ts, es }) => {
                assert_eq!(ts, Some(10.0));
                assert_eq!((es[0].id, es[0].tp, es[0].g, es[0].st.v), (7, true, Some(3), Some([1.0, 0.0, 0.0])));
                assert_eq!((es[1].tp, es[1].g, es[1].dr, es[1].st.w), (false, None, None, None));
            }
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn entity_state_and_drive_shapes() {
        let st = EntState { p: [1.0, 2.0, 3.0], r: [0.0, 0.0, 90.0], v: Some([1.0, 0.0, 0.0]), w: None };
        assert_eq!(
            std::str::from_utf8(&encode(&Out::EntSt { id: 7, g: Some(2), st: &st })).unwrap(),
            r#"{"t":"entst","id":7,"g":2,"st":{"p":[1.0,2.0,3.0],"r":[0.0,0.0,90.0],"v":[1.0,0.0,0.0]}}"#
        );
        assert_eq!(std::str::from_utf8(&encode(&Out::EntDrv { id: 7, on: true })).unwrap(), r#"{"t":"entdrv","id":7,"on":true}"#);
    }

    #[test]
    fn models() {
        assert_eq!(parse_model(&model_hex(0x84fa_c91e_d5fe_7b56)), 0x84fa_c91e_d5fe_7b56);
        assert_eq!(parse_model("zz"), 0);
    }
}
