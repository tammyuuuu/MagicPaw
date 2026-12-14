// node tests/exercise.cjs [bed.mp4 floor.mp4 full.mp4] (optional local fixtures, never served)
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs/promises');
const {chromium, webkit} = require('playwright');
const files = process.argv.slice(2);
// PAW_STORAGE_ONLY=1 isolates real IndexedDB & offline behavior from the OS decoder.
const storageOnly = process.env.PAW_STORAGE_ONLY === '1';
const root = path.resolve(__dirname, '..');
const key = 'daily-tarot-journal-v1';
const sleep = {wake:'07:00', records:[{id:77, start:111, end:222, wakes:[]}]};
const raw = JSON.stringify({days:{}, sleep});
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
  '.webmanifest':'application/manifest+json','.webp':'image/webp','.png':'image/png'};
const server = http.createServer(async (req, res) => {
  const relative = decodeURIComponent(new URL(req.url, 'http://localhost').pathname.slice(1)) || 'index.html';
  const type = mime[path.extname(relative)];
  try {
    if (req.method !== 'GET' || !type || relative.includes('..')) throw Error();
    const body = await fs.readFile(path.join(root, relative));
    res.setHeader('Content-Type', type);
    res.end(body);
  } catch (_) { res.writeHead(404).end(); }
});
async function run(engine) {
  const context = await engine.launchPersistentContext('', {
    ...(engine === chromium ? {channel:'msedge'} : {}),
    viewport:{width:390,height:844}, isMobile:true, hasTouch:true
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => {
      if (req.method() !== 'GET' || /\.mp4/i.test(req.url())) errors.push(req.url());
    });
    page.setDefaultTimeout(12000);
    await page.addInitScript(([key, raw]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, raw);
      window.locks = 0;
      Object.defineProperty(navigator, 'wakeLock', {value:{request:async () => {
        window.locks++;
        return {addEventListener(){}, async release(){ window.locks--; }};
      }}});
    }, [key,raw]);
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    await page.goto(url);
    const status = page.locator('#exercise-status');
    const video = page.locator('video#exercise-video');
    const tap = id => page.tap('#exercise-' + id);
    const playing = () => page.waitForFunction(() => {
      const v = document.querySelector('video');
      return !v.paused && v.currentTime > 0 && window.locks === 1;
    });
    const fit = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      document.querySelector('#exercise-all').getBoundingClientRect().bottom <= innerHeight);
    assert.equal(await page.locator('#sleep-tile,#sleep-page').count(),0);
    for (const [width,height] of [[320,568],[375,667],[768,1024],[1366,768],[390,844]]) {
      await page.setViewportSize({width,height});
      assert(await fit(), 'layout ' + width);
    }
    const shot = async name => {
      if (process.env.PAW_PREVIEW) await page.screenshot({path:path.join(process.env.PAW_PREVIEW, name+'.png')});
    };
    await shot('home');
    await tap('all');
    await page.waitForFunction(() => document.querySelector('#exercise-status').textContent.includes('首次'));
    assert.equal(await page.locator('#exercise-options').isVisible(), false);
    await shot('empty');
    await tap('back');
    console.log(engine.name(), 'PASS phone, tablet, desktop, collapsed versions, import view');
    assert.deepEqual(errors,[]);
    if (!files.length) return;
    if (!storageOnly) await page.waitForFunction(() => document.getElementById('offline-status').textContent.includes('离线已就绪'));
    if (storageOnly) {
      await video.evaluate(v => {
        Object.defineProperties(v, {
          videoWidth:{value:1280}, duration:{value:536},
          src:{set(){ queueMicrotask(() => v.onloadedmetadata()); }},
          play:{value:async () => {}}
        });
      });
    }
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'),tap('quick')]);
    await chooser.setFiles(files[0]);
    const saved = () => page.waitForFunction(() => document.querySelector('#exercise-status').textContent.includes('已存本机'));
    await saved().catch(async error => {
      console.error(await status.textContent(), errors);
      throw error;
    });
    if (storageOnly) {
      // WebKit's simulated offline mode also intercepts local Blob reads.
      // Shut down the HTTP server instead, so no video can come from it.
      await page.reload();
      server.close();
      server.closeAllConnections();
      await page.evaluate(() => {
        const create = URL.createObjectURL.bind(URL);
        URL.createObjectURL = blob => { window.loaded = blob; return create(blob); };
      });
      await tap('all');
      await page.waitForFunction(() => window.loaded instanceof Blob);
      const hash = await page.evaluate(async () => Array.from(new Uint8Array(
        await crypto.subtle.digest('SHA-256', await window.loaded.arrayBuffer()))));
      assert.deepEqual(Buffer.from(hash), require('node:crypto').createHash('sha256').update(await fs.readFile(files[0])).digest());
      assert.deepEqual(errors,[]);
      console.log(engine.name(), 'PASS IndexedDB hash after reload and disconnect (synthetic metadata, no playback)', await page.locator('#offline-status').textContent());
      return;
    }
    await playing();
    await tap('play');
    await page.waitForFunction(() => !window.locks && document.querySelector('video').paused);
    await shot('player');
    await video.evaluate(v => { v.currentTime = 223; });
    await page.waitForFunction(() => document.querySelector('video').currentTime >= 222 && !document.querySelector('video').seeking);
    if (engine === chromium) {
      await tap('fullscreen');
      await page.waitForFunction(() => document.fullscreenElement);
      await page.evaluate(() => document.exitFullscreen());
    }
    await tap('play');
    await playing();
    await page.tap('#tab-account');
    assert(await video.evaluate(v => v.paused && !v.hasAttribute('src') && !window.locks));
    const [download] = await Promise.all([page.waitForEvent('download'),page.click('#backup-all')]);
    const backup = JSON.parse(await fs.readFile(await download.path(),'utf8'));
    assert.deepEqual(backup.data.sleep,sleep);
    assert.equal(backup.savedRaw,raw);
    assert(JSON.stringify(backup).length < 100000);
    console.log(engine.name(), 'PASS import, pause, seek, wake lock, exit, sleep backup');
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector('#exercise-quick');
    await page.evaluate(() => {
      document.querySelector('#exercise-quick').addEventListener('click', () => window.t0 = performance.now());
      document.querySelector('video').addEventListener('playing', () => window.delay = performance.now() - window.t0);
    });
    await tap('quick');
    await playing();
    console.log(engine.name(), 'PASS offline reload, tap to playing (ms)', await page.evaluate(() => window.delay));
    assert(Math.abs(await video.evaluate(v => v.duration)-536)<1);
    const option = async name => {
      await page.tap('#exercise-more summary');
      await page.locator('#exercise-options button').filter({hasText:name}).tap();
    };
    for (const [i, name, duration] of [[1,'地面开胯',197],[2,'完整跟练',733]]) {
      await option(name);
      await page.locator('#exercise-file').setInputFiles(files[i]);
      await saved();
      await playing();
      assert(Math.abs(await video.evaluate(v => v.duration) - duration)<1);
    }
    await option('床上开胯');
    await playing();
    page.once('dialog', d => d.accept());
    await tap('remove');
    await page.waitForFunction(() => document.querySelector('video').hidden);
    await page.reload();
    await tap('all');
    await page.waitForFunction(() => document.querySelector('#exercise-status').textContent.includes('首次'));
    await option('地面开胯');
    await playing();
    await page.evaluate(() => {
      IDBObjectStore.prototype.put = () => { throw new DOMException('quota', 'QuotaExceededError'); };
    });
    await page.locator('#exercise-file').setInputFiles(files[1]);
    await page.waitForFunction(() => document.querySelector('#exercise-status').textContent.includes('仅本次'));
    await playing();
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),raw);
    assert.deepEqual(errors,[]);
    console.log(engine.name(), 'PASS isolated versions, remove, journal unchanged');
  } finally { await context.close(); }
}
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run(process.env.PAW_WEBKIT ? webkit : chromium); }
  finally { if (server.listening) server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
