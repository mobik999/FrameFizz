#!/usr/bin/env node
'use strict';
// Приводит bundle.resources в src-tauri/tauri.conf.json к списку studio-files.json.
// Запуск: node tools/sync-resources.cjs [--check]
//   --check — не писать, а лишь сообщить, синхронизировано ли (для CI).
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const confPath = path.join(root, 'src-tauri', 'tauri.conf.json');
const files = JSON.parse(fs.readFileSync(path.join(root, 'studio-files.json'), 'utf8'));

function expected() {
  const resources = {};
  for (const file of files) resources[`../${file}`] = `studio/${file}`;
  resources['../clips/*.webm'] = 'studio/clips/';
  return resources;
}

const want = expected();
const conf = JSON.parse(fs.readFileSync(confPath, 'utf8'));
const same = JSON.stringify(want) === JSON.stringify(conf.bundle.resources || {});

if (process.argv.includes('--check')) {
  if (same) {
    console.log('tauri.conf.json: ресурсы синхронизированы со studio-files.json');
    process.exit(0);
  }
  console.error('tauri.conf.json: bundle.resources рассинхронизирован со studio-files.json');
  console.error('запустите: node tools/sync-resources.cjs');
  process.exit(1);
}

if (same) {
  console.log('tauri.conf.json: изменений нет');
  process.exit(0);
}

// Переписываем только блок resources, чтобы не трогать форматирование остального файла.
const entries = Object.entries(want);
const block = [
  '"resources": {',
  ...entries.map(([from, to], i) => `      ${JSON.stringify(from)}: ${JSON.stringify(to)}${i === entries.length - 1 ? '' : ','}`),
  '    }',
].join('\n');
const text = fs.readFileSync(confPath, 'utf8');
const next = text.replace(/"resources"\s*:\s*\{[^}]*\}/, block);
if (next === text) throw Error('не удалось найти блок resources в tauri.conf.json');
fs.writeFileSync(confPath, next);
console.log(`tauri.conf.json: resources обновлены (${files.length} файлов + clips)`);
