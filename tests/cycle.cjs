// Run with Playwright and Microsoft Edge: node tests/cycle.cjs
const {chromium} = require('playwright');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const key = 'paw-menstrual-cycle-v1';
const journalKey = 'daily-tarot-journal-v1';
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.webmanifest':'application/manifest+json', '.webp':'image/webp', '.png':'image/png'};
const server = http.createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
  try {
    const body = await fs.readFile(file);
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch (_) { res.writeHead(404).end(); }
});

(async () => {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({channel:'msedge', headless:true});
    const context = await browser.newContext({viewport:{width:320, height:750}, timezoneId:'Asia/Shanghai', hasTouch:true});
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-11-25T04:00:00Z'));
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await page.reload();
    const click = id => page.locator('#' + id).click();
    const text = id => page.locator('#' + id).textContent();
    const read = storageKey => page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);

    await click('home-history');
    assert(await page.locator('#journal-list').isVisible());
    await click('journal-back');
    await click('tab-cycle');
    assert.match(await text('cycle-ring-hint'), /至少 3 次/);
    assert(await page.locator('#cycle-ring').isVisible());
    assert(await page.locator('#cycle-calendar-view').isHidden());
    assert.equal(await page.locator('.cycle-ring-arc, .cycle-ring-marker').count(), 0);
    assert.equal(await text('cycle-ring-countdown'), '');
    assert(await page.locator('#cycle-dashboard').isVisible());
    assert(await page.locator('#cycle-daily-controls').isHidden());
    assert(await page.locator('#cycle-state-stage').isHidden());
    const advice = aspect => page.locator('#cycle-state-advice [data-advice="' + aspect + '"]');
    const currentAdvice = () => page.locator('#cycle-state-advice dd').allTextContents();
    const generalAdvice = await currentAdvice();
    const lowEnergy = page.locator('#cycle-energy').getByRole('button', {name:'偏低', exact:true});
    await lowEnergy.click();
    assert.match(await advice('activity').textContent(), /精力偏低|疲倦/);
    const lowMood = page.locator('#cycle-daily-mood [data-state=distressed]');
    await lowMood.click();
    assert.match(await advice('emotion').textContent(), /不好受|信任/);
    const personalizedAdvice = await currentAdvice();
    await page.reload();
    await click('tab-cycle');
    assert.deepEqual(await currentAdvice(), personalizedAdvice);
    await lowMood.click();
    await lowEnergy.click();
    assert.deepEqual(await currentAdvice(), generalAdvice);
    assert.equal(await page.locator('#cycle-state-advice svg').count(), 4);
    assert.equal(await page.locator('#cycle input[type=date], #cycle-dashboard details').count(), 0);
    assert(await page.locator('#cycle-temperature').isVisible());
    assert(await page.locator('#cycle-analysis-dialog').isHidden());
    assert.match(await text('cycle-analysis-preview'), /积累记录/);
    await click('cycle-analysis-open');
    assert.equal(await page.locator('#cycle-prediction-report > p').count(), 1);
    await page.keyboard.press('Escape');
    assert(await page.locator('#cycle-analysis-dialog').isHidden());
    assert.equal(await page.evaluate(() => document.activeElement.id), 'cycle-analysis-open');

    const ringFixture = {periods:[
      {start:'2026-08-24', end:'2026-08-29'},
      {start:'2026-09-24', end:'2026-09-28'},
      {start:'2026-10-27', end:'2026-11-03'}
    ], entries:{'2026-11-03':{note:'跨月记录'}}};
    await page.evaluate(([storageKey, data]) => {
      localStorage.setItem(storageKey, JSON.stringify(data));
      PawCycle.render();
    }, [key, ringFixture]);
    const arcs = page.locator('.cycle-ring-arc');
    const stage = kind => page.locator('.cycle-ring-stage[data-kind="' + kind + '"]');
    assert.deepEqual(await arcs.evaluateAll(nodes => nodes.map(node => node.getAttribute('stroke-dasharray'))),
      ['8 32', '10 32', '1 32', '13 32']);
    assert.match(await stage('period').textContent(), /10月27日 – 11月3日/);
    assert.match(await stage('ovulation').textContent(), /预计11月14日/);
    assert.match(await text('cycle-ring-window'), /11月9日 – 11月15日/);
    assert.equal(await text('cycle-ring-phase'), '预计黄体期');
    assert.equal(await text('cycle-ring-day'), '周期第 30 天');
    assert.equal(await text('cycle-ring-countdown'), '距预计经期 3 天');
    assert.equal(await page.locator('[data-marker=today]').getAttribute('data-date'), '2026-11-25');

    const chart = page.locator('#cycle-ring-chart');
    await chart.scrollIntoViewIfNeeded();
    const box = await chart.boundingBox();
    const angle = 2 * Math.PI * 7.5 / 32;
    await page.touchscreen.tap(box.x + box.width * (.5 + Math.sin(angle) * 96 / 260),
      box.y + box.height * (.5 - Math.cos(angle) * 96 / 260));
    assert.equal(await text('cycle-record-date'), '11月3日');
    assert.equal(await page.locator('#cycle-state-note').inputValue(), '跨月记录');
    assert.equal(await text('cycle-ring-phase'), '预计黄体期');
    assert.equal(await page.locator('[data-marker=selected]').getAttribute('data-date'), '2026-11-03');
    await chart.locator('text[data-date="2026-10-31"]').click();
    assert.equal(await text('cycle-record-date'), '10月31日');
    await page.locator('#cycle-ring-next').press('Enter');
    assert.equal(await text('cycle-record-date'), '11月1日');
    await stage('follicular').click();
    assert.equal(await stage('follicular').getAttribute('aria-expanded'), 'true');
    assert.match(await text('cycle-ring-info'), /卵泡继续发育/);
    await stage('follicular').click();
    assert(await page.locator('#cycle-ring-info').isHidden());
    await click('cycle-ring-today');
    assert.equal(await text('cycle-record-heading'), '今日记录');
    assert.equal(await text('cycle-state-stage'), '预计黄体期');
    assert.notEqual(await advice('diet').textContent(), generalAdvice[0]);
    assert(await page.locator('#cycle-state-hormones').isVisible());
    assert.match(await text('cycle-state-hormones'), /孕酮/);
    assert.equal(await page.locator('#cycle-state-advice dt:visible').count(), 4);
    await click('cycle-ring-next');
    assert(await page.locator('#cycle-signals').isHidden());
    assert(await page.locator('#cycle-state-editor').isHidden());
    await click('cycle-ring-today');

    const ringPanel = page.locator('#cycle-ring');
    const columns = () => ringPanel.evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length);
    assert.equal(await columns(), 1);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({width:1100, height:900});
    assert.equal(await columns(), 2);
    const activeColor = () => page.locator('[data-marker=today]').evaluate(node => getComputedStyle(node).fill);
    const originalAccent = await activeColor();
    await page.evaluate(() => document.documentElement.style.setProperty('--active', 'steelblue'));
    assert.notEqual(await activeColor(), originalAccent);
    await page.evaluate(() => document.documentElement.style.removeProperty('--active'));
    assert.equal(await activeColor(), originalAccent);
    await page.setViewportSize({width:320, height:750});

    await click('cycle-history-open');
    await page.locator('.cycle-history-choice').nth(1).click();
    assert(await ringPanel.isVisible());
    assert.match(await stage('period').textContent(), /9月24日 – 9月28日/);
    assert.equal(await text('cycle-ring-phase'), '月经期');
    assert.equal(await text('cycle-ring-countdown'), '');
    assert.equal(await page.locator('[data-marker=today]').count(), 0);
    await click('cycle-ring-today');
    await click('cycle-calendar-toggle');
    assert(await ringPanel.isHidden());
    assert(await page.locator('#cycle-dashboard').isHidden());
    assert(await page.locator('#cycle-calendar-view').isVisible());
    assert.match(await text('cycle-day-title'), /今天/);
    await page.reload();
    await click('tab-cycle');
    assert(await page.locator('#cycle-calendar-view').isVisible());
    await click('cycle-ring-toggle');
    assert(await ringPanel.isVisible());
    await page.reload();
    await click('tab-cycle');
    assert(await ringPanel.isVisible());
    const ringWithForecast = await read(key);
    assert.deepEqual(ringWithForecast.periods, ringFixture.periods);
    assert.deepEqual(ringWithForecast.entries, ringFixture.entries);
    assert.deepEqual(ringWithForecast.predictions['2026-10-27'],
      {createdOn:'2026-11-25', nextStart:'2026-11-28', nextEnd:'2026-12-03'});
    await page.clock.setFixedTime(new Date('2026-11-30T04:00:00Z'));
    await click('cycle-ring-today');
    await page.getByRole('button', {name:'完整记录', exact:true}).click();
    await click('cycle-start');
    assert.deepEqual((await read(key)).predictions['2026-10-27'],
      {...ringWithForecast.predictions['2026-10-27'], actualNextStart:'2026-11-30'});
    await click('cycle-ring-toggle');
    await click('cycle-analysis-open');
    assert(await page.getByRole('dialog', {name:'周期分析详情'}).isVisible());
    assert.match(await text('cycle-prediction-report'), /首次预计经期与实录 · 1 个周期，平均绝对偏差 2\.0 天/);
    assert.match(await text('cycle-prediction-report'), /近期回测明细/);
    await page.getByRole('dialog', {name:'周期分析详情'}).getByRole('button', {name:'关闭'}).click();
    assert(await page.locator('#cycle-analysis-dialog').isHidden());
    await page.evaluate(storageKey => localStorage.removeItem(storageKey), key);
    await page.clock.setFixedTime(new Date('2026-11-25T04:00:00Z'));
    await click('cycle-calendar-toggle');
    assert.equal(await page.locator('#cycle-grid [data-phase=forecast]').count(), 0);

    const cell = date => page.locator('#cycle-grid [data-date="' + date + '"]');
    async function selectDate(date) {
      const dateMonth = date.slice(0, 7);
      let shown = (await page.locator('#cycle-grid [aria-pressed=true]').getAttribute('data-date')).slice(0, 7);
      while (shown !== dateMonth) {
        await click(shown > dateMonth ? 'cycle-prev' : 'cycle-next');
        shown = (await page.locator('#cycle-grid [aria-pressed=true]').getAttribute('data-date')).slice(0, 7);
      }
      await cell(date).click();
    }
    async function add(start, end) {
      await selectDate(start);
      await click('cycle-start');
      assert.equal((await read(key)).periods.find(period => period.start === start).end, null);
      await selectDate(end);
      await click('cycle-end');
      assert.equal((await read(key)).periods.find(period => period.start === start).end, end);
    }

    await click('cycle-spotting');
    assert.equal(await cell('2026-11-25').getAttribute('data-spotting'), 'true');
    assert.match(await cell('2026-11-25').getAttribute('aria-label'), /点滴出血/);
    await click('cycle-history-open');
    assert.equal(await text('cycle-average-period'), '—');
    assert.match(await text('cycle-history-list'), /未归入周期/);
    assert.equal(await page.locator('.cycle-stripe-spotting').count(), 1);
    await click('cycle-history-add');
    await click('cycle-spotting');
    assert.equal((await read(key)).entries['2026-11-25'], undefined);

    await add('2026-09-27', '2026-10-01');
    await add('2026-10-25', '2026-10-29');
    await click('cycle-history-open');
    assert.equal(await text('cycle-average-cycle'), '28 天');
    await click('cycle-history-back');
    assert.equal(await text('cycle-estimates'), '');

    await add('2026-08-30', '2026-09-03');
    assert.equal(await cell('2026-09-02').getAttribute('data-phase'), 'period');
    assert.equal(await cell('2026-09-03').getAttribute('data-phase'), 'period');
    assert.equal(await cell('2026-09-04').getAttribute('data-phase'), '');
    await click('cycle-end');
    assert.equal(await cell('2026-09-02').getAttribute('data-phase'), '');
    await selectDate('2026-09-04');
    await click('cycle-end');
    assert.equal((await read(key)).periods[0].end, '2026-09-04');
    assert.equal(await cell('2026-09-02').getAttribute('data-phase'), 'period');
    assert(await page.locator('#cycle-start').isDisabled());

    await selectDate('2026-10-27');
    await click('cycle-spotting');
    assert.equal(await cell('2026-10-27').getAttribute('data-phase'), 'period');
    assert.equal(await cell('2026-10-27').getAttribute('data-spotting'), 'true');
    await click('cycle-history-open');
    assert.equal(await text('cycle-average-period'), '5 天');
    assert.equal(await page.locator('.cycle-stripe').count(), 3);
    assert.match(await page.locator('.cycle-stripe').first().evaluate(node => getComputedStyle(node).backgroundImage), /linear-gradient/);
    assert.equal(await page.locator('.cycle-stripe-spotting').count(), 1);
    await click('cycle-history-back');
    await click('cycle-today');
    await click('cycle-spotting');
    assert.match(await text('cycle-status-detail'), /当前周期第 32 天/);
    assert.match(await text('cycle-estimates'), /11月22日 – 11月26日/);
    assert.equal(await page.locator('#cycle-grid [data-phase=forecast]').count(), 5);
    assert.equal(await page.locator('#cycle-grid [data-phase=ovulation-day]').count(), 1);
    assert.equal((await read(key)).periods.length, 3);
    assert.equal(await read(journalKey), null);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

    await click('cycle-ring-toggle');
    assert.equal(await text('cycle-ring-countdown'), '已过预计经期 3 天');
    assert.equal(await text('cycle-ring-phase'), '等待下次经期');
    assert.equal(await page.locator('[data-marker=today]').getAttribute('data-date'), '2026-11-25');
    await click('cycle-calendar-toggle');
    const day = cell('2026-11-25');
    assert.match(await day.getAttribute('aria-label'), /11月25日.*预测经期/);
    assert.equal(await day.getAttribute('data-spotting'), 'true');
    await click('cycle-next');
    assert.match(await text('cycle-range'), /12月/);
    await click('cycle-today');
    assert.equal(await day.getAttribute('aria-pressed'), 'true');
    await page.setViewportSize({width:1100, height:900});
    assert.equal(await page.locator('.cycle-layout').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), 1);
    assert.equal(await page.locator('main').evaluate(el => getComputedStyle(el).maxWidth), '600px');
    await click('cycle-today');
    await click('cycle-start');
    assert.equal((await read(key)).periods.at(-1).end, null);
    assert.equal(await text('cycle-estimates'), '');
    await click('cycle-end');
    assert.equal((await read(key)).periods.at(-1).end, '2026-11-25');
    await click('cycle-start');
    assert.equal((await read(key)).periods.length, 3);
    assert.equal((await read(key)).entries['2026-11-25'].spotting, true);
    await click('cycle-start');
    await click('cycle-end');
    assert.equal((await read(key)).periods.at(-1).end, '2026-11-25');
    await page.setViewportSize({width:320, height:750});

    const openField = id => click('cycle-' + id + '-switch');
    const pill = (id, value) => page.locator('#cycle-' + id).getByRole('button', {name:value, exact:true});
    assert.equal(await page.locator('#cycle-daily-controls select:visible').count(), 0);
    assert.equal(await page.locator('#cycle-daily-controls [id$="-switch"]:checked').count(), 0);
    await openField('flow');
    assert.deepEqual(await page.locator('#cycle-flow button').allTextContents(), ['少量', '中量', '大量']);
    assert.deepEqual(await page.locator('#cycle-flow button').evaluateAll(buttons =>
      buttons.map(button => button.querySelectorAll('.cycle-flow-drops i').length)), [1, 2, 3]);
    assert(await page.locator('#cycle-flow button').evaluateAll(buttons => {
      const widths = buttons.map(button => button.getBoundingClientRect().width);
      return Math.max(...widths) - Math.min(...widths) < 1;
    }));
    await pill('flow', '少量').click();
    await pill('flow', '中量').click();
    assert.equal(await pill('flow', '少量').getAttribute('aria-pressed'), 'false');
    assert.equal((await read(key)).entries['2026-11-25'].flow, '中量');
    await pill('flow', '中量').click();
    assert.equal((await read(key)).entries['2026-11-25'].flow, undefined);
    await pill('flow', '大量').click();
    assert.equal(await pill('flow', '大量').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(248, 220, 230)');
    await openField('flow');
    assert(await page.locator('#cycle-flow').isHidden());
    assert.equal((await read(key)).entries['2026-11-25'].flow, undefined);
    await openField('flow');
    await pill('flow', '大量').click();
    await openField('sex');
    assert.deepEqual(await page.locator('#cycle-sex button:visible').allTextContents(), ['保护性行为', '无保护性行为']);
    await pill('sex', '无保护性行为').click();
    await pill('sex', '保护性行为').click();
    assert.equal(await pill('sex', '无保护性行为').getAttribute('aria-pressed'), 'false');
    await openField('symptoms');
    assert.deepEqual(await page.locator('#cycle-symptoms button:visible').allTextContents(),
      ['腹痛', '腰痛', '头痛', '乳房胀痛', '腹胀', '疲劳', '痘痘', '分泌物变化']);
    assert.equal(await page.locator('#cycle-symptoms button:visible svg').count(), 8);
    await pill('symptoms', '腹痛').click();
    await pill('symptoms', '分泌物变化').click();
    await pill('symptoms', '腹痛').click();
    assert.deepEqual((await read(key)).entries['2026-11-25'].symptoms, ['分泌物变化']);
    await openField('moods');
    assert.deepEqual(await page.locator('#cycle-moods button:visible').allTextContents(),
      ['兴奋', '开心', '放松', '敏感', '焦虑', '生气', '低落', '悲伤']);
    await pill('moods', '放松').click();
    await pill('moods', '兴奋').click();
    await openField('note');
    await page.locator('#cycle-note').fill('测试备注');
    assert.equal((await read(key)).entries['2026-11-25'].sex, '有保护措施');
    assert.equal((await read(key)).entries['2026-11-25'].symptoms.join('、'), '分泌物变化');
    assert.equal((await read(key)).entries['2026-11-25'].moods.join('、'), '放松、兴奋');
    await page.locator('#cycle-note').fill('修改后的测试备注');
    assert.equal(await cell('2026-11-25').locator('.cycle-day-icons svg').count(), 3);
    assert.equal(await cell('2026-11-25').locator('.cycle-day-icons b').textContent(), '+2');
    await openField('bedtime');
    await pill('bedtime', '子时 23:00—01:00').click();
    await pill('bedtime', '丑时 01:00—03:00').click();
    assert.equal((await read(key)).entries['2026-11-25'].bedtime, '丑时');
    assert.equal((await read(key)).entries['2026-11-26'], undefined);
    assert.equal(await cell('2026-11-25').locator('svg[data-kind=bedtime]').count(), 1);
    assert.equal(await cell('2026-11-25').locator('.cycle-day-icons b').textContent(), '+3');
    assert.equal(await cell('2026-11-25').evaluate(el => el.offsetHeight),
      await cell('2026-11-24').evaluate(el => el.offsetHeight));
    await click('cycle-ring-toggle');
    assert.match(await text('cycle-record-items'), /分泌物变化.*放松、兴奋/);
    const activityBeforePain = await advice('activity').textContent();
    await page.getByRole('button', {name:'记症状', exact:true}).click();
    await pill('symptoms', '腹痛').click();
    await click('cycle-ring-toggle');
    assert.match(await advice('activity').textContent(), /疼痛/);
    assert.notEqual(await advice('activity').textContent(), activityBeforePain);
    await page.getByRole('button', {name:'记症状', exact:true}).click();
    assert(await page.locator('#cycle-dashboard').isHidden());
    assert(await page.locator('#cycle-symptoms').isVisible());
    assert.equal(await page.locator('#cycle-calendar-content #cycle-temperature, #cycle-calendar-content #cycle-lh').count(), 0);
    await click('cycle-ring-toggle');
    const temperature = page.locator('#cycle-temperature');
    const negative = pill('lh', '阴性');
    const sticky = pill('mucus', '黏稠');
    assert.equal(await temperature.getAttribute('type'), 'number');
    assert.equal(await page.locator('#cycle-signals select').count(), 0);
    assert.deepEqual(await page.locator('#cycle-lh button').allTextContents(), ['阴性', '阳性', '不确定']);
    assert.deepEqual(await page.locator('#cycle-mucus button').allTextContents(), ['干燥', '黏稠', '乳霜状', '水样', '蛋清样']);
    await temperature.fill('36.45');
    await temperature.press('Tab');
    await negative.click();
    await sticky.click();
    assert.equal((await read(key)).entries['2026-11-25'].temperature, 36.45);
    assert.equal(await negative.getAttribute('aria-pressed'), 'true');
    assert.equal(await sticky.getAttribute('aria-pressed'), 'true');
    await temperature.fill('44');
    await temperature.press('Tab');
    assert.equal((await read(key)).entries['2026-11-25'].temperature, 36.45);
    await click('cycle-temperature-clear');
    await negative.click();
    await sticky.click();
    assert.equal(await temperature.inputValue(), '');
    assert.equal(await negative.getAttribute('aria-pressed'), 'false');
    assert.equal(await sticky.getAttribute('aria-pressed'), 'false');
    for (const field of ['temperature', 'lh', 'mucus']) assert.equal((await read(key)).entries['2026-11-25'][field], undefined);
    await temperature.fill('36.45');
    await temperature.press('Tab');
    await negative.press('Space');
    await sticky.click();
    assert.match(await text('cycle-analysis-preview'), /试纸为阴性/);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({width:1100, height:900});
    await click('cycle-calendar-toggle');
    assert.match(await cell('2026-11-25').getAttribute('aria-label'), /身体信号/);
    assert.match(await text('cycle-signal-summary'), /36\.45 °C、试纸阴性、黏稠分泌物/);
    await selectDate('2026-11-24');
    await click('cycle-signal-open');
    assert.equal(await text('cycle-record-date'), '11月24日');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'cycle-signals-heading');
    assert.equal(await temperature.inputValue(), '');
    await sticky.click();
    assert.equal((await read(key)).entries['2026-11-24'].mucus, '黏稠');
    await sticky.click();
    assert.equal((await read(key)).entries['2026-11-24'], undefined);
    await click('cycle-ring-today');
    assert.equal(await temperature.inputValue(), '36.45');
    await page.setViewportSize({width:320, height:750});
    await click('cycle-calendar-toggle');
    await selectDate('2026-11-24');
    assert.equal(await page.locator('#cycle-daily-controls [id$="-switch"]:checked').count(), 0);
    assert(await page.locator('#cycle-flow').isHidden());
    assert.equal((await read(key)).entries['2026-11-25'].note, '修改后的测试备注');
    const persisted = await read(key);
    await context.setOffline(true);
    await page.reload();
    await click('tab-cycle');
    assert.match(await page.locator('#cycle-note').inputValue(), /修改后的测试备注/);
    assert.equal(await cell('2026-11-25').getAttribute('data-spotting'), 'true');
    assert.equal(await page.locator('.cycle-panel').first().evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(255, 255, 255)');
    await click('cycle-ring-toggle');
    assert.equal(await text('cycle-ring-phase'), '月经期');
    assert.equal(await text('cycle-ring-day'), '周期第 1 天');
    assert.equal(await page.locator('.cycle-ring-arc').count(), 4);
    assert.equal(await temperature.inputValue(), '36.45');
    await click('cycle-calendar-toggle');

    await click('tab-account');
    const downloadPromise = page.waitForEvent('download');
    await click('backup-all');
    const backup = JSON.parse(await fs.readFile(await (await downloadPromise).path(), 'utf8'));
    assert.equal(backup.version, 2);
    assert.deepEqual(backup.cycle, persisted);
    async function importBackup(value) {
      page.once('dialog', dialog => dialog.accept());
      const loaded = page.waitForEvent('load');
      await page.locator('#restore-all').setInputFiles({name:'backup.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(value))});
      await loaded;
    }
    await importBackup({format:'paw-full-backup', version:1, data:{days:{}}});
    assert.deepEqual(await read(key), persisted);
    await click('tab-account');
    await page.locator('#restore-all').setInputFiles({name:'invalid.json', mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({...backup, cycle:{periods:[{start:'2026-02-30', end:null}], entries:{}}}))});
    await page.waitForFunction(() => document.getElementById('backup-status').textContent.includes('未恢复'));
    assert.deepEqual(await read(key), persisted);

    await page.evaluate(key => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw Error('测试写入失败');
        return original.call(this, name, value);
      };
    }, journalKey);
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#restore-all').setInputFiles({name:'replace.json', mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({...backup, cycle:{periods:[], entries:{}}}))});
    await page.waitForFunction(() => document.getElementById('backup-status').textContent.includes('测试写入失败'));
    assert.deepEqual(await read(key), persisted, 'journal restore failure rolls back the cycle change');
    await page.reload();

    await page.evaluate(key => localStorage.removeItem(key), key);
    await importBackup(backup);
    assert.deepEqual(await read(key), persisted);
    const legacyCycle = {...persisted, entries:{...persisted.entries,
      '2026-11-24':{flow:'点滴', note:'旧记录'},
      '2026-11-23':{flow:'中等', sex:'有（未注明保护情况）', symptoms:['腰酸', '疲倦']}}};
    await importBackup({...backup, cycle:legacyCycle});
    await click('tab-cycle');
    await selectDate('2026-11-24');
    assert.equal(await cell('2026-11-24').getAttribute('data-spotting'), 'true');
    assert(await page.locator('#cycle-flow').isHidden());
    assert.equal(await page.locator('#cycle-note').inputValue(), '旧记录');
    assert.deepEqual((await read(key)).periods, persisted.periods);
    await selectDate('2026-11-23');
    assert.equal(await pill('flow', '中量').getAttribute('aria-pressed'), 'true');
    assert.equal(await pill('symptoms', '疲劳').getAttribute('aria-pressed'), 'true');
    assert.equal(await pill('sex', '有（未注明保护情况）（旧记录）').getAttribute('aria-pressed'), 'true');
    await pill('sex', '有（未注明保护情况）（旧记录）').click();
    assert.equal((await read(key)).entries['2026-11-23'].sex, undefined);

    await selectDate('2026-11-24');
    await click('cycle-state-open');
    const stateNote = page.locator('#cycle-state-note');
    assert.equal(await text('cycle-state-heading'), '当日状态');
    assert.equal(await text('cycle-state-date'), '11月24日');
    assert.equal(await stateNote.inputValue(), '旧记录');
    await stateNote.fill('回填的状态备注');
    const body = pill('bodyFeeling', '舒适');
    const energy = pill('energy', '平稳');
    const dailyMood = state => page.locator('#cycle-daily-mood [data-state="' + state + '"]');
    await body.click();
    await energy.click();
    await dailyMood('happy').click();
    const moodKey = 'paw-mood-v1';
    const historical = (await read(moodKey)).entries[0];
    assert.equal(historical.date, '2026-11-24');
    assert.equal(historical.state, 'happy');
    assert.equal(await dailyMood('happy').getAttribute('aria-pressed'), 'true');
    assert.deepEqual((await read(key)).entries['2026-11-24'],
      {spotting:true, note:'回填的状态备注', bodyFeeling:'舒适', energy:'平稳'});
    await dailyMood('neutral').click();
    assert.deepEqual((await read(moodKey)).entries, [{...historical, state:'neutral'}]);
    await dailyMood('neutral').click();
    assert.deepEqual((await read(moodKey)).entries, []);
    await body.click();
    await energy.click();
    assert.equal((await read(key)).entries['2026-11-24'].bodyFeeling, undefined);
    assert.equal((await read(key)).entries['2026-11-24'].energy, undefined);
    await click('cycle-calendar-toggle');
    assert.equal(await page.locator('#cycle-note').inputValue(), '回填的状态备注');

    await click('cycle-today');
    await click('tab-mood');
    await page.locator('#mood-emotions [data-state=happy]').click();
    await page.locator('#mood-emotions [data-state=neutral]').click();
    const before = (await read(moodKey)).entries;
    await click('tab-cycle');
    await click('cycle-ring-toggle');
    assert.equal(await dailyMood('neutral').getAttribute('aria-pressed'), 'true');
    await dailyMood('excited').click();
    assert.deepEqual((await read(moodKey)).entries, [before[0], {...before[1], state:'excited'}]);
    await click('tab-mood');
    assert.deepEqual(await page.locator('#mood-recent-list strong').allTextContents(), ['过度兴奋', '开心']);
    await click('tab-cycle');
    await dailyMood('excited').click();
    assert.deepEqual((await read(moodKey)).entries, [before[0]]);
    assert.equal(await dailyMood('happy').getAttribute('aria-pressed'), 'true');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log('PASS cycle layouts, calendar, backups, offline state editing, and two-way mood synchronization');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
