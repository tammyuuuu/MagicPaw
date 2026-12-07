// Run with Playwright and Microsoft Edge: node tests/mood.cjs
const {chromium} = require('playwright');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');

const key = 'paw-mood-v1';
const mainKey = 'daily-tarot-journal-v1';
const legacy = {days: {}, plans: [{id:'p1', name:'散步', freq:'daily'}], checklog: {'2026-12-06': ['p1']}};
const root = path.resolve(__dirname, '..');
const server = http.createServer(async (request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
  const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css',
    '.webmanifest':'application/manifest+json', '.webp':'image/webp', '.png':'image/png'};
  try {
    const bytes = await fs.readFile(file);
    response.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    response.end(bytes);
  } catch (_) {
    response.writeHead(404).end();
  }
});

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({channel:'msedge'});
    const context = await browser.newContext({viewport:{width:320,height:740}, isMobile:true, hasTouch:true,
      timezoneId:'Asia/Shanghai', acceptDownloads:true});
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-12-07T12:00:00+08:00'));
    await page.addInitScript(({mainKey, legacy}) => {
      if (!localStorage.getItem(mainKey)) localStorage.setItem(mainKey, JSON.stringify(legacy));
    }, {mainKey, legacy});
    await page.goto('http://127.0.0.1:' + server.address().port + '/');

    const at = selector => page.locator(selector);
    const click = selector => at(selector).click();
    const named = (label, scope = '#mood') => at(scope).getByRole('button', {name:label, exact:true});
    const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const accept = () => page.once('dialog', dialog => dialog.accept());
    const points = at('#mood-chart-points button');
    const point = state => at('#mood-chart-points [data-state="' + state + '"]');
    const rangeButtons = at('.mood-chart-controls button');
    const range = () => at('.mood-chart-controls [aria-pressed=true]').textContent();
    const showRange = async days => {
      const control = at('.mood-chart-controls [data-days="' + days + '"]');
      await control.click();
      await page.waitForFunction(days => document.querySelector('.mood-chart-controls [aria-pressed=true]')?.dataset.days === days,
        String(days));
    };
    const count = amount => page.waitForFunction(amount => document.querySelectorAll('.mood-point').length === amount, amount);
    const fullWidth = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

    await click('#plan-log');
    assert(await at('#profile').isVisible());
    await click('#profile-back');
    assert(await at('#plan-log').evaluate(control => control === document.activeElement));
    await click('#tab-cycle');
    assert(await at('#cycle').isVisible());
    await click('#tab-mood');
    assert.equal(await range(), '7天');
    assert.deepEqual(await rangeButtons.allTextContents(), ['1天', '7天', '30天', '全部']);
    assert.equal(await at('#mood-chart-now svg').count(), 1);
    assert.equal(await at('#mood-overview > section').count(), 4);
    assert.equal(await at('#mood-calendar').count(), 0);
    assert(await fullWidth());
    const marks = await at('#mood-chart-labels .mood-symbol path').evaluateAll(paths => paths.map(path => path.getAttribute('d')));
    assert.deepEqual(marks, ['M4 8h8M8 4v8', 'M4 6l4 4 4-4', 'M11.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0', 'M4 8h8', 'M5 5l6 6m0-6-6 6']);
    assert.deepEqual(await at('#mood-emotions .mood-symbol path').evaluateAll(paths => paths.map(path => path.getAttribute('d'))), [...marks].reverse());
    assert.match(await at('#mood-chart-dates span').first().textContent(), /^\d+\/\d+$/);
    assert.equal(await at('#mood-chart-lines line').count(), 0, 'empty plot has no gridlines');

    assert.equal(await at('[aria-labelledby=mood-entry-title] :is(details, textarea, input)').count(), 0);
    await named('开心').tap();
    assert.match(await at('#mood-toast').textContent(), /已记录/);
    assert.equal((await read()).entries[0].note, '');
    await page.evaluate(() => {
      const {data, raw} = PawMoodData.read();
      data.entries[0].note = '测试备注';
      PawMoodData.save(data, raw);
      PawMood.render();
    });
    await page.clock.setFixedTime(new Date('2026-12-07T13:00:00+08:00'));
    await named('好难受').tap();
    await count(2);
    const left = locator => locator.evaluate(point => parseFloat(point.style.left));
    assert(Math.abs(await left(point('distressed')) - await left(point('happy')) - 100 / 168) < 0.0001);
    assert.deepEqual((await read()).entries.map(entry => [entry.date, entry.createdAt, entry.note]), [
      ['2026-12-07', '2026-12-07T04:00:00.000Z', '测试备注'],
      ['2026-12-07', '2026-12-07T05:00:00.000Z', '']
    ]);
    await point('happy').tap();
    assert.match(await at('#mood-point-detail').textContent(), /测试备注/);
    await click('.mood-nearby summary');
    await at('.mood-nearby button').filter({hasText:'好难受'}).click();
    assert.match(await at('#mood-point-detail > strong').textContent(), /好难受/);
    await point('happy').tap();
    await named('编辑记录').click();
    await at('#mood-editor-note').fill('已修改备注');
    await named('保存记录', '#mood-entry-dialog').click();
    assert.match(await at('#mood-point-detail').textContent(), /已修改备注/);

    async function add(time, state) {
      await click('#mood-entry-add');
      await at('#mood-editor-time').fill(time);
      await at('#mood-editor-state').selectOption(state);
      await named('保存记录', '#mood-entry-dialog').click();
    }
    await add('2026-12-01T09:00', 'neutral');
    await add('2026-11-26T09:00', 'excited');
    await count(3);
    await showRange(1);
    await showRange('all');
    await count(4);
    await showRange(30);
    await count(4);
    await showRange(7);
    assert(await at('.mood-gap').count());
    await click('#mood-chart-prev');
    await point('excited').waitFor();
    await click('#mood-chart-now');
    await count(3);
    // Real touchscreen input must pan horizontally without recording or selecting a point.
    await at('#mood-plot').scrollIntoViewIfNeeded();
    const bounds = await at('#mood-plot').boundingBox();
    const cdp = await context.newCDPSession(page);
    const y = Math.round(bounds.y + bounds.height / 2);
    const start = Math.round(bounds.x + 25);
    await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:start,y}]});
    for (let dx = 15; dx <= 180; dx += 15) {
      await cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:start+dx,y}]});
    }
    await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
    await point('excited').waitFor();
    await click('#mood-chart-now');
    await showRange(1);
    await count(2);
    assert.match(await at('#mood-chart-dates span').first().textContent(), /^\d{2}:\d{2}$/);
    await showRange('all');
    await count(4);
    assert(Math.abs(await left(point('excited'))) < 0.001, 'all fits the oldest record');
    assert(await at('#mood-chart-prev').isDisabled());
    await showRange(7);
    await count(3);
    assert.equal((await read()).entries.length, 4);
    const center = Math.round(bounds.x + bounds.width / 2);
    const fingers = distance => [{x:center-distance,y,id:0}, {x:center+distance,y,id:1}];
    await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:fingers(22)});
    for (const distance of [33, 49, 70]) {
      await cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:fingers(distance)});
    }
    await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
    await page.waitForFunction(() => document.querySelector('.mood-chart-controls [aria-pressed=true]')?.dataset.days === '1');
    await page.reload();
    await click('#tab-mood');
    await count(3);
    assert.equal(await points.count(), 3);
    const recent = at('#mood-recent-list > li');
    assert.equal(await recent.count(), 3);
    assert.deepEqual(await recent.locator('strong').allTextContents(), ['好难受', '开心', '无事发生']);
    assert.equal(await recent.locator('strong .mood-symbol').count(), 3);
    const recentHappy = recent.filter({hasText:'开心'});
    await recentHappy.locator('summary').click();
    await recentHappy.getByRole('button', {name:'编辑', exact:true}).click();
    await at('#mood-editor-note').fill('菜单编辑');
    await named('保存记录', '#mood-entry-dialog').click();
    assert.match(await recentHappy.textContent(), /菜单编辑/);
    await recentHappy.locator('summary').click();
    accept();
    await recentHappy.getByRole('button', {name:'删除', exact:true}).click();
    assert.equal((await read()).entries.length, 3);
    await point('neutral').tap();
    accept();
    await named('删除记录', '#mood-point-detail').click();
    assert.equal((await read()).entries.length, 2);
    assert(await at('#mood-point-detail').isHidden());
    console.log('PASS touch record, continuous timeline, same-day points, gaps, pan, zoom, point details, edit, backfill, reload and delete');

    await click('#mood-guide-open');
    await click('#mood-cards-open');
    await click('#mood-card-new');
    await at('#mood-card-title').fill('我的试用卡片');
    await at('#mood-card-reminder').fill('先看看实际发生了什么。');
    await at('#mood-card-action').fill('去倒一杯水。');
    await named('保存卡片').click();
    const card = at('#mood-cards-list .mood-row').filter({hasText:'我的试用卡片'});
    await card.getByRole('button', {name:'编辑'}).click();
    await at('#mood-card-action').fill('去喝一杯水。');
    await named('保存卡片').click();
    await card.getByRole('button', {name:'收藏', exact:true}).click();
    await named('关闭', '#mood-cards-dialog').click();
    await named('我的试用卡片', '#mood-favorite-shortcuts').click();
    assert.deepEqual(await at('#mood-guide-states button > span:last-child').allTextContents(),
      ['好难受', '不爽', '无事发生', '开心', '过度兴奋']);
    assert.equal(await at('#mood-guide-states [aria-pressed=true]').getAttribute('data-state'), 'distressed');
    await named('开始调节').click();
    assert.equal(await at('#mood-guide-title').textContent(), '发生了什么？');
    await named('被拒绝或冷落', '#mood-event-options').click();
    await named('感到愤怒', '#mood-event-options').click();
    await at('#mood-event-note').fill('测试事件补充');
    await named('继续', '#mood-guide-events').click();
    assert.match(await at('#mood-stable-intro').textContent(), /重要决定留到缓过来之后/);
    const methods = at('#mood-methods button');
    assert.deepEqual(await methods.allTextContents(), ['慢一点呼吸', '先睡一觉', '喝杯热的', '运动一下', '出门散心', '买一份食物']);
    assert.equal(await methods.evaluateAll(buttons => new Set(buttons.map(button => button.offsetTop)).size), 2);
    for (const [index, hint] of ['慢慢呼气', '躺一会儿', '慢慢喝', '轻柔的伸展', '周围的景物', '慢慢吃'].entries()) {
      await methods.nth(index).click();
      assert.match(await at('#mood-method-detail').textContent(), new RegExp(hint));
      await methods.nth(index).click();
    }
    await named('慢一点呼吸').click();
    await named('喝杯热的').click();
    await click('#mood-guide-decision');
    assert(await at('#mood-decision-form').isVisible());
    assert.equal(await at('#mood-decision-form').evaluate(form => form.closest('dialog')), null);
    assert.equal(await at('#mood-decision-states .mood-pick[aria-pressed=true]').getAttribute('data-state'), 'distressed');
    await named('无事发生', '#mood-decision-states').click();
    await at('#mood-decision-action').fill('晚点重看草稿');
    await named('暂存', '#mood-decision-form').click();
    const firstDecision = (await read()).decisions[0];
    assert.deepEqual(firstDecision, {id:firstDecision.id, createdAt:'2026-12-07T05:00:00.000Z',
      state:'neutral', action:'晚点重看草稿'});
    await click('#mood-decisions-back');
    await click('#mood-guide-reflect');
    assert.equal(await at('#mood-guide-check .mood-prompts').count(), 1);
    assert.equal(await at('#mood-guide-check .mood-prompts:not(#mood-event-reminders)').count(), 0);
    assert.match(await at('#mood-event-reminders').textContent(), /整体看法.*希望什么有所改变/);
    assert.match(await at('#mood-card-preview').textContent(), /去喝一杯水/);
    await named('采用建议').click();
    await click('#mood-guide-assess');
    assert.equal(await at('#mood-guide-result select, #mood-guide-result [aria-pressed=true]').count(), 0);
    for (const [group, first, next] of [
      ['#mood-after', '开心', '无事发生'],
      ['#mood-calm', '平静了', '好一些了'],
      ['#mood-effect', '有一点', '有帮助']
    ]) {
      await named(first, group).click();
      await named(next, group).click();
      assert.equal(await named(first, group).getAttribute('aria-pressed'), 'false');
      assert.equal(await named(next, group).getAttribute('aria-pressed'), 'true');
      await named(next, group).click();
      assert.equal(await at(group + ' [aria-pressed=true]').count(), 0);
      await named(next, group).click();
    }
    await named('保存本次调节').click();
    assert.match(await at('#mood-toast').textContent(), /本次调节已保存/);
    await page.waitForFunction(() => !document.getElementById('mood-toast').textContent);
    await click('#mood-guide-open');
    assert(await at('#mood-sessions article').first().isVisible());
    assert.equal(await at('#mood-session-history summary').count(), 0);
    assert.match(await at('#mood-sessions').textContent(), /好难受 → 无事发生/);
    await click('#mood-guide-exit');
    assert.equal((await read()).sessions[0].before, 'distressed', 'uses latest saved mood');
    const {after, calm, effect} = (await read()).sessions[0];
    assert.deepEqual([after, calm, effect], ['neutral', 'partly', 'yes']);
    assert.equal((await read()).sessions[0].situation, undefined);
    assert.deepEqual((await read()).sessions[0].trigger,
      {events:['被拒绝或冷落', '感到愤怒'], noCause:false, note:'测试事件补充'});
    await page.evaluate(() => {
      const {data} = PawMoodData.read();
      PawMoodData.validate({...data, sessions:[{...data.sessions[0], situation:'angry', before:null}]});
    });
    assert.deepEqual((await read()).sessions[0].methods.map(method => method.title), ['慢一点呼吸', '喝杯热的', '我的试用卡片']);

    const oldDecisions = [
      {id:'old-pending', createdAt:'2026-12-01T03:00:00.000Z', state:'unhappy', action:'旧暂存',
        status:'pending', reviewAt:'2026-12-08T03:00:00.000Z', reviewedAt:null},
      {id:'old-abandoned', createdAt:'2026-12-02T03:00:00.000Z', state:'distressed', action:'旧决定',
        status:'abandoned', reviewAt:null, reviewedAt:'2026-12-03T03:00:00.000Z'}
    ];
    await page.evaluate(({key, oldDecisions}) => {
      const data = JSON.parse(localStorage.getItem(key));
      data.decisions.push(...oldDecisions);
      localStorage.setItem(key, JSON.stringify(data));
    }, {key, oldDecisions});
    await page.reload();
    await click('#tab-mood');
    await click('#mood-decisions-open');
    assert(await at('#mood-decision-page').isVisible());
    assert.equal(await at('#mood-decision-states .mood-pick').count(), 5);
    assert.deepEqual(await at('#mood-decisions .mood-note').allTextContents(), ['晚点重看草稿', '旧决定', '旧暂存']);
    assert.match(await at('#mood-decisions article').filter({hasText:'旧暂存'}).locator('.mood-label').textContent(), /不爽/);
    assert.doesNotMatch(await at('#mood-decision-page').textContent(), /重新评估|已放弃|已搁置|计划重看/);
    const oldRow = at('#mood-decisions article').filter({hasText:'旧决定'});
    await oldRow.getByRole('button', {name:'编辑'}).click();
    await at('#mood-decision-action').fill('旧决定补充');
    await named('开心', '#mood-decision-states').click();
    await named('保存修改', '#mood-decision-form').click();
    assert.deepEqual((await read()).decisions.find(decision => decision.id === 'old-abandoned'),
      {...oldDecisions[1], action:'旧决定补充', state:'happy'});
    await at('#mood-decision-action').fill('待删除的测试决定');
    await named('暂存', '#mood-decision-form').click();
    const deleteButton = at('#mood-decisions article').filter({hasText:'待删除的测试决定'}).getByRole('button', {name:'删除'});
    page.once('dialog', dialog => dialog.dismiss());
    await deleteButton.click();
    assert(await deleteButton.isVisible());
    accept();
    await deleteButton.click();
    assert.equal((await read()).decisions.length, 3);
    await click('#mood-decisions-back');

    await click('#mood-guide-open');
    await click('#mood-cards-open');
    accept();
    await card.getByRole('button', {name:'删除'}).click();
    assert.equal((await read()).favorites.length, 0);
    await named('关闭', '#mood-cards-dialog').click();
    await named('过度兴奋', '#mood-guide-states').click();
    await named('开始调节').click();
    await named('消费冲动', '#mood-event-options').click();
    await named('没有明显原因', '#mood-event-options').click();
    assert.equal(await named('消费冲动', '#mood-event-options').getAttribute('aria-pressed'), 'false');
    await named('继续', '#mood-guide-events').click();
    assert.equal(await at('#mood-guide-title').textContent(), '稍微降温');
    assert.match(await at('#mood-stable-intro').textContent(), /重要承诺/);
    await named('暂缓消费', '#mood-methods').click();
    await click('#mood-guide-reflect');
    assert(await at('#mood-guide-result').isVisible());
    await named('保存本次调节').click();
    assert.deepEqual((await read()).sessions[1].trigger, {events:[], noCause:true, note:''});
    const skipped = (await read()).sessions[1];
    assert.deepEqual([skipped.after, skipped.calm, skipped.effect], [null, null, null]);
    assert.equal((await read()).sessions[1].methods[0].id, 'cool-spending');
    await click('#mood-guide-open');
    await click('#mood-guide-exit');
    assert.equal((await read()).sessions.length, 2);
    console.log('PASS regulation resume, inline decision CRUD and legacy history, custom card CRUD and favorites');

    for (const width of [280, 320, 390, 600, 1024]) {
      await page.setViewportSize({width, height:740});
      assert(await fullWidth(), 'no page overflow at ' + width);
      assert(await at('.mood-chart-heading').evaluate(row => {
        const bounds = row.getBoundingClientRect();
        const title = row.querySelector('h3').getBoundingClientRect();
        const tools = row.querySelector('.mood-chart-tools').getBoundingClientRect();
        return title.right <= tools.left && tools.right <= bounds.right + 1 && title.top < tools.bottom && tools.top < title.bottom;
      }), 'chart controls share the title row at ' + width);
      await click('#mood-decisions-open');
      assert(await fullWidth(), 'no decision page overflow at ' + width);
      assert(await at('.mood-decision-footer').evaluateAll(rows => rows.every(row => {
        const bounds = row.getBoundingClientRect();
        const [meta, actions] = [...row.children].map(child => child.getBoundingClientRect());
        return meta.right <= actions.left && actions.right <= bounds.right + 1 && meta.top < actions.bottom && actions.top < meta.bottom;
      })), 'decision metadata and actions share a row at ' + width);
      await click('#mood-decisions-back');
      await click('#mood-entry-add');
      const dialog = await at('#mood-entry-dialog').boundingBox();
      assert(dialog.x >= 0 && dialog.x + dialog.width <= width && dialog.y >= 0);
      await named('关闭', '#mood-entry-dialog').click();
    }
    await click('#tab-account');
    const downloadEvent = page.waitForEvent('download');
    await click('#backup-all');
    const backup = JSON.parse(await fs.readFile(await (await downloadEvent).path(), 'utf-8'));
    assert.deepEqual(backup.mood, await read());
    assert.deepEqual(backup.data.checklog, legacy.checklog);

    const restore = async backup => {
      accept();
      await Promise.all([page.waitForEvent('load'), at('#restore-all').setInputFiles({
        name:'backup.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(backup))
      })]);
    };
    await restore({format:'paw-full-backup', version:1, data:legacy});
    assert.deepEqual(await read(), backup.mood, 'legacy restore preserves mood');
    await click('#tab-account');
    accept();
    await click('#mood-clear');
    assert.equal(await read(), null);
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), mainKey), legacy);
    await click('#tab-mood');
    await click('#mood-guide-open');
    assert.equal(await at('#mood-guide-states [aria-pressed=true]').getAttribute('data-state'), 'neutral');
    await named('开始调节').click();
    await named('跳过', '#mood-guide-events').click();
    assert(await at('#mood-result-assessment').isHidden());
    await named('保存本次调节').click();
    assert.equal((await read()).sessions[0].before, 'neutral', 'regulation works with no prior entry');
    assert.deepEqual((await read()).sessions[0].trigger, {events:[], noCause:false, note:''});
    await click('#tab-account');
    await restore(backup);
    await click('#tab-mood');
    assert.deepEqual(await read(), backup.mood);
    // If a later write fails, the previous mood payload must survive the restore.
    await click('#tab-account');
    await page.evaluate(key => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (storageKey, value) {
        if (storageKey === key) throw new DOMException('test quota', 'QuotaExceededError');
        return set.call(this, storageKey, value);
      };
    }, mainKey);
    accept();
    await at('#restore-all').setInputFiles({
      name:'backup.json', mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({...backup, mood:{...backup.mood, entries:[]}}))
    });
    await page.waitForFunction(() => document.getElementById('backup-status').textContent.includes('test quota'));
    assert.deepEqual(await read(), backup.mood);
    await page.reload();
    await click('#tab-mood');
    await page.waitForFunction(() => navigator.serviceWorker.controller &&
      document.getElementById('offline-status').textContent.includes('离线已就绪'), null, {timeout:20000});
    await context.setOffline(true);
    await page.reload();
    await click('#tab-mood');
    await named('无事发生').click();
    assert.equal((await read()).entries.length, backup.mood.entries.length + 1);
    assert.deepEqual(errors, []);
    console.log('PASS mobile and desktop layouts, current and legacy backups, selective clearing and offline recording');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
