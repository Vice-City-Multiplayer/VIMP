use crate::chat::{self, with_alpha};
use crate::nat;

const CHAT_X: f32 = 0.012;
const CHAT_TOP: f32 = 0.02;
const CHAT_LINE: f32 = 0.026;
const CHAT_SCALE: f32 = 0.32;
const SHADOW: f32 = 0.0012;
const SHADOW_RGBA: u32 = 0x0000_00B0;
const CARET_EVERY_MS: u128 = 500;

const BOARD_X: f32 = 0.5;
const BOARD_TOP: f32 = 0.2;
const BOARD_LINE: f32 = 0.03;
const BOARD_TITLE_SCALE: f32 = 0.42;
const BOARD_SCALE: f32 = 0.34;
const BOARD_ROWS: usize = 16;
const BOARD_TITLE_RGBA: u32 = 0xFFFF_FFFF;
const BOARD_ROW_RGBA: u32 = 0xE6E6_E6FF;
const BOARD_ME_RGBA: u32 = 0x8FD1_FFFF;

fn text(line: &str, x: f32, y: f32, scale: f32, rgba: u32, centered: bool) {
    let shadow = with_alpha(SHADOW_RGBA, (rgba & 0xff) as f32 / 255.0);
    nat::draw_text_at(line, x + SHADOW, y + SHADOW, scale, shadow, centered);
    nat::draw_text_at(line, x, y, scale, rgba, centered);
}

pub fn draw_chat(lines: &[(String, u32)], draft: Option<&str>, clock_ms: u128) {
    let mut y = CHAT_TOP;
    for (line, rgba) in lines {
        text(line, CHAT_X, y, CHAT_SCALE, *rgba, false);
        y += CHAT_LINE;
    }
    if let Some(draft) = draft {
        let caret = if (clock_ms / CARET_EVERY_MS).is_multiple_of(2) { "_" } else { "" };
        text(&format!("Say: {draft}{caret}"), CHAT_X, y, CHAT_SCALE, chat::WHITE, false);
    }
}

pub struct BoardRow {
    pub name: String,
    pub note: Option<String>,
    pub is_me: bool,
}

pub fn draw_scoreboard(server: &str, rows: &[BoardRow]) {
    let title = format!("{server}  ·  {} {}", rows.len(), if rows.len() == 1 { "player" } else { "players" });
    text(&title, BOARD_X, BOARD_TOP, BOARD_TITLE_SCALE, BOARD_TITLE_RGBA, true);
    let mut y = BOARD_TOP + BOARD_LINE * 1.6;
    for row in rows.iter().take(BOARD_ROWS) {
        let line = match &row.note {
            Some(note) => format!("{}  ({note})", row.name),
            None => row.name.clone(),
        };
        text(&line, BOARD_X, y, BOARD_SCALE, if row.is_me { BOARD_ME_RGBA } else { BOARD_ROW_RGBA }, true);
        y += BOARD_LINE;
    }
    if rows.len() > BOARD_ROWS {
        text(&format!("and {} more", rows.len() - BOARD_ROWS), BOARD_X, y, BOARD_SCALE, BOARD_ROW_RGBA, true);
    }
}
