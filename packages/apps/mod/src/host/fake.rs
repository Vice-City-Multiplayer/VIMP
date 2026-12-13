use super::*;
use std::cell::Cell;
use std::sync::Mutex;

thread_local! {
    static OVERRIDE: Cell<Option<&'static dyn Host>> = const { Cell::new(None) };
}

pub fn override_host() -> Option<&'static dyn Host> {
    OVERRIDE.with(|c| c.get())
}

pub fn with_host<R>(fake: Fake, f: impl FnOnce(&'static Fake) -> R) -> R {
    let fake: &'static Fake = Box::leak(Box::new(fake));
    OVERRIDE.with(|c| c.set(Some(fake)));
    let out = f(fake);
    OVERRIDE.with(|c| c.set(None));
    out
}

#[derive(Default)]
pub struct Calls {
    pub inits: Vec<u64>,
    pub pushed: Vec<u64>,
    pub logs: Vec<String>,
    pub notes: Vec<String>,
    pub spawns: usize,
    pub rects: usize,
}

pub struct Fake {
    pub calls: Mutex<Calls>,
    ret: Mutex<Vec<u64>>,
    spawn: bool,
    version: u32,
    hook_version: Option<u32>,
    missing: Vec<&'static str>,
}

impl Fake {
    pub fn new() -> Self {
        Fake {
            calls: Mutex::new(Calls::default()),
            ret: Mutex::new(vec![0; 8]),
            spawn: true,
            version: 0,
            hook_version: None,
            missing: Vec::new(),
        }
    }
    pub fn with_version(mut self, v: u32) -> Self {
        self.version = v;
        self
    }
    pub fn with_hook_version(mut self, v: u32) -> Self {
        self.hook_version = Some(v);
        self
    }
    pub fn without_spawn(mut self) -> Self {
        self.spawn = false;
        self
    }
    pub fn with_missing(mut self, m: &[&'static str]) -> Self {
        self.missing = m.to_vec();
        self
    }
    pub fn with_ret(self, cells: &[u64]) -> Self {
        *self.ret.lock().unwrap() = cells.to_vec();
        self
    }
}

impl Host for Fake {
    fn name(&self) -> &'static str {
        "fake"
    }
    fn caps(&self) -> Caps {
        Caps { spawn: self.spawn, ..Caps::default() }
    }
    fn missing(&self) -> Vec<&'static str> {
        self.missing.clone()
    }
    fn hook_version(&self) -> Option<u32> {
        self.hook_version
    }
    fn game_version(&self) -> u32 {
        self.version
    }
    fn script_register(&self, _: *mut c_void, _: extern "C" fn()) {}
    fn script_unregister(&self, _: *mut c_void) {}
    fn script_wait(&self, _: u32) {}
    fn native_init(&self, hash: u64) {
        let mut c = self.calls.lock().unwrap();
        c.inits.push(hash);
        c.pushed.clear();
    }
    fn native_push(&self, value: u64) {
        self.calls.lock().unwrap().pushed.push(value);
    }
    fn native_call(&self) -> *mut u64 {
        self.ret.lock().unwrap().as_mut_ptr()
    }
    fn log_line(&self, text: &str) {
        self.calls.lock().unwrap().logs.push(text.into());
    }
    fn notify(&self, text: &str) {
        self.calls.lock().unwrap().notes.push(text.into());
    }
    fn can_spawn(&self) -> bool {
        self.spawn
    }
    fn spawn_ped(&self, _: u64, _: &V4, _: f32) -> Option<Ent> {
        self.calls.lock().unwrap().spawns += 1;
        self.spawn.then_some(Ent { a: 1, b: 2 })
    }
    fn spawn_vehicle(&self, m: u64, p: &V4, h: f32) -> Option<Ent> {
        self.spawn_ped(m, p, h)
    }
    fn draw_text(&self, _: &str, _: f32, _: f32, _: f32, _: u32, _: bool) {}
    fn draw_rect(&self, _: f32, _: f32, _: f32, _: f32, _: u32) {
        self.calls.lock().unwrap().rects += 1;
    }
}
