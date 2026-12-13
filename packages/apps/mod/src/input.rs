use std::sync::{Mutex, OnceLock};

pub const MAX_CHAT: usize = 120;

const VK_BACK: u32 = 0x08;
const VK_RETURN: u32 = 0x0D;
const VK_SHIFT: u32 = 0x10;
const VK_ESCAPE: u32 = 0x1B;
const VK_PRIOR: u32 = 0x21;
const VK_NEXT: u32 = 0x22;
const VK_UP: u32 = 0x26;
const VK_DOWN: u32 = 0x28;
const VK_T: u32 = 0x54;
const VK_H: u32 = 0x48;
const VK_LSHIFT: u32 = 0xA0;
const VK_RSHIFT: u32 = 0xA1;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Nav {
    Up,
    Down,
    Enter,
    Esc,
}

pub fn nav_of(vk: u32) -> Option<Nav> {
    match vk {
        VK_UP => Some(Nav::Up),
        VK_DOWN => Some(Nav::Down),
        VK_RETURN => Some(Nav::Enter),
        VK_ESCAPE => Some(Nav::Esc),
        _ => None,
    }
}

const PAGE_ROWS: i32 = 8;

pub fn scroll_step(vk: u32) -> Option<i32> {
    match vk {
        VK_PRIOR => Some(-PAGE_ROWS),
        VK_NEXT => Some(PAGE_ROWS),
        VK_UP => Some(-1),
        VK_DOWN => Some(1),
        _ => None,
    }
}

pub fn scroll(offset: usize, delta: i32, total: usize, visible: usize) -> usize {
    let last = total.saturating_sub(visible);
    (offset as i64 + i64::from(delta)).clamp(0, last as i64) as usize
}

#[derive(Default)]
pub struct Keys {
    pub menu_open: bool,
    nav: Vec<Nav>,
    pub chat_open: bool,
    pub draft: String,
    sent: Vec<String>,
    shift: bool,
    enter: bool,
    scroll: i32,
}

#[derive(Default, Debug, PartialEq)]
pub struct Snapshot {
    pub chat_open: bool,
    pub draft: String,
    pub sent: Vec<String>,
    pub scoreboard: bool,
    pub scroll: i32,
    pub enter: bool,
    pub nav: Vec<Nav>,
}

impl Keys {
    pub fn on_key(&mut self, vk: u32, down: bool, text: &str) -> bool {
        if matches!(vk, VK_SHIFT | VK_LSHIFT | VK_RSHIFT) {
            self.shift = down;
            return self.chat_open && down;
        }
        if !self.chat_open && self.menu_open {
            if let Some(nav) = nav_of(vk) {
                if down {
                    self.nav.push(nav);
                }
                return true;
            }
        }
        if !self.chat_open {
            if down && vk == VK_T {
                self.chat_open = true;
                self.draft.clear();
                return true;
            }
            if down && vk == VK_H {
                self.enter = true;
            }
            if down && self.shift {
                self.scroll = self.scroll.saturating_add(scroll_step(vk).unwrap_or(0));
            }
            return false;
        }
        if !down {
            return false;
        }
        match vk {
            VK_RETURN => {
                let said = self.draft.trim();
                if !said.is_empty() {
                    self.sent.push(said.to_string());
                }
                self.close();
            }
            VK_ESCAPE => self.close(),
            VK_BACK => {
                self.draft.pop();
            }
            _ => {
                for ch in text.chars().filter(|ch| !ch.is_control()) {
                    if self.draft.chars().count() < MAX_CHAT {
                        self.draft.push(ch);
                    }
                }
            }
        }
        true
    }

    pub fn lose_focus(&mut self) {
        self.shift = false;
    }

    fn close(&mut self) {
        self.chat_open = false;
        self.draft.clear();
    }

    pub fn take(&mut self) -> Snapshot {
        Snapshot {
            chat_open: self.chat_open,
            draft: self.draft.clone(),
            sent: std::mem::take(&mut self.sent),
            scoreboard: self.shift && !self.chat_open,
            scroll: std::mem::take(&mut self.scroll),
            enter: std::mem::take(&mut self.enter),
            nav: std::mem::take(&mut self.nav),
        }
    }
}

fn keys() -> &'static Mutex<Keys> {
    static KEYS: OnceLock<Mutex<Keys>> = OnceLock::new();
    KEYS.get_or_init(|| Mutex::new(Keys::default()))
}

pub fn set_menu_open(open: bool) {
    if let Ok(mut k) = keys().lock() {
        k.menu_open = open;
    }
}

pub fn take() -> Snapshot {
    keys().lock().map(|mut k| k.take()).unwrap_or_default()
}

#[cfg(test)]
pub fn start() {}

#[cfg(not(test))]
pub use os::start;

#[cfg(not(test))]
mod os {
    use super::keys;
    use std::ffi::c_void;
    use std::ptr::null_mut;

    const WH_KEYBOARD_LL: i32 = 13;
    const WM_KEYDOWN: usize = 0x100;
    const WM_KEYUP: usize = 0x101;
    const WM_SYSKEYDOWN: usize = 0x104;
    const WM_SYSKEYUP: usize = 0x105;
    const VK_SHIFT: usize = 0x10;
    const VK_CONTROL: usize = 0x11;
    const VK_MENU: usize = 0x12;
    const VK_CAPITAL: usize = 0x14;
    const VK_RMENU: i32 = 0xA5;
    const DOWN: u8 = 0x80;
    const KEEP_STATE: u32 = 0x4;

    #[repr(C)]
    struct KbdLl {
        vk: u32,
        scan: u32,
        flags: u32,
        time: u32,
        extra: usize,
    }

    #[repr(C)]
    struct Msg {
        hwnd: *mut c_void,
        message: u32,
        wparam: usize,
        lparam: isize,
        time: u32,
        pt: [i32; 2],
        private: u32,
    }

    type Hook = extern "system" fn(i32, usize, isize) -> isize;

    #[link(name = "user32")]
    extern "system" {
        fn SetWindowsHookExW(id: i32, hook: Hook, module: *mut c_void, thread: u32) -> *mut c_void;
        fn CallNextHookEx(hook: *mut c_void, code: i32, wparam: usize, lparam: isize) -> isize;
        fn GetMessageW(msg: *mut Msg, hwnd: *mut c_void, min: u32, max: u32) -> i32;
        fn GetForegroundWindow() -> *mut c_void;
        fn GetWindowThreadProcessId(hwnd: *mut c_void, pid: *mut u32) -> u32;
        fn GetKeyboardLayout(thread: u32) -> *mut c_void;
        fn ToUnicodeEx(vk: u32, scan: u32, state: *const u8, buf: *mut u16, len: i32, flags: u32, layout: *mut c_void) -> i32;
        fn GetKeyState(vk: i32) -> i16;
        fn GetAsyncKeyState(vk: i32) -> i16;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcessId() -> u32;
        fn GetModuleHandleW(name: *const u16) -> *mut c_void;
    }

    fn held(vk: usize) -> bool {
        unsafe { GetAsyncKeyState(vk as i32) < 0 }
    }

    fn game_has_focus() -> Option<u32> {
        let mut pid = 0u32;
        let thread = unsafe { GetWindowThreadProcessId(GetForegroundWindow(), &mut pid) };
        (pid == unsafe { GetCurrentProcessId() }).then_some(thread)
    }

    fn translate(key: &KbdLl, thread: u32, shift: bool) -> String {
        let alt_gr = unsafe { GetAsyncKeyState(VK_RMENU) < 0 };
        if held(VK_CONTROL) && !alt_gr {
            return String::new();
        }
        let mut state = [0u8; 256];
        if shift || held(VK_SHIFT) {
            state[VK_SHIFT] = DOWN;
        }
        if unsafe { GetKeyState(VK_CAPITAL as i32) } & 1 != 0 {
            state[VK_CAPITAL] = 1;
        }
        if alt_gr {
            state[VK_CONTROL] = DOWN;
            state[VK_MENU] = DOWN;
        }
        let mut buf = [0u16; 8];
        let n = unsafe { ToUnicodeEx(key.vk, key.scan, state.as_ptr(), buf.as_mut_ptr(), buf.len() as i32, KEEP_STATE, GetKeyboardLayout(thread)) };
        if n <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..n as usize])
    }

    extern "system" fn on_keyboard(code: i32, wparam: usize, lparam: isize) -> isize {
        let down = wparam == WM_KEYDOWN || wparam == WM_SYSKEYDOWN;
        let up = wparam == WM_KEYUP || wparam == WM_SYSKEYUP;
        if code >= 0 && (down || up) {
            let key = unsafe { &*(lparam as *const KbdLl) };
            if let Ok(mut keys) = keys().lock() {
                match game_has_focus() {
                    Some(thread) => {
                        let text = if down && keys.chat_open { translate(key, thread, keys.shift) } else { String::new() };
                        if keys.on_key(key.vk, down, &text) {
                            return 1;
                        }
                    }
                    None => keys.lose_focus(),
                }
            }
        }
        unsafe { CallNextHookEx(null_mut(), code, wparam, lparam) }
    }

    pub fn start() {
        std::thread::spawn(|| unsafe {
            let hook = SetWindowsHookExW(WH_KEYBOARD_LL, on_keyboard, GetModuleHandleW(std::ptr::null()), 0);
            if hook.is_null() {
                return;
            }
            let mut msg: Msg = std::mem::zeroed();
            while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {}
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn press(keys: &mut Keys, vk: u32, text: &str) -> bool {
        let swallowed = keys.on_key(vk, true, text);
        keys.on_key(vk, false, "");
        swallowed
    }

    #[test]
    fn t_opens_the_chat_and_enter_sends() {
        let mut keys = Keys::default();
        assert!(!press(&mut keys, 0x57, "w"));
        assert!(press(&mut keys, VK_T, "t"));
        assert!(keys.chat_open);
        for (vk, ch) in [(0x48, "h"), (0x4F, "o"), (0x4C, "l"), (0x41, "a")] {
            assert!(press(&mut keys, vk, ch));
        }
        press(&mut keys, VK_BACK, "\u{8}");
        press(&mut keys, VK_RETURN, "\r");
        let snap = keys.take();
        assert_eq!(snap.sent, vec!["hol".to_string()]);
        assert!(!snap.chat_open);
        assert!(keys.take().sent.is_empty());
    }

    #[test]
    fn escape_closes_without_sending() {
        let mut keys = Keys::default();
        press(&mut keys, VK_T, "t");
        press(&mut keys, 0x58, "x");
        press(&mut keys, VK_ESCAPE, "\u{1b}");
        assert_eq!(keys.take(), Snapshot::default());
    }

    #[test]
    fn shift_shows_the_scoreboard_outside_the_chat() {
        let mut keys = Keys::default();
        assert!(!keys.on_key(VK_LSHIFT, true, ""));
        assert!(keys.take().scoreboard);
        keys.lose_focus();
        assert!(!keys.take().scoreboard);
        press(&mut keys, VK_T, "t");
        keys.on_key(VK_LSHIFT, true, "");
        assert!(!keys.take().scoreboard);
    }

    #[test]
    fn page_keys_scroll_while_shift_is_held_and_are_not_swallowed() {
        let mut keys = Keys::default();
        assert!(!press(&mut keys, VK_NEXT, ""));
        assert_eq!(keys.take().scroll, 0);
        keys.on_key(VK_LSHIFT, true, "");
        assert!(!press(&mut keys, VK_NEXT, ""));
        assert!(!press(&mut keys, VK_DOWN, ""));
        assert!(!press(&mut keys, VK_UP, ""));
        assert!(!press(&mut keys, VK_PRIOR, ""));
        assert!(!press(&mut keys, VK_NEXT, ""));
        assert!(!press(&mut keys, 0x57, "w"));
        assert_eq!(keys.take().scroll, PAGE_ROWS);
        assert_eq!(keys.take().scroll, 0);
    }

    #[test]
    fn scroll_is_ignored_in_the_chat() {
        let mut keys = Keys::default();
        keys.on_key(VK_LSHIFT, true, "");
        press(&mut keys, VK_T, "t");
        press(&mut keys, VK_NEXT, "");
        assert_eq!(keys.take().scroll, 0);
    }

    #[test]
    fn menu_keeps_up_and_down_even_with_shift() {
        let mut keys = Keys { menu_open: true, ..Default::default() };
        keys.on_key(VK_LSHIFT, true, "");
        press(&mut keys, VK_DOWN, "");
        let snap = keys.take();
        assert_eq!((snap.scroll, snap.nav), (0, vec![Nav::Down]));
    }

    #[test]
    fn scroll_clamps_to_the_list() {
        assert_eq!(scroll(0, -5, 100, 15), 0);
        assert_eq!(scroll(0, 8, 100, 15), 8);
        assert_eq!(scroll(80, 8, 100, 15), 85);
        assert_eq!(scroll(85, 1, 100, 15), 85);
        assert_eq!(scroll(50, 0, 10, 15), 0);
        assert_eq!(scroll(9, 0, 20, 15), 5);
        assert_eq!(scroll(3, i32::MIN, 20, 15), 0);
        assert_eq!(scroll(3, i32::MAX, 20, 15), 5);
    }

    #[test]
    fn maps_menu_keys() {
        assert_eq!(nav_of(VK_UP), Some(Nav::Up));
        assert_eq!(nav_of(VK_DOWN), Some(Nav::Down));
        assert_eq!(nav_of(VK_RETURN), Some(Nav::Enter));
        assert_eq!(nav_of(VK_ESCAPE), Some(Nav::Esc));
        assert_eq!(nav_of(0x57), None);
    }

    #[test]
    fn menu_swallows_its_keys_only_while_open() {
        let mut keys = Keys::default();
        assert!(!press(&mut keys, VK_DOWN, ""));
        assert!(keys.take().nav.is_empty());
        keys.menu_open = true;
        assert!(press(&mut keys, VK_DOWN, ""));
        assert!(press(&mut keys, VK_RETURN, ""));
        assert!(!press(&mut keys, 0x57, "w"));
        assert_eq!(keys.take().nav, vec![Nav::Down, Nav::Enter]);
        assert!(keys.take().nav.is_empty());
    }

    #[test]
    fn open_chat_wins_over_the_menu() {
        let mut keys = Keys { menu_open: true, ..Default::default() };
        press(&mut keys, VK_T, "t");
        assert!(keys.chat_open);
        press(&mut keys, VK_ESCAPE, "");
        let snap = keys.take();
        assert!(snap.nav.is_empty());
        assert!(!snap.chat_open);
    }

    #[test]
    fn caps_the_draft() {
        let mut keys = Keys::default();
        press(&mut keys, VK_T, "t");
        for _ in 0..200 {
            press(&mut keys, 0x41, "a");
        }
        assert_eq!(keys.draft.chars().count(), MAX_CHAT);
    }
}
