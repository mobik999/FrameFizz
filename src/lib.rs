pub mod server;
use serde_json::Value;
pub type Result<T = ()> = std::result::Result<T, Box<dyn std::error::Error>>;
pub const BASE: &str = "https://plusvibeapi.ru";
pub fn reels() -> Vec<Value> {
    serde_json::from_str(include_str!("../reels.json")).expect("Некорректные шаблоны")
}
pub fn valid_job(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
}
