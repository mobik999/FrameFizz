'use strict';
// Переводит один файл из «глобальных объявлений» в приватный IIFE-модуль,
// который отдаёт наружу только нужное — через аксессоры объекта FF (см. ff.js).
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

// какой файл объявляет какое имя (дубли уже отсекает tools/scope.cjs)
const owner = new Map();
for (const item of items) for (const d of item.declared) owner.set(d.name, item.file);

const mine = byFile.get(target);
// файл уже модуль (например, reels.js собрал генератор) — тогда только переписываем ссылки
const refsOnly = mine.wrapped && /globalThis\.FF\s*=/.test(mine.code);
if (mine.wrapped && !refsOnly) {
  console.error(target, 'уже в IIFE, но без моста FF — оборачивать повторно нельзя');
  process.exit(1);
}
const myNames = new Set(mine.declared.map(d => d.name));

function rewrite(code, free, names) {
  const edits = free
    .filter(f => names.has(f.name))
    .sort((a, b) => b.start - a.start);
  let out = code;
  for (const f of edits) {
    const text = f.shorthand ? `${f.name}:FF.${f.name}` : `FF.${f.name}`;
    out = out.slice(0, f.start) + text + out.slice(f.end);
  }
  return { out, count: edits.length };
}

// Аксессоры, а не снимок значения: `const $=…` и `let selected` на момент вставки
// моста ещё не готовы (TDZ) либо меняются позже, а getter читает их при обращении.
const matrix = mine.declared
  .map(d => {
    const live = d.kind === 'let' || d.kind === 'var';
    return `['${d.name}',()=>${d.name}${live ? `,v=>{${d.name}=v}` : ''}]`;
  })
  .join(',');
const bridge = [
  '// мост в общее пространство FF (ff.js): глобальных объявлений в файле нет',
  'globalThis.FF=globalThis.FF||{};',
  `for(const [k,g,s] of [${matrix}])Object.defineProperty(globalThis.FF,k,{get:g,set:s,enumerable:true,configurable:true});`,
].join('\n');

if (refsOnly) {
  const report = [`${target}: уже модуль, переписываю ссылки`];
  const writes = new Map();
  for (const item of items) {
    if (item.file === target) continue;
    const { out, count } = rewrite(item.code, item.free, myNames);
    if (count) { report.push(`${item.file}: ${count} ссылок -> FF.*`); writes.set(item.file, out); }
  }
  for (const [file, text] of writes) {
    if (dry) fs.writeFileSync(path.join('/tmp', 'ns-' + file), text);
    else fs.writeFileSync(path.join(root, file), text);
  }
  console.log(report.join('\n'));
  console.log(dry ? '— сухой прогон, файлы не изменены' : '— записано файлов: ' + writes.size);
  process.exit(0);
}

let code = mine.code;
// мост встаёт сразу после директивы 'use strict', иначе она перестаёт быть директивой
let prologue = '';
const strict = /^'use strict';?\r?\n/.exec(code);
if (strict) prologue = strict[0];
const body = code.slice(prologue.length).replace(/\n?$/, '\n');
const next = `(()=>{\n${prologue}${bridge}\n${body}})();\n`;

const report = [`${target}: обёрнут в IIFE, наружу ${mine.declared.length} имён (${mine.declared.filter(d => d.kind === 'let' || d.kind === 'var').length} с записью)`];
const writes = new Map([[target, next]]);
for (const item of items) {
  if (item.file === target) continue;
  const { out, count } = rewrite(item.code, item.free, myNames);
  if (count) {
    report.push(`${item.file}: ${count} ссылок -> FF.*`);
    writes.set(item.file, out);
  }
}
for (const [file, text] of writes) {
  if (dry) fs.writeFileSync(path.join('/tmp', 'ns-' + file), text);
  else fs.writeFileSync(path.join(root, file), text);
}
console.log(report.join('\n'));
console.log(dry ? '— сухой прогон, файлы не изменены' : '— записано файлов: ' + writes.size);
