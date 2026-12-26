'use strict';
// Тесты команд CLI. Сеть не нужна: подменяем globalThis.fetch заглушкой,
// а вывод перехватываем моком консоли. Сервер здесь не поднимается —
// HTTP-матрица живёт в studio.test.js.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mkdtempSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {run} = require('./cli');
const reels = require('./reels');

// Минимальный каталог: одна видеомодель и одна фото-модель.
const CATALOG = {
  models: [
    {model: 'pixverse-v6:pixel', kind: 'video', label: 'PixVerse V6', unit: 'за секунду', fromRub: 10, params: [
      {key: 'duration', type: 'number', options: ['5', '10'], default: '5'},
      {key: 'audio', type: 'bool', default: 'false'},
    ]},
    {model: 'gpt-image-2:white', kind: 'image', label: 'GPT Image 2', params: [
      {key: 'resolution', type: 'select', options: ['1K', '2K'], default: '1K'},
    ]},
  ],
};

function stubFetch(t, payload = CATALOG) {
  const calls = [];
  const saved = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    calls.push({url, options});
    return {ok: true, status: 200, json: async () => payload};
  };
  t.after(() => { globalThis.fetch = saved; });
  return calls;
}

function captureConsole(t) {
  const log = t.mock.method(console, 'log', () => {});
  const error = t.mock.method(console, 'error', () => {});
  const text = mock => mock.mock.calls.map(call => call.arguments.join(' ')).join('\n');
  return {log, error, out: () => text(log), err: () => text(error)};
}

test('CLI: templates печатает все шаблоны таблицей', async t => {
  const {out} = captureConsole(t);
  await run(['templates']);
  const lines = out().split('\n');
  assert.equal(lines.length, reels.length, 'строк должно быть столько же, сколько шаблонов');
  for (const line of lines) assert.equal(line.split('\t').length, 3, 'в строке три колонки: ' + line);
});

test('CLI: models берёт публичный каталог без ключа', async t => {
  const calls = stubFetch(t);
  const {out} = captureConsole(t);
  const savedKey = process.env.PLUSVIBE_API_KEY;
  delete process.env.PLUSVIBE_API_KEY;
  t.after(() => { if (savedKey !== undefined) process.env.PLUSVIBE_API_KEY = savedKey; });

  await run(['models']);
  assert.equal(calls.length, 1, 'один запрос к каталогу');
  assert.match(calls[0].url, /\/api\/media-catalog$/, 'публичный каталог без ключа');
  assert.equal(calls[0].options.headers.Authorization, undefined, 'ключ не отправляется в публичный каталог');
  const lines = out().split('\n');
  assert.equal(lines.length, 2, 'две модели в заглушке');
  assert.ok(lines.some(line => line.startsWith('pixverse-v6:pixel\t')), 'видеомодель в списке: ' + lines.join(' | '));
});

test('CLI: models ID отдаёт параметры, неизвестный ID — понятная ошибка', async t => {
  stubFetch(t);
  const {out} = captureConsole(t);
  await run(['models', 'pixverse-v6:pixel']);
  const params = JSON.parse(out());
  assert.deepEqual(Object.keys(params), ['duration', 'audio'], 'в выводе обе настройки модели');
  await assert.rejects(run(['models', 'нет-такой']), /Модель не найдена/);
});

test('CLI: account требует ключ и печатает список моделей', async t => {
  const savedKey = process.env.PLUSVIBE_API_KEY;
  delete process.env.PLUSVIBE_API_KEY;
  t.after(() => { if (savedKey !== undefined) process.env.PLUSVIBE_API_KEY = savedKey; });
  captureConsole(t);
  await assert.rejects(run(['account']), /PLUSVIBE_API_KEY/, 'без ключа команда отказывает');

  const calls = stubFetch(t, {data: [{id: 'text-model-a'}, {id: 'text-model-a'}, {id: 'text-model-b'}]});
  process.env.PLUSVIBE_API_KEY = 'test-key';
  const {out} = captureConsole(t);
  await run(['account']);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-key');
  assert.equal(out().trim(), 'text-model-a\ntext-model-b', 'дубли моделей убраны');
});

test('CLI: task собирает задание, печатает оценку в stderr и задание в stdout', async t => {
  stubFetch(t);
  const {out, err} = captureConsole(t);
  const reel = reels.find(item => item.prompt);
  await run(['task', reel.id]);
  const task = JSON.parse(out());
  assert.equal(task.model, 'pixverse-v6:pixel');
  assert.equal(task.prompt, reel.prompt);
  assert.equal(typeof task.opts, 'object');
  assert.match(err(), /оценка: rub=\d+\.\d{2}/, 'оценка в stderr, с двумя знаками: ' + err());
  await assert.rejects(run(['task', 'нет-такого']), /Неверный шаблон/);
});

test('CLI: send требует --confirm-paid и не отправляет битое задание', async t => {
  const calls = stubFetch(t);
  const {out} = captureConsole(t);
  const dir = mkdtempSync(join(tmpdir(), 'framefizz-'));
  const good = join(dir, 'task.json');
  writeFileSync(good, JSON.stringify({model: 'pixverse-v6:pixel', prompt: 'кадр', opts: {duration: '5'}}));
  const broken = join(dir, 'broken.json');
  writeFileSync(broken, '{не json');
  const empty = join(dir, 'empty.json');
  writeFileSync(empty, JSON.stringify({model: '  ', prompt: 'кадр', opts: {}}));

  await assert.rejects(run(['send', good]), /confirm-paid/, 'без подтверждения не отправляем');
  assert.equal(calls.length, 0, 'до подтверждения ни одного запроса');
  await assert.rejects(run(['send', broken, '--confirm-paid']), SyntaxError, 'битый JSON — SyntaxError, CLI покажет «Некорректный JSON»');
  await assert.rejects(run(['send', empty, '--confirm-paid']), /Неверное задание/);

  const savedFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ok: true, status: 200, json: async () => ({jobId: 'job-42'})});
  try {
    await run(['send', good, '--confirm-paid']);
    assert.match(out(), /job-42/, 'jobId напечатан: ' + out());
  } finally {
    globalThis.fetch = savedFetch;
  }
});

test('CLI: прокси бьёт в адрес сервиса из core.js и возвращает ответ как есть', async t => {
 const {plus} = require('./core');
 assert.match(plus, /^https:\/\/plusvibeapi\.ru$/, 'адрес сервиса — абсолютный https-адрес');
 const realFetch = globalThis.fetch;
 const upstream = [];
 globalThis.fetch = async (url, options) => {
  upstream.push({url, options});
  return {ok: true, status: 201, text: async () => '{"jobId":"job-7"}', headers: {get: () => 'application/json'}};
 };
 const {server} = require('./cli');
 const app = server();
 await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
 t.after(() => { app.close(); globalThis.fetch = realFetch; });
 const base = 'http://127.0.0.1:' + app.address().port;

 const res = await realFetch(base + '/plus/api/media/generate', {
  method: 'POST',
  headers: {Origin: base, 'Content-Type': 'application/json', Authorization: 'Bearer test-key'},
  body: JSON.stringify({model: 'pixverse-v6:pixel', prompt: 'кадр', opts: {}}),
 });
 assert.equal(res.status, 201, 'код сервиса пробрасывается как есть');
 assert.deepEqual(await res.json(), {jobId: 'job-7'});
 assert.equal(upstream.length, 1, 'ровно один запрос к сервису');
 assert.equal(upstream[0].url, 'https://plusvibeapi.ru/api/media/generate', 'адрес собран из core.plus, а не "undefined/" + путь');
 assert.equal(upstream[0].options.headers.Authorization, 'Bearer test-key', 'ключ уходит только сервису');
});

test('CLI: status проверяет id, неизвестная команда — справка и код 1', async t => {
  stubFetch(t, {jobId: 'job-42', status: 'готово'});
  const {out} = captureConsole(t);
  const savedCode = process.exitCode;
  t.after(() => { process.exitCode = savedCode; });

  await run(['status', 'job-42']);
  assert.match(out(), /"status": "готово"/, 'ответ сервиса напечатан как есть');

  out();
  await run(['status', '../etc/passwd']);
  assert.match(out(), /framefizz serve/, 'для плохого id печатается справка');
  assert.equal(process.exitCode, 1, 'плохой id — код возврата 1');

  process.exitCode = savedCode;
  await run(['нет-такой-команды']);
  assert.equal(process.exitCode, 1, 'неизвестная команда — код возврата 1');
});

test('CLI: serve с неверным портом не поднимает сервер', async t => {
  captureConsole(t);
  for (const port of ['0', '70000', 'мой-порт']) {
    await assert.rejects(run(['serve', port]), /Неверный порт/, 'порт «' + port + '» должен быть отвергнут');
  }
});
