#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

const SELF_TEST_PASSED: i32 = 20;
const SELF_TEST_NO_RESULT: i32 = 15;

fn main() {
    let self_test = std::env::args_os()
        .nth(1)
        .is_some_and(|arg| arg == "--self-test");
    let app = tauri::Builder::default()
        .setup(move |app| {
            let root = app.path().resource_dir()?.join("studio");
            if !root.join("index.html").is_file() {
                return Err("Ресурсы студии не найдены".into());
            }
            let listener = std::net::TcpListener::bind("127.0.0.1:8792")?;
            listener.set_nonblocking(true)?;
            let url = tauri::Url::parse(&format!("http://{}/", listener.local_addr()?))?;
            let origin = url.origin();
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if framefizz::server::desktop(root, listener).await.is_err() {
                    handle.exit(1);
                }
            });
            let mut window =
                WebviewWindowBuilder::new(app, "studio", WebviewUrl::External(url.clone()))
                    .title("FrameFizz")
                    .inner_size(1360.0, 860.0)
                    .min_inner_size(800.0, 560.0)
                    .center()
                    .disable_drag_drop_handler()
                    .on_navigation(move |dest| dest.origin() == origin);
            if self_test {
                let timestamp = SystemTime::now().duration_since(UNIX_EPOCH)?.as_nanos();
                let profile = std::env::temp_dir()
                    .join(format!("FrameFizz-test-{}-{timestamp}", std::process::id()));
                std::fs::create_dir(&profile)?;
                window = window
                    .initialization_script(include_str!("../../desktop.test.cjs"))
                    .data_directory(profile)
                    .on_document_title_changed(move |window, title| {
                        let code = match title.as_str() {
                            "FrameFizz self-test: pass" => SELF_TEST_PASSED,
                            "FrameFizz self-test: gallery" => 10,
                            "FrameFizz self-test: video" => 11,
                            "FrameFizz self-test: repeat" => 12,
                            "FrameFizz self-test: range" => 13,
                            "FrameFizz self-test: dialog" => 16,
                            "FrameFizz self-test: script" => 14,
                            _ => return,
                        };
                        if window.url().is_ok_and(|current| current == url) {
                            window.app_handle().exit(code);
                        }
                    });
            }
            window.build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Не удалось запустить FrameFizz. Проверьте порт 8792 и WebView2.");
    if !self_test {
        app.run(|_, _| {});
        return;
    }

    let exit_code = match app.run_return(|_, _| {}) {
        SELF_TEST_PASSED => 0,
        0 => SELF_TEST_NO_RESULT,
        code => code,
    };
    std::process::exit(exit_code);
}
