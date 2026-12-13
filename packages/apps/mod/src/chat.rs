use std::collections::VecDeque;
pub const WHITE: u32 = 0xFFFF_FFFF;
pub const SYSTEM: u32 = 0xFFD5_4FFF;
pub const ERROR: u32 = 0xFF5A_5AFF;
pub const VISIBLE: usize = 10;

const KEEP: usize = 50;

struct Line {
    text: String,
    rgba: u32,
}

#[derive(Default)]
pub struct ChatLog {
    lines: VecDeque<Line>,
}

impl ChatLog {
    pub fn push(&mut self, text: String, rgba: u32) {
        self.lines.push_back(Line { text, rgba });
        while self.lines.len() > KEEP {
            self.lines.pop_front();
        }
    }

    pub fn visible(&self) -> Vec<(String, u32)> {
        let skip = self.lines.len().saturating_sub(VISIBLE);
        self.lines.iter().skip(skip).map(|line| (line.text.clone(), line.rgba)).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_last_lines() {
        let mut log = ChatLog::default();
        for n in 0..20 {
            log.push(format!("line {n}"), WHITE);
        }
        let shown = log.visible();
        assert_eq!(shown.len(), VISIBLE);
        assert_eq!(shown.last().unwrap().0, "line 19");
    }

    #[test]
    fn keeps_old_lines_on_screen() {
        let mut log = ChatLog::default();
        log.push("old".into(), WHITE);
        assert_eq!(log.visible(), vec![("old".to_string(), WHITE)]);
    }
}
