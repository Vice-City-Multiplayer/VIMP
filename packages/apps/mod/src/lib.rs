mod actions;
mod binary;
mod cfg;
mod chat;
mod combat;
mod dress;
mod element;
mod entbuf;
mod entities;
mod game;
mod gnat;
mod host;
mod hud;
mod input;
mod interp;
mod layout;
mod look;
mod motion;
mod nat;
mod perf;
mod pose;
mod posenat;
mod predict;
mod net;
mod outfits;
mod proto;
mod roster;
mod spawn;
mod story;
mod swap;
mod timeline;
mod tp;
mod vehact;
mod vehplan;
mod vehpose;
mod vehseat;
mod vehx;
mod vnat;
mod ui;
mod vh;
mod world;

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

fn select() -> Option<Box<dyn host::Host>> {
    match host::vicehook::load() {
        Ok(h) => Some(Box::new(h)),
        Err(e) => {
            cfg::Files::new(data_dir()).log(&e.to_string());
            None
        }
    }
}

fn data_dir() -> PathBuf {
    let mut buf = vec![0u16; 1024];
    let n = unsafe { GetModuleFileNameW(MODULE.load(Ordering::Relaxed) as *mut c_void, buf.as_mut_ptr(), buf.len() as u32) };
    let path = PathBuf::from(String::from_utf16_lossy(&buf[..n as usize]));
    path.parent().map(|p| p.join("VIMP")).unwrap_or_else(|| PathBuf::from("VIMP"))
}

extern "C" fn script_main() {
    input::start();
    let mut app = match catch_unwind(|| game::App::new(data_dir())) {
        Ok(a) => a,
        Err(_) => loop {
            host::current().script_wait(1000);
        },
    };
    for line in host::handshake_lines(host::current()) {
        app.log(&line);
    }
    loop {
        if catch_unwind(AssertUnwindSafe(|| app.tick())).is_err() {
            app.panics += 1;
            app.log(&format!("tick panicked ({} so far)", app.panics));
            if app.panics >= 20 {
                app.log("too many errors: VIMP stops until the game restarts");
                loop {
                    host::current().script_wait(1000);
                }
            }
        }
        host::current().script_wait(0);
    }
}

#[no_mangle]
#[allow(non_snake_case)]
extern "system" fn DllMain(module: *mut c_void, reason: u32, _reserved: *mut c_void) -> i32 {
    const PROCESS_ATTACH: u32 = 1;
    const PROCESS_DETACH: u32 = 0;
    match reason {
        PROCESS_ATTACH => {
            MODULE.store(module as usize, Ordering::Relaxed);
            unsafe { DisableThreadLibraryCalls(module) };
            if let Some(h) = select() {
                host::install(h);
                host::current().script_register(module, script_main);
            }
        }
        PROCESS_DETACH => host::current().script_unregister(module),
        _ => {}
    }
    1
}
