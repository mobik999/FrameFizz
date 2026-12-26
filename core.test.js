'use strict';
// Тесты чистого ядра (core.js): без DOM, без сети, без FF.*.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {
  plus, kinds, isLink, matches, normalize, estimate, defaults, textVideo,
  modelList, loadDraft, loadMode, storedDraft, DRAFT_VERSION,
} = require('./core');

const base = {
  model: 'sample', kind: 'video', unit: 'за секунду', fromRub: 3,
  params: [
    {key: 'input', type: 'select', options: ['image-to-video', 'text-to-video']},
    {key: 'duration', type: 'number', default: '5'},
    {key: 'audio', type: 'bool', default: false},
    {key: 'image_url', type: 'text'},
  ],
  tiers: [{when: {duration: '5', audio: 'true'}, priceRub: 31.25}],
};

test('ядро: адрес сервиса и словарь типов', () => {
  assert.equal(plus, 'https://plusvibeapi.ru');
  assert.deepEqual(kinds, {video: 'видео', image: 'изображение', audio: 'аудио', music: 'музыка', '3d': '3D'});
});

test('ядро: ссылочные поля отличаются от обычных', () => {
  for (const key of ['image_url', 'video_urls', 'input_urls', 'imageUrls']) assert.equal(isLink(key), true, key);
  for (const key of ['prompt', 'image', 'audio_urls_extra', 'duration']) assert.equal(isLink(key), false, key);
});

test('ядро: matches принимает массивы, строки и пустые условия', () => {
  assert.equal(matches(undefined, {}), true);
  assert.equal(matches({}, {input: 'video'}), true);
  assert.equal(matches({input: ['image', 'video']}, {input: 'video'}), true);
  assert.equal(matches({input: 'video'}, {input: 'video'}), true);
  assert.equal(matches({input: 'image'}, {input: 'video'}), false);
  assert.equal(matches({duration: 5}, {duration: '5'}), true, 'число и строка сравниваются по значению');
});

test('ядро: normalize отбрасывает мусор и опасные ключи', () => {
  assert.throws(() => normalize(null), /Нет медиакаталога/);
  assert.throws(() => normalize({models: 'нет'}), /Нет медиакаталога/);
  assert.throws(() => normalize({models: []}), /Не удалось прочитать модели/);
  const source = {
    models: [
      {model: 'ok', kind: 'image', params: []},
      {model: 'bad-kind', kind: 'unknown', params: []},
      {kind: 'video', params: []},
      {model: 'no-params', kind: 'video'},
      {model: 'risky', kind: 'video', params: [{key: '__proto__'}, {key: 'a-b'}, {key: 'keep', options: [1, 2]}]},
    ],
  };
  const result = normalize(source);
  assert.deepEqual(result.map(m => m.id), ['ok', 'risky']);
  assert.deepEqual(Object.keys(result[1].fields), ['keep'], 'ключи __proto__ и a-b не должны попасть в поля');
  assert.deepEqual(result[1].fields.keep, [['1', '1', false], ['2', '2', false]]);
});

test('ядро: normalize размечает bool, подписи и выбранное по умолчанию', () => {
  const [m] = normalize({models: [base]});
  assert.equal(m.type, 'видео');
  assert.equal(m.label, 'sample', 'без label берётся id');
  assert.deepEqual(m.fields.audio, [['true', 'Да', false], ['false', 'Нет', true]]);
  assert.deepEqual(m.fields.duration, [], 'число без options не даёт вариантов, значение берётся из default');
  assert.deepEqual(m.fields.image_url, []);
  const [withVariant] = normalize({models: [{...base, label: 'Метка', variants: [{addressAs: 'addr:white'}]}]});
  assert.equal(withVariant.id, 'addr:white');
  assert.equal(withVariant.label, 'Метка');
});

test('ядро: unavailable и placeholder-цены честно помечаются', () => {
  const [disabled] = normalize({models: [{...base, generationAvailable: false, unavailableReason: 'нет мест'}]});
  assert.equal(disabled.disabled, true);
  assert.equal(disabled.reason, 'нет мест');
  const [videoOff] = normalize({models: [base], videoDisabled: true});
  assert.equal(videoOff.disabled, true);
  const [noPrice] = normalize({models: [{...base, priceUnavailable: true}]});
  assert.equal(noPrice.price, null);
  assert.equal(estimate(noPrice, {}), null, 'без цены оценка невозможна');
  const [placeholder] = normalize({models: [base], pricesArePlaceholder: true});
  assert.equal(placeholder.price, null);
  assert.deepEqual(placeholder.tiers, []);
});

test('ядро: estimate считает по тарифу, штукам и единицам', () => {
  const [m] = normalize({models: [base]});
  assert.deepEqual(estimate(m, {duration: '5'}), {rub: 15, matched: false});
  assert.deepEqual(estimate(m, {duration: '5', audio: 'true'}), {rub: 31.25, matched: true});
  assert.equal(estimate(null, {}), null);
  assert.equal(estimate({...m, disabled: true}, {}), null);
  assert.equal(estimate(m, {duration: '0'}), null, 'нулевая длительность — не цена');
  assert.equal(estimate(m, {duration: 'abc'}), null);
  const image = {price: 10, unit: 'за изображение'};
  assert.deepEqual(estimate(image, {}), {rub: 10, matched: false});
  assert.deepEqual(estimate(image, {num_images: '3'}), {rub: 30, matched: false});
  assert.deepEqual(estimate({price: 7, unit: 'за ролик'}, {}), {rub: 7, matched: false});
  assert.equal(estimate({price: 7, unit: 'за попугая'}, {}), null, 'неизвестная единица — не считаем');
  assert.equal(estimate({price: 0, unit: 'за файл'}, {}), null);
});

test('ядро: defaults уважает флаг по умолчанию и особенности режимов', () => {
  const [m] = normalize({models: [base]});
  assert.deepEqual(defaults(m, 0), {input: 'text-to-video', duration: '5', audio: 'false'});
  assert.equal(defaults(m, 1).input, 'image-to-video');
  const pixel = normalize({models: [{...base, model: 'pixverse-v6:pixel'}]})[0];
  assert.deepEqual(defaults(pixel, 0), {
    input: 'text-to-video', duration: '5', audio: 'false', quality: '720p', multi_clip: 'false', aspect_ratio: '9:16',
  });
  assert.equal(defaults(pixel, 1).quality, undefined, 'правка палитры только для режима 0');
});

test('ядро: textVideo и modelList', () => {
  const [m] = normalize({models: [base]});
  assert.equal(textVideo(m), true);
  assert.equal(textVideo({fields: {input: [['image-to-video']]}}), false);
  assert.equal(textVideo({fields: {mode: [['TEXT_2_VIDEO']]}}), true);
  assert.throws(() => modelList(null), /не вернул список моделей/);
  assert.deepEqual(modelList({data: [{id: 'b'}, {id: 'a'}, {id: 'b'}, {}, {id: 5}, {id: '  '}]}), ['b', 'a']);
});

test('ядро: черновик, версия схемы и режим', () => {
  assert.equal(DRAFT_VERSION, 1);
  assert.equal(storedDraft(), null, 'в Node localStorage нет');
  assert.deepEqual(loadDraft('{"stars":"нет","reel":5}'), {v: 1, models: {}, texts: {}, opts: {}});
  assert.deepEqual(loadDraft('{"models":{"0":"x"},"stars":["a"],"reel":"cats"}'), {
    v: 1, models: {0: 'x'}, texts: {}, opts: {}, stars: ['a'], reel: 'cats',
  });
  assert.equal(loadMode('0', 1), 0);
  assert.equal(loadMode(0, 0), 0, 'пустой список режимов — всё равно 0');
});
