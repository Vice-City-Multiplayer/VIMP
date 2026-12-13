//! ViceHook 0.3.x API (the ScriptHook-style loader shipped with VODKA).
//!
//! Signatures were read from ViceHook.dll and from how Kerosene calls it:
//! - natives take 64-bit cells; an entity is 16 bytes (2 cells); a vector is
//!   packed `{x, y, z, 0}` (2 cells); floats use the low 32 bits of a cell.
//! - `spawnPed/spawnVehicle(model, &pos, heading, &mut out) -> ok` wait for the
//!   model inside the call (only on game build 1.0.2.1).
//! - `drawText(text, x, y, scale, rgba, flags)` with alpha in the low byte.
#![allow(non_snake_case)]

use std::ffi::{c_char, c_void};

#[repr(C)]
#[derive(Clone, Copy, Default, PartialEq, Eq, Debug, Hash)]
pub struct Ent {
    pub a: u64,
    pub b: u64,
}

impl Ent {
    pub const NULL: Ent = Ent { a: 0, b: 0 };
    pub fn is_null(&self) -> bool {
        self.a == 0 && self.b == 0
    }
}

#[repr(C, align(16))]
#[derive(Clone, Copy, Default, Debug)]
pub struct V4 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub w: f32,
}

#[cfg(test)]
pub use test_stubs::*;

/// Unit tests run without the game: the hook calls are never reached there.
#[cfg(test)]
mod test_stubs {
    use super::*;
    pub unsafe extern "C" fn scriptRegister(_: *mut c_void, _: extern "C" fn()) {}
    pub unsafe extern "C" fn scriptUnregister(_: *mut c_void) {}
    pub unsafe extern "C" fn scriptWait(_: u32) {}
    pub unsafe extern "C" fn nativeInit(_: u64) {}
    pub unsafe extern "C" fn nativePush64(_: u64) {}
    pub unsafe extern "C" fn nativeCall() -> *mut u64 {
        std::ptr::null_mut()
    }
    pub unsafe extern "C" fn logLine(_: *const c_char) {}
    pub unsafe extern "C" fn showNotification(_: *const c_char) {}
    pub unsafe extern "C" fn spawnPed(_: u64, _: *const V4, _: f32, _: *mut Ent) -> i32 {
        0
    }
    pub unsafe extern "C" fn spawnVehicle(_: u64, _: *const V4, _: f32, _: *mut Ent) -> i32 {
        0
    }
    pub unsafe extern "C" fn drawText(_: *const c_char, _: f32, _: f32, _: f32, _: u32, _: i32) {}
    pub unsafe extern "C" fn getGameVersion() -> u32 {
        0
    }
}

#[cfg(not(test))]
#[link(name = "ViceHook", kind = "raw-dylib")]
extern "C" {
    pub fn scriptRegister(module: *mut c_void, main: extern "C" fn());
    pub fn scriptUnregister(module: *mut c_void);
    pub fn scriptWait(ms: u32);
    pub fn nativeInit(hash: u64);
    pub fn nativePush64(value: u64);
    pub fn nativeCall() -> *mut u64;
    pub fn logLine(text: *const c_char);
    pub fn showNotification(text: *const c_char);
    pub fn spawnPed(model: u64, pos: *const V4, heading: f32, out: *mut Ent) -> i32;
    pub fn spawnVehicle(model: u64, pos: *const V4, heading: f32, out: *mut Ent) -> i32;
    pub fn drawText(text: *const c_char, x: f32, y: f32, scale: f32, rgba: u32, flags: i32);
    pub fn getGameVersion() -> u32;
}

/// Game build ViceHook can spawn on (1.0.2.1), as `getGameVersion` reports it.
pub const SPAWN_BUILD: u32 = 0x6af7_83d4;
