(() => {
 'use strict';
 if (window.top !== window || location.href !== 'http://127.0.0.1:8792/') return;

 let scriptError = false;
 window.addEventListener('error', event => {
  if (event.target === window || event.target?.tagName === 'SCRIPT') scriptError = true;
 }, true);
 window.addEventListener('unhandledrejection', () => { scriptError = true; });
 const titles = {
  pass: 'FrameFizz self-test: pass',
  gallery: 'FrameFizz self-test: gallery',
  video: 'FrameFizz self-test: video',
  repeat: 'FrameFizz self-test: repeat',
  range: 'FrameFizz self-test: range',
  dialog: 'FrameFizz self-test: dialog',
  script: 'FrameFizz self-test: script',
 };
 let failure = 'gallery';
 const check = condition => { if (!condition) throw new Error('Smoke test assertion failed'); };

 async function run() {
  check(document.querySelector('.reels'));
  const videos = [...document.querySelectorAll('.reels video')];
  check(videos.length === 13);

  failure = 'video';
  await Promise.all(videos.map(video => {
   check(!video.error);
   if (video.readyState >= 2) return;
   return new Promise((resolve, reject) => {
    video.addEventListener('loadeddata', resolve, { once: true });
    video.addEventListener('error', reject, { once: true });
    video.preload = 'auto';
   });
  }));
  check(videos.every(video => video.videoWidth > 0));
  await videos[0].play();
  videos[0].pause();

  failure = 'repeat';
  const repeat = document.querySelector('button[aria-label="Повторить: Танцующие коты"]');
  check(repeat && !repeat.disabled);
  repeat.click();
  check(document.querySelector('#desk').getAttribute('aria-pressed') === 'true');
  check(document.querySelector('#promptText').value.includes('Два рыжих кота'));
  check(document.querySelector('#mode').value === '0');

  failure = 'dialog';
  document.querySelector('#provider').click();
  const popup = document.querySelector('#popup');
  check(popup.open);
  popup.querySelector('.dialog-close').click();
  check(!popup.open);

  failure = 'range';
  const response = await fetch('/clips/cats.webm', { headers: { Range: 'bytes=0-20' } });
  check(response.status === 206 && (await response.arrayBuffer()).byteLength === 21);
  check(!scriptError);
 }

 // Результат сообщаем двумя каналами: заголовком окна (его слушает Tauri) и
 // window.__selfTest — по нему видно состояние в отладчике и он пригодится,
 // если появится IPC без плагинов.
 function signal(status) {
  window.__selfTest = status;
  document.title = titles[status];
 }

 async function report() {
  let deadline;
  try {
   const timeout = new Promise((_, reject) => { deadline = setTimeout(reject, 55000); });
   await Promise.race([run(), timeout]);
   signal('pass');
  } catch {
   signal(scriptError ? 'script' : failure);
  } finally {
   clearTimeout(deadline);
  }
 }

 if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', report, { once: true });
 } else {
  report();
 }
})();
