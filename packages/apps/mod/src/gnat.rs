use crate::nat::{Call, V3};
use crate::vh::Ent;

mod id {
    pub const GET_ENTITY_HEALTH: u64 = 0x158C3F087DC97878;
    pub const SET_ENTITY_HEALTH: u64 = 0x742054EA53D89812;
    pub const GET_ENTITY_MAX_HEALTH: u64 = 0x92E8F3C3EA28A89F;
    pub const SET_ENTITY_MAX_HEALTH: u64 = 0x7A68274AE9918309;
    pub const SET_ENTITY_INVINCIBLE: u64 = 0x3BD903475A3C78C9;
    pub const SET_PED_CAN_RAGDOLL: u64 = 0xA95AB1D54ED7C88F;
    pub const GET_CURRENT_PED_WEAPON: u64 = 0x465FE2ABC5781BB4;
    pub const GET_PED_CURRENT_HELD_WEAPON: u64 = 0xA8FED2547BDA3A0F;
    pub const GET_DEFAULT_UNARMED_WEAPON_HASH: u64 = 0x12D191DEF700EF66;
    pub const SET_CURRENT_PED_WEAPON: u64 = 0xAB6883F352096D4D;
    pub const HAS_PED_GOT_WEAPON: u64 = 0x770BD74372134FD0;
    pub const GIVE_WEAPON_COLLECTION_TO_PED: u64 = 0x338DA2FB7665FB50;
    pub const GET_PED_AMMO_TYPE_FROM_WEAPON: u64 = 0xCD94608B80152C74;
    pub const SET_PED_AMMO_BY_TYPE: u64 = 0xEE189281A02E1E0F;
    pub const REMOVE_ALL_PED_AMMO: u64 = 0x14344DEBE47C3F21;
    pub const IS_PED_SHOOTING: u64 = 0x32F80E5ECB9E97D7;
    pub const GET_PLAYER_INDEX: u64 = 0x26A8372BB81C7A4F;
    pub const IS_PLAYER_FREE_AIMING: u64 = 0xB41E31626C906982;
    pub const GET_GAMEPLAY_CAM_COORD: u64 = 0xF467A691A6ACDFDF;
    pub const GET_GAMEPLAY_CAM_ROT: u64 = 0xA7D6A859FDAD2D4A;
    pub const HAS_ENTITY_BEEN_DAMAGED_BY_ENTITY: u64 = 0xEEBC537984918413;
    pub const CLEAR_ENTITY_LAST_DAMAGE_ENTITY: u64 = 0xB23102F044E65382;
    pub const CLEAR_PED_LAST_WEAPON_DAMAGE: u64 = 0x39A0971BF78270B4;
    pub const GET_PED_LAST_DAMAGE_BONE: u64 = 0x42615B6328A69F09;
    pub const SHOOT_SINGLE_BULLET_BETWEEN_COORDS: u64 = 0x389F90D37989AB34;
    pub const RESURRECT_PED: u64 = 0x74639FCA8E43717C;
    pub const CLEAR_PED_BLOOD_DAMAGE: u64 = 0x5A5BA7E8701DD98A;
}

pub const GHOST_HEALTH: i32 = 5000;
pub const HEAD_BONE: u32 = 31086;
const FALLBACK_MAX_HEALTH: i32 = 100;
const BULLET_SPEED: f32 = -1.0;

pub fn health(e: Ent) -> i32 {
    Call::new(id::GET_ENTITY_HEALTH).e(e).run().i32()
}

pub fn max_health(e: Ent) -> i32 {
    let max = Call::new(id::GET_ENTITY_MAX_HEALTH).e(e).b(false).run().i32();
    if max > 0 {
        max
    } else {
        FALLBACK_MAX_HEALTH
    }
}

pub fn set_health(e: Ent, value: i32) {
    Call::new(id::SET_ENTITY_HEALTH).e(e).i(value).e(Ent::NULL).b(false).b(false).run();
}

pub fn arm_ghost(e: Ent) {
    Call::new(id::SET_ENTITY_INVINCIBLE).e(e).b(false).run();
    Call::new(id::SET_ENTITY_MAX_HEALTH).e(e).i(GHOST_HEALTH).run();
    set_health(e, GHOST_HEALTH);
}

pub fn let_die(e: Ent) {
    Call::new(id::SET_PED_CAN_RAGDOLL).e(e).b(true).run();
    set_health(e, 0);
}

pub fn current_weapon(ped: Ent) -> u32 {
    let mut hash = 0u64;
    let ok = Call::new(id::GET_CURRENT_PED_WEAPON).e(ped).p(&mut hash as *mut u64).i(0).b(true).run().bool();
    let first = hash as u32;
    if ok && first != 0 {
        return first;
    }
    Call::new(id::GET_PED_CURRENT_HELD_WEAPON).e(ped).run().u64() as u32
}

pub fn unarmed(ped: Ent) -> u32 {
    Call::new(id::GET_DEFAULT_UNARMED_WEAPON_HASH).e(ped).run().u64() as u32
}

pub fn has_weapon(ped: Ent, w: u64) -> bool {
    Call::new(id::HAS_PED_GOT_WEAPON).e(ped).u(w).i(0).b(false).run().bool()
}

pub fn equip(ped: Ent, w: u64) {
    Call::new(id::SET_CURRENT_PED_WEAPON).e(ped).u(w).b(true).i(0).b(false).b(false).i(0).run();
}

pub fn give_weapon(ped: Ent, w: u64) -> bool {
    Call::new(id::GIVE_WEAPON_COLLECTION_TO_PED).e(ped).u(w).u(w).run();
    has_weapon(ped, w)
}

pub fn set_ammo(ped: Ent, w: u64, ammo: u32) {
    let kind = Call::new(id::GET_PED_AMMO_TYPE_FROM_WEAPON).e(ped).u(w).run().u64();
    Call::new(id::SET_PED_AMMO_BY_TYPE).e(ped).u(kind).i(ammo as i32).u(0).run();
}

pub fn strip(ped: Ent) {
    Call::new(id::REMOVE_ALL_PED_AMMO).e(ped).run();
    let bare = u64::from(unarmed(ped));
    if bare != 0 {
        equip(ped, bare);
    }
}

pub fn shooting(ped: Ent) -> bool {
    Call::new(id::IS_PED_SHOOTING).e(ped).run().bool()
}

pub fn free_aiming() -> bool {
    let player = Call::new(id::GET_PLAYER_INDEX).run().i32();
    Call::new(id::IS_PLAYER_FREE_AIMING).i(player).run().bool()
}

pub fn camera() -> ([f32; 3], [f32; 3]) {
    let at = Call::new(id::GET_GAMEPLAY_CAM_COORD).run().v3();
    let rot = Call::new(id::GET_GAMEPLAY_CAM_ROT).i(2).run().v3();
    (at.arr(), rot.arr())
}

pub fn damaged_by(victim: Ent, attacker: Ent) -> bool {
    Call::new(id::HAS_ENTITY_BEEN_DAMAGED_BY_ENTITY).e(victim).e(attacker).b(false).b(false).run().bool()
}

pub fn clear_damage(ped: Ent) {
    Call::new(id::CLEAR_ENTITY_LAST_DAMAGE_ENTITY).e(ped).run();
    Call::new(id::CLEAR_PED_LAST_WEAPON_DAMAGE).e(ped).run();
}

pub fn last_damage_bone(ped: Ent) -> Option<u32> {
    let mut bone = 0u64;
    let ok = Call::new(id::GET_PED_LAST_DAMAGE_BONE).e(ped).p(&mut bone as *mut u64).run().bool();
    ok.then_some(bone as u32)
}

pub fn shoot_bullet(from: [f32; 3], to: [f32; 3], w: u64, owner: Ent) {
    Call::new(id::SHOOT_SINGLE_BULLET_BETWEEN_COORDS)
        .v(V3::from_arr(from))
        .v(V3::from_arr(to))
        .i(0)
        .b(true)
        .u(w)
        .e(owner)
        .b(true)
        .f(BULLET_SPEED)
        .b(false)
        .run();
}

pub fn resurrect(ped: Ent) {
    Call::new(id::RESURRECT_PED).e(ped).run();
    Call::new(id::CLEAR_PED_BLOOD_DAMAGE).e(ped).run();
}
