use crate::nat::Call;
use crate::vh::Ent;
use std::sync::atomic::{AtomicU32, Ordering};

mod id {
    pub const GET_VEHICLE_COLOURS: u64 = 0x9CD285459F2C40F9;
    pub const IS_VEHICLE_TYRE_BURST: u64 = 0x0522993D57192214;
    pub const IS_VEHICLE_WINDOW_INTACT: u64 = 0xC1FA4ED3F186EF59;
    pub const IS_VEHICLE_DOOR_FULLY_OPEN: u64 = 0xC3856EF8851E6EEB;
    pub const IS_VEHICLE_DOOR_BROKEN: u64 = 0xFD52CBFD168644A9;
    pub const GET_VEHICLE_BODY_HEALTH: u64 = 0x81CC3E91BDEEC47A;
    pub const GET_VEHICLE_ENGINE_HEALTH: u64 = 0xBC4DDF7E6F240053;
    pub const IS_VEHICLE_SIREN_ON: u64 = 0x2BD8340A7E0612F6;
    pub const GET_NUMBER_OF_VEHICLE_DOORS: u64 = 0x187C68171888220C;
    pub const GET_ENTITY_SPEED_VECTOR: u64 = 0x95BE623A0D24F67E;
    pub const SET_VEHICLE_DOOR_OPEN: u64 = 0x5B98DBEDAAF31C6D;
    pub const SET_VEHICLE_DOOR_SHUT: u64 = 0xE02F15F695C3DB46;
    pub const SET_VEHICLE_DOOR_BROKEN: u64 = 0x5E39287F699930DF;
    pub const SET_VEHICLE_TYRE_BURST: u64 = 0x7EBEF0D1E7E88C8D;
    pub const SET_VEHICLE_TYRE_FIXED: u64 = 0xE96DF8FD94B93678;
    pub const REMOVE_VEHICLE_WINDOW: u64 = 0xEA0D220E8BA0EA5D;
    pub const SET_VEHICLE_BODY_HEALTH: u64 = 0x0D73985FAA33551B;
    pub const SET_VEHICLE_ENGINE_HEALTH: u64 = 0x74B9AB107423A466;
    pub const SET_VEHICLE_ENGINE_ON: u64 = 0x3465D18749B305EB;
    pub const SET_VEHICLE_LIGHTS: u64 = 0x6AD351829D60F5F1;
    pub const SET_VEHICLE_FULLBEAM: u64 = 0x9408EC238C9C66B2;
    pub const SET_VEHICLE_INDICATOR_LIGHTS: u64 = 0x1561A233A564614A;
    pub const SET_VEHICLE_HANDBRAKE: u64 = 0x3B1668EF6E41AE51;
    pub const SET_VEHICLE_STEER_BIAS: u64 = 0x1611B03C7B2551EE;
    pub const SET_VEHICLE_FORWARD_SPEED: u64 = 0x60ED09180606D50B;
    pub const SET_VEHICLE_ACT_AS_IF_HAS_SIREN_ON: u64 = 0x313396396BBC68B5;
    pub const SET_SIREN_WITH_NO_DRIVER: u64 = 0x4691430DE010F97C;
    pub const SET_VEHICLE_FIXED: u64 = 0x562E51A9867EED7D;
    pub const SET_DISABLE_VEHICLE_ENGINE_FIRES: u64 = 0xD4F946A12EB911A0;
    pub const SET_VEHICLE_COLOURS: u64 = 0;
    pub const SET_VEHICLE_CUSTOM_COLOURS: u64 = 0;
    pub const SET_VEHICLE_NUMBER_PLATE_TEXT: u64 = 0;
    pub const SET_VEHICLE_LIVERY: u64 = 0;
    pub const SET_VEHICLE_EXTRAS: u64 = 0;
}

const LIGHTS_NORMAL: i32 = 0;
const LIGHTS_FORCED_ON: i32 = 2;
const INDICATOR_RIGHT: i32 = 0;
const INDICATOR_LEFT: i32 = 1;
const TYRE_DAMAGE: f32 = 1000.0;
const MAX_DOORS: i32 = 8;

static MISSING_LOGGED: AtomicU32 = AtomicU32::new(0);

pub fn missing(kind: u32, what: &str) {
    if MISSING_LOGGED.fetch_or(1 << kind, Ordering::Relaxed) & (1 << kind) == 0 {
        crate::nat::log_line(&format!("VIMP vehicle sync: no native known for {what}, skipped"));
    }
}

pub fn colours(v: Ent) -> (i32, i32) {
    let (mut p, mut s) = (0u64, 0u64);
    Call::new(id::GET_VEHICLE_COLOURS).e(v).p(&mut p as *mut u64).p(&mut s as *mut u64).run();
    (p as u32 as i32, s as u32 as i32)
}

pub fn door_count(v: Ent) -> i32 {
    Call::new(id::GET_NUMBER_OF_VEHICLE_DOORS).e(v).run().i32().clamp(0, MAX_DOORS)
}

pub fn door_open(v: Ent, door: i32) -> bool {
    Call::new(id::IS_VEHICLE_DOOR_FULLY_OPEN).e(v).i(door).run().bool()
}

pub fn door_broken(v: Ent, door: i32) -> bool {
    Call::new(id::IS_VEHICLE_DOOR_BROKEN).e(v).i(door).run().bool()
}

pub fn tyre_burst(v: Ent, wheel: i32) -> bool {
    Call::new(id::IS_VEHICLE_TYRE_BURST).e(v).i(wheel).b(false).run().bool()
}

pub fn window_intact(v: Ent, window: i32) -> bool {
    Call::new(id::IS_VEHICLE_WINDOW_INTACT).e(v).i(window).run().bool()
}

pub fn body_health(v: Ent) -> f32 {
    Call::new(id::GET_VEHICLE_BODY_HEALTH).e(v).run().f32()
}

pub fn engine_health(v: Ent) -> f32 {
    Call::new(id::GET_VEHICLE_ENGINE_HEALTH).e(v).run().f32()
}

pub fn siren_on(v: Ent) -> bool {
    Call::new(id::IS_VEHICLE_SIREN_ON).e(v).run().bool()
}

pub fn forward_speed(v: Ent) -> f32 {
    Call::new(id::GET_ENTITY_SPEED_VECTOR).e(v).b(true).run().v3().y
}

pub fn prepare_ghost(v: Ent) {
    Call::new(id::SET_DISABLE_VEHICLE_ENGINE_FIRES).e(v).b(true).run();
    Call::new(id::SET_VEHICLE_ENGINE_ON).e(v).b(true).b(true).b(true).run();
}

pub fn fix(v: Ent) {
    Call::new(id::SET_VEHICLE_FIXED).e(v).run();
}

pub fn door(v: Ent, door: i32, open: bool) {
    if open {
        Call::new(id::SET_VEHICLE_DOOR_OPEN).e(v).i(door).b(false).b(true).run();
    } else {
        Call::new(id::SET_VEHICLE_DOOR_SHUT).e(v).i(door).b(true).run();
    }
}

pub fn break_door(v: Ent, door: i32) {
    Call::new(id::SET_VEHICLE_DOOR_BROKEN).e(v).i(door).b(false).run();
}

pub fn tyre(v: Ent, wheel: i32, burst: bool) {
    if burst {
        Call::new(id::SET_VEHICLE_TYRE_BURST).e(v).i(wheel).b(true).f(TYRE_DAMAGE).run();
    } else {
        Call::new(id::SET_VEHICLE_TYRE_FIXED).e(v).i(wheel).run();
    }
}

pub fn break_window(v: Ent, window: i32) {
    Call::new(id::REMOVE_VEHICLE_WINDOW).e(v).i(window).run();
}

pub fn set_body_health(v: Ent, permille: f32) {
    Call::new(id::SET_VEHICLE_BODY_HEALTH).e(v).f(permille).run();
}

pub fn set_engine_health(v: Ent, permille: f32) {
    Call::new(id::SET_VEHICLE_ENGINE_HEALTH).e(v).f(permille).run();
}

pub fn engine_on(v: Ent, on: bool) {
    Call::new(id::SET_VEHICLE_ENGINE_ON).e(v).b(on).b(true).b(true).run();
}

pub fn headlights(v: Ent, on: bool) {
    Call::new(id::SET_VEHICLE_LIGHTS).e(v).i(if on { LIGHTS_FORCED_ON } else { LIGHTS_NORMAL }).run();
}

pub fn high_beam(v: Ent, on: bool) {
    Call::new(id::SET_VEHICLE_FULLBEAM).e(v).b(on).run();
}

pub fn indicator(v: Ent, left: bool, on: bool) {
    Call::new(id::SET_VEHICLE_INDICATOR_LIGHTS).e(v).i(if left { INDICATOR_LEFT } else { INDICATOR_RIGHT }).b(on).run();
}

pub fn siren(v: Ent, on: bool) {
    Call::new(id::SET_VEHICLE_ACT_AS_IF_HAS_SIREN_ON).e(v).b(on).run();
    Call::new(id::SET_SIREN_WITH_NO_DRIVER).e(v).b(on).run();
}

pub fn handbrake(v: Ent, on: bool) {
    Call::new(id::SET_VEHICLE_HANDBRAKE).e(v).b(on).run();
}

pub fn steer(v: Ent, bias: f32) {
    Call::new(id::SET_VEHICLE_STEER_BIAS).e(v).f(bias).run();
}

pub fn spin(v: Ent, speed: f32) {
    Call::new(id::SET_VEHICLE_FORWARD_SPEED).e(v).f(speed).b(false).run();
}


pub fn set_colours(v: Ent, c: [u32; 2]) {
    if id::SET_VEHICLE_COLOURS == 0 {
        return missing(0, "vehicle colour");
    }
    Call::new(id::SET_VEHICLE_COLOURS).e(v).i(c[0] as i32).i(c[1] as i32).run();
}

pub fn set_custom_colours(v: Ent, rgb: [(u8, u8, u8); 2]) {
    if id::SET_VEHICLE_CUSTOM_COLOURS == 0 {
        return missing(1, "custom vehicle colour");
    }
    let [a, b] = rgb;
    Call::new(id::SET_VEHICLE_CUSTOM_COLOURS).e(v).i(a.0.into()).i(a.1.into()).i(a.2.into()).i(b.0.into()).i(b.1.into()).i(b.2.into()).run();
}

pub fn set_plate(_v: Ent, _text: &str) {
    if id::SET_VEHICLE_NUMBER_PLATE_TEXT == 0 {
        missing(2, "number plate text");
    }
}

pub fn set_livery(v: Ent, livery: u32) {
    if id::SET_VEHICLE_LIVERY == 0 {
        return missing(3, "vehicle livery");
    }
    Call::new(id::SET_VEHICLE_LIVERY).e(v).i(livery as i32).run();
}

pub fn set_extras(_v: Ent, _mask: u32) {
    if id::SET_VEHICLE_EXTRAS == 0 {
        missing(4, "vehicle extras");
    }
}
