use crate::chat::{self, VISIBLE};
use crate::layout;
use crate::nat;

const TEXT_SCALE: f32 = 0.016;
const TITLE_SCALE: f32 = 0.019;
const CHAR_WIDTH: f32 = 0.0052;
const PAD: f32 = 0.006;
const CARET_EVERY_MS: u128 = 500;

const CHAT_X: f32 = 0.012;
const CHAT_Y: f32 = 0.03;
const CHAT_W: f32 = 0.3;
const CHAT_LINE: f32 = 0.022;
const CHAT_BACK: u32 = 0x0000_0066;
const INPUT_BACK: u32 = 0x0000_00B4;

const BOARD_W: f32 = 0.36;
const BOARD_X: f32 = 0.5 - BOARD_W / 2.0;
const BOARD_Y: f32 = 0.2;
const BOARD_HEAD: f32 = 0.036;
const BOARD_ROW: f32 = 0.026;
const BOARD_ROWS: usize = 16;
const BOARD_BACK: u32 = 0x0B0C_0EDC;
const BOARD_HEAD_BACK: u32 = 0x1A1B_1EF0;
const BOARD_STRIPE: u32 = 0xFFFF_FF0A;
const BOARD_ME_BACK: u32 = 0x3B82_F640;
const ID_COLUMN: f32 = 0.03;
const PING_COLUMN: f32 = 0.07;
const MUTED: u32 = 0x9AA0_A8FF;
const HINT_SCALE: f32 = 0.014;
const HINT: &str = "T  chat     Shift  players";

const STATUS_RIGHT: f32 = 0.988;
const STATUS_Y: f32 = 0.012;
const STATUS_SCALE: f32 = 0.015;
const STATUS_COLOR: u32 = 0xFFFF_FFC8;

const MARK: &str = "VIMP";
const MARK_SCALE: f32 = 0.017;
const MARK_Y: f32 = 0.972;
const MARK_COLOR: u32 = 0xFFFF_FFA0;

const NOTICE_W: f32 = 0.34;
const NOTICE_H: f32 = 0.085;
const NOTICE_Y: f32 = 0.4;
const NOTICE_BACK: u32 = 0x0B0C_0EE6;
const NOTICE_EDGE: u32 = 0xF2C1_4EFF;
const NOTICE_EDGE_H: f32 = 0.003;
const DOTS_EVERY_MS: u128 = 400;

fn fit(text: &str, width: f32) -> String {
    layout::truncate(text, (width / CHAR_WIDTH).floor().max(1.0) as usize)
}

pub fn wrap_rows(lines: &[(String, u32)], room: usize, keep: usize) -> Vec<(String, u32)> {
    let rows: Vec<(String, u32)> = lines.iter().flat_map(|(line, rgba)| layout::wrap(line, room).into_iter().map(move |row| (row, *rgba))).collect();
    let skip = rows.len().saturating_sub(keep);
    rows.into_iter().skip(skip).collect()
}

pub fn status_line(ping_ms: Option<u32>, players: usize) -> String {
    let ping = ping_ms.map_or("Ping --".to_string(), |ms| format!("Ping {ms} ms"));
    format!("{ping}   {players} {}", if players == 1 { "player" } else { "players" })
}

pub fn draw_status(ping_ms: Option<u32>, players: usize) {
    let line = status_line(ping_ms, players);
    text(&line, STATUS_RIGHT - layout::text_width(&line, STATUS_SCALE), STATUS_Y, STATUS_SCALE, STATUS_COLOR);
}

fn text(line: &str, x: f32, y: f32, scale: f32, rgba: u32) {
    nat::draw_text_at(line, x, y, scale, rgba, false);
}

pub fn draw_mark() {
    nat::draw_text(MARK, 0.5, MARK_Y, MARK_SCALE, MARK_COLOR);
}

const TAG_BASE: f32 = 0.0155;
const TAG_NEAR: f32 = 25.0;
const TAG_FAR: f32 = 120.0;
const TAG_BACK: u32 = 0x0000_0070;
const TAG_TEXT: u32 = 0xFFFF_FFEB;
const TAG_GAP: f32 = 0.004;

fn fade(rgba: u32, k: f32) -> u32 {
    let alpha = ((rgba & 0xFF) as f32 * k.clamp(0.0, 1.0)) as u32;
    (rgba & !0xFF) | alpha
}

pub fn draw_nametag(name: &str, x: f32, y: f32, dist: f32) {
    let near = (1.0 - dist / TAG_FAR).clamp(0.0, 1.0);
    let scale = TAG_BASE * (0.7 + 0.4 * near);
    let k = if dist <= TAG_NEAR { 1.0 } else { ((TAG_FAR - dist) / (TAG_FAR - TAG_NEAR)).clamp(0.2, 1.0) };
    let pad_x = scale * 0.75;
    let pad_y = scale * 0.3;
    let w = name.chars().count() as f32 * scale * 0.325 + pad_x * 2.0;
    let h = scale * 1.45 + pad_y * 2.0;
    let top = y - h - TAG_GAP;
    nat::draw_rect(x - w / 2.0, top, w, h, fade(TAG_BACK, k));
    nat::draw_text_at(name, x, top + pad_y, scale, fade(TAG_TEXT, k), true);
}

pub fn draw_chat(lines: &[(String, u32)], draft: Option<&str>, clock_ms: u128) {
    let height = CHAT_LINE * VISIBLE as f32 + PAD * 2.0;
    nat::draw_rect(CHAT_X, CHAT_Y, CHAT_W, height, CHAT_BACK);
    let rows = wrap_rows(lines, ((CHAT_W - PAD * 2.0) / CHAR_WIDTH) as usize, VISIBLE);
    let first = VISIBLE.saturating_sub(rows.len());
    for (index, (line, rgba)) in rows.iter().enumerate() {
        let y = CHAT_Y + PAD + CHAT_LINE * (first + index) as f32;
        text(line, CHAT_X + PAD, y, TEXT_SCALE, *rgba);
    }
    let y = CHAT_Y + height + PAD / 2.0;
    let Some(draft) = draft else {
        text(HINT, CHAT_X + PAD, y, HINT_SCALE, MUTED);
        return;
    };
    nat::draw_rect(CHAT_X, y, CHAT_W, CHAT_LINE + PAD, INPUT_BACK);
    let caret = if (clock_ms / CARET_EVERY_MS).is_multiple_of(2) { "_" } else { "" };
    let shown = format!("Say: {draft}{caret}");
    let room = ((CHAT_W - PAD * 2.0) / CHAR_WIDTH) as usize;
    let tail: String = if shown.chars().count() > room { shown.chars().skip(shown.chars().count() - room).collect() } else { shown };
    text(&tail, CHAT_X + PAD, y + PAD / 2.0, TEXT_SCALE, chat::WHITE);
}

pub struct BoardRow {
    pub id: u32,
    pub name: String,
    pub ping: Option<String>,
    pub is_me: bool,
}

pub const BOARD_OTHERS: usize = BOARD_ROWS - 1;

pub fn board_footer(shown_from: usize, shown: usize, others: usize) -> Option<String> {
    (others > BOARD_OTHERS).then(|| format!("{}-{} of {others}   PgUp/PgDn", shown_from + 1, shown_from + shown))
}

pub fn board_window(rows: &[BoardRow], offset: usize) -> (Vec<&BoardRow>, usize) {
    let others = rows.len().saturating_sub(1);
    let from = offset.min(others.saturating_sub(BOARD_OTHERS));
    let list = rows.iter().take(1).chain(rows.iter().skip(1 + from).take(BOARD_OTHERS)).collect();
    (list, from)
}

pub fn draw_scoreboard(server: &str, rows: &[BoardRow], total: usize, offset: usize) {
    let (shown, from) = board_window(rows, offset);
    let footer = board_footer(from, shown.len().saturating_sub(1), rows.len().saturating_sub(1));
    let body = BOARD_ROW * (shown.len() + 1 + usize::from(footer.is_some())) as f32;
    nat::draw_rect(BOARD_X, BOARD_Y, BOARD_W, BOARD_HEAD + body + PAD, BOARD_BACK);
    nat::draw_rect(BOARD_X, BOARD_Y, BOARD_W, BOARD_HEAD, BOARD_HEAD_BACK);

    let count = format!("{total} {}", if total == 1 { "player" } else { "players" });
    let count_x = BOARD_X + BOARD_W - PAD - CHAR_WIDTH * count.chars().count() as f32;
    text(&fit(server, count_x - BOARD_X - PAD * 3.0), BOARD_X + PAD * 1.5, BOARD_Y + PAD, TITLE_SCALE, chat::WHITE);
    text(&count, count_x, BOARD_Y + PAD * 1.3, TEXT_SCALE, MUTED);

    let name_x = BOARD_X + PAD * 1.5 + ID_COLUMN;
    let ping_x = BOARD_X + BOARD_W - PAD * 1.5 - PING_COLUMN;
    let mut y = BOARD_Y + BOARD_HEAD + PAD / 2.0;
    text("#", BOARD_X + PAD * 1.5, y, TEXT_SCALE, MUTED);
    text("Player", name_x, y, TEXT_SCALE, MUTED);
    text("Ping", ping_x, y, TEXT_SCALE, MUTED);
    y += BOARD_ROW;

    for (index, row) in shown.iter().enumerate() {
        if row.is_me {
            nat::draw_rect(BOARD_X, y - PAD / 3.0, BOARD_W, BOARD_ROW, BOARD_ME_BACK);
        } else if index % 2 == 1 {
            nat::draw_rect(BOARD_X, y - PAD / 3.0, BOARD_W, BOARD_ROW, BOARD_STRIPE);
        }
        text(&row.id.to_string(), BOARD_X + PAD * 1.5, y, TEXT_SCALE, MUTED);
        text(&fit(&row.name, ping_x - name_x - PAD), name_x, y, TEXT_SCALE, chat::WHITE);
        text(row.ping.as_deref().unwrap_or("–"), ping_x, y, TEXT_SCALE, if row.ping.is_some() { chat::WHITE } else { MUTED });
        y += BOARD_ROW;
    }
    if let Some(footer) = footer {
        text(&footer, name_x, y, TEXT_SCALE, MUTED);
    }
}

pub fn dots(clock_ms: u128) -> &'static str {
    ["", ".", "..", "..."][((clock_ms / DOTS_EVERY_MS) % 4) as usize]
}

pub fn draw_notice(title: &str, detail: &str, edge: Option<u32>) {
    let x = 0.5 - NOTICE_W / 2.0;
    nat::draw_rect(x, NOTICE_Y, NOTICE_W, NOTICE_H, NOTICE_BACK);
    nat::draw_rect(x, NOTICE_Y, NOTICE_W, NOTICE_EDGE_H, edge.unwrap_or(NOTICE_EDGE));
    nat::draw_text_at(&fit(title, NOTICE_W - PAD * 2.0), 0.5, NOTICE_Y + PAD * 2.0, TITLE_SCALE, chat::WHITE, true);
    nat::draw_text_at(&fit(detail, NOTICE_W - PAD * 2.0), 0.5, NOTICE_Y + PAD * 2.0 + 0.03, TEXT_SCALE, MUTED, true);
}

#[cfg(test)]
mod tests {
    use super::{board_footer, board_window, dots, fit, status_line, wrap_rows, BoardRow, BOARD_OTHERS};

    #[test]
    fn animates_the_dots() {
        assert_eq!(dots(0), "");
        assert_eq!(dots(1300), "...");
        assert_eq!(dots(1700), "");
    }


    #[test]
    fn wraps_chat_lines_and_keeps_the_last_rows() {
        let lines = vec![("aaa bbb ccc".to_string(), 1), ("ddd".to_string(), 2)];
        assert_eq!(wrap_rows(&lines, 7, 10), vec![("aaa bbb".to_string(), 1), ("ccc".to_string(), 1), ("ddd".to_string(), 2)]);
        assert_eq!(wrap_rows(&lines, 7, 2), vec![("ccc".to_string(), 1), ("ddd".to_string(), 2)]);
    }

    fn rows(n: u32) -> Vec<BoardRow> {
        (0..n).map(|id| BoardRow { id, name: format!("p{id}"), ping: None, is_me: id == 0 }).collect()
    }

    #[test]
    fn board_window_pins_me_and_scrolls_the_rest() {
        let all = rows(40);
        let (list, from) = board_window(&all, 0);
        assert_eq!((list.len(), list[0].id, list[1].id, from), (BOARD_OTHERS + 1, 0, 1, 0));
        let (list, from) = board_window(&all, 10);
        assert_eq!((list[0].id, list[1].id, from), (0, 11, 10));
        let (list, from) = board_window(&all, 500);
        assert_eq!((list.last().unwrap().id, from), (39, 39 - BOARD_OTHERS));
        let few = rows(5);
        let (list, from) = board_window(&few, 3);
        assert_eq!((list.len(), from), (5, 0));
        assert!(board_window(&[], 0).0.is_empty());
    }

    #[test]
    fn board_footer_only_when_scrollable() {
        assert_eq!(board_footer(0, 15, 15), None);
        assert_eq!(board_footer(0, 15, 39).as_deref(), Some("1-15 of 39   PgUp/PgDn"));
        assert_eq!(board_footer(24, 15, 39).as_deref(), Some("25-39 of 39   PgUp/PgDn"));
    }

    #[test]
    fn status_text() {
        assert_eq!(status_line(Some(32), 5), "Ping 32 ms   5 players");
        assert_eq!(status_line(None, 1), "Ping --   1 player");
    }

    #[test]
    fn cuts_long_text_to_the_box() {
        assert_eq!(fit("short", 0.3), "short");
        let cut = fit(&"x".repeat(200), 0.052);
        assert_eq!(cut.chars().count(), 10);
        assert!(cut.ends_with('…'));
    }
}
