'use strict';
// Единственное имя, которое приложение оставляет в глобальной области.
// Каждый модуль (catalog, reels, provider, studio, timeline, scene) живёт
// в собственном IIFE и складывает наружу только то, что реально нужно другим.
globalThis.FF = globalThis.FF || {};

// Явные связи между модулями вместо перезаписи чужих переменных:
//   FF.hooks.scene.build(data) — сцена дописывает промпт перед отправкой;
//   FF.on('settings', fn) / FF.emit('settings') — «настройки изменились».
// Список подписчиков: scene.js (единственный) — renderScene.
FF.hooks = {};
(() => {
  const listeners = new Map();
  FF.on = (name, fn) => listeners.set(name, [...(listeners.get(name) || []), fn]);
  FF.emit = (name, ...args) => (listeners.get(name) || []).forEach(fn => fn(...args));
})();
