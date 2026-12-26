use crate::{BASE, valid_job};
use axum::{
    Router,
    body::Bytes,
    extract::{Request, State},
    http::{HeaderMap, HeaderValue, StatusCode, Uri},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use reqwest::Client;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tower_http::services::ServeFile;

/// Не больше 60 запросов к прокси за минуту на процесс: защита от цикла в интерфейсе,
/// который выкачивает квоту провайдера. Как в cli.js.
const RATE_LIMIT: u32 = 60;
const RATE_WINDOW: Duration = Duration::from_secs(60);
const MAX_PROMPT: usize = 20_000;
const MAX_OPTS: usize = 100_000;

#[derive(Clone)]
struct AppState {
    client: Client,
    rate: Arc<Mutex<RateWindow>>,
}

struct RateWindow {
    start: Instant,
    count: u32,
    limit: u32,
}

impl RateWindow {
    fn new(limit: u32) -> Self {
        Self {
            start: Instant::now(),
            count: 0,
            limit,
        }
    }

    /// `None` — запрос разрешён, `Some(секунд)` — сколько ждать до следующего окна.
    fn take(&mut self) -> Option<u64> {
        let now = Instant::now();
        let elapsed = now.duration_since(self.start);
        if elapsed >= RATE_WINDOW {
            self.start = now;
            self.count = 0;
        }
        self.count += 1;
        if self.count <= self.limit {
            return None;
        }
        let left = RATE_WINDOW.saturating_sub(now.duration_since(self.start));
        Some(left.as_secs().max(1))
    }
}

/// Контракт тела задания: только `{model, prompt, opts}` с разумными длинами,
/// чтобы мусор не уходил провайдеру (и не списывал деньги за отказ).
fn task_problem(body: &[u8]) -> std::result::Result<(), &'static str> {
    let payload: serde_json::Value =
        serde_json::from_slice(body).map_err(|_| "тело запроса — не JSON")?;
    let task = payload.as_object().ok_or("ожидался объект")?;
    let model = task
        .get("model")
        .and_then(|v| v.as_str())
        .unwrap_or_default();
    if model.trim().is_empty() || model.chars().count() > 200 {
        return Err("model: строка 1..200");
    }
    let prompt = task
        .get("prompt")
        .and_then(|v| v.as_str())
        .unwrap_or_default();
    if prompt.trim().is_empty() || prompt.chars().count() > MAX_PROMPT {
        return Err("prompt: строка 1..20000");
    }
    let opts = task.get("opts").ok_or("opts: объект")?;
    if !opts.is_object() {
        return Err("opts: объект");
    }
    if opts.to_string().len() > MAX_OPTS {
        return Err("opts: не больше 100 КБ");
    }
    Ok(())
}

async fn guard(State(host): State<String>, req: Request, next: Next) -> Response {
    let h = req.headers();
    if !h.get("host").is_some_and(|v| v == host.as_str())
        || h.get("origin")
            .is_some_and(|v| v != format!("http://{host}").as_str())
    {
        return StatusCode::FORBIDDEN.into_response();
    }
    let mut response = next.run(req).await;
    let h = response.headers_mut();
    h.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    h.insert("x-frame-options", HeaderValue::from_static("DENY"));
    h.insert(
        "cross-origin-resource-policy",
        HeaderValue::from_static("same-origin"),
    );
    h.insert(
        "content-security-policy",
        HeaderValue::from_static("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self' blob: https:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"),
    );
    h.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    h.insert("x-xss-protection", HeaderValue::from_static("0"));
    h.insert(
        "permissions-policy",
        HeaderValue::from_static("camera=(), microphone=(), geolocation=(), payment=(), usb=()"),
    );
    h.insert(
        "cross-origin-opener-policy",
        HeaderValue::from_static("same-origin"),
    );
    response
}

async fn proxy(
    State(app): State<AppState>,
    uri: Uri,
    h: HeaderMap,
    body: Bytes,
) -> Result<Response, StatusCode> {
    let wait = {
        let mut window = app
            .rate
            .lock()
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
        window.take()
    };
    if let Some(secs) = wait {
        let mut response = StatusCode::TOO_MANY_REQUESTS.into_response();
        if let Ok(value) = HeaderValue::try_from(secs.to_string()) {
            response.headers_mut().insert("retry-after", value);
        }
        return Ok(response);
    }
    let client = app.client;
    let path = uri
        .path()
        .strip_prefix("/plus")
        .ok_or(StatusCode::NOT_FOUND)?;
    if let Some(id) = path.strip_prefix("/api/media/jobs/")
        && !valid_job(id)
    {
        return Err(StatusCode::NOT_FOUND);
    }
    let submit = path == "/api/media/generate";
    let url = format!("{BASE}{path}");
    let mut request = if submit {
        if !h.contains_key("origin")
            || !h
                .get("content-type")
                .is_some_and(|v| v == "application/json")
        {
            return Err(StatusCode::FORBIDDEN);
        }
        if let Err(problem) = task_problem(&body) {
            return Ok((StatusCode::BAD_REQUEST, problem).into_response());
        }
        client
            .post(url)
            .header("content-type", "application/json")
            .body(body)
    } else {
        client.get(url)
    };
    if path != "/api/media-catalog" {
        let token = h
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.strip_prefix("Bearer "))
            .filter(|s| !s.is_empty() && !s.contains(char::is_whitespace))
            .ok_or(StatusCode::FORBIDDEN)?;
        if h.get("sec-fetch-site").is_some_and(|v| v == "cross-site") {
            return Err(StatusCode::FORBIDDEN);
        }
        request = request.bearer_auth(token);
    }
    let result = request.send().await.map_err(|_| StatusCode::BAD_GATEWAY)?;
    if result.status().is_redirection() {
        return Err(StatusCode::BAD_GATEWAY);
    }
    Ok((
        result.status(),
        [
            ("content-type", "application/json"),
            ("cache-control", "no-store"),
        ],
        result.bytes().await.map_err(|_| StatusCode::BAD_GATEWAY)?,
    )
        .into_response())
}

pub async fn desktop(root: std::path::PathBuf, listener: std::net::TcpListener) -> crate::Result {
    let host = listener.local_addr()?.to_string();
    let listener = tokio::net::TcpListener::from_std(listener)?;
    let client = Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(85))
        .build()?;
    axum::serve(listener, app(host, client, &root)).await?;
    Ok(())
}

fn studio_files() -> Vec<String> {
    serde_json::from_str(include_str!("../studio-files.json"))
        .expect("Некорректный список файлов студии")
}

fn app(host: String, client: Client, root: &std::path::Path) -> Router {
    app_with(host, client, root, RATE_LIMIT)
}

fn app_with(host: String, client: Client, root: &std::path::Path, limit: u32) -> Router {
    let state = AppState {
        client,
        rate: Arc::new(Mutex::new(RateWindow::new(limit))),
    };
    let mut router = Router::new().route_service("/", ServeFile::new(root.join("index.html")));
    for file in studio_files() {
        router = router.route_service(&format!("/{file}"), ServeFile::new(root.join(file)));
    }
    for reel in crate::reels() {
        let id = reel["id"].as_str().unwrap_or_default();
        let file = format!("clips/{id}.webm");
        router = router.route_service(&format!("/{file}"), ServeFile::new(root.join(file)));
    }
    router
        .route("/plus/api/media-catalog", get(proxy))
        .route("/plus/api/media/generate", post(proxy))
        .route("/plus/api/media/jobs/{id}", get(proxy))
        .layer(axum::extract::DefaultBodyLimit::max(1048576))
        .layer(middleware::from_fn_with_state(host, guard))
        .with_state(state)
}

pub async fn serve(port: u16, client: Client) -> crate::Result {
    if port == 0 {
        return Err("Неверный порт".into());
    }
    let host = format!("127.0.0.1:{port}");
    let listener = tokio::net::TcpListener::bind(&host).await?;
    println!("FrameFizz: http://{host}/");
    axum::serve(listener, app(host, client, std::path::Path::new("."))).await?;
    Ok(())
}

#[tokio::test]
async fn local_studio() {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let host = listener.local_addr().unwrap().to_string();
    let base = format!("http://{host}");
    let client = Client::builder().no_proxy().build().unwrap();
    let router = app(host, client.clone(), std::path::Path::new("."));
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    let clip = client
        .get(format!("{base}/clips/cats.webm"))
        .header("range", "bytes=0-20")
        .send()
        .await
        .unwrap();
    assert_eq!(clip.status(), 206);
    assert_eq!(clip.bytes().await.unwrap().len(), 21);
    assert_eq!(
        client
            .get(format!("{base}/Cargo.toml"))
            .send()
            .await
            .unwrap()
            .status(),
        404
    );
    assert_eq!(
        client
            .get(&base)
            .header("origin", "https://example.org")
            .send()
            .await
            .unwrap()
            .status(),
        403
    );
    assert_eq!(
        client
            .post(format!("{base}/plus/api/media/generate"))
            .send()
            .await
            .unwrap()
            .status(),
        403
    );
}

#[tokio::test]
async fn proxy_rails() {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let host = listener.local_addr().unwrap().to_string();
    let base = format!("http://{host}");
    let client = Client::builder().no_proxy().build().unwrap();
    let root = std::path::Path::new(".");
    let router = app_with(host.clone(), client.clone(), root, 60);
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });

    let page = client.get(&base).send().await.unwrap();
    assert_eq!(
        page.headers()["permissions-policy"],
        "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
    );
    assert_eq!(page.headers()["cross-origin-opener-policy"], "same-origin");

    // тело без prompt должно отбиваться до прокси
    let bad = client
        .post(format!("{base}/plus/api/media/generate"))
        .header("origin", format!("http://{host}"))
        .header("content-type", "application/json")
        .header("authorization", "Bearer test")
        .body("{\"model\":\"m\"}")
        .send()
        .await
        .unwrap();
    assert_eq!(bad.status(), 400);
}

#[tokio::test]
async fn rate_limit_window() {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let host = listener.local_addr().unwrap().to_string();
    let base = format!("http://{host}");
    let client = Client::builder().no_proxy().build().unwrap();
    let root = std::path::Path::new(".");
    let router = app_with(host, client.clone(), root, 1);
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });

    let first = client
        .get(format!("{base}/plus/api/media-catalog"))
        .send()
        .await
        .unwrap();
    assert_ne!(first.status(), 429, "первый проходит");
    let second = client
        .get(format!("{base}/plus/api/media-catalog"))
        .send()
        .await
        .unwrap();
    assert_eq!(second.status(), 429, "второй отбит");
    assert!(second.headers().contains_key("retry-after"));
    let page = client.get(&base).send().await.unwrap();
    assert_eq!(page.status(), 200, "статика не под лимитом");
}
