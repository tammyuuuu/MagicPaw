(() => {
  'use strict';

  const KEY = 'paw-menstrual-cycle-v1';
  const DAY = 86400000;
  const choices = {
    flow: ['少量', '中量', '大量'],
    sex: ['有保护措施', '无保护措施'],
    symptoms: ['腹痛', '腰痛', '头痛', '乳房胀痛', '腹胀', '疲劳', '痘痘', '分泌物变化'],
    moods: ['兴奋', '开心', '放松', '敏感', '焦虑', '生气', '低落', '悲伤'],
    bedtime: ['亥时', '子时', '丑时']
  };
  const aliases = {
    flow: new Map([['中等', '中量'], ['较多', '大量']]),
    sex: new Map([['有（有保护）', '有保护措施'], ['有（无保护）', '无保护措施']]),
    symptoms: new Map([['疲倦', '疲劳']])
  };
  const legacyChoices = {
    sex: ['无', '有（未注明保护情况）'],
    symptoms: ['腰酸', '恶心', '便秘', '腹泻', '食欲变化'],
    moods: ['平静', '烦躁', '情绪波动']
  };
  const signalChoices = {
    lh: ['阴性', '阳性', '不确定'],
    mucus: ['干燥', '黏稠', '乳霜状', '水样', '蛋清样']
  };
  const stateChoices = {
    bodyFeeling: ['舒适', '一般', '不适'],
    energy: ['偏低', '平稳', '充沛']
  };
  const temperatureLimits = {min: 34, max: 43};
  const accepts = (key, value) =>
    choices[key].includes(value) || aliases[key]?.has(value) || legacyChoices[key]?.includes(value);
  const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
  const shift = (date, days) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
  const today = () => {
    const date = new Date();
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((part, i) => String(part).padStart(i ? 2 : 4, '0')).join('-');
  };
  const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    date >= '0001-01-01' && Number.isFinite(Date.parse(date)) && shift(date, 0) === date;
  const empty = () => ({periods: [], entries: {}});
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const inRange = (date, range) => !!range && range.start <= date && date <= range.end;

  function validate(data) {
    if (!object(data) || !Array.isArray(data.periods) || !object(data.entries)) throw Error('经期数据格式异常');
    let previous;
    for (const period of data.periods) {
      if (!object(period) || !validDate(period.start) ||
        (period.end !== null && (!validDate(period.end) || period.end < period.start))) {
        throw Error('请填写有效的经期起止日期');
      }
      if (previous && (previous.start >= period.start || previous.end >= period.start)) {
        throw Error('经期日期重复或重叠');
      }
      previous = period;
    }
    for (const [date, entry] of Object.entries(data.entries)) {
      if (!validDate(date) || !object(entry) ||
        (entry.flow !== undefined && entry.flow !== '点滴' && !accepts('flow', entry.flow)) ||
        (entry.spotting !== undefined && typeof entry.spotting !== 'boolean') ||
        (entry.sex !== undefined && !accepts('sex', entry.sex)) ||
        (entry.symptoms !== undefined && (!Array.isArray(entry.symptoms) || entry.symptoms.some(value => !accepts('symptoms', value)))) ||
        (entry.moods !== undefined && (!Array.isArray(entry.moods) || entry.moods.some(value => !accepts('moods', value)))) ||
        (entry.bedtime !== undefined && !choices.bedtime.includes(entry.bedtime)) ||
        Object.entries(stateChoices).some(([key, options]) => entry[key] !== undefined && !options.includes(entry[key])) ||
        (entry.lh !== undefined && !signalChoices.lh.includes(entry.lh)) ||
        (entry.mucus !== undefined && !signalChoices.mucus.includes(entry.mucus)) ||
        (entry.temperature !== undefined && (!Number.isFinite(entry.temperature) ||
          entry.temperature < temperatureLimits.min || entry.temperature > temperatureLimits.max)) ||
        (entry.note !== undefined && (typeof entry.note !== 'string' || entry.note.length > 2000))) {
        throw Error('每日经期记录格式异常');
      }
    }
    if (data.predictions !== undefined) {
      if (!object(data.predictions)) throw Error('预测历史格式异常');
      for (const [start, record] of Object.entries(data.predictions)) {
        if (!validDate(start) || !object(record) || !validDate(record.createdOn) || record.createdOn < start ||
          !validDate(record.nextStart) || record.nextStart <= record.createdOn ||
          (record.nextEnd !== undefined && (!validDate(record.nextEnd) || record.nextEnd < record.nextStart)) ||
          (record.ovulationDay !== undefined && (!validDate(record.ovulationDay) ||
            record.ovulationDay <= record.createdOn || record.ovulationDay >= record.nextStart)) ||
          (record.fertile !== undefined && (!object(record.fertile) || !record.ovulationDay ||
            !validDate(record.fertile.start) || !validDate(record.fertile.end) || record.fertile.start <= start ||
            record.fertile.start > record.ovulationDay || record.fertile.end < record.ovulationDay ||
            record.fertile.end >= record.nextStart)) ||
          (record.actualNextStart !== undefined && (!validDate(record.actualNextStart) || record.actualNextStart <= start)) ||
          (record.actualNextEnd !== undefined && (!validDate(record.actualNextEnd) ||
            !record.actualNextStart || record.actualNextEnd < record.actualNextStart)) ||
          (record.referenceOvulation !== undefined && (!validDate(record.referenceOvulation) ||
            record.referenceOvulation <= start ||
            (record.actualNextStart && record.referenceOvulation >= record.actualNextStart)))) {
          throw Error('预测历史格式异常');
        }
      }
    }
    return data;
  }

  function read() {
    const raw = localStorage.getItem(KEY);
    const data = raw === null ? empty() : validate(JSON.parse(raw));
    for (const entry of Object.values(data.entries)) {
      if (entry.flow === '点滴') {
        entry.spotting = true;
        delete entry.flow;
      }
      for (const key of ['flow', 'sex']) {
        if (aliases[key].has(entry[key])) entry[key] = aliases[key].get(entry[key]);
      }
      if (entry.symptoms) {
        entry.symptoms = [...new Set(entry.symptoms.map(value => aliases.symptoms.get(value) || value))];
      }
    }
    return {raw, data};
  }

  function save(data, expectedRaw) {
    validate(data);
    if (localStorage.getItem(KEY) !== expectedRaw) throw Error('经期数据已在另一窗口更新，请重试。');
    const raw = JSON.stringify(data);
    if (raw !== expectedRaw) localStorage.setItem(KEY, raw);
    return raw;
  }

  const duration = (start, end) => daysBetween(start, end) + 1;
  const mean = values => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
  const recentCycles = 6;
  function median(values) {
    const sorted = values.slice(-recentCycles).sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return Math.round((sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2);
  }

  function ovulation(period, nextStart, offset, reference) {
    const day = reference || shift(nextStart, -offset);
    if (!period.end || !validDate(day) || day <= period.end || day >= nextStart) return null;
    const start = shift(day, -5);
    const end = shift(day, 1);
    return {start: start > period.end ? start : shift(period.end, 1), end: end < nextStart ? end : shift(nextStart, -1), day};
  }

  function observeSignals(rows, period) {
    const temperatures = rows.filter(([, entry]) => entry.temperature !== undefined);
    const positives = rows.filter(([, entry]) => entry.lh === '阳性').map(([date]) => date);
    const rises = [];
    for (let index = 6; index + 2 < temperatures.length; index++) {
      const firstHigh = temperatures[index][0];
      const prior = temperatures.slice(index - 6, index);
      const high = temperatures.slice(index, index + 3);
      if (!period.end || shift(firstHigh, -1) <= period.end ||
        daysBetween(prior[0][0], high[2][0]) !== 8) continue;
      const lowMax = Math.max(...prior.map(([, entry]) => Math.round(entry.temperature * 100)));
      const highMin = Math.min(...high.map(([, entry]) => Math.round(entry.temperature * 100)));
      if (highMin - lowMax >= 20) rises.push(firstHigh);
    }
    const [rise] = rises.length === 1 ? rises : [];
    const precedingDay = rise && shift(rise, -1);
    const reference = precedingDay && positives.some(date => {
      const gap = daysBetween(date, precedingDay);
      return gap === 1 || gap === 2;
    }) ? precedingDay : null;
    return {rise, multipleRises: rises.length > 1, latestLH: rows.findLast(([, entry]) => entry.lh),
      lastPositive: positives.at(-1), reference};
  }

  function estimate(period, length, bleedingDays) {
    if (!period.end || !length) return null;
    const start = shift(period.start, length);
    if (!validDate(start) || start <= period.end) return null;
    const end = shift(start, bleedingDays - 1);
    return {start, end: validDate(end) ? end : '9999-12-31'};
  }

  function recordedPatterns(cycles) {
    const groups = {period: [], before: []};
    for (const cycle of cycles.filter(cycle => cycle.nextStart).slice(-recentCycles)) {
      const periodEnd = cycle.period.end;
      groups.period.push(cycle.rows.filter(([date]) => periodEnd && date <= periodEnd));
      groups.before.push(cycle.rows.filter(([date]) => periodEnd && date > periodEnd &&
        daysBetween(date, cycle.nextStart) <= 5));
    }
    const patterns = [];
    for (const [window, windows] of Object.entries(groups)) {
      for (const key of ['symptoms', 'moods', 'mucus', ...Object.keys(stateChoices), 'sharedMood']) {
        const counts = new Map();
        let recorded = 0;
        for (const rows of windows) {
          const observed = new Set(rows.flatMap(([, entry]) => entry[key] || []));
          if (observed.size) recorded++;
          for (const item of observed) counts.set(item, (counts.get(item) || 0) + 1);
        }
        const top = [...counts].sort((a, b) => b[1] - a[1])[0];
        if (top?.[1] >= 2) patterns.push({window, key, item: top[0], count: top[1], recorded});
      }
    }
    return patterns;
  }

  function summarize(data, now, dailyMoods = new Map()) {
    const periods = data.periods.filter(period => period.start <= now)
      .map(period => period.end > now ? {...period, end: null} : period);
    const entries = new Map(Object.entries(data.entries));
    for (const [date, label] of dailyMoods) entries.set(date, {...entries.get(date), sharedMood: label});
    const days = [...entries].filter(([date]) => date <= now).sort(([a], [b]) => a.localeCompare(b));
    const durations = [];
    const intervals = [];
    const lutealSamples = [];
    let cursor = 0;
    let forecast = null;
    const cycles = periods.map((period, i) => {
      const nextStart = periods[i + 1]?.start;
      const end = nextStart ? shift(nextStart, -1) : now;
      const rows = [];
      while (cursor < days.length && days[cursor][0] <= end) {
        if (days[cursor][0] >= period.start) rows.push(days[cursor]);
        cursor++;
      }
      const signals = observeSignals(rows, period);
      if (i > 0) intervals.push(daysBetween(periods[i - 1].start, period.start));
      if (period.end) durations.push(duration(period.start, period.end));
      const lutealOffset = lutealSamples.length >= 3 ? median(lutealSamples) : null;
      const offset = lutealOffset || 14;
      const bleedingDays = durations.length ? median(durations) : null;
      const baseline = intervals.length >= 2 && durations.length >= 2
        ? estimate(period, median(intervals), bleedingDays) : null;
      const baselineOvulation = baseline && ovulation(period, baseline.start, offset);
      let projected = baseline;
      if (!nextStart && baseline && signals.reference && lutealOffset) {
        projected = estimate(period, daysBetween(period.start, signals.reference) + lutealOffset, bleedingDays) || baseline;
      }
      const projectedStart = nextStart || projected?.start;
      const ovulationRange = projectedStart ? ovulation(period, projectedStart, offset, signals.reference) : null;
      if (!nextStart) forecast = projected;
      if (nextStart && signals.reference) {
        const sample = daysBetween(signals.reference, nextStart);
        // An isolated or unusually distant signal pair is unsuitable for calibrating this interval.
        if (sample >= 10 && sample <= 16) lutealSamples.push(sample);
      }
      return {period, start: period.start, end, nextStart, nextEnd: periods[i + 1]?.end, current: !nextStart, rows, signals, baseline,
        baselineOvulation, lutealOffset, ovulation: ovulationRange};
    });
    const current = cycles.at(-1);
    const enoughHistory = durations.length >= 2 && intervals.length >= 2;
    if (!enoughHistory) {
      for (const cycle of cycles) cycle.ovulation = null;
    }
    return {cycles, current, averagePeriod: mean(durations), averageCycle: mean(intervals), forecast, enoughHistory,
      patterns: recordedPatterns(cycles)};
  }

  function predictionHistory(records, summary, now) {
    const predictions = {...records};
    const {current, forecast, cycles} = summary;
    if (forecast?.start > now && !predictions[current.start]) {
      const record = {createdOn: now, nextStart: forecast.start, nextEnd: forecast.end};
      if (current.ovulation?.day > now) {
        const {day, start, end} = current.ovulation;
        record.ovulationDay = day;
        record.fertile = {start, end};
      }
      predictions[current.start] = record;
    }
    const byStart = new Map(cycles.map(cycle => [cycle.start, cycle]));
    for (const [start, record] of Object.entries(predictions)) {
      const cycle = byStart.get(start);
      const next = {...record};
      const outcomes = {actualNextStart: cycle?.nextStart, actualNextEnd: cycle?.nextEnd,
        referenceOvulation: cycle?.signals.reference};
      for (const [key, value] of Object.entries(outcomes)) {
        if (value) next[key] = value;
        else delete next[key];
      }
      predictions[start] = next;
    }
    if (JSON.stringify(predictions) === JSON.stringify(records || {})) return records;
    return predictions;
  }

  function cycleFor(summary, date) {
    return summary.cycles.findLast(cycle => cycle.start <= date);
  }

  function phase(summary, date) {
    const cycle = cycleFor(summary, date);
    if (cycle && inRange(date, {start: cycle.start, end: cycle.period.end || cycle.start})) return 'period';
    if (inRange(date, summary.forecast)) return 'forecast';
    if (inRange(date, cycle?.ovulation)) return date === cycle.ovulation.day ? 'ovulation-day' : 'ovulation';
    return '';
  }

  function stageFor(summary, date) {
    const cycle = cycleFor(summary, date);
    if (cycle && phase(summary, date) === 'period') return {kind: 'period', estimated: false};
    return ringFor(summary, cycle, date)?.phases.find(stage => inRange(date, stage));
  }

  function ringFor(summary, cycle, now) {
    if (!cycle?.ovulation) return null;
    const {start, period, ovulation} = cycle;
    const nextStart = cycle.current ? summary.forecast.start : shift(cycle.end, 1);
    const end = shift(nextStart, -1);
    const phases = [
      {kind: 'period', start, end: period.end},
      {kind: 'follicular', start: shift(period.end, 1), end: shift(ovulation.day, -1), estimated: true},
      {kind: 'ovulation', start: ovulation.day, end: ovulation.day, estimated: true},
      {kind: 'luteal', start: shift(ovulation.day, 1), end, estimated: true}
    ];
    // If the forecast has passed, keep counting days in this cycle without assigning them a phase.
    const lastDay = cycle.current && now > end ? now : end;
    return {start, end: lastDay, length: duration(start, lastDay), phases};
  }

  window.PawCycleData = {KEY, choices, legacyChoices, signalChoices, stateChoices, temperatureLimits, daysBetween, shift, today,
    validDate, empty, validate, read, save, duration, summarize, cycleFor, phase, ringFor, stageFor, predictionHistory};
})();
