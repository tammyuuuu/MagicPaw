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
    assert.equal(await page.locator('#exercise-cells i').count(),7);
    assert.equal(await page.locator('#exercise-streak').innerText(),'已累计练习 0/7 天');
    assert.equal(await page.locator('#exercise-target').innerText(),'再练习 7 天，即可开发晨起项目「五行气功」');
    for (const [width,height] of [[320,568],[375,667],[768,1024],[1366,768],[390,844]]) {
      await page.setViewportSize({width,height});
      assert(await fit(), 'layout ' + width);
      assert(await page.evaluate(() => {
        const rect = id => document.getElementById(id).getBoundingClientRect();
        return rect('exercise-quick').bottom <= rect('exercise-stage').top+1 &&
          rect('exercise-stage').bottom <= rect('exercise-history-open').top+1 &&
          rect('exercise-history-open').bottom <= rect('exercise-tile').bottom+1;
      }), 'progress and links fit tile at ' + width);
    }
    const shot = async name => {
      if (process.env.PAW_PREVIEW) await page.screenshot({path:path.join(process.env.PAW_PREVIEW, name+'.png')});
    };
    await shot('home');
    const openProject = () => page.locator('#exercise-directory-list').getByRole('button', {name:'开胯', exact:true}).tap();
    await tap('all');
    assert.deepEqual(await page.locator('#exercise-directory-list h3').allTextContents(), ['睡前项目']);
    assert.deepEqual(await page.locator('#exercise-directory-list button').allTextContents(), ['开胯']);
    assert(await video.isHidden());
    await openProject();
    await page.waitForFunction(() => document.querySelector('#exercise-status').textContent.includes('首次'));
    assert.equal(await page.locator('#exercise-options').isVisible(), false);
    assert(await page.locator('#exercise-more').isVisible());
    await shot('empty');
    await tap('back');
    assert(await page.locator('#exercise-directory').isVisible());
    await tap('directory-back');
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
      await openProject();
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
    assert(await page.locator('#exercise-more').isHidden());
    console.log(engine.name(), 'PASS offline reload, tap to playing (ms)', await page.evaluate(() => window.delay));
    assert(Math.abs(await video.evaluate(v => v.duration)-536)<1);
    await tap('back');
    assert(await page.locator('#home').isVisible());
    await tap('all');
    await openProject();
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
    await openProject();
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

    // Use real media time ranges offline, including a seek and native replay.
    await video.evaluate(v => v.pause());
    await page.clock.setFixedTime(new Date(2026,11,14,12));
    await page.evaluate(() => {
      const state = PawStorage.current();
      const days = {};
      for (const i of [1,3,5,8,10,13]) days['2026-12-'+String(i).padStart(2,'0')] = {'hip-bed':2};
      state.exercisePractice = {days, awards:{}};
      if (!PawStorage.save(state)) throw Error('fixture save failed');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await page.locator('#exercise-cells .filled').count(),6);
    assert.equal(await page.locator('#exercise-streak').innerText(),'已累计练习 6/7 天');
    assert.equal(await page.locator('#exercise-target').innerText(),'再练习 1 天，即可开发晨起项目「五行气功」');
    await video.evaluate(v => {v.currentTime=v.duration*0.93; v.playbackRate=16; return v.play();});
    await page.waitForFunction(() => document.querySelector('video').ended);
    const count = () => page.evaluate(() => PawStorage.current().exercisePractice.days['2026-12-14']?.['hip-floor'] || 0);
    assert.equal(await count(),0,'skipped time must not count');
    await tap('play');
    await page.waitForFunction(() => !document.querySelector('video').paused && document.querySelector('video').currentTime > 15);
    await tap('play');
    const at = await video.evaluate(v => v.currentTime);
    assert(at < 100);
    await video.evaluate(v => {v.currentTime=5;});
    await tap('play');
    await page.waitForFunction(() => document.querySelector('video').currentTime > 145);
    assert.equal(await count(),0,'rewatched time must not count twice');
    await page.waitForSelector('#exercise-award', {timeout:15000});
    assert.equal(await count(),1);
    assert.equal(await page.locator('#exercise-cells .filled').count(),7);
    assert.match(await page.locator('#exercise-award').innerText(),/恭喜累计练习7天/);
    assert.equal(await page.locator('#exercise-target').innerText(),'五行气功·可以开发');
    await page.tap('#exercise-award button');
    await page.waitForFunction(() => document.querySelector('video').ended);
    await page.clock.setFixedTime(new Date(2026,11,14,19,35));
    await tap('play');
    await page.waitForFunction(() => PawStorage.current().exercisePractice.days['2026-12-14']['hip-floor']===2,null,{timeout:25000});
    assert(await page.locator('#exercise-award').isHidden());
    await page.tap('#tab-home');
    await page.tap('#exercise-history-open');
    assert.equal(await page.locator('#exercise-week-value').innerText(),'1 / 7 天 · 14%');
    assert.equal(await page.locator('#exercise-month-value').innerText(),'7 / 31 天 · 23%');
    assert.match(await page.locator('#exercise-history-list section').first().innerText(), /2026-12-14 · 星期一 · 共 2 次/);
    assert.deepEqual(await page.locator('#exercise-history-list time').allTextContents(),['19:35','12:00']);
    assert.match(await page.locator('#exercise-history-list section').nth(1).innerText(), /未记录时间/);
    const dateButton = date => page.locator('#exercise-calendar-grid [data-date="'+date+'"]');
    assert.equal(await dateButton('2026-12-14').getAttribute('aria-current'),'date');
    assert.equal(await page.locator('#exercise-calendar-grid .practiced').count(),7);
    await dateButton('2026-12-13').tap();
    assert.equal(await page.locator('#exercise-history-list section').count(),1);
    assert.equal(await page.locator('#exercise-history-list time').count(),0);
    await dateButton('2026-12-15').tap();
    assert.match(await page.locator('#exercise-history-list').innerText(),/当天暂无练习记录/);
    await page.tap('#exercise-month-prev');
    assert.equal(await page.locator('#exercise-calendar-grid button').count(),30);
    await page.tap('#exercise-month-next');
    assert.equal(await page.locator('#exercise-calendar-grid button').count(),31);
    await page.clock.setFixedTime(new Date(2026,11,16,12));
    await page.reload();
    assert.equal(await page.locator('#exercise-cells .filled').count(),7);
    assert.equal(await page.locator('#exercise-target').innerText(),'五行气功·可以开发');
    await page.tap('#tab-account');
    const [withHistory] = await Promise.all([page.waitForEvent('download'),page.click('#backup-all')]);
    const exported = JSON.parse(await fs.readFile(await withHistory.path(),'utf8'));
    assert.equal(exported.data.exercisePractice.days['2026-12-14']['hip-floor'],2);
    assert.deepEqual(exported.data.sleep,sleep);
    page.once('dialog', dialog => dialog.accept());
    await Promise.all([page.waitForNavigation(),page.locator('#restore-all').setInputFiles({
      name:'exercise-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(exported))
    })]);
    assert.deepEqual(await page.evaluate(() => PawStorage.current().exercisePractice),exported.data.exercisePractice);
    // The upgrade grants an existing qualifying history once, without a new video.
    await page.evaluate(key => {
      const saved = JSON.parse(localStorage.getItem(key));
      saved.exercisePractice.awards = {};
      saved.exercisePractice.days['2026-11-05'] = {'hip-bed':1};
      localStorage.setItem(key,JSON.stringify(saved));
    },key);
    await page.reload();
    await page.waitForSelector('#exercise-award');
    assert.equal(await page.locator('#exercise-streak').innerText(),'已累计练习 7/7 天');
    assert.equal(await page.evaluate(() => PawStorage.current().exercisePractice.awards['five-elements']),'2026-12-16');
    await page.reload();
    assert(await page.locator('#exercise-award').isHidden());
    assert.deepEqual(errors,[]);
    console.log('PASS real playback, seven distinct days, historical unlock, stats and backup');
  } finally { await context.close(); }
}
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run(process.env.PAW_WEBKIT ? webkit : chromium); }
  finally { if (server.listening) server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
