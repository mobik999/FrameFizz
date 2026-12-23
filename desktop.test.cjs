'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function run() {
 const endpoint = 'http://127.0.0.1:9224';
 const studio = 'http://127.0.0.1:8792';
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
