const MAX_SAFE: u64 = (1 << 53) - 1;
const CONTINUE: u8 = 0x80;
const PAYLOAD: u8 = 0x7f;

#[derive(Default)]
pub struct Writer {
    bytes: Vec<u8>,
}

impl Writer {
    pub fn new() -> Writer {
        Writer::default()
    }

    pub fn len(&self) -> usize {
        self.bytes.len()
    }

    pub fn u8(&mut self, value: u8) {
        self.bytes.push(value);
    }

    pub fn u16(&mut self, value: u16) {
        self.bytes.extend_from_slice(&value.to_le_bytes());
    }

    pub fn i24(&mut self, value: i64) -> Option<()> {
        if !(-0x80_0000..=0x7f_ffff).contains(&value) {
            return None;
        }
        self.bytes.extend_from_slice(&(value as i32).to_le_bytes()[..3]);
        Some(())
    }

    pub fn varint(&mut self, mut value: u64) {
        while value >= u64::from(CONTINUE) {
            self.bytes.push((value as u8 & PAYLOAD) | CONTINUE);
            value >>= 7;
        }
        self.bytes.push(value as u8);
    }

    pub fn zigzag(&mut self, value: i64) {
        self.varint(if value < 0 { (-value as u64) * 2 - 1 } else { value as u64 * 2 });
    }

    pub fn raw(&mut self, bytes: &[u8]) {
        self.bytes.extend_from_slice(bytes);
    }

    pub fn text(&mut self, value: &str) {
        self.varint(value.len() as u64);
        self.raw(value.as_bytes());
    }

    pub fn patch(&mut self, at: usize, value: u8) {
        self.bytes[at] = value;
    }

    pub fn into_bytes(self) -> Vec<u8> {
        self.bytes
    }
}

pub struct Reader<'a> {
    data: &'a [u8],
    at: usize,
}

impl<'a> Reader<'a> {
    pub fn new(data: &'a [u8], at: usize) -> Reader<'a> {
        Reader { data, at }
    }

    pub fn left(&self) -> usize {
        self.data.len().saturating_sub(self.at)
    }

    pub fn u8(&mut self) -> Option<u8> {
        let byte = *self.data.get(self.at)?;
        self.at += 1;
        Some(byte)
    }

    pub fn u16(&mut self) -> Option<u16> {
        let low = u16::from(self.u8()?);
        Some(low | (u16::from(self.u8()?) << 8))
    }

    pub fn i24(&mut self) -> Option<i64> {
        let raw = i32::from(self.u8()?) | (i32::from(self.u8()?) << 8) | (i32::from(self.u8()?) << 16);
        Some(i64::from((raw << 8) >> 8))
    }

    pub fn big(&mut self) -> Option<u64> {
        let mut value = 0u64;
        for count in 0..10 {
            let byte = self.u8()?;
            let part = u64::from(byte & PAYLOAD);
            if count == 9 && part > 1 {
                return None;
            }
            value |= part << (7 * count);
            if byte & CONTINUE == 0 {
                return Some(value);
            }
        }
        None
    }

    pub fn small(&mut self) -> Option<u64> {
        let mut value = 0u64;
        for count in 0..8 {
            let byte = self.u8()?;
            value |= u64::from(byte & PAYLOAD) << (7 * count);
            if byte & CONTINUE == 0 {
                return (value <= MAX_SAFE).then_some(value);
            }
        }
        None
    }

    pub fn u32(&mut self) -> Option<u32> {
        u32::try_from(self.small()?).ok()
    }

    pub fn zigzag(&mut self) -> Option<i64> {
        let value = self.small()?;
        Some(if value % 2 == 1 { -(value.div_ceil(2) as i64) } else { (value / 2) as i64 })
    }

    pub fn bytes(&mut self, count: usize) -> Option<&'a [u8]> {
        let end = self.at.checked_add(count)?;
        let slice = self.data.get(self.at..end)?;
        self.at = end;
        Some(slice)
    }

    pub fn text(&mut self, max: usize) -> Option<String> {
        let length = usize::try_from(self.small()?).ok()?;
        if length > max {
            return None;
        }
        String::from_utf8(self.bytes(length)?.to_vec()).ok()
    }
}
