# Как работать с FrameFizz

## Проверки перед коммитом

```sh
npm ci                    # acorn + jsdom (devDependencies)
npm test                  # 44 теста: данные, HTTP-матрица, модули, ядро, CLI
npm run test:ui           # jsdom-проба, 11 сценариев интерфейса
npm run test:http         # только HTTP-матрица (прокси, лимит частоты, диапазоны)
npm run scope             # статический анализ: свободные имена только FF
npm run lint:contrast     # контраст 15 пар «текст на фоне» по WCAG AA
npm run coverage:core     # порог: core.js — 100% строк
npm run coverage:gate     # порог: весь набор — не меньше 95% строк
cargo fmt --all -- --check
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked
```

Красный тест важнее зелёного: сначала тест, который падает, потом правка.

## Что проверяет CI и чем воспроизвести локально

| Джоба / шаг | Проверяет | Локально |
|---|---|---|
| linux · fmt | раскладка rustfmt в обоих крейтах | `cargo fmt --all -- --check` |
| linux · clippy | предупреждения как ошибки | `cargo clippy --all-targets --locked -- -D warnings` |
| linux · `cargo test` | HTTP-матрица Rust, запуск сервера, ошибки | `cargo test --locked` |
| linux · `npm test` | данные, модули, ядро, CLI | `npm test` |
| linux · контраст | читаемость текста | `npm run lint:contrast` |
| linux · покрытие | пороги 100% (`core.js`) и 95% (всё) | `npm run coverage:core && npm run coverage:gate` |
| linux · проба | интерфейс в jsdom | `npm run test:ui` |
| windows | сборка и `templates` под Windows | — (только CI) |
| desktop | NSIS-установщик + self-test WebView2 | — (только CI) |

Отчёты линтов и покрытия CI печатает в аннотациях к джобе (`fmt.out`, `clippy.log`, `cov-summary`): по ним видно, что именно править, даже когда лог джобы недоступен.

## Порядок загрузки скриптов — это важно

`index.html` подключает файлы в фиксированном порядке, и он не случайный:

```
ff.js → catalog.js → reels.js → core.js → provider.js → studio.js → timeline.js → scene.js
```

- `ff.js` заводит единственное глобальное имя `FF`. Без него остальные файлы молча ничего не экспортируют.
- `catalog.js` и `reels.js` — данные: `FF.catalog`, `FF.reels`.
- `core.js` — чистые функции цен и черновика; от него зависят и `provider.js`, и `studio.js`.
- `provider.js` (UI) на загрузке не обращается к DOM `studio.js`, но `studio.js` вызывает `initProvider()` при старте — поэтому провайдер идёт раньше.
- `timeline.js` и `scene.js` при загрузке ищут элементы, созданные `studio.js`.

Переставить файлы местами — почти гарантированная поломка. Проверка: `npm run test:ui`.

## Правила модулей

- Каждый файл — IIFE. Ничего не объявляем в глобальной области.
- Наружу — только через мост в конце/начале файла: `Object.defineProperty(globalThis.FF, ...)` с геттером (и сеттером для `let`/`var`). Снимок значения ломается: `const $ = …` на старте файла ещё в TDZ, а `let`-переменные меняются позже.
- Обращение к чужим именам — только `FF.<имя>`. Никаких `window.foo`.
- `tools/scope.cjs` (acorn) считает, что файл объявляет и что берёт извне; `tools/namespace.cjs <файл>` переводит файл в модуль и переписывает ссылки. `npm run scope` должен показывать «свободных имён вне FF — 0».
- Тест «Модули: единственное общее имя — FF» упадёт, если объявление окажется вне IIFE, если в мосте появится лишнее имя или если кто-то читает `FF.x`, которого никто не экспортирует.

## Где что менять

| Что | Где |
|---|---|
| Прайс и состав полей моделей | `catalog.js` (снимок каталога PlusVibe; живой каталог приходит с сервиса) |
| Шаблоны «Вдохновение» | `reels.json` → `node tools/gen-reels.cjs` (править `reels.js` руками нельзя, тест сверит) |
| Список статики для сервера и Tauri | `studio-files.json` → `node tools/sync-resources.cjs` |
| Контраст текста и фона | `studio.css` → `npm run lint:contrast` (правится в таблице `PAIRS` внутри скрипта) |
| Заголовки безопасности | `cli.js` и `src/server.rs` — тексты CSP должны совпадать, это проверяет тест |
| Режимы студии и тексты интерфейса | `studio.js` (режимы), `scene.js` (сцена и роли), `timeline.js` (монтаж) |

## Стиль

- JS: без сборщика, ES2022+, отступ в один пробел в существующих файлах, комментарии по-русски.
- Rust: `cargo fmt` (max_width 100), `clippy -D warnings`. Ошибки не «глотаем»: `map_err`/`?` вместо `unwrap()` в рабочем коде.
- CSS: без `!important`, кроме `[hidden]`.

## Коммиты

Один шаг — один дифф и одна проверка. В сообщении: что изменилось, чем проверено («npm test 26/26, ui-probe 8/8»). Если что-то не проверено — так и пишем.
