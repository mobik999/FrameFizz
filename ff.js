'use strict';
// Единственное имя, которое приложение оставляет в глобальной области.
// Каждый модуль (catalog, reels, provider, studio, timeline, scene) живёт
// в собственном IIFE и складывает наружу только то, что реально нужно другим.
globalThis.FF = globalThis.FF || {};
