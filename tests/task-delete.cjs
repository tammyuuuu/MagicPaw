const {chromium}=require('playwright');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const key='daily-tarot-journal-v1';
const server=http.createServer(async(req,res)=>{
  try{
    const file=path.join(root,decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\//,'')||'index.html');
    res.setHeader('Content-Type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');
    res.end(await fs.readFile(file));
  }catch{res.writeHead(404);res.end();}
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({channel:'msedge',headless:true});
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
    await context.addInitScript(({key})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({days:{},reminders:[],tasks:[{id:'t1',name:'待删除任务',house:6,planIds:['p1']},{id:'t2',name:'保留任务',house:6,planIds:[]}],plans:[{id:'p1',taskId:'t1',name:'待删除任务',house:6,freq:'daily'}],checklog:{'2026-09-01':['p1']}}));
    },{key});
    const page=await context.newPage();
    const url=`http://127.0.0.1:${server.address().port}/`;
    await page.clock.setFixedTime(new Date('2026-09-03T12:00:00'));
    await page.goto(url);
    await page.locator('#plan-log').click();
    await page.locator('#chart .chart-sect').nth(5).click();
    const del=page.getByRole('button',{name:'删除任务：待删除任务',exact:true});
    await del.waitFor();
    page.once('dialog',dialog=>dialog.dismiss());
    await del.click();
    assert.equal(await del.count(),1,'cancel keeps task');
    page.once('dialog',dialog=>dialog.accept());
    await del.click();
    assert.equal(await del.count(),0);
    const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    assert.deepEqual(saved.tasks.map(t=>t.id),['t2']);
    assert.equal(saved.plans.length,0);
    assert.deepEqual(saved.checklog['2026-09-01'],['p1']);
    await page.reload();
    await page.locator('#plan-log').click();
    await page.locator('#chart .chart-sect').nth(5).click();
    assert.equal(await del.count(),0,'task stays deleted after reload');
    assert.equal(await page.getByRole('button',{name:'删除任务：保留任务',exact:true}).count(),1);
    await page.locator('.cal-cell[aria-label="2026-09-01"]').click();
    assert.equal(await page.locator('#cal-day-check .cal-done-item').textContent(),'✓ 待删除任务');
    console.log('PASS task deletion, cancel, linked plan removal, history preservation, reload');
    await checkHistory(browser,url);
    await checkLayout(browser,url);
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});

async function checkHistory(browser,url){
  const page=await browser.newPage({serviceWorkers:'block'});
  page.setDefaultTimeout(6000);
  const legacy={
    days:{},tasks:[{id:'a',name:'跑步',house:6,planIds:['run','old']}],
    plans:[{id:'run',taskId:'a',name:'跑步',house:6,freq:'weekly'},{id:'walk',name:'散步',house:6}],
    checklog:{'2026-09-01':['run','old','gone',123],'2026-09-02':['old']}
  };
  await page.addInitScript(({key,legacy})=>{
    if(localStorage.getItem(key))return;
    localStorage.setItem(key,JSON.stringify(legacy));
    localStorage.setItem(key+':previous',JSON.stringify({
      checklog:{'2026-09-01':['gone','extra']},
      plans:[{id:'gone',name:'跳绳'},{id:'extra',name:'不应导入'}]
    }));
  },{key,legacy});
  const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  const rows=()=>page.locator('#cal-day-check .cal-done-item').allTextContents();
  const day=n=>page.locator('.cal-cell[aria-label="2026-09-0'+n+'"]');
  const run=page.locator('.plan-row').first();
  await page.clock.setFixedTime(new Date('2026-09-03T23:58:00'));
  await page.goto(url);
  await page.click('#plan-log');
  await day(1).click();
  assert.deepEqual(await rows(),['✓ 跑步','✓ 跑步','✓ 跳绳','✓ 名称未记录（ID 123）']);
  assert.deepEqual(await read(),legacy,'viewing history does not write back');
  await page.click('#tab-home');
  await run.click();
  const first=(await read()).checkSnapshots['2026-09-03'];
  assert.deepEqual(first.map(p=>[p.name,p.done]),[['跑步',true],['散步',false]]);
  assert.equal(first[0].freq,'weekly');
  await page.click('#plan-edit');
  await page.locator('.plan-edit-name').first().fill('爬山');
  await page.locator('.plan-del').last().click();
  await page.click('#plans-save');
  assert.deepEqual((await read()).checkSnapshots['2026-09-03'],first);
  await page.clock.setFixedTime(new Date('2026-09-04T00:01:00'));
  await run.click();
  assert.deepEqual((await read()).checklog,{...legacy.checklog,'2026-09-03':['run'],'2026-09-04':['run']});
  await run.click();
  assert.deepEqual((await read()).checklog,{...legacy.checklog,'2026-09-03':['run']});
  await run.click();
  await page.click('#plan-edit');
  await page.click('.plan-del');
  await page.click('#plans-save');
  await page.reload();
  await page.click('#plan-log');
  await page.locator('#chart .chart-sect').nth(5).click();
  assert.equal(await page.locator('.task-row').filter({hasText:'爬山'}).locator('.task-count').textContent(),'打卡 4 次','count each date once across plan IDs');
  assert.deepEqual(await rows(),['✓ 爬山']);
  await day(3).click();
  assert.deepEqual(await rows(),['✓ 跑步','未完成 · 散步']);
  await day(1).click();
  assert.deepEqual(await rows(),['✓ 跑步','✓ 跑步','✓ 跳绳','✓ 名称未记录（ID 123）']);
  assert.equal(await page.locator('.cal-cell .dot').count(),4);
  await day(5).click();
  assert.match(await page.locator('#cal-day-check').textContent(),/还没有打卡/);
  console.log('PASS legacy ID recovery, midnight, rename, removal, undo, daily snapshots and counts');
}

async function checkLayout(browser,url){
  const page=await browser.newPage({serviceWorkers:'block'});
  await page.clock.setFixedTime(new Date('2026-09-08T12:00:00'));
  await page.goto(url);
  const event={id:'event',kind:'birthday',name:'妈妈生日',system:'solar',date:'2026-09-10',enabled:true,actions:['祝福'],completed:{}};
  async function show(importantDates,ascendant){
    const raw=JSON.stringify({days:{},importantDates,ascendant});
    await page.evaluate(([k,v])=>localStorage.setItem(k,v),[key,raw]);
    await page.reload();
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),raw);
  }
  async function layout(empty){
    const boxes=await page.evaluate(()=>[
      '#home article','#home-dates','#home-dates h2','#reminder-link','#date-body',
      ...Array.from(document.querySelectorAll('#date-body > :not([hidden])'),el=>'#'+el.id)
    ].map(selector=>{
      const el=document.querySelector(selector);
      const {x,y,width,height}=el.getBoundingClientRect();
      return {x,y,width,height,center:x+width/2,align:getComputedStyle(el).textAlign,overflow:el.scrollWidth-el.clientWidth};
    }));
    const [left,card,heading,link,body,...items]=boxes;
    assert(left.x+left.width<card.x && left.y===card.y && left.width===card.width && left.height===card.height);
    const sharedInsets=await page.evaluate(()=>{
      const title=document.querySelector('.draw-button h2');
      const reference=document.querySelector('.home-actions').getBoundingClientRect();
      const footer=document.getElementById('reminder-link');
      const rect=footer.getBoundingClientRect();
      return {titleTop:title.getBoundingClientRect().top, footerWidth:reference.width,
        footerBottom:reference.bottom, borderTop:parseFloat(getComputedStyle(footer).borderTopWidth),
        rightInset:document.getElementById('home-dates').getBoundingClientRect().right-rect.right};
    });
    assert(Math.abs(heading.y-sharedInsets.titleTop)<1);
    assert(Math.abs(link.width-sharedInsets.footerWidth)<1 && sharedInsets.borderTop>0);
    assert(Math.abs(link.y+link.height-sharedInsets.footerBottom)<1);
    assert(Math.abs(sharedInsets.rightInset-(heading.x-card.x))<1 && sharedInsets.rightInset>1);
    assert(heading.x===link.x && heading.x===body.x && link.align==='left' && heading.align==='left');
    assert(body.width>card.width*.7 && body.align==='center');
    assert.equal(items.length,empty?2:3);
    for(const item of items){
      assert(Math.abs(item.center-card.center)<1 && item.width<=body.width);
      assert.equal(item.overflow,0);
    }
    const bottom=items.at(-1).y+items.at(-1).height;
    assert(Math.abs(items[0].y+bottom-2*body.y-body.height)<=7,'body vertically centered including calendar rings');
    assert(items[0].width<body.width*.8);
    if(!empty)assert(items.at(-1).width<body.width*.8);
    return card.height;
  }
  for(const [width,height] of [[320,568],[390,844],[768,1024]]){
    await page.setViewportSize({width,height});
    await show([event]);
    assert.equal(await page.locator('#reminder-date').textContent(),'后天');
    assert.equal(await page.locator('#event-tag').textContent(),'祝福');
    const heightWithEvent=await layout(false);
    await page.locator('#event-title,.event-action > span').evaluateAll(els=>els.forEach(el=>el.textContent='AnniversaryCelebration'.repeat(2)));
    assert(await page.locator('.calendar-center').evaluate(el=>el.scrollWidth===el.clientWidth &&
      el.querySelector('#reminder-date').getBoundingClientRect().top>=el.getBoundingClientRect().top));
    await show([]);
    assert(await page.locator('#date-empty').isVisible());
    assert.equal(await page.locator('#event-title').textContent(),'留一个位置，给重要的人');
    assert.equal(await layout(true),heightWithEvent);
  }
  const colors=()=>page.evaluate(()=>{
    const css=selector=>{const node=document.querySelector(selector);return node?getComputedStyle(node):{};};
    const stamp=document.querySelector('.date-stamp');
    return [css('#reminder-date').borderTopColor,css('#event-tag svg').stroke,css('#date-empty').color,
      css('#reminder-date').color,css('.event-action').color,css('.event-action').backgroundColor,stamp&&getComputedStyle(stamp).backgroundColor];
  });
  const palettes=new Set();
  for(const asc of ['aries','taurus','gemini','cancer']){
    await show([{...event,kind:'holiday',holiday:'teacher',name:'教师节'}],asc);
    const [ring,heart,icon,date,tag,background,stamp]=await colors();
    assert.notEqual(ring,heart);assert.equal(heart,icon);assert.notEqual(date,tag);assert.equal(background,stamp);
    const softenedText=await page.locator('#reminder-date').evaluate(el=>{
      const sample=document.createElement('span');
      sample.style.color='color-mix(in srgb,var(--event-text,var(--ink)) 88%,var(--event-bg,var(--blue)))';
      el.append(sample);
      const color=getComputedStyle(sample).color;
      sample.remove();
      return color;
    });
    assert.equal(date,softenedText);
    palettes.add(ring);
  }
  assert.equal(palettes.size,4);
  await show([{...event,kind:'custom'}]);
  const [ring,heart]=await colors();
  assert.notEqual(ring,heart);
  await show([]);
  assert.equal((await colors())[2],heart);
  await page.evaluate(()=>document.documentElement.style.setProperty('--brand','rebeccapurple'));
  assert.notEqual((await colors())[2],heart);
  await page.click('#home-dates');
  assert(await page.locator('#date-new').isVisible());
  console.log('PASS compact date card, empty state, color inheritance, wrapping and two columns at 320, 390 and 768px');

  await page.setViewportSize({width:320,height:568});
  await show([{...event,repeat:true,actions:['祝福','送花','写卡片'],completed:{'2025-09-10':['送花']}}]);
  const actions=page.locator('#event-tag button');
  assert.deepEqual(await actions.allTextContents(),['祝福','送花','写卡片']);
  const positions=await actions.evaluateAll(buttons=>buttons.map(button=>{
    const {x,y,width}=button.getBoundingClientRect();
    return {center:x+width/2,y};
  }));
  assert(positions.every((item,index)=>Math.abs(item.center-positions[0].center)<1&&
    (index===0||item.y>positions[index-1].y)));
  await actions.nth(1).click();
  assert(await page.locator('#home').isVisible());
  assert.deepEqual(await actions.allTextContents(),['祝福','心意送达','写卡片']);
  assert.equal(await actions.nth(1).getAttribute('aria-pressed'),'true');
  assert.notEqual(await actions.nth(1).locator('svg').evaluate(el=>getComputedStyle(el).fill),'none');
  await actions.nth(1).click();
  assert.deepEqual(await actions.allTextContents(),['祝福','送花','写卡片']);
  assert.equal(await actions.nth(1).locator('svg').evaluate(el=>getComputedStyle(el).fill),'none');
  await actions.nth(0).click();
  await page.click('#reminder-link');
  await page.locator('#dates-list .date-item').first().click();
  const detail=page.locator('#date-detail-actions input');
  assert(await detail.nth(0).isChecked());
  await detail.nth(2).check();
  await page.click('#tab-home');
  assert.deepEqual(await actions.allTextContents(),['心意送达','送花','心意送达']);
  const saved=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).importantDates[0],key);
  assert.deepEqual(saved.actions,['祝福','送花','写卡片']);
  assert.deepEqual(saved.completed,{'2025-09-10':['送花'],'2026-09-10':['祝福','写卡片']});
  await page.clock.setFixedTime(new Date('2027-09-08T12:00:00'));
  await page.reload();
  assert.deepEqual(await actions.allTextContents(),['祝福','送花','写卡片']);
  console.log('PASS independent home hearts, detail synchronization and repeated event history');
}
