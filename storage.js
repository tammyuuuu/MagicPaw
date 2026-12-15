/* User data is independent of every PWA cache and release number. Never rename KEY. */
(() => {
  'use strict';
  const KEY = 'daily-tarot-journal-v1';
  const PREVIOUS = KEY + ':previous';
  const ORIGINAL = KEY + ':before-pwa';
  const cycle = window.PawCycleData;
  const mood = window.PawMoodData;
  let baseline, blocked = false;
  const status = message => {
    const node = document.getElementById('save-status');
    node.textContent = message; node.hidden = !message;
  };
  function validate(value) {
    const object = v => v && typeof v === 'object' && !Array.isArray(v);
    if (!object(value)) throw Error('备份格式无效');
    if ('exercisePractice' in value) {
      const practice = value.exercisePractice;
      const dayKey = /^\d{4}-\d{2}-\d{2}$/;
      if (!object(practice) || !object(practice.days) || !object(practice.awards) ||
          Object.entries(practice.days).some(([day,counts]) => !dayKey.test(day) || !object(counts) ||
            Object.values(counts).some(count => !Number.isSafeInteger(count) || count < 1)) ||
          Object.values(practice.awards).some(day => typeof day !== 'string' || !dayKey.test(day))) {
        throw Error('练习记录格式异常');
      }
      if ('times' in practice && (!object(practice.times) ||
          Object.entries(practice.times).some(([day,groups]) => !practice.days[day] || !object(groups) ||
            Object.entries(groups).some(([id,times]) => !Array.isArray(times) ||
              !Object.prototype.hasOwnProperty.call(practice.days[day],id) || times.length > practice.days[day][id] ||
              times.some(stamp => typeof stamp !== 'string' || stamp.slice(0,10)!==day ||
                !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{2}:\d{2}$/.test(stamp) ||
                !Number.isFinite(Date.parse(stamp))))))) {
        throw Error('练习时间格式异常');
      }
    }
    for (const key of ['days', 'checklog', 'checkSnapshots']) {
      if (key in value && !object(value[key])) throw Error(key + ' 数据格式异常');
    }
    for (const key of ['tasks', 'plans', 'reminders', 'importantDates']) {
      if (key in value && (!Array.isArray(value[key]) || value[key].some(v => !object(v) || typeof v.name !== 'string' || !v.name.trim()))) throw Error(key + ' 数据格式异常');
    }
    if (Object.values(value.days || {}).some(v => !object(v) || ('notes' in v && !Array.isArray(v.notes)))) throw Error('日运数据格式异常');
    if (Object.values(value.checklog || {}).some(v => !Array.isArray(v))) throw Error('打卡数据格式异常');
    if (Object.values(value.checkSnapshots || {}).some(day => !Array.isArray(day) ||
      day.some(item => !object(item) || typeof item.id !== 'string' || typeof item.done !== 'boolean' ||
        ('name' in item && typeof item.name !== 'string')))) throw Error('打卡快照格式异常');
    return value;
  }
  // Only use saved associations. Default plans created during startup are not historical evidence.
  function savedName(data, day, id) {
    const snapshot = data.checkSnapshots?.[day]?.find(item => item.id === id);
    if (snapshot?.name) return snapshot.name;
    const plan = data.plans?.find(p => p.id != null && String(p.id) === id);
    if (plan) return plan.name;
    const tasks = data.tasks?.filter(t => Array.isArray(t.planIds) && t.planIds.some(p => String(p) === id));
    if (tasks?.length === 1) return tasks[0].name;
  }
  function prepareChecks(data) {
    const snapshots = data.checkSnapshots ??= {};
    const log = data.checklog ??= {};
    let backups;
    for (const [day, ids] of Object.entries(log)) {
      if (!ids.length) continue;
      const items = snapshots[day] ??= [];
      for (const id of new Set(ids.map(String))) {
        if (items.some(item => item.id === id)) continue;
        // A backup can supply a label for an existing check, never a new check.
        backups ??= [ORIGINAL, PREVIOUS].flatMap(key => {
          try {
            const raw = localStorage.getItem(key);
            return raw && raw !== baseline ? [validate(JSON.parse(raw))] : [];
          }
          catch (_) { return []; }
        });
        let name;
        for (const backup of backups) {
          if (!backup.checklog?.[day]?.some(p => String(p) === id)) continue;
          name = savedName(backup, day, id);
          if (name) break;
        }
        name ||= savedName(data, day, id);
        items.push(name ? {id, name, done:true} : {id, done:true});
      }
    }
    return data;
  }
  const api = window.PawStorage = {
    prepareChecks,
    load() {
      try {
        baseline = localStorage.getItem(KEY);
        if (baseline === null) return null;
        const value = validate(JSON.parse(baseline));
        // Preserve the exact legacy bytes before any in-memory normalization.
        if (localStorage.getItem(ORIGINAL) === null) localStorage.setItem(ORIGINAL, baseline);
        return value;
      } catch (error) {
        blocked = true;
        status('原数据读取失败，已停止写入以保护记录。请导出备份，或恢复上次保存。');
        document.getElementById('paw-tools').open = true;
        document.getElementById('paw-tools').classList.add('storage-recovery');
        document.getElementById('home').hidden = true;
        document.getElementById('account').hidden = false;
        throw error;
      }
    },
    save(value) {
      try {
        if (blocked) throw Error('写入已暂停，请先导出备份并重新打开');
        const current = localStorage.getItem(KEY);
        if (current !== baseline) throw Error('另一窗口已修改记录，请导出当前备份并重新打开，避免覆盖');
        const next = JSON.stringify(validate(value));
        if (next !== current) {
          // If a backup or primary write fails, leave the original primary untouched.
          if (current !== null) localStorage.setItem(PREVIOUS, current);
          localStorage.setItem(KEY, next);
          baseline = next;
        }
        status(''); return true;
      } catch (error) {
        blocked = true;
        status('未保存：' + error.message + '。请保持页面打开并导出完整备份。');
        return false;
      }
    },
    acceptExternal(event) {
      if (blocked || event.oldValue !== baseline) return false;
      try { validate(JSON.parse(event.newValue)); baseline = event.newValue; return true; }
      catch (_) { blocked = true; status('另一窗口的数据异常，已停止写入。请导出备份。'); return false; }
    },
    canReload: () => !blocked,
    current: null
  };
  function download(text, name) {
    const url = URL.createObjectURL(new Blob([text], {type:'application/json'}));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  document.getElementById('backup-all').onclick = () => {
    try {
      const raw = localStorage.getItem(KEY);
      let cycleData, cycleRaw, moodData, moodRaw;
      const warnings = [];
      try { cycleData = cycle.read().data; }
      catch (_) {
        cycleRaw = localStorage.getItem(cycle.KEY);
        warnings.push('经期');
      }
      try { moodData = mood.read().data; }
      catch (_) {
        moodRaw = localStorage.getItem(mood.KEY);
        warnings.push('心情');
      }
      document.getElementById('backup-status').textContent = warnings.length
        ? warnings.join('、') + '数据异常，已将原始内容保留在备份中。' : '';
      download(JSON.stringify({format:'paw-full-backup', version:2, exportedAt:new Date().toISOString(),
        data:api.current ? api.current() : (raw ? JSON.parse(raw) : {}),
        cycle:cycleData, cycleRaw, mood:moodData, moodRaw, savedRaw:raw}, null, 2), 'Paw-完整备份.json');
    } catch (_) {
      // Even malformed JSON must remain recoverable without replacing it.
      try {
        download(JSON.stringify({savedRaw:localStorage.getItem(KEY), cycleRaw:localStorage.getItem(cycle.KEY),
          moodRaw:localStorage.getItem(mood.KEY)}, null, 2), 'Paw-原始数据.json');
      }
      catch (_) { status('浏览器禁止读取存储，请恢复存储权限后再试。'); }
    }
  };
  function restore(data, cycleData, moodData) {
    validate(data);
    const scope = ['日运', '日程', '打卡', '练习'];
    if (cycleData !== undefined) scope.push('经期');
    if (moodData !== undefined) scope.push('心情');
    if (!confirm('恢复将替换当前设备的' + scope.join('、') + '记录。请先导出完整备份。确定恢复？')) return;
    const previous = localStorage.getItem(KEY);
    const changes = [];
    if (previous !== null) localStorage.setItem(PREVIOUS, previous);
    try {
      for (const [key, value] of [[cycle.KEY, cycleData], [mood.KEY, moodData]]) {
        if (value === undefined) continue;
        const before = localStorage.getItem(key);
        const after = JSON.stringify(value);
        if (before === after) continue;
        localStorage.setItem(key, after);
        changes.push({key, before, after});
      }
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (error) {
      // Free up the space used by new data first if a later write hit the quota.
      const rollback = changes.reverse().filter(({key, after}) => localStorage.getItem(key) === after);
      for (const {key} of rollback) localStorage.removeItem(key);
      for (const {key, before} of rollback) {
        if (before !== null) localStorage.setItem(key, before);
      }
      throw error;
    }
    location.reload();
  }
  document.getElementById('restore-all').onchange = async event => {
    try {
      const file = event.target.files[0]; if (!file) return;
      const backup = JSON.parse(await file.text());
      if (backup.format !== 'paw-full-backup' || ![1, 2].includes(backup.version) || !backup.data?.days) throw Error('请选择 Paw 完整备份，日期范围导出不能恢复全部数据');
      const cycleData = backup.version === 2 && backup.cycle !== undefined ? cycle.validate(backup.cycle) : undefined;
      const moodData = backup.mood === undefined ? undefined : mood.validate(backup.mood);
      restore(backup.data, cycleData, moodData);
    } catch (error) { document.getElementById('backup-status').textContent = '未恢复：' + error.message; }
    event.target.value = '';
  };
  document.getElementById('restore-previous').onclick = () => {
    try {
      const raw = localStorage.getItem(PREVIOUS) || localStorage.getItem(ORIGINAL);
      if (!raw) throw Error('尚无可恢复的历史备份');
      restore(JSON.parse(raw));
    } catch (error) { document.getElementById('backup-status').textContent = '未恢复：' + error.message; }
  };
  // Best effort; denial never prevents normal use. No data is sent to a server.
  document.addEventListener('click', () => {
    if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  }, {once:true});
})();
