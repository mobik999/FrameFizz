#!/usr/bin/env node
'use strict';
// Headless-проба студии FrameFizz: jsdom как браузер + настоящий сервер.
//   node tools/ui-probe.cjs                     — сервер cli.js, файлы из репозитория
//   node tools/ui-probe.cjs --root /tmp/fixed  — статика из указанной папки (проверка патча)
// Требует: npm install --no-save jsdom
const {JSDOM, VirtualConsole} = require('jsdom');
const {createReadStream, existsSync} = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const rootArg = process.argv.indexOf('--root');
const root = rootArg > -1 ? path.resolve(process.argv[rootArg + 1]) : null;
const PUBLIC = ['index.html', 'ff.js', 'studio.css', 'catalog.js', 'provider.js', 'scene.js',
  'reels.js', 'timeline.js', 'studio.js', 'clips/cats.webm'];
const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webm': 'video/webm'};

let base;
async function start() {
  if (!root) {
    const {server} = require('../cli');
    const app = server();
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
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + app.address().port;
  return app;
}

// draft — содержимое localStorage['frame1'] до загрузки; denyStorage — хранилище запрещено
async function open(draft, {denyStorage = false, switchModes = false} = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => {
    const text = String(e.message || e);
    if (!/^Not implemented/.test(text)) errors.push(text);
  });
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
    if (e.message && !/^Not implemented/.test(e.message)) errors.push(String(e.message));
  });
  await new Promise(resolve => {
    if (window.document.readyState === 'complete') return resolve();
    window.addEventListener('load', resolve, {once: true});
    setTimeout(resolve, 4000);
  });
  await new Promise(r => setTimeout(r, 300));

  const $ = id => window.document.getElementById(id);
  const report = {
    modes: $('mode')?.options.length ?? -1,
    models: $('model')?.options.length ?? -1,
    fields: window.document.querySelectorAll('#settings select, #settings input').length,
    errors: [...new Set(errors)].slice(0, 2),
  };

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
    report.alive = ok > 0 && ok === (select?.options.length ?? 0) && errors.length === 0;
  } else {
    report.alive = report.modes > 0 && report.models > 0 && report.errors.length === 0;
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
];

(async () => {
  const app = await start();
  console.log(`источник: ${root ? root : 'cli.js server'}`);
  const results = [];
  for (const item of CASES) {
    const r = await open(item.draft, item);
    results.push({name: item.name, ...r});
    console.log(`${r.alive ? 'OK  ' : 'DEAD'} ${item.name}`);
    console.log(`     режимов=${r.modes} моделей=${r.models} полей=${r.fields}${r.modesOk ? ' переключено=' + r.modesOk : ''}`);
    if (r.errors.length) console.log('     ошибка: ' + r.errors[0].replace(/\s+/g, ' ').slice(0, 150));
  }
  console.log(`итог: ${results.filter(r => r.alive).length}/${results.length} сценариев живы`);
  app.close();
  process.exit(results.every(r => r.alive) ? 0 : 1);
})().catch(e => {
  console.error('проба не запустилась:', e.message);
  process.exit(2);
});
