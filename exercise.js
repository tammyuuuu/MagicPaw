// Exercise files never enter the journal, exported JSON or the PWA shell.
(() => {
  'use strict';
  const courses = [
    {id:'hip-bed', scene:'睡前项目', name:'床上开胯', detail:'前三个动作', seconds:536},
    {id:'hip-floor', scene:'睡前项目', name:'地面开胯', detail:'横叉一字马', seconds:197},
    {id:'hip-full', scene:'睡前项目', name:'开胯完整跟练', detail:'全部四个动作', seconds:733}
  ];
  const main = courses[0];
  const projects = [
    {name:'开胯', scene:'睡前项目', primary:main, videos:courses}
  ];
  const sceneOrder = ['睡前项目','晨起项目'];
  const el = name => document.getElementById('exercise-' + name);
  const video = el('video'), picker = el('file'), status = el('status');
  const clock = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  let active, url, wake, requesting = false;

  const stage = {id:'five-elements', scene:'晨起项目', name:'五行气功', days:7};
  function dateKey(date) {
    return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'),
      String(date.getDate()).padStart(2,'0')].join('-');
  }
  function practiceDayTotal(days) {
    return Object.values(days).filter(counts => Object.keys(counts).length > 0).length;
  }
  function ledger() { return PawStorage.current?.()?.exercisePractice || {days:{}, awards:{}}; }
  const cells = el('cells');
  for (let i=0; i<stage.days; i++) cells.appendChild(document.createElement('i'));
  function renderProgress() {
    const {days, awards} = ledger();
    const count = Math.min(stage.days,practiceDayTotal(days));
    Array.from(cells.children).forEach((cell,i) => cell.classList.toggle('filled',i<count));
    const remaining = stage.days-count;
    el('streak').textContent = '已累计练习 '+count+'/'+stage.days+' 天';
    el('target').textContent = awards[stage.id] ? stage.name+'·可以开发' : '再练习 '+remaining+' 天，即可开发'+stage.scene+'「'+stage.name+'」';
  }
  let calendarMonth, selectedDate;
  const weekdays = '日一二三四五六';
  const mondayOffset = date => (date.getDay()+6)%7;
  const daysInMonth = date => new Date(date.getFullYear(),date.getMonth()+1,0).getDate();
  const practiced = (days, key) => Object.keys(days[key] || {}).length > 0;
  function renderStats(days, now) {
    const weekStart = new Date(now);
    weekStart.setDate(weekStart.getDate()-mondayOffset(now));
    const monthStart = new Date(now.getFullYear(),now.getMonth(),1);
    for (const [period,start,total] of [['week',weekStart,7], ['month',monthStart,daysInMonth(now)]]) {
      let count = 0;
      const cursor = new Date(start);
      for (let i=0; i<total; i++, cursor.setDate(cursor.getDate()+1)) {
        if (practiced(days,dateKey(cursor))) count++;
      }
      el(period+'-value').textContent = count+' / '+total+' 天 · '+Math.round(count/total*100)+'%';
      const meter = el(period+'-meter');
      meter.max = total;
      meter.value = count;
    }
  }
  function renderCalendar(days, now) {
    const grid = el('calendar-grid');
    const month = calendarMonth || new Date(now.getFullYear(),now.getMonth(),1);
    const today = dateKey(now);
    const total = daysInMonth(month);
    el('calendar-month').textContent = month.getFullYear()+' 年 '+(month.getMonth()+1)+' 月';
    grid.textContent = '';
    for (let i=0; i<mondayOffset(month); i++) grid.appendChild(document.createElement('span'));
    for (let day=1; day<=total; day++) {
      const date = new Date(month.getFullYear(),month.getMonth(),day);
      const key = dateKey(date);
      const button = document.createElement('button');
      const label = document.createElement('span');
      label.textContent = day;
      button.className = 'cycle-day';
      button.dataset.date = key;
      button.classList.toggle('practiced',practiced(days,key));
      button.setAttribute('aria-label',key + (practiced(days,key) ? '，有练习记录' : ''));
      button.setAttribute('aria-pressed',String(selectedDate===key));
      if (key===today) button.setAttribute('aria-current','date');
      button.appendChild(label);
      button.onclick = () => {
        selectedDate = key;
        renderHistory();
        grid.querySelector('[data-date="'+key+'"]').focus();
      };
      grid.appendChild(button);
    }
  }
  function renderHistory() {
    const list = el('history-list');
    const {days, times} = ledger();
    const now = new Date();
    renderStats(days,now);
    renderCalendar(days,now);
    el('clear-date').hidden = !selectedDate;
    el('details-title').textContent = selectedDate ? '当天练习' : '练习明细';
    list.textContent = '';
    const dates = selectedDate ? [selectedDate] : Object.keys(days).sort().reverse();
    for (const day of dates) {
      const group = document.createElement('section');
      const title = document.createElement('h3');
      const counts = days[day] || {};
      const total = Object.values(counts).reduce((sum,count) => sum+count,0);
      const date = new Date(day+'T12:00:00');
      title.textContent = day+' · 星期'+weekdays[date.getDay()]+' · 共 '+total+' 次';
      group.appendChild(title);
      const rows = [];
      for (const [id,count] of Object.entries(counts)) {
        const name = projects.flatMap(project => project.videos).find(course => course.id === id)?.name || id;
        const recorded = times?.[day]?.[id] || [];
        for (const stamp of recorded) rows.push({name,stamp});
        if (recorded.length<count) rows.push({name, untimed:count-recorded.length});
      }
      rows.sort((a,b) => (b.stamp ? Date.parse(b.stamp) : 0)-(a.stamp ? Date.parse(a.stamp) : 0));
      for (const {name,stamp,untimed} of rows) {
        const row = document.createElement('p');
        const detail = document.createElement(stamp ? 'time' : 'span');
        row.textContent = name;
        if (stamp) {
          detail.dateTime = stamp;
          detail.textContent = stamp.slice(11,16);
        } else detail.textContent = untimed+' 次 · 未记录时间';
        row.appendChild(detail);
        group.appendChild(row);
      }
      if (!total) group.appendChild(document.createTextNode('当天暂无练习记录。'));
      list.appendChild(group);
    }
    if (!list.children.length) list.textContent = '暂无练习记录。每次播放满 80% 后自动记录。';
  }
  function changeMonth(offset) {
    const month = calendarMonth || new Date();
    calendarMonth = new Date(month.getFullYear(),month.getMonth()+offset,1);
    selectedDate = null;
    renderHistory();
  }
  el('month-prev').onclick = () => changeMonth(-1);
  el('month-next').onclick = () => changeMonth(1);
  el('clear-date').onclick = () => {
    selectedDate = null;
    renderHistory();
    el('month-prev').focus();
  };
  function refreshProgress() {
    renderProgress();
    if (!el('history').hidden) renderHistory();
  }
  function savePractice(practice, today) {
    const state = PawStorage.current();
    const unlocked = !practice.awards[stage.id] && practiceDayTotal(practice.days)>=stage.days;
    const updated = unlocked ?
      {...practice, awards:{...practice.awards,[stage.id]:today}} : practice;
    if (!PawStorage.save({...state, exercisePractice:updated})) return;
    state.exercisePractice = updated;
    if (unlocked) el('award').hidden = false;
  }
  function refreshSavedPractice() {
    const practice = ledger();
    // An existing history can already qualify on first opening after the update.
    if (!practice.awards[stage.id] && practiceDayTotal(practice.days)>=stage.days) {
      savePractice(practice,dateKey(new Date()));
    }
    refreshProgress();
  }
  refreshSavedPractice();
  window.addEventListener('storage', refreshSavedPractice);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshProgress(); });
  // Recalculate at local midnight even when the home screen stays open.
  function scheduleMidnight() {
    const next = new Date();
    next.setHours(24,0,0,0);
    setTimeout(() => { refreshProgress(); scheduleMidnight(); }, next.getTime()-Date.now()+50);
  }
  scheduleMidnight();
  el('award').querySelector('button').onclick = () => { el('award').hidden = true; };
  function recordPractice(course) {
    const now = new Date();
    const key = dateKey(now);
    const old = ledger();
    const today = {...old.days[key]};
    today[course.id] = (today[course.id] || 0)+1;
    const days = {...old.days, [key]:today};
    // Keep the local clock time and UTC offset together, even after timezone changes.
    const offset = -now.getTimezoneOffset();
    const local = new Date(now.getTime()+offset*60000).toISOString().slice(0,-1);
    const stamp = local+(offset < 0 ? '-' : '+')+clock(Math.abs(offset)).padStart(5,'0');
    const dayTimes = {...old.times?.[key]};
    dayTimes[course.id] = [...(dayTimes[course.id] || []),stamp];
    savePractice({...old,days,times:{...old.times,[key]:dayTimes}},key);
    refreshProgress();
  }

  // played contains the browser's merged ranges for this source. A native replay
  // keeps those old ranges, so intersect them with ranges traversed on this run.
  let attempt;
  let replay = false;
  function startAttempt() {
    attempt = {ranges:[], anchor:video.currentTime, counted:false};
  }
  function sample() {
    if (!attempt || !active || !url || attempt.counted || video.seeking ||
        !Number.isFinite(video.duration) || video.duration<=0) return;
    const played = video.played;
    if (!replay) {
      let seconds = 0;
      for (let i=0; i<played.length; i++) seconds += played.end(i)-played.start(i);
      if (seconds >= video.duration*0.8) {
        attempt.counted = true;
        recordPractice(active.course);
      }
      return;
    }
    const end = video.currentTime;
    const start = attempt.anchor;
    attempt.anchor = end;
    if (start === null || end<=start) return;
    const ranges = attempt.ranges;
    for (let i=0; i<played.length; i++) {
      const a = Math.max(start,played.start(i)), b = Math.min(end,played.end(i));
      if (b>a) ranges.push([a,b]);
    }
    ranges.sort((a,b) => a[0]-b[0]);
    const merged = [];
    for (const range of ranges) {
      const last = merged[merged.length-1];
      if (last && range[0]<=last[1]) last[1] = Math.max(last[1],range[1]);
      else merged.push(range);
    }
    attempt.ranges = merged;
    if (merged.reduce((total,[a,b]) => total+b-a,0) >= video.duration*0.8) {
      attempt.counted = true;
      recordPractice(active.course);
    }
  }
  video.addEventListener('play', () => { if (!attempt && active && url) startAttempt(); });
  video.addEventListener('seeking', () => { if (attempt) attempt.anchor = null; });
  video.addEventListener('seeked', () => {
    if (attempt?.counted && video.currentTime === 0) {
      replay = true;
      startAttempt();
    }
    if (attempt) attempt.anchor = video.currentTime;
  });
  video.addEventListener('timeupdate', sample);
  video.addEventListener('pause', sample);
  video.addEventListener('ended', () => { sample(); attempt = null; replay = true; });

  // Close each connection after commit. Safari may discard idle connections.
  function store(id, operation, value) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('magicpaw-exercise', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('videos');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        try {
          const tx = db.transaction('videos', operation === 'get' ? 'readonly' : 'readwrite');
          const files = tx.objectStore('videos');
          const result = operation === 'put' ? files.put(value, id) : files[operation](id);
          tx.oncomplete = () => resolve(result.result);
          tx.onabort = () => reject(tx.error);
        } catch (error) { reject(error); }
        finally { db.close(); }
      };
    });
  }

  // Keep just the default Blob handle ready for a synchronous play() on iOS.
  // Do not decode media or allocate a full-file ArrayBuffer on home.
  let defaultFile, reading;
  function warm() {
    if (!reading) {
      reading = store(main.id, 'get').then(file => { defaultFile = file || null; })
        .catch(() => { defaultFile = undefined; })
        .finally(() => { reading = null; });
    }
    return reading;
  }
  warm();

  function release() {
    if (wake) wake.release().catch(() => {});
    wake = null;
  }
  async function keepAwake() {
    if (wake || requesting || !navigator.wakeLock || video.paused || document.hidden) return;
    requesting = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      wake = lock;
      lock.addEventListener('release', () => { if (wake === lock) wake = null; });
      if (video.paused || document.hidden || !active) release();
    } catch (_) { /* Screen wake lock is optional. */ }
    finally { requesting = false; }
  }
  video.onplaying = () => { el('play').textContent = '暂停'; keepAwake(); };
  video.onpause = () => { el('play').textContent = '继续跟练'; release(); };
  video.onended = () => { el('play').textContent = '重新跟练'; release(); };
  document.addEventListener('visibilitychange', () => document.hidden ? release() : keepAwake());
  window.addEventListener('pagehide', () => { video.pause(); release(); });
  function play() {
    const current = active;
    video.play().catch(error => {
      if (current === active && error.name === 'NotAllowedError') el('play').textContent = '点击播放';
    });
  }
  el('play').onclick = () => video.paused ? play() : video.pause();
  el('fullscreen').hidden = !(video.requestFullscreen || video.webkitEnterFullscreen || video.webkitRequestFullscreen);
  el('fullscreen').onclick = async () => {
    try {
      if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
      else if (video.requestFullscreen) await video.requestFullscreen();
      else video.webkitRequestFullscreen();
    } catch (_) { status.textContent = '请使用视频控制栏中的全屏按钮。'; }
  };

  function clearPlayer() {
    attempt = null;
    replay = false;
    release();
    video.onloadedmetadata = video.onerror = null;
    if (url) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      url = null;
    }
    video.hidden = el('controls').hidden = el('remove').hidden = true;
    el('import').classList.add('exercise-primary');
    el('import').textContent = '导入本地视频';
    el('import').disabled = false;
  }
  function empty() {
    status.textContent = '首次选择「' + active.course.name + '」视频，之后可在本机离线跟练。视频不会上传。';
  }
  function attach(file, importing) {
    const session = active;
    const course = session.course;
    clearPlayer();
    video.hidden = el('controls').hidden = false;
    el('import').classList.remove('exercise-primary');
    el('import').textContent = '更换视频';
    el('play').textContent = '开始跟练';
    status.textContent = importing ? '正在读取视频…' : '已存本机 · 可离线播放';
    el('remove').hidden = importing;
    video.onerror = () => {
      release();
      status.textContent = '无法播放，请重新导入 H.264 / AAC 格式的 MP4。';
    };
    video.onloadedmetadata = async () => {
      if (!video.videoWidth || !Number.isFinite(video.duration)) {
        clearPlayer();
        status.textContent = '请选择可播放的视频文件。';
        return;
      }
      const other = courses.find(c => c !== course && Math.abs(c.seconds - video.duration) < 2);
      if (importing && other) {
        clearPlayer();
        status.textContent = '时长与「' + other.name + '」相符，请为「' + course.name + '」选择对应文件。';
        return;
      }
      el('time').textContent = clock(Math.round(video.duration));
      if (!importing) return;
      el('import').disabled = true;
      status.textContent = '正在保存到本机…';
      try {
        await store(course.id, 'put', file);
        if (course === main) defaultFile = file;
        if (active !== session) return;
        status.textContent = '已存本机 · 可离线播放';
        el('remove').hidden = false;
      } catch (_) {
        if (active === session) status.textContent = '仅本次可播放。请检查可用空间和浏览器存储权限后重新导入。';
      } finally {
        if (active === session) el('import').disabled = false;
      }
    };
    url = URL.createObjectURL(file);
    video.src = url;
    if (session.autoplay || importing) play();
  }
  let project;
  function renderDirectory(openProject) {
    const groups = el('directory-list');
    groups.textContent = '';
    for (const scene of sceneOrder) {
      const entries = projects.filter(item => item.scene === scene);
      if (!entries.length) continue;
      const group = document.createElement('section');
      group.className = 'card exercise-directory-group';
      const title = document.createElement('h3');
      title.textContent = scene;
      group.appendChild(title);
      for (const item of entries) {
        const button = document.createElement('button');
        button.textContent = item.name;
        button.onclick = () => openProject(item,button);
        group.appendChild(button);
      }
      groups.appendChild(group);
    }
  }
  function show(course, autoplay, chooseFile = false) {
    clearPlayer();
    const session = active = {course, autoplay};
    el('scene').textContent = course.scene + ' · ' + course.detail;
    el('title').textContent = course.name;
    el('time').textContent = clock(course.seconds);
    const versions = project?.videos || [];
    const more = el('more');
    more.open = false;
    more.hidden = versions.length <= 1;
    const options = el('options');
    options.textContent = '';
    for (const item of versions) {
      const button = document.createElement('button');
      button.textContent = item.name;
      button.setAttribute('aria-current',item === course ? 'true' : 'false');
      const length = document.createElement('span');
      length.textContent = clock(item.seconds);
      button.appendChild(length);
      button.onclick = () => { if (item !== course) show(item, true); };
      options.appendChild(button);
    }
    const ready = file => {
      if (active !== session) return;
      if (file) attach(file, false);
      else empty();
    };
    if (course === main && defaultFile !== undefined) {
      ready(defaultFile);
      if (chooseFile && !defaultFile) picker.click();
      return;
    }
    status.textContent = '正在读取本机视频…';
    const pending = course === main ? warm().then(() => defaultFile) : store(course.id, 'get');
    pending.then(ready, () => ready(null));
  }
  el('import').onclick = () => picker.click();
  picker.onchange = () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file || !active) return;
    const course = active.course;
    active = {course};
    attach(file.slice(0, file.size, file.type || 'video/mp4'), true);
  };
  el('remove').onclick = async () => {
    const session = active;
    const course = session.course;
    if (!confirm('移除本机保存的「' + course.name + '」？原文件会保留。')) return;
    try {
      await store(course.id, 'delete');
      if (course === main) defaultFile = null;
      if (active === session) show(course, false);
    } catch (_) {
      if (active === session) status.textContent = '移除失败，请稍后重试。';
    }
  };
  window.PawExercise = {
    renderHistory() { calendarMonth = selectedDate = null; renderHistory(); },
    renderDirectory,
    openQuick(back) {
      project = null;
      el('back').textContent = '← 首页';
      el('back').onclick = back;
      el('player-title').textContent = '自在运动';
      show(main, true, true);
    },
    openProject(item, back) {
      project = item;
      el('back').textContent = '← 全部运动';
      el('back').onclick = back;
      el('player-title').textContent = item.name;
      show(item.primary, false);
    },
    close() { active = null; clearPlayer(); }
  };
})();
