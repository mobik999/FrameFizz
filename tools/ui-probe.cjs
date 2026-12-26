#!/usr/bin/env node
'use strict';
// Headless-проба студии FrameFizz: jsdom как браузер + настоящий сервер.
//   node tools/ui-probe.cjs                     — сервер cli.js, файлы из репозитория
//   node tools/ui-probe.cjs --root /tmp/fixed  — статика из указанной папки (проверка патча)
// Требует: npm install --no-save jsdom
const {JSDOM, VirtualConsole} = require('jsdom');
const {createReadStream, existsSync, readFileSync} = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const rootArg = process.argv.indexOf('--root');
const root = rootArg > -1 ? path.resolve(process.argv[rootArg + 1]) : null;
// в режиме --root статика берётся из списка проекта, а не из копии: раньше здесь
// не было core.js, и страница молча не поднималась (Could not load script)
const PUBLIC = [...JSON.parse(readFileSync(path.join(__dirname, '..', 'studio-files.json'), 'utf8')),
  'clips/cats.webm'];
const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webm': 'video/webm'};

let base;
const BUDGET = 14; // файлов на холодную загрузку (master-plan, Ф8)
// бюджет холодной загрузки: сколько разных файлов просит страница (см. master-plan, Ф8)
const hits = [];
async function start() {
  if (!root) {
    const {server} = require('../cli');
    const app = server();
    app.on('request', req => hits.push(req.url.split('?')[0]));
    await new Promise(r => app.listen(0, '127.0.0.1', r));
    base = 'http://127.0.0.1:' + app.address().port;
    return app;
  }
  const app = http.createServer((req, res) => {
    const file = req.url === '/' ? 'index.html' : decodeURIComponent(req.url.slice(1).split('?')[0]);
    if (!PUBLIC.includes(file) || !existsSync(path.join(root, file))) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream'});
    createReadStream(path.join(root, file)).pipe(res);
  });
  app.on('request', req => hits.push(req.url.split('?')[0]));
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + app.address().port;
  return app;
}

// draft — содержимое localStorage['frame1'] до загрузки; denyStorage — хранилище запрещено
async function open(draft, {denyStorage = false, switchModes = false, clicks = [], keyCheck = false, search = false, refs = false} = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => {
    const text = String(e.message || e);
    // showModal jsdom не реализует — диалог проверяется в desktop.test.cjs (WebView2)
    if (!/^Not implemented/.test(text) && !/showModal is not a function/.test(text)) errors.push(text);
  });
  hits.length = 0;
  const dom = await JSDOM.fromURL(base + '/', {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      if (denyStorage) {
        Object.defineProperty(window, 'localStorage', {
          configurable: true,
          get() { throw new Error('storage denied'); },
        });
        return;
      }
      if (draft !== undefined) window.localStorage.setItem('frame1', draft);
    },
  });
  const {window} = dom;
  window.addEventListener('error', e => {
    // showModal jsdom не реализует — диалог проверяется в desktop.test.cjs (WebView2)
    if (e.message && !/^Not implemented/.test(e.message) && !/showModal is not a function/.test(e.message)) errors.push(String(e.message));
  });
  await new Promise(resolve => {
    if (window.document.readyState === 'complete') return resolve();
    window.addEventListener('load', resolve, {once: true});
    setTimeout(resolve, 4000);
  });
  await new Promise(r => setTimeout(r, 300));

  const $ = id => window.document.getElementById(id);
  // имена, которые раньше были глобальными: их не должно быть в window
  // (id="mode"/"scene"/"timeline" дают window.<id> по правилам HTML, поэтому их не берём)
  const LEAKS = ['catalog', 'reels', 'draft', 'selected', 'modes', 'assets', 'clips',
    'refDrafts', 'setMode', 'renderRefs', 'endpoint', 'task',
    '$', 'el', 'button', 'note', 'show', 'roleNames', 'buildScene'];
  const leaks = LEAKS.filter(name => {
    try { return new window.Function(`return typeof ${name} !== 'undefined'`)(); }
    catch { return true; }
  });
  // #notice управляется атрибутом hidden, а не :empty — проверяем все три состояния
  const notice = (() => {
    const el = window.document.getElementById('notice');
    if (!el) return false;
    try {
      // начальное состояние не проверяем: при запрещённом хранилище там уже ошибка
      window.FF.note('проверка');
      const shown = el.hidden === false && el.textContent === 'проверка';
      window.FF.note('');
      return shown && el.hidden === true && el.textContent === '';
    } catch { return false; }
  })();
  // Ошибки не должны оставлять человека перед мёртвым интерфейсом: window.error и
  // unhandledrejection обязаны превращаться в текст в #notice
  const fallbacks = (() => {
    const el = window.document.getElementById('notice');
    if (!el) return false;
    // событие синтетическое: его сообщение не должно попадать в список настоящих ошибок
    const before = errors.length;
    try {
      window.dispatchEvent(new window.ErrorEvent('error', {message: 'сбой пробы'}));
      const onError = el.hidden === false && el.textContent.includes('сбой пробы');
      window.dispatchEvent(new window.Event('unhandledrejection'));
      const onReject = el.hidden === false && el.textContent.includes('Запрос не завершился');
      window.FF.note('');
      return onError && onReject;
    } catch { return false; } finally {
      errors.length = before;
    }
  })();
  const report = {
    leaks,
    notice,
    fallbacks,
    requests: new Set(hits).size,
    // сцена обязана зарегистрировать свой хук: без него в режимах 3/6 промпт уйдёт недописанным
    hooks: (() => { try { return typeof window.FF.hooks.scene.build === 'function'; } catch { return false; } })(),
    modes: $('mode')?.options.length ?? -1,
    models: $('model')?.options.length ?? -1,
    fields: window.document.querySelectorAll('#settings select, #settings input').length,
    errors: [...new Set(errors)].slice(0, 2),
  };

  if (keyCheck) {
    // ключ не должен утечь ни в хранилище, ни в URL, ни в разметку
    const secret = 'sk-check-9f3a';
    try {
      window.FF.key = secret;
      window.FF.persist();
      const dump = [];
      for (const store of [window.localStorage, window.sessionStorage]) {
        for (let i = 0; i < store.length; i += 1) dump.push(store.key(i) + '=' + store.getItem(store.key(i)));
      }
      dump.push(window.location.href, window.document.documentElement.outerHTML);
      if (dump.join('|').includes(secret)) errors.push('ключ найден в хранилище, URL или разметке');
    } catch (e) { errors.push('проверка ключа упала: ' + e.message); }
    report.key = errors.length === 0;
    report.errors = [...new Set(errors)].slice(0, 3);
    report.alive = report.key;
    dom.window.close();
    return report;
  }

  if (clicks.length) {
    for (const id of clicks) {
      const button = window.document.querySelector(id);
      if (!button) { errors.push(`нет элемента ${id}`); continue; }
      // jsdom не реализует dialog.showModal() — это ограничение среды, не ошибка кода
      try { button.click(); } catch (e) { if (!/showModal is not a function/.test(e.message)) errors.push(`${id}: ${e.message}`); }
    }
    // «Монтаж» — кнопка без id из timeline.js: проверяем, что модуль собрал панель
    const montage = [...window.document.querySelectorAll('button')].find(b => b.textContent === 'Монтаж');
    if (!montage) errors.push('кнопка «Монтаж» не найдена — timeline.js не собрался');
    else montage.click();
    report.timeline = window.document.getElementById('timeline')?.hidden === false;
    if (montage && !report.timeline) errors.push('«Монтаж» не открыл таймлайн');
    report.alive = errors.length === 0 && !leaks.length && report.notice && report.fallbacks && report.requests <= BUDGET;
    report.errors = [...new Set(errors)].slice(0, 3);
    dom.window.close();
    return report;
  }

  if (search) {
    // поиск должен сужать список моделей, а пустой запрос — возвращать его целиком
    const input = $('search'), modelSelect = $('model'), total = $('total');
    const before = modelSelect?.options.length ?? 0;
    const query = 'seedance';
    input.value = query;
    input.dispatchEvent(new window.Event('input', {bubbles: true}));
    const found = modelSelect.options.length;
    const labels = [...modelSelect.options].map(option => option.text.toLowerCase());
    const filtered = found > 0 && found < before && labels.every(text => text.includes(query));
    if (!filtered) errors.push(`поиск «${query}»: ${before} → ${found}, подписи: ${labels.slice(0, 3).join(' | ')}`);
    input.value = '';
    input.dispatchEvent(new window.Event('input', {bubbles: true}));
    const restored = modelSelect.options.length === before && total.textContent === String(before);
    if (!restored) errors.push(`сброс поиска: ${modelSelect.options.length} вместо ${before}`);
    report.search = `${before}→${found}`;
    report.rate = $('rate')?.textContent ?? '';
    if (!/(Оценка ≈|Базовая цена от|Итоговая цена не указана)/.test(report.rate)) errors.push(`непонятная цена: «${report.rate}»`);
    report.alive = errors.length === 0 && !leaks.length && report.notice && report.fallbacks && report.requests <= BUDGET;
    report.errors = [...new Set(errors)].slice(0, 3);
    dom.window.close();
    return report;
  }

  if (refs) {
    // режим «Фото → Видео» требует ссылку: без неё отправка обязана остановиться с подсказкой
    const modeSelect = $('mode');
    modeSelect.value = '1';
    modeSelect.dispatchEvent(new window.Event('change', {bubbles: true}));
    $('promptText').value = 'кадр с фото';
    $('generate').click();
    const text = $('notice').textContent;
    report.refs = text;
    if (!/ссылк/i.test(text)) errors.push(`без ссылки ожидалась подсказка, получено: «${text}»`);
    report.alive = errors.length === 0 && !leaks.length && report.notice && report.fallbacks && report.requests <= BUDGET;
    report.errors = [...new Set(errors)].slice(0, 3);
    dom.window.close();
    return report;
  }

  if (switchModes) {
    const select = $('mode');
    let ok = 0;
    for (const option of [...(select?.options ?? [])]) {
      try {
        select.value = option.value;
        select.dispatchEvent(new window.Event('change', {bubbles: true}));
        if (($('model')?.options.length ?? 0) > 0) ok++;
        else errors.push(`режим «${option.text}»: нет моделей`);
      } catch (e) {
        errors.push(`режим «${option.text}»: ${e.message}`);
      }
    }
    report.modesOk = `${ok}/${select?.options.length ?? 0}`;
    report.alive = ok > 0 && ok === (select?.options.length ?? 0) && errors.length === 0 && !leaks.length && report.notice && report.fallbacks && report.requests <= BUDGET;
  } else {
    report.alive = report.modes > 0 && report.models > 0 && report.errors.length === 0 && !leaks.length && report.hooks && report.notice && report.fallbacks && report.requests <= BUDGET;
  }
  dom.window.close();
  return report;
}

const CASES = [
  {name: 'чистый черновик (первый запуск)'},
  {name: 'мусор в localStorage', draft: '{"models":'},
  {name: 'устаревший индекс режима (mode: 99)', draft: '{"models":{},"texts":{},"opts":{},"mode":99}'},
  {name: 'схема без texts (старая версия)', draft: '{"models":{},"opts":{}}'},
  {name: 'черновик v0 (миграция схемы)', draft: '{"v":0,"models":{"0":"pixverse-v6:pixel"},"texts":{"0":"кот"}}'},
  {name: 'localStorage запрещён (приватный режим)', denyStorage: true},
  {name: 'переключение всех режимов', switchModes: true},
  {name: 'панели, монтаж и сценарии', clicks: ['#desk', '#projects', '#templates', '#turn', '#focusMode']},
  {name: 'поиск по моделям и цена', search: true},
  {name: 'ссылка обязательна перед отправкой', refs: true},
  {name: 'ключ не сохраняется', keyCheck: true},
];

(async () => {
  const app = await start();
  console.log(`источник: ${root ? root : 'cli.js server'}`);
  const results = [];
  for (const item of CASES) {
    let r;
    try { r = await open(item.draft, item); } catch (e) { r = {alive: false, errors: ['исключение пробы: ' + e.message], leaks: [], modes: -1, models: -1, fields: -1}; }
    results.push({name: item.name, ...r});
    console.log(`${r.alive ? 'OK  ' : 'DEAD'} ${item.name}`);
    console.log(`     режимов=${r.modes} моделей=${r.models} полей=${r.fields}${r.modesOk ? ' переключено=' + r.modesOk : ''}${r.timeline === undefined ? '' : ' таймлайн=' + (r.timeline ? 'открыт' : 'закрыт')}${r.key === undefined ? '' : ' ключ=' + (r.key ? 'не найден' : 'НАЙДЕН')}${r.requests === undefined ? '' : ' файлов=' + r.requests}${r.search === undefined ? '' : ' поиск=' + r.search}${r.refs === undefined ? '' : ' подсказка=' + (r.refs ? 'есть' : 'НЕТ')}`);
    if (r.errors.length) console.log('     ошибка: ' + r.errors[0].replace(/\s+/g, ' ').slice(0, 150));
    if (r.leaks.length) console.log('     глобальные имена просочились: ' + r.leaks.join(' '));
    if (r.hooks === false) console.log('     хук сцены FF.hooks.scene.build не зарегистрирован');
    if (r.notice === false) console.log('     #notice не переключается через hidden');
    if (r.fallbacks === false) console.log('     ошибки не попадают в #notice (window.error / unhandledrejection)');
    if (typeof r.requests === 'number' && r.requests > BUDGET) console.log('     холодная загрузка просит ' + r.requests + ' файлов, бюджет ' + BUDGET);
  }
  console.log(`итог: ${results.filter(r => r.alive).length}/${results.length} сценариев живы`);
  app.close();
  process.exit(results.every(r => r.alive) ? 0 : 1);
})().catch(e => {
  console.error('проба не запустилась:', e.message);
  process.exit(2);
});
