// Run with Playwright and Microsoft Edge: node tests/important-dates.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..');
const key = 'daily-tarot-journal-v1';
const legacy = {id:'legacy', kind:'custom', name:'旧纪念日', system:'solar', systems:['solar','lunar'],
  date:'2023-03-22', month:3, day:22, repeat:true, enabled:false,
  actions:['送花'], completed:{'2023-03-22':['送花']}};
const yearEnd = {id:'year-end', kind:'custom', name:'年末', system:'lunar', month:12, day:30, enabled:true};
const twelfthMonth = {id:'twelfth', kind:'custom', name:'腊月初一', system:'lunar', month:12, day:1, enabled:true};
const leapDay = {id:'leap-day', kind:'custom', name:'阳历闰日', system:'solar', date:'2024-02-29', repeat:true, enabled:true};
const seed = JSON.stringify({days:{}, importantDates:[legacy, yearEnd, twelfthMonth, leapDay]});
const server = http.createServer(async (req,res)=>{
  try{
    const name = decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(1)||'index.html';
    const file = await fs.readFile(path.join(root,name));
    const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.webp':'image/webp'};
    res.setHeader('Content-Type',types[path.extname(name)]||'application/octet-stream');
    res.end(file);
  }catch(_){res.writeHead(404);res.end();}
});

async function run(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser = await chromium.launch({channel:'msedge',headless:true});
    const context = await browser.newContext({timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block'});
    await context.addInitScript(({key,seed})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,seed);
    },{key,seed});
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    const url = `http://127.0.0.1:${server.address().port}/`;
    const at = async date=>{
      await page.clock.setFixedTime(new Date(date+'T12:00:00+08:00'));
      await page.goto(url);
    };
    const openDates = ()=>page.click('#home-dates');
    const getRaw = ()=>page.evaluate(key=>localStorage.getItem(key),key);
    const getEvent = async name=>JSON.parse(await getRaw()).importantDates.find(event=>event.name===name);
    const row = label=>page.locator('#dates-list .date-item').filter({hasText:label});
    const chooseDay = name=>page.getByRole('button',{name,exact:true}).click();
    const save = ()=>page.click('#date-form button[type="submit"]');
    const dot = date=>page.locator(`.cal-cell[aria-label="${date}"] .dot.ev`);

    await at('2023-03-22');
    await openDates();
    assert.equal(await getRaw(),seed,'opening legacy records leaves storage intact');
    await row('旧纪念日 · 阳历').click();
    await page.click('#date-edit');
    assert.match(await page.textContent('#lunar-picker-open'),/三月廿二/);
    await page.fill('#date-name','旧纪念日改名');
    await save();
    const updated = await getEvent('旧纪念日改名');
    assert.deepEqual([updated.date,updated.month,updated.day,updated.completed],[legacy.date,3,22,legacy.completed]);

    await page.click('#date-new');
    await page.selectOption('#date-kind','custom');
    await page.fill('#date-name','双历测试');
    await page.check('#remind-lunar');
    assert.match(await page.textContent('#lunar-picker-open'),/2023年 闰二月初一/);
    await page.click('#date-picker-open');
    await chooseDay('2023年3月23日');
    assert.match(await page.textContent('#picker-selection'),/闰二月初二/);
    await page.click('#picker-confirm');
    assert.match(await page.textContent('#lunar-picker-open'),/闰二月初二/);
    await page.click('#lunar-picker-open');
    assert.equal(await page.inputValue('#picker-month'),'2-leap');
    await chooseDay('2023年闰二月初一');
    await page.click('#picker-confirm');
    assert.match(await page.textContent('#date-picker-open'),/2023-03-22/);
    await save();
    const dual = await getEvent('双历测试');
    assert.deepEqual([dual.date,dual.lunarYear,dual.month,dual.day,dual.leap,dual.systems],
      ['2023-03-22',2023,2,1,true,['solar','lunar']]);
    assert.match(await page.textContent('#date-notice'),/有 1 项日期提醒/,'same-day matches share a reminder');

    await at('2024-03-08');
    await openDates();
    assert.match(await row('双历测试 · 阴历').textContent(),/阳历 2024-03-10.*后天/);
    assert.match(await row('双历测试 · 阳历').textContent(),/03\/22/);
    assert.match(await page.textContent('#date-notice'),/后天 · 双历测试/);
    await at('2024-03-20');
    await openDates();
    assert.match(await page.textContent('#date-notice'),/后天 · 双历测试/);
    assert.equal(await row('双历测试 · 阳历').locator('.event-due').count(),1);
    assert.equal(await row('双历测试 · 阴历').locator('.event-due').count(),0);

    await at('2024-01-11');
    assert.equal(await dot('2024-01-11').count(),1);
    await at('2024-12-31');
    assert.equal(await dot('2024-12-31').count(),1,'a Gregorian year may contain two occurrences');
    await at('2025-01-26');
    await openDates();
    assert.match(await row('年末 · 阴历').textContent(),/腊月廿九.*阳历 2025-01-28.*后天/);
    assert.match(await row('腊月初一 · 阴历').textContent(),/2026-01-19/,'a Gregorian year may contain no occurrence');
    assert.equal(await dot('2025-01-28').count(),1);
    await row('年末 · 阴历').click();
    await page.click('#date-edit');
    await page.click('#lunar-picker-open');
    await page.selectOption('#picker-year','2024');
    assert.equal(await page.locator('#picker-grid button').count(),29);
    await chooseDay('2024年腊月廿九');
    await page.click('#picker-confirm');
    assert.match(await page.textContent('#date-picker-open'),/2025-01-28/);
    await save();
    assert.equal((await getEvent('年末')).lunarYear,2024);

    await at('2025-02-26');
    await openDates();
    assert.match(await row('阳历闰日').textContent(),/02\/28.*后天/);
    assert.deepEqual(errors,[]);
    console.log('PASS bidirectional conversion, dual reminders, leap month, cross-year and month length, legacy records');
  }finally{
    if(browser)await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});
