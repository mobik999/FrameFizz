mod server;
use reqwest::Client;
use serde_json::{Value as V, json};
use std::{env, time::Duration};
type Result<T = ()> = std::result::Result<T, Box<dyn std::error::Error>>;
const BASE: &str = "https://plusvibeapi.ru";
fn reels() -> Vec<V> {
    let js = include_str!("../reels.js");
    serde_json::from_str(&js[js.find('[').unwrap()..=js.rfind(']').unwrap()])
        .expect("Некорректные шаблоны")
}
fn valid_job(id: &str) -> bool {
    !id.is_empty()
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
}
async fn api(client: &Client, path: &str, body: Option<V>) -> Result<V> {
    let url = format!("{BASE}{path}");
    let mut req = match body {
        Some(v) => client.post(url).json(&v),
        None => client.get(url),
    };
    if path != "/api/media-catalog" {
        let token = env::var("PLUSVIBE_API_KEY").unwrap_or_default();
        if token.trim().is_empty() {
            return Err("Задайте PLUSVIBE_API_KEY".into());
        }
        req = req.bearer_auth(token);
    }
    let response = req
        .send()
        .await
        .map_err(|_| "Сервис недоступен. Проверьте историю перед повторной отправкой.")?;
    if !response.status().is_success() {
        return Err(format!("Ответ сервиса: {}", response.status()).into());
    }
    Ok(response.json().await?)
}
fn model_id(m: &V) -> Option<&str> {
    m["variants"][0]["addressAs"]
        .as_str()
        .or(m["model"].as_str())
}
fn disabled(m: &V, data: &V) -> bool {
    m["displayOnly"] == true
        || m["generationAvailable"] == false
        || (m["kind"] == "video" && data["videoDisabled"] == true)
}
fn prepare(data: &V, prompt: &V) -> Result<V> {
    let id = "pixverse-v6:pixel";
    let m = data["models"]
        .as_array()
        .and_then(|list| {
            list.iter()
                .find(|m| model_id(m) == Some(id) && !disabled(m, data))
        })
        .ok_or("PixVerse V6 недоступна")?;
    let mut opts = json!({"duration":"5","quality":"720p","multi_clip":false,"audio":false,"aspect_ratio":"9:16"});
    for p in m["params"].as_array().ok_or("Нет параметров")? {
        let Some(k) = p["key"].as_str() else { continue };
        let options = p["options"].as_array();
        let choice = options.and_then(|a| {
            a.iter().find(|v| {
                matches!(
                    v.as_str(),
                    Some("text-to-video" | "TEXT_2_VIDEO" | "without-video")
                )
            })
        });
        if let Some(v) = choice {
            opts[k] = v.clone();
            continue;
        }
        if !opts[k].is_null() {
            continue;
        }
        let Some(v) = p
            .get("default")
            .filter(|v| !v.is_null())
            .or_else(|| options?.first())
        else {
            continue;
        };
        opts[k] = if p["type"] == "bool" {
            json!(v == true || v == "true")
        } else {
            json!(
                v.as_str()
                    .map(str::to_owned)
                    .unwrap_or_else(|| v.to_string())
            )
        };
    }
    if data["pricesArePlaceholder"] != true && m["priceUnavailable"] != true {
        let tier = m["tiers"].as_array().and_then(|a| {
            a.iter().find(|t| {
                t["when"].as_object().is_some_and(|w| {
                    w.iter().all(|(k, v)| {
                        let matches = |x: &V| {
                            x == &opts[k]
                                || x.as_str() == Some(opts[k].to_string().as_str())
                                || opts[k].as_str() == Some(x.to_string().as_str())
                        };
                        if let Some(arr) = v.as_array() {
                            arr.iter().any(matches)
                        } else {
                            matches(v)
                        }
                    })
                })
            })
        });
        if let Some(price) = tier
            .and_then(|t| t["priceRub"].as_f64())
            .or(m["fromRub"].as_f64())
        {
            let factor = match m["unit"].as_str() {
                Some("за секунду") if !tier.is_some_and(|t| !t["when"]["duration"].is_null()) => {
                    5.
                }
                Some("за ролик" | "за секунду") => 1.,
                _ => 0.,
            };
            if price * factor > 0. {
                eprintln!("Оценка, ₽: {:.2}", price * factor)
            }
        }
    }
    Ok(json!({"model":id,"prompt":prompt,"opts":opts}))
}
async fn run(args: &[String]) -> Result {
    let cmd = args.first().map(String::as_str).unwrap_or("serve");
    let arg = args.get(1).map(String::as_str);
    let client = Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(85))
        .build()?;
    match cmd {
        "serve" => server::serve(arg.unwrap_or("8791").parse()?, client).await?,
        "templates" => {
            for r in reels() {
                println!(
                    "{}\t{}\t{}",
                    r["id"].as_str().unwrap(),
                    r["title"].as_str().unwrap(),
                    r["category"].as_str().unwrap()
                )
            }
        }
        "models" => {
            let data = api(&client, "/api/media-catalog", None).await?;
            for m in data["models"].as_array().ok_or("Нет каталога")? {
                let Some(id) = model_id(m) else { continue };
                if arg == Some(id) {
                    let mut fields = json!({});
                    for p in m["params"].as_array().ok_or("Нет параметров")? {
                        if let Some(k) = p["key"].as_str() {
                            fields[k] = p.clone()
                        }
                    }
                    println!("{fields:#}");
                    return Ok(());
                }
                if arg.is_none() {
                    let kind = match m["kind"].as_str() {
                        Some("video") => "видео",
                        Some("image") => "изображение",
                        Some("music") => "музыка",
                        Some("audio") => "аудио",
                        Some("3d") => "3D",
                        _ => continue,
                    };
                    println!(
                        "{id}\t{kind}\t{}",
                        if disabled(m, &data) {
                            "недоступна"
                        } else {
                            m["label"].as_str().unwrap_or(id)
                        }
                    )
                }
            }
            if arg.is_some() {
                return Err("Модель не найдена".into());
            }
        }
        "account" => {
            let data = api(&client, "/v1/models", None).await?;
            for m in data["data"].as_array().ok_or("Нет списка моделей")? {
                if let Some(id) = m["id"].as_str() {
                    println!("{id}")
                }
            }
        }
        "task" => {
            let reel = reels()
                .into_iter()
                .find(|r| r["id"].as_str() == arg)
                .ok_or("Неверный шаблон")?;
            let data = api(&client, "/api/media-catalog", None).await?;
            println!("{:#}", prepare(&data, &reel["prompt"])?)
        }
        "send" => {
            if args.len() != 3 || args[2] != "--confirm-paid" {
                return Err("Требуется файл и подтверждение --confirm-paid".into());
            }
            let text = std::fs::read_to_string(&args[1])?;
            let v: V = serde_json::from_str(text.trim_start_matches('\u{feff}'))?;
            if !v["opts"].is_object()
                || ["model", "prompt"]
                    .iter()
                    .any(|k| v[*k].as_str().is_none_or(|s| s.trim().is_empty()))
            {
                return Err("Неверное задание".into());
            }
            let body = json!({"model":v["model"],"prompt":v["prompt"],"opts":v["opts"]});
            let reply = api(&client, "/api/media/generate", Some(body)).await?;
            println!(
                "{}",
                reply["jobId"]
                    .as_str()
                    .unwrap_or("Проверьте кабинет сервиса")
            );
        }
        "status" => {
            let id = arg.filter(|id| valid_job(id)).ok_or("Неверный ID")?;
            println!(
                "{:#}",
                api(&client, &format!("/api/media/jobs/{id}"), None).await?
            )
        }
        _ => {
            println!(
                "framefizz serve [порт] | templates | models [ID] | account | task ID | send FILE --confirm-paid | status JOB"
            );
            if !matches!(cmd, "help" | "--help" | "-h") {
                return Err("Неизвестная команда".into());
            }
        }
    }
    Ok(())
}
#[tokio::main]
async fn main() {
    if let Err(e) = run(&env::args().skip(1).collect::<Vec<_>>()).await {
        eprintln!("{e}");
        std::process::exit(1)
    }
}
#[tokio::test]
async fn offline_contracts() {
    assert_eq!(reels().len(), 13);
    assert!(
        run(&["send".into(), "task.json".into()])
            .await
            .unwrap_err()
            .to_string()
            .contains("--confirm-paid")
    );
    assert!(!valid_job("../job"));
    let sample = json!({"models":[{"model":"pixverse-v6:pixel","params":[{"key":"mode","options":["image-to-video","text-to-video"]}]}]});
    assert_eq!(
        prepare(&sample, &json!("test")).unwrap()["opts"]["mode"],
        "text-to-video"
    );
}
