use super::{Caps, Ent, Host, V4};
use std::ffi::{c_char, c_void, CString};

pub const SPAWN_BUILD: u32 = 0x6af7_83d4;
const MODULE: &str = "ViceHook.dll";

type ScriptRegister = unsafe extern "C" fn(*mut c_void, extern "C" fn());
type ScriptUnregister = unsafe extern "C" fn(*mut c_void);
type ScriptWait = unsafe extern "C" fn(u32);
type NativeInit = unsafe extern "C" fn(u64);
type NativePush = unsafe extern "C" fn(u64);
type NativeCall = unsafe extern "C" fn() -> *mut u64;
type Text = unsafe extern "C" fn(*const c_char);
type Spawn = unsafe extern "C" fn(u64, *const V4, f32, *mut Ent) -> i32;
type DrawText = unsafe extern "C" fn(*const c_char, f32, f32, f32, u32, i32);
type DrawRect = unsafe extern "C" fn(f32, f32, f32, f32, u32);
type GameVersion = unsafe extern "C" fn() -> u32;
type BlockInput = unsafe extern "C" fn(i32);
type InView = unsafe extern "C" fn() -> i32;
type GameBase = unsafe extern "C" fn() -> usize;

pub const REQUIRED: [&str; 6] = ["scriptRegister", "scriptUnregister", "scriptWait", "nativeInit", "nativePush64", "nativeCall"];
pub const OPTIONAL: [&str; 15] = [
    "logLine",
    "showNotification",
    "spawnPed",
    "spawnVehicle",
    "drawText",
    "drawRect",
    "getGameVersion",
    "getHookVersion",
    "blockGameInput",
    "keyboardHandlerRegister",
    "keyboardHandlerUnregister",
    "getPadState",
    "gameInView",
    "getGameBase",
    "nativeExists",
];

pub struct ViceHook {
    script_register: ScriptRegister,
    script_unregister: ScriptUnregister,
    script_wait: ScriptWait,
    native_init: NativeInit,
    native_push: NativePush,
    native_call: NativeCall,
    log_line: Option<Text>,
    notify: Option<Text>,
    spawn_ped: Option<Spawn>,
    spawn_vehicle: Option<Spawn>,
    draw_text: Option<DrawText>,
    draw_rect: Option<DrawRect>,
    game_version: Option<GameVersion>,
    hook_version: Option<GameVersion>,
    block_input: Option<BlockInput>,
    in_view: Option<InView>,
    game_base: Option<GameBase>,
    missing: Vec<&'static str>,
    keyboard: bool,
    pad: bool,
}

#[derive(Debug, PartialEq, Eq)]
pub enum LoadError {
    NotLoaded,
    TooOld(Vec<&'static str>),
}

impl std::fmt::Display for LoadError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            LoadError::NotLoaded => write!(f, "{MODULE} is not loaded: VIMP stays inactive"),
            LoadError::TooOld(m) => write!(f, "{MODULE} is too old, missing exports: {}: VIMP stays inactive", m.join(", ")),
        }
    }
}

fn need<T: Copy>(lookup: &dyn Fn(&str) -> Option<usize>, name: &str) -> Result<T, LoadError> {
    find(lookup, name).ok_or(LoadError::NotLoaded)
}

fn find<T: Copy>(lookup: &dyn Fn(&str) -> Option<usize>, name: &str) -> Option<T> {
    debug_assert_eq!(std::mem::size_of::<T>(), std::mem::size_of::<usize>());
    lookup(name).map(|p| unsafe { std::mem::transmute_copy::<usize, T>(&p) })
}

pub fn bind(lookup: &dyn Fn(&str) -> Option<usize>) -> Result<ViceHook, LoadError> {
    let absent: Vec<&'static str> = REQUIRED.iter().copied().filter(|n| lookup(n).is_none()).collect();
    if !absent.is_empty() {
        return Err(LoadError::TooOld(absent));
    }
    let missing = OPTIONAL.iter().copied().filter(|n| lookup(n).is_none()).collect();
    Ok(ViceHook {
        script_register: need(lookup, "scriptRegister")?,
        script_unregister: need(lookup, "scriptUnregister")?,
        script_wait: need(lookup, "scriptWait")?,
        native_init: need(lookup, "nativeInit")?,
        native_push: need(lookup, "nativePush64")?,
        native_call: need(lookup, "nativeCall")?,
        log_line: find(lookup, "logLine"),
        notify: find(lookup, "showNotification"),
        spawn_ped: find(lookup, "spawnPed"),
        spawn_vehicle: find(lookup, "spawnVehicle"),
        draw_text: find(lookup, "drawText"),
        draw_rect: find(lookup, "drawRect"),
        game_version: find(lookup, "getGameVersion"),
        hook_version: find(lookup, "getHookVersion"),
        block_input: find(lookup, "blockGameInput"),
        in_view: find(lookup, "gameInView"),
        game_base: find(lookup, "getGameBase"),
        keyboard: lookup("keyboardHandlerRegister").is_some() && lookup("keyboardHandlerUnregister").is_some(),
        pad: lookup("getPadState").is_some(),
        missing,
    })
}

#[cfg(windows)]
mod sys {
    use std::ffi::{c_char, c_void};
    #[link(name = "kernel32")]
    extern "system" {
        pub fn GetModuleHandleW(name: *const u16) -> *mut c_void;
        pub fn LoadLibraryW(name: *const u16) -> *mut c_void;
        pub fn GetProcAddress(module: *mut c_void, name: *const c_char) -> *mut c_void;
    }
}

#[cfg(windows)]
pub fn load() -> Result<ViceHook, LoadError> {
    let wide: Vec<u16> = MODULE.encode_utf16().chain(Some(0)).collect();
    let mut module = unsafe { sys::GetModuleHandleW(wide.as_ptr()) };
    if module.is_null() {
        module = unsafe { sys::LoadLibraryW(wide.as_ptr()) };
    }
    if module.is_null() {
        return Err(LoadError::NotLoaded);
    }
    let lookup = |name: &str| {
        let c = CString::new(name).ok()?;
        let p = unsafe { sys::GetProcAddress(module, c.as_ptr()) };
        (!p.is_null()).then_some(p as usize)
    };
    bind(&lookup)
}

#[cfg(not(windows))]
pub fn load() -> Result<ViceHook, LoadError> {
    Err(LoadError::NotLoaded)
}

fn cstr(s: &str) -> CString {
    CString::new(s.replace('\0', "")).unwrap_or_default()
}

fn spawn_with(f: Option<Spawn>, model: u64, pos: &V4, heading: f32) -> Option<Ent> {
    let f = f?;
    let mut out = Ent::NULL;
    let ok = unsafe { f(model, pos, heading, &mut out) };
    (ok != 0 && !out.is_null()).then_some(out)
}

impl Host for ViceHook {
    fn name(&self) -> &'static str {
        "ViceHook"
    }
    fn caps(&self) -> Caps {
        Caps {
            spawn: self.spawn_ped.is_some() && self.spawn_vehicle.is_some(),
            draw_text: self.draw_text.is_some(),
            draw_rect: self.draw_rect.is_some(),
            notify: self.notify.is_some(),
            log: self.log_line.is_some(),
            block_input: self.block_input.is_some(),
            keyboard: self.keyboard,
            pad: self.pad,
            in_view: self.in_view.is_some(),
            game_base: self.game_base.is_some(),
        }
    }
    fn missing(&self) -> Vec<&'static str> {
        self.missing.clone()
    }
    fn hook_version(&self) -> Option<u32> {
        self.hook_version.map(|f| unsafe { f() })
    }
    fn game_version(&self) -> u32 {
        self.game_version.map(|f| unsafe { f() }).unwrap_or(0)
    }
    fn script_register(&self, module: *mut c_void, main: extern "C" fn()) {
        unsafe { (self.script_register)(module, main) }
    }
    fn script_unregister(&self, module: *mut c_void) {
        unsafe { (self.script_unregister)(module) }
    }
    fn script_wait(&self, ms: u32) {
        unsafe { (self.script_wait)(ms) }
    }
    fn native_init(&self, hash: u64) {
        unsafe { (self.native_init)(hash) }
    }
    fn native_push(&self, value: u64) {
        unsafe { (self.native_push)(value) }
    }
    fn native_call(&self) -> *mut u64 {
        unsafe { (self.native_call)() }
    }
    fn log_line(&self, text: &str) {
        if let Some(f) = self.log_line {
            let c = cstr(text);
            unsafe { f(c.as_ptr()) }
        }
    }
    fn notify(&self, text: &str) {
        if let Some(f) = self.notify {
            let c = cstr(text);
            unsafe { f(c.as_ptr()) }
        }
    }
    fn can_spawn(&self) -> bool {
        self.caps().spawn && self.game_version() == SPAWN_BUILD
    }
    fn spawn_ped(&self, model: u64, pos: &V4, heading: f32) -> Option<Ent> {
        spawn_with(self.spawn_ped, model, pos, heading)
    }
    fn spawn_vehicle(&self, model: u64, pos: &V4, heading: f32) -> Option<Ent> {
        spawn_with(self.spawn_vehicle, model, pos, heading)
    }
    fn draw_text(&self, text: &str, x: f32, y: f32, scale: f32, rgba: u32, centered: bool) {
        if let Some(f) = self.draw_text {
            let c = cstr(text);
            unsafe { f(c.as_ptr(), x, y, scale, rgba, i32::from(centered)) }
        }
    }
    fn draw_rect(&self, x: f32, y: f32, w: f32, h: f32, rgba: u32) {
        if let Some(f) = self.draw_rect {
            unsafe { f(x, y, w, h, rgba) }
        }
    }
    fn block_game_input(&self, block: bool) {
        if let Some(f) = self.block_input {
            unsafe { f(i32::from(block)) }
        }
    }
    fn game_in_view(&self) -> Option<bool> {
        self.in_view.map(|f| unsafe { f() != 0 })
    }
    fn game_base(&self) -> Option<usize> {
        self.game_base.map(|f| unsafe { f() })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    unsafe extern "C" fn nop() {}

    fn lookup_with(names: &'static [&'static str]) -> impl Fn(&str) -> Option<usize> {
        move |n| names.contains(&n).then_some(nop as unsafe extern "C" fn() as usize)
    }

    #[test]
    fn missing_required_exports_are_reported() {
        let r = bind(&lookup_with(&["scriptRegister", "nativeCall"]));
        match r {
            Err(LoadError::TooOld(m)) => {
                assert_eq!(m, vec!["scriptUnregister", "scriptWait", "nativeInit", "nativePush64"])
            }
            _ => panic!("expected TooOld"),
        }
    }

    #[test]
    fn optional_exports_degrade_capabilities() {
        let h = bind(&lookup_with(&REQUIRED_ONLY)).ok().unwrap();
        let caps = h.caps();
        assert!(!caps.spawn && !caps.draw_text && !caps.log && !caps.pad);
        assert!(!h.can_spawn());
        assert_eq!(h.missing().len(), OPTIONAL.len());
        h.log_line("ignored");
        assert_eq!(h.game_version(), 0);
    }

    #[test]
    fn full_export_list_has_no_missing() {
        const ALL: [&str; 21] = [
            "scriptRegister", "scriptUnregister", "scriptWait", "nativeInit", "nativePush64", "nativeCall", "logLine",
            "showNotification", "spawnPed", "spawnVehicle", "drawText", "drawRect", "getGameVersion", "getHookVersion",
            "blockGameInput", "keyboardHandlerRegister", "keyboardHandlerUnregister", "getPadState", "gameInView",
            "getGameBase", "nativeExists",
        ];
        let h = bind(&lookup_with(&ALL)).ok().unwrap();
        assert!(h.missing().is_empty());
        let c = h.caps();
        assert!(c.spawn && c.keyboard && c.pad && c.in_view && c.game_base && c.block_input);
    }

    #[test]
    fn errors_read_clearly() {
        assert!(LoadError::NotLoaded.to_string().contains("not loaded"));
        assert!(LoadError::TooOld(vec!["nativeCall"]).to_string().contains("nativeCall"));
    }

    const REQUIRED_ONLY: [&str; 6] = REQUIRED;
}
