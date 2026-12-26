'use strict';
// Статический анализ областей видимости на acorn (только этап разработки).
// Внешний API: analyze(code) -> { declared, free, wrapped }
//   declared: [{ name, kind }]  — объявления верхнего уровня файла
//   free: [{ name, start, end, shorthand }] — ссылки, не разрешённые внутри файла
//   wrapped: true, если файл уже обёрнут в IIFE (timeline.js, scene.js)
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');

const root = path.join(__dirname, '..');
const FILES = ['catalog.js', 'reels.js', 'core.js', 'provider.js', 'studio.js', 'timeline.js', 'scene.js'];

// имена, которые предоставляет браузер или сам движок
const GLOBALS = new Set(`window document console Math JSON Object Array String Number Boolean Symbol
Promise Map Set WeakMap WeakSet Date RegExp Error TypeError RangeError SyntaxError URL URLSearchParams
AbortSignal AbortController Blob File FileReader FormData Response Request Headers fetch setTimeout
clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame localStorage
sessionStorage navigator location history performance alert confirm prompt Image Audio Option
HTMLElement HTMLCanvasElement HTMLVideoElement HTMLImageElement HTMLInputElement HTMLMediaElement
Node Text Event CustomEvent KeyboardEvent MouseEvent DragEvent ResizeObserver MutationObserver
IntersectionObserver Audio NodeFilter Intl isNaN isFinite parseInt parseFloat encodeURIComponent
decodeURIComponent structuredClone queueMicrotask addEventListener removeEventListener dispatchEvent
getComputedStyle matchMedia indexedDB caches crypto atob btoa devicePixelRatio innerWidth innerHeight
scrollY scrollTo open close MediaRecorder AudioContext MediaStream MediaSource ReadableStream
TextDecoder TextEncoder Uint8Array Float32Array ArrayBuffer module exports require
undefined NaN Infinity globalThis self top parent frames arguments`
  .split(/\s+/).filter(Boolean));
// FF — единственное собственное глобальное имя проекта; объявляет его ff.js
GLOBALS.add('FF');

function analyze(code) {
  const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script' });
  const declared = [];
  const free = [];
  let wrapped = false;
  let bodyNodes = ast.body;
  const top = { parent: null, names: new Set() };

  // IIFE: (()=>{ ... })() или (function(){ ... })()
  if (ast.body.length === 1 && ast.body[0].type === 'ExpressionStatement') {
    const call = ast.body[0].expression;
    if (call.type === 'CallExpression' && /^(Arrow)?FunctionExpression$/.test(call.callee.type)) {
      wrapped = true;
      const fn = call.callee;
      if (fn.params.length) throw new Error('IIFE с параметрами не поддерживается');
      if (fn.body.type !== 'BlockStatement') throw new Error('IIFE без блока');
      bodyNodes = fn.body.body;
    }
  }

  function addName(pattern, scope, top = false) {
    if (!pattern) return;
    switch (pattern.type) {
      case 'Identifier':
        scope.names.add(pattern.name);
        if (top && !declared.some(d => d.name === pattern.name)) declared.push({ name: pattern.name, kind: currentKind });
        return;
      case 'ObjectPattern': pattern.properties.forEach(p => addName(p.value || p.argument, scope, top)); return;
      case 'ArrayPattern': pattern.elements.forEach(e => addName(e, scope, top)); return;
      case 'AssignmentPattern': addName(pattern.left, scope, top); return;
      case 'RestElement': addName(pattern.argument, scope, top); return;
      default: return;
    }
  }
  let currentKind = 'let';
  function resolve(scope, name) {
    for (let s = scope; s; s = s.parent) if (s.names.has(name)) return true;
    return false;
  }
  const newScope = (parent, isFunction) => ({ parent, function: isFunction, names: new Set() });

  function declareVar(node, scope) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'VariableDeclaration' && node.kind === 'var') {
      node.declarations.forEach(d => { currentKind = 'var'; addName(d.id, scope, false); });
    }
    if (/Function/.test(node.type) || node.type === 'ClassDeclaration') return;
    forEachChild(node, child => declareVar(child, scope));
  }

  function forEachChild(node, fn) {
    for (const key of Object.keys(node)) {
      if (['type', 'start', 'end', 'loc', 'range'].includes(key)) continue;
      const value = node[key];
      if (Array.isArray(value)) value.forEach(c => c && typeof c.type === 'string' && fn(c));
      else if (value && typeof value.type === 'string') fn(value);
    }
  }

  function visitPattern(pattern, scope) {
    if (!pattern) return;
    switch (pattern.type) {
      case 'AssignmentPattern': visit(pattern.right, scope); visitPattern(pattern.left, scope); return;
      case 'ObjectPattern': pattern.properties.forEach(p => {
        if (p.computed) visit(p.key, scope);
        visitPattern(p.value || p.argument, scope);
      }); return;
      case 'ArrayPattern': pattern.elements.forEach(e => visitPattern(e, scope)); return;
      case 'RestElement': visitPattern(pattern.argument, scope); return;
      default: return;
    }
  }

  function visit(node, scope, parent) {
    if (!node || typeof node.type !== 'string') return;
    switch (node.type) {
      case 'FunctionDeclaration':
        if (node.id) scope.names.add(node.id.name);
        visitFunction(node, scope);
        return;
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        visitFunction(node, scope);
        return;
      case 'VariableDeclaration': {
        const kind = node.kind;
        node.declarations.forEach(d => { if (kind !== 'var') { currentKind = kind; addName(d.id, scope, scope.top); } });
        node.declarations.forEach(d => { visitPattern(d.id, scope); visit(d.init, scope, d); });
        return;
      }
      case 'ClassDeclaration': {
        if (node.id) scope.names.add(node.id.name);
        visit(node.superClass, scope, node);
        visit(node.body, newScope(scope, false), node);
        return;
      }
      case 'ClassExpression': {
        const inner = newScope(scope, false);
        if (node.id) inner.names.add(node.id.name);
        visit(node.superClass, inner, node);
        visit(node.body, inner, node);
        return;
      }
      case 'BlockStatement':
      case 'SwitchStatement': {
        const inner = newScope(scope, false);
        forEachChild(node, c => visit(c, inner, node));
        return;
      }
      case 'ForStatement':
      case 'ForOfStatement':
      case 'ForInStatement': {
        const inner = newScope(scope, false);
        forEachChild(node, c => visit(c, inner, node));
        return;
      }
      case 'CatchClause': {
        const inner = newScope(scope, false);
        if (node.param) addName(node.param, inner, false);
        visit(node.body, inner, node);
        return;
      }
      case 'Identifier': {
        if (resolve(scope, node.name) || GLOBALS.has(node.name)) return;
        const shorthand = !!(parent && parent.type === 'Property' && parent.shorthand && parent.value === node);
        free.push({ name: node.name, start: node.start, end: node.end, shorthand });
        return;
      }
      case 'MemberExpression': {
        visit(node.object, scope, node);
        if (node.computed) visit(node.property, scope, node);
        return;
      }
      case 'Property':
      case 'PropertyDefinition':
      case 'MethodDefinition': {
        if (node.computed) visit(node.key, scope, node);
        visit(node.value, scope, node);
        return;
      }
      case 'LabeledStatement': visit(node.body, scope, node); return;
      case 'BreakStatement':
      case 'ContinueStatement':
      case 'MetaProperty': return;
      case 'ImportDeclaration':
      case 'ExportNamedDeclaration':
      case 'ExportDefaultDeclaration': throw new Error('ESM не поддерживается');
      default: break;
    }
    forEachChild(node, c => visit(c, scope, node));
  }

  function visitFunction(node, scope) {
    const inner = newScope(scope, true);
    if (node.type === 'FunctionExpression' && node.id) inner.names.add(node.id.name);
    node.params.forEach(p => { addName(p, inner, false); visitPattern(p, inner); });
    if (node.body.type === 'BlockStatement') {
      node.body.body.forEach(n => declareVar(n, inner));
      node.body.body.forEach(n => predeclare(n, inner));
      node.body.body.forEach(n => visit(n, inner, node));
    } else visit(node.body, inner, node);
  }

  // имена известны до первого использования (hoisting const/let/function в том же блоке)
  function predeclare(n, scope, record) {
    if (n.type === 'VariableDeclaration' && n.kind !== 'var') n.declarations.forEach(d => { currentKind = n.kind; addName(d.id, scope, !!record); });
    if (n.type === 'FunctionDeclaration' && n.id) { currentKind = 'function'; addName(n.id, scope, !!record); }
    if (n.type === 'ClassDeclaration' && n.id) { currentKind = 'class'; addName(n.id, scope, !!record); }
  }
  top.top = true;
  bodyNodes.forEach(n => declareVar(n, top));
  // предпроход: объявления верхнего уровня известны до первого использования
  for (const n of bodyNodes) predeclare(n, top, true);
  bodyNodes.forEach(n => visit(n, top, null));
  return { declared, free, wrapped };
}

function load() {
  return FILES.map(file => ({ file, code: fs.readFileSync(path.join(root, file), 'utf8') }));
}

module.exports = { analyze, load, FILES, GLOBALS, root };

if (require.main === module) {
  const items = load().map(({ file, code }) => ({ file, ...analyze(code) }));
  const owner = new Map();
  for (const r of items) for (const d of r.declared) {
    if (owner.has(d.name)) console.log('ДУБЛЬ', d.name, owner.get(d.name), 'и', r.file);
    owner.set(d.name, r.file);
  }
  let total = 0;
  for (const r of items) {
    const external = [...new Set(r.free.map(f => f.name))].filter(n => owner.has(n) && owner.get(n) !== r.file);
    total += r.free.length;
    console.log(`${r.file}: объявлено ${r.declared.length}, берёт извне ${external.length}${r.wrapped ? ' (IIFE)' : ''}`);
    if (external.length) console.log('  читает:', external.sort().join(' '));
    const unknown = [...new Set(r.free.map(f => f.name))].filter(n => !owner.has(n));
    if (unknown.length) console.log('  НЕИЗВЕСТНО:', unknown.join(' '));
  }
  console.log('объявлено имён:', owner.size, '| свободных ссылок:', total);
}
