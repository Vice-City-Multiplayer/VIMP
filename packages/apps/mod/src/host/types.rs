#[repr(C)]
#[derive(Clone, Copy, Default, PartialEq, Eq, Debug, Hash)]
pub struct Ent {
    pub a: u64,
    pub b: u64,
}

impl Ent {
    pub const NULL: Ent = Ent { a: 0, b: 0 };
    pub fn is_null(&self) -> bool {
        self.a == 0 && self.b == 0
    }
}

#[repr(C, align(16))]
#[derive(Clone, Copy, Default, Debug)]
pub struct V4 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub w: f32,
}
