'use strict';
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright');

async function waitForWebView(endpoint, pid) {
 const deadline = Date.now() + 45000;
 let lastError;
 while (Date.now() < deadline) {
  if (pid) {
   try { process.kill(pid, 0); }
   catch (error) { if (error.code === 'ESRCH') throw new Error('FrameFizz exited before WebView2 was ready'); else throw error; }
  }
  try {
   const response = await fetch(endpoint + '/json/version', { signal: AbortSignal.timeout(2000) });
   if (!response.ok) throw new Error('CDP status ' + response.status);
   if ((await response.json()).webSocketDebuggerUrl) return;
   throw new Error('CDP websocket is not ready');
  } catch (error) { lastError = error; }
  await delay(350);
 }
 throw new Error('WebView2 did not open its test port in 45 seconds', { cause: lastError });
}

async function run() {
 const endpoint = 'http://127.0.0.1:9224';
 const studio = 'http://127.0.0.1:8792';
 await waitForWebView(endpoint, Number(process.argv[2] || 0));
 const browser = await chromium.connectOverCDP(endpoint, { timeout: 30000 });
 try {
  const context = browser.contexts()[0];
  const page = context.pages()[0] || await context.waitForEvent('page', { timeout: 20000 });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.waitForURL(studio + '/', { timeout: 30000 });
  await page.reload();
  await page.getByRole('heading', { name: 'Видеошаблоны' }).waitFor({ timeout: 20000 });
  const videos = page.locator('.reels video');
  assert.equal(await videos.count(), 13);
  await page.waitForFunction(() => [...document.querySelectorAll('.reels video')].length === 13 && [...document.querySelectorAll('.reels video')].every(v => v.readyState >= 2 && v.videoWidth > 0), null, { timeout: 45000 });
  await page.getByRole('button', { name: 'Повторить: Танцующие коты' }).click();
  assert.match(await page.locator('#promptText').inputValue(), /Два рыжих кота/);
  assert.equal(await page.locator('#mode').inputValue(), '0');
  const result = await fetch(studio + '/clips/cats.webm', { headers: { Range: 'bytes=0-20' } });
  assert.equal(result.status, 206);
  assert.equal((await result.arrayBuffer()).byteLength, 21);
  assert.deepEqual(errors, []);
  console.log('Desktop: 13 playable videos, Repeat, prompt, range response and no script errors.');
 } finally {
  await browser.close();
 }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
