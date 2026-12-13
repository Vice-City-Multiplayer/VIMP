//! VODKA-MP in-game client: a ViceHook ASI plugin (`VodkaMP.asi` in VODKA's
//! `mods` folder). It joins the server named in `mods\VodkaMP\connect.json`.

mod cfg;
mod game;
mod interp;
mod nat;
mod net;
mod proto;
mod vh;

use std::ffi::c_void;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};

static MODULE: AtomicUsize = AtomicUsize::new(0);

#[link(name = "kernel32")]
extern "system" {
    fn GetModuleFileNameW(module: *mut c_void, buf: *mut u16, size: u32) -> u32;
    fn DisableThreadLibraryCalls(module: *mut c_void) -> i32;
}

/// `<folder of VodkaMP.asi>\VodkaMP`.
fn data_dir() -> PathBuf {
    let mut buf = vec![0u16; 1024];
    let n = unsafe { GetModuleFileNameW(MODULE.load(Ordering::Relaxed) as *mut c_void, buf.as_mut_ptr(), buf.len() as u32) };
    let path = PathBuf::from(String::from_utf16_lossy(&buf[..n as usize]));
    path.parent().map(|p| p.join("VodkaMP")).unwrap_or_else(|| PathBuf::from("VodkaMP"))
}

extern "C" fn script_main() {
    let mut app = match catch_unwind(|| game::App::new(data_dir())) {
        Ok(a) => a,
        Err(_) => loop {
            unsafe { vh::scriptWait(1000) };
        },
    };
    loop {
        if catch_unwind(AssertUnwindSafe(|| app.tick())).is_err() {
            app.panics += 1;
            app.log(&format!("tick panicked ({} so far)", app.panics));
            if app.panics >= 20 {
                app.log("too many errors: VODKA-MP stops until the game restarts");
                loop {
                    unsafe { vh::scriptWait(1000) };
                }
            }
        }
        unsafe { vh::scriptWait(0) };
    }
}

#[no_mangle]
#[allow(non_snake_case)]
pub extern "system" fn DllMain(module: *mut c_void, reason: u32, _reserved: *mut c_void) -> i32 {
    const PROCESS_ATTACH: u32 = 1;
    const PROCESS_DETACH: u32 = 0;
    match reason {
        PROCESS_ATTACH => {
            MODULE.store(module as usize, Ordering::Relaxed);
            unsafe {
                DisableThreadLibraryCalls(module);
                vh::scriptRegister(module, script_main);
            }
        }
        PROCESS_DETACH => unsafe { vh::scriptUnregister(module) },
        _ => {}
    }
    1
}
