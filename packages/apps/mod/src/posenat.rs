use crate::motion::DRIVER;
use crate::nat::{Call, V3};
use crate::pose::PoseFlags;
use crate::proto::Cover;
use crate::vh::Ent;

mod id {
    pub const IS_PED_DUCKING: u64 = 0x4A3A181499F79EF6;
    pub const IS_PED_RAGDOLL: u64 = 0xA7E3A4AAB81B1688;
    pub const GET_PED_IS_DOING_COMBAT_ROLL: u64 = 0x1106790C0F3A8B35;
    pub const IS_PED_GOING_INTO_COVER: u64 = 0xC81A652A609A243A;
    pub const IS_PED_AIMING_FROM_COVER: u64 = 0x95CCFF1AC6674ED8;
    pub const GET_IS_TASK_ACTIVE: u64 = 0x3855BEAA4F89FCCE;
    pub const IS_PED_GETTING_INTO_A_VEHICLE: u64 = 0xA8DDB87144F9D4D4;
    pub const IS_PED_ENTERING_ANY_TRANSPORT: u64 = 0x06D92CB2E2B94BE8;
    pub const GET_VEHICLE_PED_IS_ENTERING: u64 = 0x27C85A0306D96E51;
    pub const GET_SEAT_PED_IS_TRYING_TO_ENTER: u64 = 0x29BE432D90B37A53;
    pub const IS_PED_RELOADING: u64 = 0x739BA6AEDB4EFF39;
    pub const IS_PED_IN_MELEE_COMBAT: u64 = 0xE152AEA6B1DF64D3;
    pub const GET_GAMEPLAY_CAM_RELATIVE_PITCH: u64 = 0x57FC07D866552144;
    pub const SET_PED_USING_ACTION_MODE: u64 = 0x1F04AC9828A5330A;
    pub const TASK_DUCK: u64 = 0x679453DC5EB4A040;
    pub const TASK_ENTER_VEHICLE: u64 = 0xB92F63573DF1AF55;
    pub const TASK_LEAVE_VEHICLE: u64 = 0x5B6F41FD2C24319E;
    pub const TASK_PUT_PED_DIRECTLY_INTO_COVER: u64 = 0x941E0131BE8DC6C1;
    pub const TASK_RELOAD_WEAPON: u64 = 0xA94632D29D2D6E90;
    pub const SET_IK_TARGET: u64 = 0x903113263CD8863E;
    pub const SET_PED_CAN_HEAD_IK: u64 = 0xD3AACF233EE3E7F6;
}

const COVER_TASK: i32 = 287;
const ENTER_TIMEOUT_MS: i32 = 12000;
const ENTER_FLAGS: i32 = 1;
const ENTER_SPEED: f32 = 2.0;
const NO_TIMEOUT: i32 = -1;
const HEAD_IK: i32 = 1;
const IK_BLEND_MS: i32 = 300;
const DUCK_MS: i32 = 2000;

fn is(hash: u64, ped: Ent) -> bool {
    Call::new(hash).e(ped).run().bool()
}

pub struct Read {
    pub flags: PoseFlags,
    pub aiming_from_cover: bool,
}

pub fn read(ped: Ent, aiming: bool) -> Read {
    let going = is(id::IS_PED_GOING_INTO_COVER, ped);
    let from_cover = is(id::IS_PED_AIMING_FROM_COVER, ped);
    let task = Call::new(id::GET_IS_TASK_ACTIVE).e(ped).i(COVER_TASK).run().bool();
    Read {
        aiming_from_cover: from_cover,
        flags: PoseFlags {
            ragdoll: is(id::IS_PED_RAGDOLL, ped),
            rolling: is(id::GET_PED_IS_DOING_COMBAT_ROLL, ped),
            exiting: false,
            entering: is(id::IS_PED_GETTING_INTO_A_VEHICLE, ped) || is(id::IS_PED_ENTERING_ANY_TRANSPORT, ped),
            in_cover: going || from_cover || task,
            reloading: is(id::IS_PED_RELOADING, ped),
            aiming,
            melee: is(id::IS_PED_IN_MELEE_COMBAT, ped),
            ducking: is(id::IS_PED_DUCKING, ped),
        },
    }
}

pub fn entering(ped: Ent) -> (Ent, Option<i32>) {
    let veh = Call::new(id::GET_VEHICLE_PED_IS_ENTERING).e(ped).b(false).run().ent();
    let seat = Call::new(id::GET_SEAT_PED_IS_TRYING_TO_ENTER).e(ped).run().i32();
    (veh, (seat >= DRIVER).then_some(seat))
}

pub fn camera_pitch() -> f32 {
    Call::new(id::GET_GAMEPLAY_CAM_RELATIVE_PITCH).run().f32()
}

pub fn action_mode(ped: Ent, on: bool) {
    Call::new(id::SET_PED_USING_ACTION_MODE).e(ped).b(on).i(-1).run();
}

pub fn duck(ped: Ent) {
    Call::new(id::TASK_DUCK).e(ped).i(DUCK_MS).run();
}

pub fn enter_vehicle(ped: Ent, veh: Ent, seat: i32) {
    Call::new(id::TASK_ENTER_VEHICLE).e(ped).e(veh).i(ENTER_TIMEOUT_MS).i(seat).f(ENTER_SPEED).i(ENTER_FLAGS).run();
}

pub fn leave_vehicle(ped: Ent, veh: Ent) {
    Call::new(id::TASK_LEAVE_VEHICLE).e(ped).e(veh).i(0).e(Ent::NULL).u(0).i(0).run();
}

pub fn into_cover(ped: Ent, at: V3, side: Option<Cover>) {
    let low = side == Some(Cover::Low);
    let left = side == Some(Cover::Left);
    Call::new(id::TASK_PUT_PED_DIRECTLY_INTO_COVER)
        .e(ped)
        .v(at)
        .i(NO_TIMEOUT)
        .b(false)
        .f(0.0)
        .b(low)
        .b(left)
        .i(NO_TIMEOUT)
        .b(false)
        .b(false)
        .b(false)
        .run();
}

pub fn reload(ped: Ent) {
    Call::new(id::TASK_RELOAD_WEAPON).e(ped).b(true).run();
}

pub fn look_at(ped: Ent, at: V3) {
    Call::new(id::SET_PED_CAN_HEAD_IK).e(ped).b(true).run();
    Call::new(id::SET_IK_TARGET).e(ped).i(HEAD_IK).e(Ent::NULL).i(0).v(at).i(0).i(IK_BLEND_MS).i(IK_BLEND_MS).run();
}
