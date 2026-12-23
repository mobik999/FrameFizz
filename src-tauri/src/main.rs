#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

fn main() {
    tauri::Builder::default()
        .setup(|app| {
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
            WebviewWindowBuilder::new(app, "studio", WebviewUrl::External(url))
                .title("FrameFizz")
                .inner_size(1360.0, 860.0)
                .min_inner_size(800.0, 560.0)
                .center()
                .disable_drag_drop_handler()
                .on_navigation(move |dest| dest.origin() == origin)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Не удалось запустить FrameFizz. Проверьте порт 8792 и WebView2.");
}
