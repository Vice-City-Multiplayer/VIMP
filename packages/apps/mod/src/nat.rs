use crate::vh::{self, Ent, V4};
use std::ffi::CString;

#[derive(Clone, Copy, Default, Debug, PartialEq)]
pub struct V3 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

impl V3 {
    pub fn new(x: f32, y: f32, z: f32) -> Self {
        V3 { x, y, z }
    }
    pub fn from_arr(a: [f32; 3]) -> Self {
        V3::new(a[0], a[1], a[2])
    }
    pub fn arr(self) -> [f32; 3] {
        [self.x, self.y, self.z]
    }
    pub fn dist(self, o: V3) -> f32 {
        ((self.x - o.x).powi(2) + (self.y - o.y).powi(2) + (self.z - o.z).powi(2)).sqrt()
    }
}

mod id {
    pub const PLAYER_PED_ID: u64 = 0x6471F11FF69D8A77;
    pub const GET_ENTITY_COORDS: u64 = 0x6C660BB25792A0F9;
    pub const GET_ENTITY_HEADING: u64 = 0x91D0AAF83DCF226A;
    pub const GET_ENTITY_ROTATION: u64 = 0x3CD34B701F635079;
    pub const GET_ENTITY_MODEL: u64 = 0x6DEF2C9A2589560C;
    pub const DOES_ENTITY_EXIST: u64 = 0xD1F0E9882BD42914;
    pub const IS_PED_ON_FOOT: u64 = 0x4C80A64DFE011982;
    pub const GET_VEHICLE_PED_IS_USING: u64 = 0xE5D157829F6B52FE;
    pub const SET_ENTITY_COORDS_NO_OFFSET: u64 = 0x53E25C7ADC65CCAE;
    pub const SET_ENTITY_HEADING: u64 = 0xBA3B9AE430D463F9;
    pub const SET_ENTITY_ROTATION: u64 = 0x0121BBE16337CEB2;
    pub const SET_ENTITY_VELOCITY: u64 = 0x91692E90E3664484;
    pub const SET_ENTITY_INVINCIBLE: u64 = 0x3BD903475A3C78C9;
    pub const SET_ENTITY_AS_MISSION_ENTITY: u64 = 0xF7D1A79123E63D77;
    pub const SET_BLOCKING_OF_NON_TEMPORARY_EVENTS: u64 = 0x9268240B607556B2;
    pub const SET_PED_CAN_RAGDOLL: u64 = 0xA95AB1D54ED7C88F;
    pub const SET_PED_INTO_VEHICLE: u64 = 0x61E3F9C208A4F29D;
    pub const DELETE_ENTITY: u64 = 0x42E65B68B32C7387;
    pub const GET_SCREEN_COORD_FROM_WORLD_COORD: u64 = 0x3374F13934AF2850;
    pub const BLIP_ADD_FOR_COORDS: u64 = 0x09692FFDAAB262AC;
    pub const SET_BLIP_COORDS: u64 = 0x1DC2B631B0098B0A;
    pub const DOES_BLIP_EXIST: u64 = 0xBF7F4C4E327D05E8;
    pub const REMOVE_BLIP: u64 = 0xB8555AB50D3C3625;
    pub const IS_ENTITY_DEAD: u64 = 0x18AFB44582A4E077;
    pub const FREEZE_ENTITY_POSITION: u64 = 0x294E68AB82610485;
    pub const NEW_LOAD_SCENE_START_SPHERE: u64 = 0x40D0E830AEC0755A;
    pub const IS_LOAD_SCENE_LOADED: u64 = 0xA3F8F868F6F608E4;
    pub const NEW_LOAD_SCENE_STOP: u64 = 0x63C1863CA574FEE6;
    pub const SET_CLOCK_TIME: u64 = 0x04D21127C5AD3A60;
    pub const PAUSE_CLOCK: u64 = 0x6D40C881B2E5A6F3;
    pub const SET_WEATHER_TYPE: u64 = 0x01F6A4A5A6E8B0E5;
    pub const GET_PREV_WEATHER_TYPE_HASH_NAME: u64 = 0x4358CD16B414BD51;
    pub const GET_NEXT_WEATHER_TYPE_HASH_NAME: u64 = 0x09D5557CAEFDE2C9;
    pub const CLEAR_WEATHER_TYPE_PERSIST: u64 = 0xECE1B51627A201A3;
    pub const CLEAR_OVERRIDE_WEATHER: u64 = 0x9001C33C7F5C670E;
}

struct Call;

impl Call {
    fn new(hash: u64) -> Self {
        unsafe { vh::nativeInit(hash) };
        Call
    }
    fn u(self, v: u64) -> Self {
        unsafe { vh::nativePush64(v) };
        self
    }
    fn e(self, e: Ent) -> Self {
        self.u(e.a).u(e.b)
    }
    fn f(self, v: f32) -> Self {
        self.u(v.to_bits() as u64)
    }
    fn i(self, v: i32) -> Self {
        self.u(v as u32 as u64)
    }
    fn b(self, v: bool) -> Self {
        self.u(v as u64)
    }
    fn v(self, v: V3) -> Self {
        self.u(v.x.to_bits() as u64 | (v.y.to_bits() as u64) << 32)
            .u(v.z.to_bits() as u64)
    }
    fn p<T>(self, ptr: *mut T) -> Self {
        self.u(ptr as u64)
    }
    fn run(self) -> Ret {
        Ret(unsafe { vh::nativeCall() })
    }
}

struct Ret(*mut u64);

impl Ret {
    fn ent(&self) -> Ent {
        if self.0.is_null() {
            return Ent::NULL;
        }
        unsafe { Ent { a: *self.0, b: *self.0.add(1) } }
    }
    fn v3(&self) -> V3 {
        if self.0.is_null() {
            return V3::default();
        }
        let f = self.0 as *const f32;
        unsafe { V3::new(*f, *f.add(1), *f.add(2)) }
    }
    fn f32(&self) -> f32 {
        if self.0.is_null() {
            return 0.0;
        }
        unsafe { *(self.0 as *const f32) }
    }
    fn u64(&self) -> u64 {
        if self.0.is_null() {
            return 0;
        }
        unsafe { *self.0 }
    }
    fn bool(&self) -> bool {
        self.u64() & 0xff != 0
    }
}

pub fn player_ped() -> Ent {
    Call::new(id::PLAYER_PED_ID).run().ent()
}
pub fn exists(e: Ent) -> bool {
    !e.is_null() && Call::new(id::DOES_ENTITY_EXIST).e(e).run().bool()
}
pub fn coords(e: Ent) -> V3 {
    Call::new(id::GET_ENTITY_COORDS).e(e).b(false).run().v3()
}
pub fn heading(e: Ent) -> f32 {
    Call::new(id::GET_ENTITY_HEADING).e(e).run().f32()
}
pub fn rotation(e: Ent) -> V3 {
    Call::new(id::GET_ENTITY_ROTATION).e(e).i(2).run().v3()
}
pub fn model(e: Ent) -> u64 {
    Call::new(id::GET_ENTITY_MODEL).e(e).run().u64()
}
pub fn on_foot(ped: Ent) -> bool {
    Call::new(id::IS_PED_ON_FOOT).e(ped).run().bool()
}
pub fn vehicle_using(ped: Ent) -> Ent {
    Call::new(id::GET_VEHICLE_PED_IS_USING).e(ped).b(false).run().ent()
}
pub fn set_coords(e: Ent, p: V3) {
    Call::new(id::SET_ENTITY_COORDS_NO_OFFSET).e(e).v(p).b(true).b(true).b(false).f(-1.0).run();
}
pub fn set_heading(e: Ent, h: f32) {
    Call::new(id::SET_ENTITY_HEADING).e(e).f(h).run();
}
pub fn set_rotation(e: Ent, r: V3) {
    Call::new(id::SET_ENTITY_ROTATION).e(e).v(r).i(2).b(true).run();
}
pub fn set_velocity(e: Ent, v: V3) {
    Call::new(id::SET_ENTITY_VELOCITY).e(e).v(v).run();
}
pub fn make_ghost(e: Ent, is_ped: bool) {
    Call::new(id::SET_ENTITY_AS_MISSION_ENTITY).e(e).b(true).b(true).run();
    Call::new(id::SET_ENTITY_INVINCIBLE).e(e).b(true).run();
    if is_ped {
        Call::new(id::SET_BLOCKING_OF_NON_TEMPORARY_EVENTS).e(e).b(true).run();
        Call::new(id::SET_PED_CAN_RAGDOLL).e(e).b(false).run();
    }
}
pub fn put_in_vehicle(ped: Ent, veh: Ent) {
    Call::new(id::SET_PED_INTO_VEHICLE).e(ped).e(veh).i(-1).run();
}
pub fn delete(e: &mut Ent) {
    if e.is_null() {
        return;
    }
    let mut copy = *e;
    if exists(copy) {
        Call::new(id::DELETE_ENTITY).p(&mut copy as *mut Ent).run();
    }
    *e = Ent::NULL;
}
pub fn to_screen(p: V3) -> Option<(f32, f32)> {
    let mut x = 0f32;
    let mut y = 0f32;
    let ok = Call::new(id::GET_SCREEN_COORD_FROM_WORLD_COORD)
        .v(p)
        .p(&mut x as *mut f32)
        .p(&mut y as *mut f32)
        .run()
        .bool();
    (ok && (0.0..=1.0).contains(&x) && (0.0..=1.0).contains(&y)).then_some((x, y))
}

fn spawn_with(f: unsafe extern "C" fn(u64, *const V4, f32, *mut Ent) -> i32, model: u64, p: V3, h: f32) -> Option<Ent> {
    let pos = V4 { x: p.x, y: p.y, z: p.z, w: 0.0 };
    let mut out = Ent::NULL;
    let ok = unsafe { f(model, &pos, h, &mut out) };
    (ok != 0 && !out.is_null()).then_some(out)
}
pub fn spawn_ped(model: u64, p: V3, h: f32) -> Option<Ent> {
    spawn_with(vh::spawnPed, model, p, h)
}
pub fn spawn_vehicle(model: u64, p: V3, h: f32) -> Option<Ent> {
    spawn_with(vh::spawnVehicle, model, p, h)
}

fn cstr(s: &str) -> CString {
    CString::new(s.replace('\0', "")).unwrap_or_default()
}
pub fn notify(text: &str) {
    let c = cstr(text);
    unsafe { vh::showNotification(c.as_ptr()) }
}
pub fn log_line(text: &str) {
    let c = cstr(text);
    unsafe { vh::logLine(c.as_ptr()) }
}
pub fn draw_text(text: &str, x: f32, y: f32, scale: f32, rgba: u32) {
    draw_text_at(text, x, y, scale, rgba, true);
}
pub fn draw_text_at(text: &str, x: f32, y: f32, scale: f32, rgba: u32, centered: bool) {
    let c = cstr(text);
    unsafe { vh::drawText(c.as_ptr(), x, y, scale, rgba, i32::from(centered)) }
}

pub fn is_dead(e: Ent) -> bool {
    Call::new(id::IS_ENTITY_DEAD).e(e).run().bool()
}
pub fn freeze(e: Ent, frozen: bool) {
    Call::new(id::FREEZE_ENTITY_POSITION).e(e).b(frozen).run();
}
pub fn load_scene_start(p: V3, radius: f32) {
    Call::new(id::NEW_LOAD_SCENE_START_SPHERE).v(p).f(radius).i(0).run();
}
pub fn load_scene_loaded() -> bool {
    Call::new(id::IS_LOAD_SCENE_LOADED).run().bool()
}
pub fn load_scene_stop() {
    Call::new(id::NEW_LOAD_SCENE_STOP).run();
}

pub fn set_clock_time(hours: i32, minutes: i32, seconds: i32) {
    Call::new(id::SET_CLOCK_TIME).i(hours).i(minutes).i(seconds).b(false).run();
}
pub fn pause_clock(paused: bool) {
    Call::new(id::PAUSE_CLOCK).b(paused).b(false).run();
}
pub fn set_weather(hash: u32) {
    Call::new(id::SET_WEATHER_TYPE).u(u64::from(hash)).b(true).b(true).b(false).f(0.0).b(false).b(false).run();
}
pub fn weather_now() -> (u32, u32) {
    let prev = Call::new(id::GET_PREV_WEATHER_TYPE_HASH_NAME).run().u64() as u32;
    let next = Call::new(id::GET_NEXT_WEATHER_TYPE_HASH_NAME).run().u64() as u32;
    (prev, next)
}
pub fn release_weather() {
    Call::new(id::CLEAR_WEATHER_TYPE_PERSIST).run();
    Call::new(id::CLEAR_OVERRIDE_WEATHER).run();
}

pub fn draw_rect(x: f32, y: f32, w: f32, h: f32, rgba: u32) {
    unsafe { vh::drawRect(x, y, w, h, rgba) }
}

pub fn joaat(text: &str) -> u32 {
    let mut hash: u32 = 0;
    for byte in text.to_ascii_lowercase().bytes() {
        hash = hash.wrapping_add(u32::from(byte));
        hash = hash.wrapping_add(hash << 10);
        hash ^= hash >> 6;
    }
    hash = hash.wrapping_add(hash << 3);
    hash ^= hash >> 11;
    hash.wrapping_add(hash << 15)
}
pub fn blip_for_coords(style: u32, p: V3) -> u64 {
    Call::new(id::BLIP_ADD_FOR_COORDS).u(u64::from(style)).v(p).run().u64() & 0xffff_ffff
}
pub fn blip_exists(blip: u64) -> bool {
    blip != 0 && Call::new(id::DOES_BLIP_EXIST).u(blip).run().bool()
}
pub fn move_blip(blip: u64, p: V3) {
    Call::new(id::SET_BLIP_COORDS).u(blip).v(p).run();
}
pub fn remove_blip(blip: &mut u64) {
    if *blip == 0 {
        return;
    }
    let mut copy = *blip;
    Call::new(id::REMOVE_BLIP).p(&mut copy as *mut u64).run();
    *blip = 0;
}
pub fn can_spawn() -> bool {
    unsafe { vh::getGameVersion() == vh::SPAWN_BUILD }
}

#[cfg(test)]
mod tests {
    use super::joaat;

    #[test]
    fn hashes_like_rage() {
        assert_eq!(joaat("adder"), 0xB779_A091);
        assert_eq!(joaat("ADDER"), joaat("adder"));
    }
}
