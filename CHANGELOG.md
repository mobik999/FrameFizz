# Changelog

Формат — [Keep a Changelog](https://keepachangelog.com/ru/1.1.0/), версии — [SemVer](https://semver.org/lang/ru/).

## [0.3.0] — 2026-12-26

Первый релиз, где архитектура фронтенда догнала функциональность. Публичного релиза 0.2.0 не было: версия в `package.json` отставала от `Cargo.toml`.

### Исправлено

- **`cli.test.js` не попадал в репозиторий.** `.gitignore` начинается с `*` и перечисляет исключения; новый файл тестов в список не добавили, `git add` молча его пропустил, и CI прогонял набор без девяти тестов CLI (локально всё было зелёным). Файл добавлен в whitelist, а тест теперь проверяет, что все тестовые файлы и всё, что упомянуто в `package.json`, отслеживается git.
- **CLI и прокси в Node обращались в пустоту.** После разделения `provider.js` на `core.js` и UI-часть `cli.js` продолжал брать `plus`/`normalize`/`estimate` из браузерного файла, который в Node ничего не экспортирует: `node cli.js models` падал с `Failed to parse URL from undefined/api/media-catalog`, а прокси слал запросы на несуществующий адрес. Теперь чистые функции берутся из `core.js`; регрессию ловят тесты CLI (9 штук) и тест «прокси бьёт в адрес сервиса из core.js».

### Изменено

- **Свой тип ошибок в Rust.** Вместо `Box<dyn Error>` — `enum Error` (`Io`, `Http`, `Json`, `Addr`, `Number`, `Msg`) с человекочитаемым `Display`: кривой JSON печатается как «Некорректный JSON», сбой сети — как есть, текстовые ошибки CLI — дословно. Два теста проверяют `Display` и `source`.

- **Инлайн-код вынесен.** `index.html` — 3.6 КБ разметки вместо 31.9 КБ: стили переехали в `studio.css`, скрипт — в `studio.js`. Это позволило включить CSP.
- **Одно глобальное имя.** Было ~120 глобальных переменных (`catalog`, `draft`, `selected`, `$`, `el`, …), стало одно — `FF`. Каждый файл — IIFE, наружу отдаёт только нужное, доступ через аксессоры (`FF.draft`, `FF.setMode`). `timeline.js` и `scene.js` наружу не отдают ничего.
- **`provider.js` разделён.** Чистое ядро (`core.js`): `normalize`, `estimate`, `defaults`, `matches`, `modelList`, `loadDraft`, `loadMode`, `storedDraft`, `DRAFT_VERSION` — без DOM и сети, покрыто тестами в Node. UI-часть осталась в `provider.js`.
- **Связи модулей явные.** Вместо изменяемого слота `buildScene` и события `document 'studio-settings'` — `FF.hooks.scene.build` и `FF.on('settings')`/`FF.emit('settings')`.
- **`reels.json` — единственный источник шаблонов.** `reels.js` собирается `node tools/gen-reels.cjs`; тест падает, если файл отличается от JSON.
- **Один список статики.** `studio-files.json` читают тесты, `cli.js`, `src/server.rs` (`include_str!`) и `tauri.conf.json` (`tools/sync-resources.cjs`).

### Безопасность

- CSP без `unsafe-inline`: `default-src 'self'` и точечные исключения для `blob:`/`data:` у медиа.
- `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `X-XSS-Protection: 0` — одинаково в Node и Rust.
- Ключ не попадает в `localStorage`/URL; тест это фиксирует.
- `valid_job`: id задачи ограничен 64 символами и алфавитом `[A-Za-z0-9_-]`.
- Ограничение частоты на прокси: 60 запросов в минуту на процесс, дальше `429` с `Retry-After` (одинаково в Node и Rust).
- Контракт тела задания: `{model, prompt, opts}` с длинами и типами, `400` до обращения к провайдеру.
- `Permissions-Policy` (камера, микрофон, геолокация, платежи, USB запрещены) и `Cross-Origin-Opener-Policy: same-origin`.
- `FF` заведён в известные глобалы `tools/scope.cjs`; тест требует, чтобы неизвестных свободных имён не было ни в одном файле студии.
- Проба `npm run test:ui` проверяет, что ключ не попадает в `localStorage`, `sessionStorage`, URL и разметку.

### Добавлено

- `npm run test:http` — отдельная команда для HTTP-матрицы (прокси, лимит частоты, диапазоны).
- Тесты CLI (9): команды `templates`, `models`, `account`, `task`, `send`, `status`, `serve` без сети — на заглушке `fetch`.
- Пороги покрытия в CI: `core.js` — 100% строк, весь набор — не меньше 95% (`coverage:core`, `coverage:gate`).
- Десктопный self-test дублирует результат в `window.__selfTest`; тест следит, что продукт не перебивает `document.title` (единственный канал, который читает Tauri).
- Сообщения об ошибках: к каждой добавлен следующий шаг.
- Глобальные обработчики `error`/`unhandledrejection`: любая необработанная ошибка теперь пишет понятный текст в `#notice`, а не оставляет мёртвый интерфейс.
- Тест бюджета размера: разметка ≤ 12 КБ, код студии ≤ 75 КБ, данные ≤ 220 КБ, клип ≤ 400 КБ — рост виден в CI, а не на глаз.
- `docs/manual-checklist.md` — что проверять руками (масштаб 200 %, клавиатура, экранный диктор, десктоп); всё помечено как непроверенное.
- `tools/check-contrast.cjs` — 15 пар «текст на фоне» из `studio.css` проверяются по WCAG AA; `npm run lint:contrast`, блокирующий шаг linux-джобы.
- Проба UI теперь проверяет, что `#notice` переключается атрибутом `hidden` (пустое сообщение не занимает место и не читается скринридером).

### Изменено (логи и данные)

- Оценка стоимости печатается одинаково в Node и Rust: `оценка: rub=<число>` в stderr, цена не попадает в stdout.
- `catalog.js` переформатирован: одна модель — одна строка (246 строк массива вместо одной строки 133 КБ). Содержимое и размер не изменились, диффы при обновлении снимка стали построчными.

### Доступность и стиль

- Один `<h1>` вместо `<strong>`, иконка помечена `aria-hidden`.
- Системный шрифтовой стек вместо единственного шрифта без fallback.
- Остался один `!important` — целевой, для `[hidden]`.

### Инфраструктура

- CI: три джобы (Linux, Windows, desktop-сборка Tauri), все `uses:` запинены по SHA, добавлены `cargo fmt --check` и `cargo clippy -- -D warnings`, кэш cargo/npm, `concurrency: cancel-in-progress`.
- `npm test` — 26 тестов, `npm run test:ui` — jsdom-проба из 8 сценариев, `npm run scope` — статический анализ «нет глобальных имён».
- `acorn` в devDependencies (только для анализатора), `package-lock.json` в репозитории, CI ставит зависимости через `npm ci`.

### Добавлено

- `LICENSE` (MIT), `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `docs/architecture.md`, `.editorconfig`.

### Известные ограничения 0.3.0

- Windows-установщик не подписан.
- Второй запуск `.exe` не поднимает второй сервер, но сообщение об ошибке уходит в stderr и в GUI не видно.
- Экспорт монтажа требует `MediaRecorder` (Edge/Chrome/WebView2).
- Автоматического распознавания лиц нет; замена персонажа работает по указанным пользователем ссылкам.
