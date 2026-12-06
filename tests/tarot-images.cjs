// Run with installed Edge, or pass --webkit after installing Playwright WebKit.
const {chromium, webkit, devices} = require('playwright');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const key = 'daily-tarot-journal-v1';
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
  '.webmanifest':'application/manifest+json','.webp':'image/webp','.png':'image/png'};
const mediaCache = 'paw:/paw/:media';
let rejectMediaWrites = true;
let serverUnavailable = false;
const server = http.createServer(async (req, res) => {
  if (serverUnavailable) { res.writeHead(503).end(); return; }
  try {
    const url = new URL(req.url, 'http://localhost');
    const file = decodeURIComponent(url.pathname.replace(/^\/paw\//, '')) || 'index.html';
    let body = await fs.readFile(path.join(root, file));
    if (file === 'sw.js' && rejectMediaWrites) {
      // Model a cold image cache that cannot write, while the PWA shell remains readable.
      body = body.toString().replace(/const SHELL_VERSION = \d+;/, 'const SHELL_VERSION = 0;') + `
        const cachePut = Cache.prototype.put;
        Cache.prototype.put = function(url, response) {
          if (String(url).endsWith('.webp')) throw new DOMException('Media cache full', 'QuotaExceededError');
          return cachePut.call(this, url, response);
        };`;
    }
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch (_) { res.writeHead(404).end(); }
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = process.argv.includes('--webkit') ? await webkit.launch() : await chromium.launch({channel:'msedge'});
    const context = await browser.newContext({...devices['iPhone SE'], viewport:{width:320,height:568}});
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.clock.setFixedTime(new Date('2026-09-03T12:00:00'));
    const url = 'http://127.0.0.1:' + server.address().port + '/paw/';
    const raw = JSON.stringify({days:{
      '2026-09-01':{card:{index:0,reversed:true}},
      '2026-09-02':{card:{index:1,reversed:false}}
    }});
    await page.addInitScript(([key,raw]) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key,raw);
    }, [key,raw]);
    async function verifyImage(selector, file, reversed=false) {
      const result = await page.locator(selector).evaluate(async img => {
        await img.decode();
        const bounds = img.getBoundingClientRect();
        return [new URL(img.currentSrc).pathname,img.naturalWidth,bounds.width,bounds.height,img.style.transform];
      });
      assert.equal(decodeURIComponent(result[0]), '/paw/图片/维特塔罗/' + file + '.webp');
      assert(result[1] > 0 && result[2] > 0 && result[3] > 0);
      assert.equal(result[4], reversed ? 'rotate(180deg)' : '');
    }
    async function verifyHistory() {
      await page.click('#home-history');
      await verifyImage('.history-row:nth-child(1) img', '17');
      await verifyImage('.history-row:nth-child(2) img', '47', true);
      await page.locator('.history-row').nth(1).click();
      await verifyImage('#detail-image img', '47', true);
      await page.click('#detail-back');
    }
    await page.goto(url);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await page.reload();
    await verifyImage('#small-card img', 'back-mobile');
    await verifyHistory();
    const saved = await page.evaluate(key => localStorage.getItem(key), key);
    assert.equal(saved, raw);
    const oldVersion = await page.locator('meta[name=paw-release]').getAttribute('content');

    // An invalid cache hit must trigger a fresh image response. Only this cache is touched.
    await page.evaluate(async cacheName => {
      const img = document.querySelector('#small-card img');
      await (await caches.open(cacheName)).put(img.currentSrc,
        new Response('<h1>not an image</h1>', {headers:{'Content-Type':'text/html'}}));
      document.querySelector('#pwa-update').hidden = true;
    }, mediaCache);
    await page.reload();
    await verifyImage('#small-card img', 'back-mobile');

    rejectMediaWrites = false;
    await page.evaluate(async () => {
      window.previousController = navigator.serviceWorker.controller;
      await (await navigator.serviceWorker.getRegistration()).update();
    });
    await page.waitForFunction(() => navigator.serviceWorker.controller !== window.previousController);
    await page.locator('#pwa-update').waitFor();
    page.once('dialog', dialog => dialog.accept());
    await page.click('#pwa-reload');
    await page.waitForFunction(old => document.querySelector('meta[name=paw-release]')?.content !== old, oldVersion);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), raw);
    // Wait for the repaired files in Cache Storage before switching to offline mode.
    await page.waitForFunction(async cacheName => {
      const cache = await caches.open(cacheName);
      const images = await Promise.all(['back-mobile','17','47'].map(file =>
        cache.match(new URL('图片/维特塔罗/' + file + '.webp', location.href).href)));
      return images.every(response => response?.headers.get('content-type') === 'image/webp');
    }, mediaCache);
    serverUnavailable = true;
    assert.equal((await page.reload()).status(), 200);
    await verifyImage('#small-card img', 'back-mobile');
    await verifyHistory();
    for (const [index,reversed,file] of [[0,true,'47'],[1,false,'17']]) {
      await page.evaluate(([key,raw,index,reversed]) => {
        const state = JSON.parse(raw);
        state.days['2026-09-03'] = {card:{index,reversed}};
        localStorage.setItem(key,JSON.stringify(state));
      }, [key,raw,index,reversed]);
      await page.reload();
      await verifyImage('#small-card img',file,reversed);
    }
    console.log('PASS mobile deck paths, media quota failure, bad cache recovery, worker update, offline cards and history');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
