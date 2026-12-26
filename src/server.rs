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
use tower_http::services::ServeFile;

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
    response
}

async fn proxy(
    State(client): State<Client>,
    uri: Uri,
    h: HeaderMap,
    body: Bytes,
) -> Result<Response, StatusCode> {
    let path = uri
        .path()
        .strip_prefix("/plus")
        .ok_or(StatusCode::NOT_FOUND)?;
    if let Some(id) = path.strip_prefix("/api/media/jobs/") {
        if !valid_job(id) {
            return Err(StatusCode::NOT_FOUND);
        }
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
        .with_state(client)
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
