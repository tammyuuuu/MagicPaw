// Exercise files never enter the journal, exported JSON or the PWA shell.
(() => {
  'use strict';
  const courses = [
    {id:'hip-bed', scene:'睡前项目', name:'床上开胯', detail:'前三个动作', seconds:536},
    {id:'hip-floor', scene:'睡前项目', name:'地面开胯', detail:'横叉一字马', seconds:197},
    {id:'hip-full', scene:'睡前项目', name:'开胯完整跟练', detail:'全部四个动作', seconds:733}
  ];
  const main = courses[0];
  const el = name => document.getElementById('exercise-' + name);
  const video = el('video'), picker = el('file'), status = el('status');
  const clock = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  let active, url, wake, requesting = false;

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
  function show(course, autoplay) {
    clearPlayer();
    const session = active = {course, autoplay};
    el('scene').textContent = course.scene + ' · ' + course.detail;
    el('title').textContent = course.name;
    el('time').textContent = clock(course.seconds);
    el('more').open = false;
    const options = el('options');
    options.textContent = '';
    for (const item of courses) {
      if (item === course) continue;
      const button = document.createElement('button');
      button.textContent = item.name;
      const length = document.createElement('span');
      length.textContent = clock(item.seconds);
      button.appendChild(length);
      button.onclick = () => show(item, true);
      options.appendChild(button);
    }
    const ready = file => {
      if (active !== session) return;
      if (file) attach(file, false);
      else empty();
    };
    if (course === main && defaultFile !== undefined) {
      ready(defaultFile);
      if (autoplay && !defaultFile) picker.click();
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
    open(autoplay) { show(main, autoplay); },
    close() { active = null; clearPlayer(); }
  };
})();
