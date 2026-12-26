pub mod server;
use serde_json::Value;
pub type Result<T = ()> = std::result::Result<T, Box<dyn std::error::Error>>;
pub const BASE: &str = "https://plusvibeapi.ru";
pub fn reels() -> Vec<Value> {
    let js = include_str!("../reels.js");
    serde_json::from_str(&js[js.find('[').unwrap()..=js.rfind(']').unwrap()])
        .expect("Некорректные шаблоны")
}
pub fn valid_job(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
}
