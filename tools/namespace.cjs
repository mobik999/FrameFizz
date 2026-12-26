'use strict';
// Переводит один файл из «глобальных объявлений» в приватный IIFE-модуль,
// экспортирующий нужные имена в общее пространство FF (см. ff.js).
// Использование: node tools/namespace.cjs <файл> [--dry]
// После каждого файла: npm test && node tools/ui-probe.cjs
const fs = require('fs');
const path = require('path');
const { analyze, load, FILES, root } = require('./scope.cjs');

const target = process.argv[2];
const dry = process.argv.includes('--dry');
if (!target || !FILES.includes(target)) {
  console.error('укажите файл из списка:', FILES.join(' '));
  process.exit(1);
}

const items = load().map(({ file, code }) => ({ file, code, ...analyze(code) }));
const byFile = new Map(items.map(i => [i.file, i]));
const wrapped = file => byFile.get(file).wrapped;

// какие имена какой файл объявляет
const owner = new Map();
for (const item of items) for (const d of item.declared) owner.set(d.name, item.file);

// модули, которые уже экспортируют в FF (обёрнуты): только их имена переписываем
const exported = new Set();
for (const item of items) {
  if (!wrapped(item.file)) continue;
  for (const d of item.declared) exported.add(d.name);
}
const mine = byFile.get(target);
for (const d of mine.declared) exported.add(d.name); // целевой файл тоже станет модулем

function rewrite(code, free, names) {
  const edits = free
    .filter(f => names.has(f.name) && owner.get(f.name) !== target)
    .sort((a, b) => b.start - a.start);
  let out = code;
  for (const f of edits) {
    const text = f.shorthand ? `${f.name}:FF.${f.name}` : `FF.${f.name}`;
    out = out.slice(0, f.start) + text + out.slice(f.end);
  }
  return { out, count: edits.length };
}

const myNames = new Set(mine.declared.map(d => d.name));
const plain = [];
const live = [];
for (const d of mine.declared) {
  if (d.kind === 'let' || d.kind === 'var') live.push(d.name);
  else plain.push(d.name);
}
const bridge = [
  'globalThis.FF=globalThis.FF||{};',
  '// мост в общее пространство FF (ff.js): файл больше не засоряет глобальную область',
  plain.length ? `Object.assign(globalThis.FF,{${plain.join(',')}});` : '',
  live.length ? `for(const [k,g,s] of [${live.map(n => `['${n}',()=>${n},v=>{${n}=v}]`).join(',')}])Object.defineProperty(globalThis.FF,k,{get:g,set:s,enumerable:true,configurable:true});` : '',
].filter(Boolean).join('\n');

let changed = 0;
const report = [];
for (const item of items) {
  let code = item.code;
  if (item.file === target) {
    if (!item.wrapped) {
      const body = code.endsWith('\n') ? code : code + '\n';
      code = `(()=>{\n${body}${bridge}\n})();\n`;
    } else {
      const marker = '})();';
      const at = code.lastIndexOf(marker);
      if (at < 0) throw new Error('не найден конец IIFE в ' + target);
      code = `${code.slice(0, at)}${bridge}\n${code.slice(at)}`;
    }
    changed += 1;
    report.push(`${target}: обёрнут, экспортирует ${mine.declared.length} имён (${live.length} через getter)`);
  } else {
    const { out, count } = rewrite(code, item.free, myNames);
    if (count) report.push(`${item.file}: ${count} ссылок -> FF.*`);
    code = out;
    changed += count ? 1 : 0;
  }
  if (code !== item.code) {
    if (dry) fs.writeFileSync(path.join('/tmp', 'ns-' + item.file), code);
    else fs.writeFileSync(path.join(root, item.file), code);
  }
}
console.log(report.join('\n'));
console.log(dry ? '— сухой прогон, файлы не изменены' : '— записано файлов: ' + changed);
