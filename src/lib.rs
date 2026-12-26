pub mod server;
use serde_json::Value;

/// Ошибки CLI и сервера.
///
/// Раньше здесь был `Box<dyn Error>`: любой сбой превращался в строку, и вызывающий код
/// не мог отличить сетевой отказ от кривого JSON. Теперь варианты явные, а `Display`
/// печатает то, что человек прочитает, а не внутренности библиотеки.
#[derive(Debug)]
pub enum Error {
    Io(std::io::Error),
    Http(reqwest::Error),
    Json(serde_json::Error),
    Addr(std::net::AddrParseError),
    Number(std::num::ParseIntError),
    Msg(String),
}

impl Error {
    /// Ошибка с текстом для человека — то, что раньше делалось через `.into()`.
    pub fn msg(text: impl Into<String>) -> Self {
        Self::Msg(text.into())
    }
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Io(e) => write!(f, "{e}"),
            Self::Http(e) => write!(f, "{e}"),
            Self::Json(_) => f.write_str("Некорректный JSON"),
            Self::Addr(_) => f.write_str("Неверный адрес"),
            Self::Number(_) => f.write_str("Неверное число"),
            Self::Msg(text) => f.write_str(text),
        }
    }
}

impl std::error::Error for Error {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Io(e) => Some(e),
            Self::Http(e) => Some(e),
            Self::Json(e) => Some(e),
            Self::Addr(e) => Some(e),
            Self::Number(e) => Some(e),
            Self::Msg(_) => None,
        }
    }
}

impl From<std::io::Error> for Error {
    fn from(e: std::io::Error) -> Self {
        Self::Io(e)
    }
}
impl From<reqwest::Error> for Error {
    fn from(e: reqwest::Error) -> Self {
        Self::Http(e)
    }
}
impl From<serde_json::Error> for Error {
    fn from(e: serde_json::Error) -> Self {
        Self::Json(e)
    }
}
impl From<std::net::AddrParseError> for Error {
    fn from(e: std::net::AddrParseError) -> Self {
        Self::Addr(e)
    }
}
impl From<std::num::ParseIntError> for Error {
    fn from(e: std::num::ParseIntError) -> Self {
        Self::Number(e)
    }
}
impl From<String> for Error {
    fn from(text: String) -> Self {
        Self::Msg(text)
    }
}
impl From<&str> for Error {
    fn from(text: &str) -> Self {
        Self::Msg(text.to_string())
    }
}

pub type Result<T = ()> = std::result::Result<T, Error>;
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_error_is_readable() {
        let bad = serde_json::from_str::<Value>("{").unwrap_err();
        assert_eq!(Error::Json(bad).to_string(), "Некорректный JSON");
        let bad = serde_json::from_str::<Value>("{").unwrap_err();
        assert!(Error::Json(bad).source().is_some(), "у JSON-ошибки есть источник");
    }

    #[test]
    fn message_keeps_its_text() {
        let error = Error::msg("Задайте PLUSVIBE_API_KEY");
        assert_eq!(error.to_string(), "Задайте PLUSVIBE_API_KEY");
        assert!(error.source().is_none(), "у текстовой ошибки нет источника");
        assert_eq!(Error::from("короткий текст").to_string(), "короткий текст");
        assert_eq!(Error::from(String::from("из String")).to_string(), "из String");
    }
}
