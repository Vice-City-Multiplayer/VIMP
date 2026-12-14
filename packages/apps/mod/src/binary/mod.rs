mod bytes;
mod client;
#[cfg(test)]
mod emit;
mod extras;
mod fields;
mod frame;
mod link;
mod quant;
mod server;
mod state;
mod vehicle;

#[cfg(test)]
mod tests;

use client::write_client_message;
pub use frame::is_binary;
pub use link::Link;

const BINARY_VERSION: u64 = 2;

pub fn negotiated(welcome: &[u8]) -> bool {
    serde_json::from_slice::<serde_json::Value>(welcome).is_ok_and(|v| v.get("bin").and_then(|b| b.as_u64()) == Some(BINARY_VERSION))
}

pub fn hot_message(message: &serde_json::Value) -> Option<Vec<u8>> {
    write_client_message(message.as_object()?)
}
