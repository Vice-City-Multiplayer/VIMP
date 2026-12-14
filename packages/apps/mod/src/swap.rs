use crate::nat::Call;
use std::time::{Duration, Instant};

pub const SWAP_TIMEOUT: Duration = Duration::from_secs(6);

mod id {
    pub const GET_PLAYER_INDEX: u64 = 0x26A8372BB81C7A4F;
    pub const SET_PLAYER_MODEL: u64 = 0x895CEAF912BFC7FF;
    pub const REQUEST_MODEL: u64 = 0x9DB903CF05D701C5;
    pub const HAS_MODEL_LOADED: u64 = 0x622A2E49ED7C4747;
    pub const IS_MODEL_VALID: u64 = 0xF848F103C6D37271;
    pub const IS_MODEL_A_PED: u64 = 0x292E82253C0F6216;
    pub const SET_MODEL_AS_NO_LONGER_NEEDED: u64 = 0xD742B065B5269106;
}

#[derive(Debug, PartialEq)]
pub enum Progress {
    Waiting,
    Ready,
    TimedOut,
}

pub fn progress(loaded: bool, started: Instant, now: Instant) -> Progress {
    if loaded {
        Progress::Ready
    } else if now.saturating_duration_since(started) >= SWAP_TIMEOUT {
        Progress::TimedOut
    } else {
        Progress::Waiting
    }
}

pub fn usable(model: u64) -> bool {
    model != 0 && Call::new(id::IS_MODEL_VALID).u(model).run().bool() && Call::new(id::IS_MODEL_A_PED).u(model).run().bool()
}

pub fn request(model: u64) {
    Call::new(id::REQUEST_MODEL).u(model).b(true).run();
}

pub fn loaded(model: u64) -> bool {
    Call::new(id::HAS_MODEL_LOADED).u(model).run().bool()
}

pub fn set_player_model(model: u64) {
    let player = Call::new(id::GET_PLAYER_INDEX).run().i32();
    Call::new(id::SET_PLAYER_MODEL).i(player).u(model).b(false).run();
    Call::new(id::SET_MODEL_AS_NO_LONGER_NEEDED).u(model).run();
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::host::fake::{with_host, Fake};

    #[test]
    fn waits_then_gives_up() {
        let t0 = Instant::now();
        assert_eq!(progress(false, t0, t0), Progress::Waiting);
        assert_eq!(progress(true, t0, t0), Progress::Ready);
        assert_eq!(progress(false, t0, t0 + SWAP_TIMEOUT), Progress::TimedOut);
    }

    #[test]
    fn unknown_models_are_not_usable() {
        with_host(Fake::new(), |_| {
            assert!(!usable(0));
            assert!(!usable(5));
        });
    }

    #[test]
    fn swapping_runs_three_natives() {
        with_host(Fake::new(), |f| {
            set_player_model(0xab);
            assert_eq!(f.calls.lock().unwrap().inits, vec![id::GET_PLAYER_INDEX, id::SET_PLAYER_MODEL, id::SET_MODEL_AS_NO_LONGER_NEEDED]);
        });
    }
}
