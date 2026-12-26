# FrameFizz — отчёт о сканировании

Ветка: `arena/f2b96aa5-framefizz` (от `c8d2bf0`, main)
Дата: 26.12.2026

## Как проверялось

| Проверка | Результат |
|---|---|
| `npm test` (Node 22.22.3) | **5/5 pass** |
| `node --check` для всех `.js` / `.cjs` | синтаксис чистый |
| Запуск `node cli.js serve` + 15 curl-проб (Host/Origin/range/обход путей/лимит тела) | см. таблицу ниже |
| Каталог: 246 моделей, дубликатов id нет, все цены числовые, все `fields` непустые | ок |
| Клипы: 13 файлов = 13 шаблонов, 2.3 МБ, WebM-сигнатура валидна | ок |
| Поиск секретов в коде/истории (`sk-…`, ключи, токены) | не найдено |
| Внешние ссылки/CDN/шрифты в UI | нет, всё локально |
| `innerHTML` / `eval` / `new Function` / `document.write` | не используются |
| Сборка Rust `cargo test/build` | **не проверено**: в песочнице нет cargo и доступа к crates.io |
| Запросы к `plusvibeapi.ru` | **не проверено**: хост недоступен из песочницы (прокси отдаёт 502) |

## Что реально ломается

### P1. Повреждённый/устаревший `localStorage` убивает весь интерфейс
`index.html:52`

```js
const draft=JSON.parse(localStorage.getItem('frame1')||'{"models":{},"texts":{},"opts":{}}');
```

`JSON.parse` без `try/catch` на верхнем уровне инлайн-скрипта. Любое из этого даёт пустую
страницу (инлайн-скрипт падает, `timeline.js`/`scene.js` следом — у них нет `$`, `el`, `modes`):

* мусор в ключе `frame1` (ручная правка, обрезанная запись при переполнении квоты);
* черновик от старой версии без `texts`/`opts`/`models` → падение позже, в `draft.texts[i]` (`setMode`) или `draft.opts[...] ??=` (`renderFields`);
* `draft.mode` указывает на несуществующий режим.

Последний случай воспроизводим и без порчи данных: `mode` сохраняется, а список `modes`
строится из каталога. Подключили ключ → каталог провайдера без 3D/музыки → `modes` короче →
`setMode(старый mode)` → `const [,kind,...rules]=modes[mode]` → `TypeError`, студия мертва до очистки хранилища.

Что сделать: обернуть чтение в `try/catch`, дополнить недостающие поля (`{models:{},texts:{},opts:{},...parsed}`),
проверить `Number.isInteger(mode) && mode>=0 && mode<modes.length` перед `setMode`, добавить `draft.v`.
Стоит добавить кнопку «Сбросить черновики».

### P2. Нет CSP (и `Permissions-Policy`)
Оба сервера (`src/server.rs`, `cli.js`) отдают только `nosniff`, `X-Frame-Options: DENY`,
`Cross-Origin-Resource-Policy: same-origin`. `Content-Security-Policy` отсутствует.
При этом `index.html` содержит инлайн `<style>` и большой инлайн `<script>`, поэтому просто
`script-src 'self'` всё сломает.

Что сделать: вынести инлайн-скрипт в `studio.js` (файл уже отдаётся по allowlist-подходу, добавить
в список и в `tauri.conf.json → resources`), после этого включить
`default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' https://plusvibeapi.ru <свои хосты>; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`.
CSS-инлайн (`<style>`) тоже мешает — либо вынести в `studio.css`, либо `style-src 'self' 'unsafe-inline'` (компромисс).

### P2. HEAD не поддерживается в Node-версии
`curl -I http://127.0.0.1:8799/` → **404**, потому что файлы отдаются только при `req.method==='GET'`.
Rust-версия (axum `ServeFile`) HEAD поддерживает — поведение двух серверов расходится.
Правится одной строкой: `(req.method==='GET'||req.method==='HEAD')`, тело для HEAD не отправлять.

### P3. Ошибки чтения файлов маскируются под 502
`server()` в `cli.js` ловит всё через `.catch(()=>res.writeHead(502).end())`. Недоступный/побитый
`.webm` или `index.html` даст «Bad Gateway» вместо 500 — при локальной диагностике путает.

### P3. Статика без кеш-заголовков в Node-версии
`catalog.js` — 149 КБ одной строкой, `clips/*.webm` — 2.3 МБ; каждый запрос читается с диска и
отдаётся без `ETag`/`Last-Modified`/`Cache-Control`. В Rust-версии `ServeFile` это умеет, в Node — нет.
Для локального сервера не критично, но при 13 видео в ленте заметно.

### P3. Прокси всегда отвечает `application/json`
`proxy()` и `cli.js` ставят `Content-Type: application/json` на любой ответ upstream, включая
HTML-страницу ошибки или пустое тело 502/504. Мелочь, но усложняет разбор инцидентов.

### P3. Tauri/десктоп
* Порт зашит: `127.0.0.1:8792`. Второй экземпляр не стартует; в release (`windows_subsystem="windows"`)
  паника `expect("Не удалось запустить FrameFizz…")` уходит в никуда — приложение просто не открывается.
  Стоит `tauri-plugin-single-instance` + нативное окно с сообщением, либо динамический порт.
* Self-test создаёт `%TEMP%/FrameFizz-test-<pid>-<ts>` и никогда не удаляет — мусор в профиле CI/пользователя.
* `on_document_title_changed` как канал отчёта — рабочая идея, но любой скрипт на странице может
  подделать заголовок и «сдать» self-test. Для CI-смоука допустимо, для продакшена — нет.

## CI и репозиторий

* `cargo test` / `cargo build` в CI без `--locked`, хотя README требует `--locked` → lock-файл может «поехать».
* `npx --yes @tauri-apps/cli@2 build` — не запинено (любая свежая 2.x на каждом билде). Для воспроизводимости
  и supply-chain гигиены — `@tauri-apps/cli@2.9.x` или `cargo tauri` из lock-файла.
* Actions по тегам (`@v4`), не по SHA.
* Нет `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo audit`, `npm audit` (npm-зависимостей 0 — плюс).
* `desktop`-джоба не запускает `cargo test`, только сборку и self-test.
* Версии расходятся: `package.json` 0.2.0, `Cargo.toml` 0.3.0, `src-tauri/Cargo.toml` 0.3.0 и
  `tauri.conf.json` 0.3.0. Стоит выровнять (0.3.0) или генерировать из одного источника.
* README: «Исходники, образы, ссылки, ключ и монтаж доступны только в текущей вкладке» — для черновиков
  (`localStorage['frame1']`: тексты, модели, опции) это неверно, они общие для всех вкладок origin’а.
  Ключ и файлы действительно только в памяти вкладки.

## Что проверено и держится (переделывать не нужно)

| Проба | Ответ | Ожидание |
|---|---|---|
| `GET /Cargo.toml`, `/.git/config`, `/..%2fCargo.toml` | 404 | 404 ✔ |
| `GET /plus/../v1/models`, `/plus/api/media/jobs/../../v1/models` | 404 | 404 ✔ (allowlist трёх маршрутов) |
| `/plus/api/media/jobs/..%2F..%2Fv1` | 404 | 404 ✔ (`valid_job`) |
| `GET /plus/api/media/jobs/abc123` без ключа / с `Sec-Fetch-Site: cross-site` | 403 | 403 ✔ |
| `POST /plus/api/media/generate` без Origin или без `application/json` | 403 | 403 ✔ |
| `POST` телом >1 МБ | 413 | 413 ✔ (в Rust — `DefaultBodyLimit`) |
| `Host: evil.test` | 403 | 403 ✔ (анти-DNS-rebinding) |
| `Origin: https://evil.test` на `/` | 403 | 403 ✔ |
| `Range: bytes=0-20` на `.webm` | 206, 21 байт | 206 ✔ (проверено и в Rust-тесте) |

Дополнительно, по коду: статика только из allowlist (никакого `path.join` от пользователя),
редиректы `Policy::none`, job-id `[A-Za-z0-9_-]`, ссылки только абсолютные `https://` без
`user:pass@`, SVG исключён из загрузки, ключ не пишется ни на диск, ни в `localStorage`,
`normalize()` защищён от `__proto__`/`constructor`, 0 npm-зависимостей, 0 внешних CDN.

Прокси — единственное место, куда уходит ключ, и он ограничен тремя маршрутами к
`https://plusvibeapi.ru`; путь и query не пробрасываются из URL клиента (`uri.path()` после
сопоставления маршрута).

## Приоритетный список правок

1. `index.html:52` — безопасный парсинг черновика + миграция схемы + валидация `mode`. *(реальный краш)*
2. Вынести инлайн-скрипт/стили и включить CSP + `Permissions-Policy`.
3. HEAD в Node-сервере; разделить 500/502; ETag/`Cache-Control: no-cache` для статики.
4. Единый порт/один экземпляр Tauri + уборка temp-профиля self-test.
5. CI: `--locked`, пин `@tauri-apps/cli`, `fmt`/`clippy`/`audit`, выровнять версии.
6. Косметика: `catalog.js` — 149 КБ одной строкой; при желании prettier-формат без изменения содержимого.
