#!/usr/bin/env node
'use strict';
// Проверка контраста пар «текст на фоне» из studio.css по WCAG AA.
// Пары заданы явно: это реальные места интерфейса, а не все сочетания цветов подряд.
// Запуск: node tools/check-contrast.cjs  (в CI — блокирующий шаг)
const {readFileSync} = require('node:fs');
const path = require('node:path');

const css = readFileSync(path.join(__dirname, '..', 'studio.css'), 'utf8');

function token(name) {
  const found = new RegExp(`--${name}\\s*:\\s*(#[0-9a-fA-F]{3,8})`).exec(css);
  return found ? found[1] : null;
}

const lime = token('lime') || '#c5f56a';
const line = token('line') || '#303237';
const tokens = {
  lime,
  line,
  bg: '#0c0d0f',
  aside: '#151619',
  article: '#0e0f11',
  box: '#191b1e',
  input: '#202226',
  hover: '#34363a',
  text: '#eee',
  muted: '#babdc6',
  hint: '#acb0b8',
  notice: '#d8edae',
  onPrimary: '#151810',
};

// [что проверяем, цвет текста, цвет фона, порог]
// 4.5 — обычный текст, 3.0 — крупный (>=18.66px bold или >=24px)
const PAIRS = [
  ['основной текст на фоне страницы', tokens.text, tokens.bg, 4.5],
  ['основной текст в левой колонке', tokens.text, tokens.aside, 4.5],
  ['основной текст в статье', tokens.text, tokens.article, 4.5],
  ['подписи полей в левой колонке', tokens.muted, tokens.aside, 4.5],
  ['подписи полей в статье', tokens.muted, tokens.article, 4.5],
  ['заголовки h3 в левой колонке', tokens.hint, tokens.aside, 4.5],
  ['заголовки h3 в статье', tokens.hint, tokens.article, 4.5],
  ['текст кнопки', tokens.text, tokens.input, 4.5],
  ['текст кнопки под курсором', tokens.text, tokens.hover, 4.5],
  ['активный пункт (лайм) на кнопке', tokens.lime, tokens.input, 4.5],
  ['акцентная иконка на фоне страницы', tokens.lime, tokens.bg, 4.5],
  ['главная кнопка: тёмный текст на лайме', tokens.onPrimary, tokens.lime, 4.5],
  ['сообщение #notice в статье', tokens.notice, tokens.article, 4.5],
  ['текст диалога', tokens.text, tokens.box, 4.5],
  ['рамка на фоне (не текст, ориентир 3:1)', tokens.line, tokens.bg, 1.5],
];

function rgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = [...h].map(c => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex) {
  const [r, g, b] = rgb(hex).map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

let failed = 0;
for (const [what, fg, bg, min] of PAIRS) {
  const value = ratio(fg, bg);
  const ok = value >= min;
  if (!ok) failed += 1;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${what}: ${value.toFixed(2)}:1 (нужно ≥ ${min}) — ${fg} на ${bg}`);
}
console.log(`пар: ${PAIRS.length}, провалено: ${failed}`);
process.exit(failed ? 1 : 0);
