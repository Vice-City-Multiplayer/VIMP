use std::collections::VecDeque;
use std::time::{Duration, Instant};

pub const WHITE: u32 = 0xFFFF_FFFF;
pub const SYSTEM: u32 = 0xF2C1_4EFF;
pub const ERROR: u32 = 0xFF6B_6BFF;
pub const VISIBLE: usize = 8;

const KEEP: usize = 50;
const SHOW_FOR: Duration = Duration::from_secs(12);
const FADE: Duration = Duration::from_secs(2);

struct Line {
    text: String,
    rgba: u32,
    at: Instant,
}

#[derive(Default)]
pub struct ChatLog {
    lines: VecDeque<Line>,
}

pub fn with_alpha(rgba: u32, alpha: f32) -> u32 {
    let a = ((rgba & 0xff) as f32 * alpha.clamp(0.0, 1.0)).round() as u32;
    (rgba & !0xff) | a
}

impl ChatLog {
    pub fn push(&mut self, text: String, rgba: u32, now: Instant) {
        self.lines.push_back(Line { text, rgba, at: now });
        while self.lines.len() > KEEP {
            self.lines.pop_front();
        }
    }

    pub fn visible(&self, now: Instant, open: bool) -> Vec<(String, u32)> {
        let skip = self.lines.len().saturating_sub(VISIBLE);
        self.lines
            .iter()
            .skip(skip)
            .filter_map(|line| {
                if open {
                    return Some((line.text.clone(), line.rgba));
                }
                let age = now.saturating_duration_since(line.at);
                if age >= SHOW_FOR {
                    return None;
                }
                let left = SHOW_FOR - age;
                let alpha = if left < FADE { left.as_secs_f32() / FADE.as_secs_f32() } else { 1.0 };
                Some((line.text.clone(), with_alpha(line.rgba, alpha)))
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_last_lines() {
        let now = Instant::now();
        let mut log = ChatLog::default();
        for n in 0..20 {
            log.push(format!("line {n}"), WHITE, now);
        }
        let shown = log.visible(now, true);
        assert_eq!(shown.len(), VISIBLE);
        assert_eq!(shown.last().unwrap().0, "line 19");
    }

    #[test]
    fn fades_old_lines_while_closed() {
        let start = Instant::now();
        let mut log = ChatLog::default();
        log.push("old".into(), WHITE, start);
        assert_eq!(log.visible(start + Duration::from_secs(11), false)[0].1 & 0xff, 0x80);
        assert!(log.visible(start + Duration::from_secs(13), false).is_empty());
        assert_eq!(log.visible(start + Duration::from_secs(13), true)[0].1, WHITE);
    }
}
