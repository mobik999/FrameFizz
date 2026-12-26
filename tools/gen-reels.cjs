#!/usr/bin/env node
'use strict';
// Генерирует reels.js из reels.json (единственный источник правды — JSON).
// Запуск: node tools/gen-reels.cjs
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const reels = JSON.parse(fs.readFileSync(path.join(root, 'reels.json'), 'utf8'));
if (!Array.isArray(reels) || !reels.length) throw Error('reels.json: ожидался непустой массив');
const ids = reels.map(r => r.id);
if (new Set(ids).size !== ids.length) throw Error('reels.json: повторяющиеся id');
for (const r of reels) {
  for (const key of ['id', 'title', 'category', 'prompt']) {
    if (typeof r[key] !== 'string' || !r[key].trim()) throw Error(`reels.json: ${r.id || '?'} без поля ${key}`);
  }
  if (!/^[\w-]+$/.test(r.id)) throw Error(`reels.json: недопустимый id ${r.id}`);
}
// Файл — модуль (см. ff.js): наружу отдаётся только аксессор FF.reels,
// потому что bare const в глобальной области был бы ещё одним глобальным именем.
const wrapper = [
  '(()=>{',
  "'use strict';",
  '// мост в общее пространство FF (ff.js): глобальных объявлений в файле нет',
  "globalThis.FF=globalThis.FF||{};",
  "for(const [k,g,s] of [['reels',()=>reels]])Object.defineProperty(globalThis.FF,k,{get:g,set:s,enumerable:true,configurable:true});",
  '// Сгенерировано из reels.json — не править вручную (node tools/gen-reels.cjs)',
  `const reels = ${JSON.stringify(reels, null, 2)};`,
  "if(typeof module!=='undefined')module.exports=reels;",
  '})();',
  '',
].join('\n');
fs.writeFileSync(path.join(root, 'reels.js'), wrapper);
console.log(`reels.js обновлён из reels.json (${reels.length} шаблонов)`);
