# Архитектура FrameFizz

## Слои

```
┌──────────────────────────────────────────────────────────────┐
│ Браузер / WebView2                                           │
│                                                              │
│  index.html  ──► studio.css                                  │
│      │                                                       │
│      ├─ ff.js        единственное глобальное имя: FF          │
│      ├─ catalog.js   FF.catalog   (снимок каталога моделей)   │
│      ├─ reels.js     FF.reels     (13 шаблонов, из reels.json)│
│      ├─ core.js      FF.normalize/estimate/loadDraft/…       │
│      ├─ provider.js  FF.initProvider/renderModels/task       │
│      ├─ studio.js    FF.$/el/show/modes/draft/selected       │
│      ├─ timeline.js  монтаж и экспорт (наружу ничего)         │
│      └─ scene.js     сцена, роли, хуки (наружу ничего)        │
│                                                              │
│  FF.hooks.scene.build  ◄── provider.js зовёт перед отправкой  │
│  FF.emit('settings')   ──► scene.js перерисовывается          │
└───────────────────────────┬──────────────────────────────────┘
                            │ fetch /plus/api/... (Bearer в памяти вкладки)
┌───────────────────────────▼──────────────────────────────────┐
│ Локальный сервер: cli.js (Node 22) или framefizz (Rust/axum)  │
│  · статика из studio-files.json (include_str! в Rust)          │
│  · clips/*.webm с поддержкой Range                             │
│  · прокси /plus/* → https://plusvibeapi.ru (без записи ключа)  │
│  · проверка Host/Origin, CSP и другие заголовки                │
└───────────────────────────┬──────────────────────────────────┘
                            │ HTTPS
┌───────────────────────────▼──────────────────────────────────┐
│ PlusVibe: /api/media-catalog, /api/media/generate, /api/media/jobs │
└──────────────────────────────────────────────────────────────┘
```

## Поток «сгенерировать»

1. Пользователь выбирает режим (`studio.js`) → `FF.setMode` → `FF.renderModels` (`provider.js`) фильтрует `FF.catalog`.
2. Поля и цена — `FF.renderFields`/`FF.priceLabel` на основе `core.js`: `defaults`, `estimate`, `matches`.
3. «Создать» → `FF.task` собирает `{model, prompt, opts}`.
4. `FF.hooks.scene?.build(data)` — сцена дописывает роли/образы или падает с понятной ошибкой.
5. `FF.review` показывает диалог подтверждения: модель, текст, цена, получатель. Никакой отправки без нажатия.
6. `fetch('/plus/api/...')` → локальный прокси → PlusVibe. Ключ в заголовке `Authorization`, в хранилище не попадает.

## Поток «монтаж»

`assets` (blob-ссылки текущей вкладки) → «В монтаж» → `timeline.js` держит список клипов → экспорт: canvas + `MediaRecorder` + `AudioContext` → файл скачивается `URL.createObjectURL` и ссылка освобождается.

## Что где лежит

| Путь | Роль |
|---|---|
| `ff.js` | пространство имён и мини-шина (`FF.hooks`, `FF.on`, `FF.emit`) |
| `core.js` | чистое ядро: цены, каталог, черновик — тестируется в Node |
| `provider.js` | UI провайдера: ключ, модели, поля, задача |
| `studio.js` | каркас студии, режимы, предпросмотр, диалоги |
| `timeline.js` | монтажный стол и экспорт |
| `scene.js` | сцена, роли, лист образов, галерея шаблонов |
| `cli.js` | Node-сервер и CLI (serve/templates/models/task/account/send/status) |
| `src/` | тот же сервер на axum: `lib.rs` (общее), `server.rs` (роутинг, прокси), `main.rs` (CLI) |
| `src-tauri/` | desktop-обёртка: окно, порт 8792, self-test WebView2 |
| `studio-files.json` | единственный список статики |
| `reels.json` | шаблоны «Вдохновение» |
| `tools/` | генераторы и анализы: `gen-reels`, `sync-resources`, `scope`, `namespace`, `ui-probe` |
| `studio.test.js`, `core.test.js` | Node-тесты (26) |
| `desktop.test.cjs` | проверка self-test-кодов desktop-сборки |

## Тестовая пирамида

| Уровень | Чем | Что ловит |
|---|---|---|
| Данные | `npm test` (каталог, reels.json, версии, .gitignore) | рассинхрон конфигов и JSON |
| Ядро | `core.test.js` | цены, черновик, устойчивость к мусору |
| Модули | `npm run scope` + тест про FF | возврат глобальных имён, потерянные экспорты |
| HTTP | `studio.test.js` + `cargo test` | 206/304/403/404, CSP, диапазоны |
| Интерфейс | `npm run test:ui` (jsdom) | страница не поднялась, режимы/поля не отрисовались |
| Desktop | `desktop.test.cjs` + CI-джоба | self-test WebView2: видео, диалог, диапазоны |
