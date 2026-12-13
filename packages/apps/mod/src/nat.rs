use crate::motion::Flags;
use crate::host::{self, Ent, V4};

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
    pub const SET_MISSION_FLAG: u64 = 0xA57D0A7C46C570F5;
    pub const SCRIPT_THREAD_ITERATOR_RESET: u64 = 0x232797B2C6C7D147;
    pub const SCRIPT_THREAD_ITERATOR_GET_NEXT_THREAD_ID: u64 = 0x817C8283C31C04E9;
    pub const PAUSE_CLOCK: u64 = 0x6D40C881B2E5A6F3;
    pub const SET_WEATHER_TYPE: u64 = 0x01F6A4A5A6E8B0E5;
    pub const GET_PREV_WEATHER_TYPE_HASH_NAME: u64 = 0x4358CD16B414BD51;
    pub const GET_NEXT_WEATHER_TYPE_HASH_NAME: u64 = 0x09D5557CAEFDE2C9;
    pub const CLEAR_WEATHER_TYPE_PERSIST: u64 = 0xECE1B51627A201A3;
    pub const CLEAR_OVERRIDE_WEATHER: u64 = 0x9001C33C7F5C670E;
    pub const GET_ENTITY_SPEED: u64 = 0x5ACC207E04945AEF;
    pub const IS_PED_WALKING: u64 = 0xD464F8E521B3E7B4;
    pub const IS_PED_RUNNING: u64 = 0xE890D75D3AD79003;
    pub const IS_PED_SPRINTING: u64 = 0xD3F03E97A81BA832;
    pub const IS_PED_JUMPING: u64 = 0xFF5F4068312543A6;
    pub const IS_PED_FALLING: u64 = 0x0E3B205C046D5EFD;
    pub const IS_PED_IN_PARACHUTE_FREE_FALL: u64 = 0xF0E3EDFF82317425;
    pub const IS_PED_SWIMMING: u64 = 0xED6A4B3D621CD89C;
    pub const IS_PED_SWIMMING_UNDER_WATER: u64 = 0xAC66D0CB3FDB7965;
    pub const IS_PED_CLIMBING: u64 = 0xB74019DCAC1734B0;
    pub const IS_PED_VAULTING: u64 = 0x0A8CF4A1EE838F2E;
    pub const TASK_GO_TO_COORD_ANY_MEANS: u64 = 0x8705C177A43BB734;
    pub const SET_PED_DESIRED_MOVE_BLEND_RATIO: u64 = 0x8E96ED3AE167D537;
    pub const TASK_JUMP: u64 = 0xFB1F984EF51BF79E;
    pub const TASK_CLIMB: u64 = 0xBCAEED0E7626033D;
    pub const CLEAR_PED_TASKS: u64 = 0xE9500D321E10C3ED;
    pub const CLEAR_PED_TASKS_IMMEDIATELY: u64 = 0x834CDF67555CB075;
    pub const SET_PED_KEEP_TASK: u64 = 0xF043FD1068E2C789;
    pub const GET_PED_IN_VEHICLE_SEAT: u64 = 0x8F49AC9944BF22DD;
    pub const IS_VEHICLE_SEAT_FREE: u64 = 0x355B131B1FAD3E4E;
    pub const GET_VEHICLE_MAX_NUMBER_OF_PASSENGERS: u64 = 0xEA19D1F9563AA0E3;
    pub const SET_VEHICLE_DOORS_LOCKED: u64 = 0xF8A2AA2669087595;
    pub const SET_PED_CONFIG_FLAG: u64 = 0x40BE3B9CE6EC01B3;
    pub const SET_PED_CAN_BE_KNOCKED_OFF_VEHICLE: u64 = 0xE4B883B7859ACA96;
    pub const SET_ENTITY_VISIBLE: u64 = 0x37B27ED0E86B4B03;
    pub const SET_ENTITY_ALPHA: u64 = 0xE2618458F20896D4;
    pub const IS_ENTITY_VISIBLE: u64 = 0x805BFB3500369134;
    pub const IS_ENTITY_ON_SCREEN: u64 = 0x272487E09EC3EA2A;
}

const DOORS_UNLOCKED: i32 = 1;
const DONT_DRAG_ME_OUT_CAR: i32 = 26;
const NEVER_KNOCKED_OFF: i32 = 1;
const ANY_MEANS_MAX_SHOOT_RANGE: f32 = -1.0;

pub(crate) struct Call;

impl Call {
    pub(crate) fn new(hash: u64) -> Self {
        host::current().native_init(hash);
        Call
    }
    pub(crate) fn u(self, v: u64) -> Self {
        host::current().native_push(v);
        self
    }
    pub(crate) fn e(self, e: Ent) -> Self {
        self.u(e.a).u(e.b)
    }
    pub(crate) fn f(self, v: f32) -> Self {
        self.u(v.to_bits() as u64)
    }
    pub(crate) fn i(self, v: i32) -> Self {
        self.u(v as u32 as u64)
    }
    pub(crate) fn b(self, v: bool) -> Self {
        self.u(v as u64)
    }
    pub(crate) fn v(self, v: V3) -> Self {
        self.u(v.x.to_bits() as u64 | (v.y.to_bits() as u64) << 32)
            .u(v.z.to_bits() as u64)
    }
    pub(crate) fn p<T>(self, ptr: *mut T) -> Self {
        self.u(ptr as u64)
    }
    pub(crate) fn run(self) -> Ret {
        Ret(host::current().native_call())
    }
}

pub(crate) struct Ret(*mut u64);

impl Ret {
    pub(crate) fn ent(&self) -> Ent {
        if self.0.is_null() {
            return Ent::NULL;
        }
        unsafe { Ent { a: *self.0, b: *self.0.add(1) } }
    }
    pub(crate) fn v3(&self) -> V3 {
        if self.0.is_null() {
            return V3::default();
        }
        let f = self.0 as *const f32;
        unsafe { V3::new(*f, *f.add(1), *f.add(2)) }
    }
    pub(crate) fn f32(&self) -> f32 {
        if self.0.is_null() {
            return 0.0;
        }
        unsafe { *(self.0 as *const f32) }
    }
    pub(crate) fn u64(&self) -> u64 {
        if self.0.is_null() {
            return 0;
        }
        unsafe { *self.0 }
    }
    pub(crate) fn i32(&self) -> i32 {
        self.u64() as u32 as i32
    }
    pub(crate) fn bool(&self) -> bool {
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
    Call::new(id::SET_ENTITY_VISIBLE).e(e).b(true).run();
    Call::new(id::SET_ENTITY_ALPHA).e(e).i(255).b(false).run();
    if is_ped {
        Call::new(id::SET_BLOCKING_OF_NON_TEMPORARY_EVENTS).e(e).b(true).run();
        Call::new(id::SET_PED_CAN_RAGDOLL).e(e).b(false).run();
        Call::new(id::SET_PED_CONFIG_FLAG).e(e).i(DONT_DRAG_ME_OUT_CAR).b(true).run();
        Call::new(id::SET_PED_CAN_BE_KNOCKED_OFF_VEHICLE).e(e).i(NEVER_KNOCKED_OFF).run();
    }
}
pub fn visible(e: Ent) -> bool {
    Call::new(id::IS_ENTITY_VISIBLE).e(e).run().bool()
}
pub fn on_screen(e: Ent) -> bool {
    Call::new(id::IS_ENTITY_ON_SCREEN).e(e).run().bool()
}
pub fn put_in_vehicle(ped: Ent, veh: Ent, seat: i32) {
    Call::new(id::SET_PED_INTO_VEHICLE).e(ped).e(veh).i(seat).run();
}
pub fn speed(e: Ent) -> f32 {
    Call::new(id::GET_ENTITY_SPEED).e(e).run().f32()
}
fn ped_is(hash: u64, ped: Ent) -> bool {
    Call::new(hash).e(ped).run().bool()
}
pub fn move_flags(ped: Ent) -> Flags {
    Flags {
        climbing: ped_is(id::IS_PED_CLIMBING, ped) || ped_is(id::IS_PED_VAULTING, ped),
        swimming: ped_is(id::IS_PED_SWIMMING, ped) || ped_is(id::IS_PED_SWIMMING_UNDER_WATER, ped),
        jumping: ped_is(id::IS_PED_JUMPING, ped),
        falling: ped_is(id::IS_PED_FALLING, ped) || ped_is(id::IS_PED_IN_PARACHUTE_FREE_FALL, ped),
        sprinting: ped_is(id::IS_PED_SPRINTING, ped),
        running: ped_is(id::IS_PED_RUNNING, ped),
        walking: ped_is(id::IS_PED_WALKING, ped),
    }
}
pub fn go_to(ped: Ent, target: V3, blend: f32) {
    Call::new(id::TASK_GO_TO_COORD_ANY_MEANS).e(ped).v(target).f(blend).e(Ent::NULL).b(false).u(0).f(ANY_MEANS_MAX_SHOOT_RANGE).run();
    Call::new(id::SET_PED_KEEP_TASK).e(ped).b(true).run();
}
pub fn set_move_blend(ped: Ent, blend: f32) {
    Call::new(id::SET_PED_DESIRED_MOVE_BLEND_RATIO).e(ped).f(blend).run();
}
pub fn jump(ped: Ent) {
    Call::new(id::TASK_JUMP).e(ped).b(false).run();
}
pub fn climb(ped: Ent) {
    Call::new(id::TASK_CLIMB).e(ped).b(false).run();
}
pub fn clear_tasks(ped: Ent) {
    Call::new(id::CLEAR_PED_TASKS).e(ped).b(false).b(false).run();
}
pub fn clear_tasks_now(ped: Ent) {
    Call::new(id::CLEAR_PED_TASKS_IMMEDIATELY).e(ped).b(false).b(false).run();
}
pub fn ped_in_seat(veh: Ent, seat: i32) -> Ent {
    Call::new(id::GET_PED_IN_VEHICLE_SEAT).e(veh).i(seat).run().ent()
}
pub fn seat_free(veh: Ent, seat: i32) -> bool {
    Call::new(id::IS_VEHICLE_SEAT_FREE).e(veh).i(seat).run().bool()
}
pub fn max_passengers(veh: Ent) -> i32 {
    Call::new(id::GET_VEHICLE_MAX_NUMBER_OF_PASSENGERS).e(veh).run().i32()
}
pub fn open_for_passengers(veh: Ent) {
    Call::new(id::SET_VEHICLE_DOORS_LOCKED).e(veh).i(DOORS_UNLOCKED).run();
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

fn spawn_with(ped: bool, model: u64, p: V3, h: f32) -> Option<Ent> {
    let host = host::current();
    if !host.can_spawn() {
        return None;
    }
    let pos = V4 { x: p.x, y: p.y, z: p.z, w: 0.0 };
    let out = if ped { host.spawn_ped(model, &pos, h) } else { host.spawn_vehicle(model, &pos, h) };
    out.filter(|e| !e.is_null())
}
pub fn spawn_ped(model: u64, p: V3, h: f32) -> Option<Ent> {
    spawn_with(true, model, p, h)
}
pub fn spawn_vehicle(model: u64, p: V3, h: f32) -> Option<Ent> {
    spawn_with(false, model, p, h)
}

pub fn notify(text: &str) {
    host::current().notify(text);
}
pub fn log_line(text: &str) {
    host::current().log_line(text);
}
#[allow(dead_code)]
pub fn draw_text(text: &str, x: f32, y: f32, scale: f32, rgba: u32) {
    draw_text_at(text, x, y, scale, rgba, true);
}
pub fn draw_text_at(text: &str, x: f32, y: f32, scale: f32, rgba: u32, centered: bool) {
    host::current().draw_text(text, x, y, scale, rgba, centered);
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
pub fn set_mission_flag(on: bool) {
    Call::new(id::SET_MISSION_FLAG).b(on).run();
}
pub fn script_threads() -> std::collections::BTreeSet<i32> {
    Call::new(id::SCRIPT_THREAD_ITERATOR_RESET).run();
    crate::story::read_threads(|| Call::new(id::SCRIPT_THREAD_ITERATOR_GET_NEXT_THREAD_ID).run().i32())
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
    host::current().draw_rect(x, y, w, h, rgba)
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
    host::current().can_spawn()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::host::fake::{with_host, Fake};

    #[test]
    fn hashes_like_rage() {
        assert_eq!(joaat("adder"), 0xB779_A091);
        assert_eq!(joaat("ADDER"), joaat("adder"));
    }

    #[test]
    fn clock_call_pushes_four_cells() {
        with_host(Fake::new(), |f| {
            set_clock_time(7, 30, 15);
            let c = f.calls.lock().unwrap();
            assert_eq!(c.inits, vec![id::SET_CLOCK_TIME]);
            assert_eq!(c.pushed, vec![7, 30, 15, 0]);
        });
    }

    #[test]
    fn vector_and_entity_marshal_as_cells() {
        with_host(Fake::new(), |f| {
            let e = Ent { a: 5, b: 6 };
            let _ = Call::new(id::FREEZE_ENTITY_POSITION).e(e).v(V3::new(1.0, 2.0, 3.0)).f(0.5).i(-1).run();
            let c = f.calls.lock().unwrap();
            let xy = 1.0f32.to_bits() as u64 | (2.0f32.to_bits() as u64) << 32;
            assert_eq!(c.pushed, vec![5, 6, xy, 3.0f32.to_bits() as u64, 0.5f32.to_bits() as u64, 0xffff_ffff]);
        });
    }

    #[test]
    fn returns_read_back_from_the_host_buffer() {
        let one = 1.5f32.to_bits() as u64 | (2.5f32.to_bits() as u64) << 32;
        with_host(Fake::new().with_ret(&[one, 3.5f32.to_bits() as u64]), |_| {
            assert_eq!(coords(Ent { a: 1, b: 1 }), V3::new(1.5, 2.5, 3.5));
        });
    }

    #[test]
    fn no_spawn_capability_means_no_ghosts() {
        with_host(Fake::new().without_spawn(), |f| {
            assert!(!can_spawn());
            assert_eq!(spawn_ped(1, V3::default(), 0.0), None);
            assert_eq!(spawn_vehicle(1, V3::default(), 0.0), None);
            assert_eq!(f.calls.lock().unwrap().spawns, 0);
        });
    }

    #[test]
    fn spawn_goes_through_the_host() {
        with_host(Fake::new(), |f| {
            assert_eq!(spawn_ped(1, V3::default(), 0.0), Some(Ent { a: 1, b: 2 }));
            assert_eq!(f.calls.lock().unwrap().spawns, 1);
        });
    }

    #[test]
    fn log_notify_and_rect_reach_the_host() {
        with_host(Fake::new(), |f| {
            log_line("a");
            notify("b");
            draw_rect(0.0, 0.0, 1.0, 1.0, 0);
            let c = f.calls.lock().unwrap();
            assert_eq!((c.logs.len(), c.notes.len(), c.rects), (1, 1, 1));
        });
    }
}
