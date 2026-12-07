(() => {
  'use strict';

  const model = window.PawCycleData;
  const mood = window.PawMoodData;
  const {choices, legacyChoices, signalChoices, stateChoices, temperatureLimits, daysBetween, shift, today, duration, cycleFor, phase} = model;
  const panel = window.PawCyclePanel;
  const ringPhases = panel.phases;
  const $ = name => document.getElementById('cycle-' + name);
  const make = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const format = (date, full = false) => {
    const [year, month, day] = date.split('-').map(Number);
    return (full ? year + '年' : '') + month + '月' + day + '日';
  };
  const rangeText = ({start, end}) => start === end ? format(start) : format(start) + ' – ' + format(end, start.slice(0, 4) !== end.slice(0, 4));
  const phaseLabels = {
    period: '实际经期', forecast: '预测经期', ovulation: '预计易孕窗口', 'ovulation-day': '预计排卵日'
  };
  const ringCenter = 130;
  const ringRadius = 96;
  const fullCircle = 2 * Math.PI;
  const within = (date, range) => range && range.start <= date && date <= range.end;

  let selected = today();
  let screen = 'main';
  let view = 'calendar';
  let ring, openPhase;
  let now, storage, summary, spottingDates;
  let dailyMoods;
  const spottingLabel = '淋漓 / 点滴出血';
  const eventLabels = {flow: '经量', sex: '性行为'};
  const eventFields = Object.keys(eventLabels);
  const editorChoices = {...stateChoices, symptoms: [...choices.symptoms, ...legacyChoices.symptoms], bedtime: choices.bedtime};
  const expanded = new Set();
  const recordIcons = {
    flow: 'M8 2C6 5 3.5 7.5 3.5 10a4.5 4.5 0 0 0 9 0C12.5 7.5 10 5 8 2Z',
    sex: 'M8 13.5 3 8.5C-1 4.5 4.5.5 8 5c3.5-4.5 9-.5 5 3.5Z'
  };
  const bedtimeRanges = ['21:00—23:00', '23:00—01:00', '01:00—03:00'];
  const sexLabels = ['保护性行为', '无保护性行为'];

  function sexArt(index, legacy) {
    const face = '<ellipse fill="url(#paint)" cx="16" cy="16" rx="12" ry="11.5"/><ellipse fill="#fff" opacity=".48" cx="11" cy="9" rx="4" ry="1.8"/>';
    const heart = '<path fill="url(#paint)" d="M16 28C12 25 3 20 3 12a7 7 0 0 1 13-4 7 7 0 0 1 13 4c0 8-9 13-13 16Z"/><ellipse fill="#fff" opacity=".48" cx="9" cy="11" rx="2.8" ry="1.6" transform="rotate(-36 9 11)"/>';
    const id = 'cycle-art-sex-' + index;
    const shield = '<path fill="#fff3f8" d="M20 12q3 0 6-2l4 2v5q0 5-5 7-5-2-5-7Z"/><path d="m22 16 2 2 3-4" fill="none" stroke="#ac547d" stroke-width="1.6" stroke-linecap="round"/>';
    const art = legacy ? face : heart + (index === 0 ? shield :
      '<circle cx="22" cy="19" r="5" fill="#fff1f7"/><circle cx="22" cy="19" r="2" fill="#d482a4"/>');
    return '<svg class="cycle-choice-art" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="' + id +
      '" x2=".8" y2="1"><stop stop-color="#ffe3ee"/><stop offset="1" stop-color="#dc86aa"/></linearGradient></defs>' +
      art.replaceAll('#paint', '#' + id) + '</svg>';
  }

  function dayIcons(fields) {
    const row = make('span', '', 'cycle-day-icons');
    row.setAttribute('aria-hidden', 'true');
    const ns = 'http://www.w3.org/2000/svg';
    for (const key of fields) {
      const icon = document.createElementNS(ns, 'svg');
      icon.setAttribute('viewBox', '0 0 16 16');
      icon.dataset.kind = key;
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', recordIcons[key]);
      icon.append(path);
      row.append(icon);
    }
    return row;
  }

  function notify(id, message = '') {
    $(id).textContent = message;
    $(id).hidden = !message;
  }

  function changeDate(date, focusDay) {
    if (!model.validDate(date)) return;
    if (date !== selected) expanded.clear();
    selected = date;
    notify('save-status');
    render();
    if (focusDay) {
      const target = view === 'calendar' ? $('grid').querySelector('[aria-pressed=true]') : $('state-heading');
      target?.focus({preventScroll:true});
    }
  }

  function dayButton(date) {
    const state = phase(summary, date);
    const entry = date <= now ? storage?.data.entries[date] : null;
    const fields = eventFields.filter(key => entry?.[key]?.length);
    const isToday = date === now;
    const button = make('button', '', 'cycle-day');
    button.type = 'button';
    button.dataset.date = date;
    button.dataset.phase = state;
    if (entry?.spotting) button.dataset.spotting = 'true';
    button.setAttribute('aria-label', [format(date, true), isToday && '今天', phaseLabels[state],
      entry?.spotting && spottingLabel, ...fields.map(key => eventLabels[key])].filter(Boolean).join('，'));
    button.setAttribute('aria-pressed', String(date === selected));
    if (isToday) button.setAttribute('aria-current', 'date');
    button.onclick = () => changeDate(date, true);
    button.append(make('span', String(Number(date.slice(8)))));
    if (fields.length) button.append(dayIcons(fields));
    return button;
  }

  function monthStart(date) {
    return date.slice(0, 7) + '-01';
  }

  function monthEnd(date) {
    const first = monthStart(date);
    return first === '9999-12-01' ? '9999-12-31' : shift(monthStart(shift(first, 32)), -1);
  }

  function pageDate(step) {
    const first = monthStart(selected);
    if (step < 0) return monthStart(shift(first, -1));
    return monthStart(shift(first, 32));
  }

  function renderCalendar() {
    const first = monthStart(selected);
    const startColumn = (new Date(first).getUTCDay() + 6) % 7;
    const count = duration(first, monthEnd(selected));
    const days = Array.from({length: startColumn}, () => make('span'));
    for (let i = 0; i < count; i++) {
      const date = shift(first, i);
      days.push(dayButton(date));
    }
    $('grid').replaceChildren(...days);
    $('range').textContent = Number(first.slice(0, 4)) + '年' + Number(first.slice(5, 7)) + '月';
  }

  function ringElement(tag, className, attributes) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    element.setAttribute('class', className);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  function ringPoint(offset, radius) {
    const angle = fullCircle * (offset + .5) / ring.length;
    return {x: ringCenter + radius * Math.sin(angle), y: ringCenter - radius * Math.cos(angle)};
  }

  function renderRingChart() {
    const circle = {cx: ringCenter, cy: ringCenter, r: ringRadius};
    const chart = $('ring-chart');
    chart.replaceChildren(ringElement('circle', 'cycle-ring-track', circle));
    chart.classList.toggle('cycle-ring-active', !!ring);
    if (!ring) return;
    for (const stage of ring.phases) {
      if (stage.start > stage.end) continue;
      const offset = daysBetween(ring.start, stage.start);
      chart.append(ringElement('circle', 'cycle-ring-arc', {
        ...circle, 'data-kind': stage.kind, pathLength: ring.length,
        transform: 'rotate(-90 ' + ringCenter + ' ' + ringCenter + ')',
        'stroke-dasharray': duration(stage.start, stage.end) + ' ' + ring.length,
        'stroke-dashoffset': -offset
      }));
    }
    const dateLabels = Math.min(8, ring.length);
    for (let index = 0; index < dateLabels; index++) {
      const offset = Math.floor(index * ring.length / dateLabels);
      const date = shift(ring.start, offset);
      const label = ringElement('text', 'cycle-ring-label', {...ringPoint(offset, 115), 'data-date': date});
      label.textContent = Number(date.slice(5, 7)) + '/' + Number(date.slice(8));
      chart.append(label);
    }
    for (const [date, kind] of [[selected, 'selected'], [now, 'today']]) {
      if (!within(date, ring)) continue;
      const point = ringPoint(daysBetween(ring.start, date), ringRadius);
      chart.append(ringElement('circle', 'cycle-ring-marker', {
        cx: point.x, cy: point.y, r: kind === 'today' ? 4.5 : 7, 'data-marker': kind, 'data-date': date
      }));
    }
  }

  function renderRing() {
    const cycle = cycleFor(summary, selected) || summary.current;
    ring = model.ringFor(summary, cycle, now);
    const reference = cycle?.current || !cycle ? now : selected;
    const currentStage = ring?.phases.find(stage => within(reference, stage));
    const actualPeriod = cycle && within(reference, {start: cycle.start, end: cycle.period.end || cycle.start});
    const countdown = summary.forecast && daysBetween(now, summary.forecast.start);
    $('ring-context').textContent = reference === now ? '今天 · ' + format(now) : format(reference, true);
    $('ring-phase').textContent = actualPeriod ? ringPhases.period.label :
      currentStage ? '预计' + ringPhases[currentStage.kind].label :
      ring ? '等待下次经期' : '阶段待推算';
    $('ring-day').textContent = cycle ? '周期第 ' + duration(cycle.start, reference) + ' 天' : '尚无周期记录';
    $('ring-countdown').textContent = !cycle?.current || countdown === null ? '' :
      countdown > 0 ? '距预计经期 ' + countdown + ' 天' :
      countdown === 0 ? '预计今天开始经期' : '已过预计经期 ' + -countdown + ' 天';
    $('ring-selected').textContent = '记录 · ' + format(selected, selected.slice(0, 4) !== now.slice(0, 4));
    $('ring-prev').disabled = !model.validDate(shift(selected, -1));
    $('ring-next').disabled = selected >= (ring?.end > now ? ring.end : now);
    renderRingChart();
    for (const button of $('ring-legend').children) {
      const stage = ring?.phases.find(stage => stage.kind === button.dataset.kind);
      const actual = stage || (button.dataset.kind === 'period' && cycle?.period);
      button.lastElementChild.textContent = !actual ? '待推算' :
        !actual.end ? format(actual.start) + '起 · 结束待记录' :
        actual.start > actual.end ? '无单独日期' : rangeText(actual);
      button.querySelector('small').hidden = !stage?.estimated;
    }
    const ovulation = ring && cycle.ovulation;
    notify('ring-window', ovulation ? '预计易孕窗口 ' + rangeText(ovulation) : '');
    $('ring-hint').textContent = ring ? '预计日期不可作为避孕依据。' :
      !storage ? '经期数据读取失败。' :
      !summary.enoughHistory ? '记录至少 3 次经期开始和 2 次完整经期后显示圆环。' :
      !cycle.period.end ? '补录本次经期结束日期后更新圆环。' : '现有记录暂时无法推算完整阶段。';
  }

  function showView(next) {
    view = next;
    render();
  }

  function spottingRanges(start, end) {
    return spottingDates.filter(date => start <= date && date <= end).map(date => ({start: date, end: date, kind: 'spotting'}));
  }

  function spottingGradient(ranges, start, count) {
    return phaseGradient(ranges, start, count, {spotting: 'var(--cycle-lavender)'}, 'transparent');
  }

  function phaseGradient(ranges, start, count, colors, base) {
    const stops = [];
    let cursor = 0;
    for (const range of ranges) {
      const before = Math.max(cursor, daysBetween(start, range.start));
      const after = Math.min(count, daysBetween(start, range.end) + 1);
      if (before >= after) continue;
      if (before > cursor) stops.push(base + ' ' + cursor / count * 100 + '% ' + before / count * 100 + '%');
      stops.push(colors[range.kind] + ' ' + before / count * 100 + '% ' + after / count * 100 + '%');
      cursor = after;
    }
    if (cursor < count) stops.push(base + ' ' + cursor / count * 100 + '% 100%');
    if (stops.length === 1) return stops[0].split(' ')[0];
    return 'linear-gradient(to right, ' + stops.join(', ') + ')';
  }

  function renderDaily(cycle, status, detail) {
    $('day-title').textContent = format(selected, true) + (selected === now ? ' · 今天' : '');
    $('status').textContent = status;
    $('status-detail').textContent = detail;
    const canEdit = !!storage && selected <= now;
    $('daily-controls').hidden = !canEdit;
    if (!canEdit) return;
    const period = cycle?.period;
    const starts = period?.start === selected;
    const ends = period?.end === selected;
    $('start').checked = starts;
    $('start').disabled = !starts && phase(summary, selected) === 'period';
    $('start-hint').textContent = starts && period.end ? '关闭后会同时清除这次经期的结束标记' :
      $('start').disabled ? '本次开始于 ' + format(period.start) : '';
    $('end').checked = ends;
    $('end').disabled = !period;
    $('end-hint').textContent = period ? '所选日期为最后一个经期日' : '请先在开始日打开经期开始开关';
    const entry = storage.data.entries[selected] || {};
    $('spotting').checked = !!entry.spotting;
    for (const key of eventFields) {
      const value = entry[key];
      const open = !!value?.length || expanded.has(key);
      $(key + '-switch').checked = open;
      $(key).hidden = !open;
      renderOptions(key, value);
    }
  }

  function renderOptions(key, value) {
    for (const button of $(key).children) {
      const pressed = Array.isArray(value) ? value.includes(button.value) : value === button.value;
      button.setAttribute('aria-pressed', String(pressed));
      if (button.dataset.legacy) button.hidden = !pressed;
    }
  }

  function renderSignals() {
    const editable = !!storage && selected <= now;
    $('signals').hidden = !editable;
    if (!editable) return;
    const entry = storage.data.entries[selected] || {};
    const temperature = String(entry.temperature ?? '');
    if ($('temperature').value !== temperature) $('temperature').value = temperature;
    $('temperature-clear').hidden = !temperature;
    for (const key of Object.keys(signalChoices)) {
      renderOptions(key, entry[key]);
    }
  }

  function renderStateEditor() {
    const current = selected === now;
    $('state-heading').textContent = current ? '今日状态' : '当日状态';
    $('state-date').textContent = format(selected, selected.slice(0, 4) !== now.slice(0, 4));
    const editable = !!storage && selected <= now;
    $('state-editor').hidden = !editable;
    notify('state-hint', !storage ? '经期数据读取失败。' : !editable ? '到这一天后可填写状态。' : '');
    if (!editable) return;
    const entry = storage.data.entries[selected] || {};
    for (const key of Object.keys(editorChoices)) renderOptions(key, entry[key]);
    const legacyMood = entry.moods?.join('、');
    notify('legacy-mood', legacyMood);
    notify('legacy-note', entry.note);
    $('legacy-mood-label').hidden = !legacyMood;
    $('legacy-note-label').hidden = !entry.note;
    $('legacy-state').hidden = !legacyMood && !entry.note;
  }

  const todayMood = () => {
    const entry = dailyMoods?.get(now);
    return entry && mood.stateText(entry.state);
  };

  function renderForecast() {
    const estimates = $('estimates');
    estimates.replaceChildren();
    const {forecast, current, enoughHistory} = summary;
    if (forecast) {
      const list = make('dl', '', 'cycle-estimates');
      list.append(make('dt', '下次经期'), make('dd', rangeText(forecast), 'cycle-pink'));
      if (current.ovulation) {
        list.append(make('dt', '预计易孕窗口'), make('dd', rangeText(current.ovulation), 'cycle-blue'));
        list.append(make('dt', '预计排卵日'), make('dd', format(current.ovulation.day), 'cycle-blue'));
      }
      estimates.append(list);
    }
    const hint = !storage ? '经期数据读取失败。' :
      !enoughHistory ? '记录至少 3 次开始和 2 次完整经期后显示预测。' :
      !current.period.end ? '补录本次经期的最后一天后更新预测。' :
      !forecast ? '现有记录暂时无法推算下次经期。' :
      (now > forecast.start ? '已过预计开始日，仍计入当前周期。' : '') + '日期仅为估计，请勿用于避孕。';
    $('forecast-hint').textContent = hint;
  }

  function historyStripe(start, length, scale, ranges, spots) {
    const stripe = make('div', '', 'cycle-stripe');
    const colors = {period: 'var(--cycle-rose)', ovulation: 'var(--cycle-blue-dot)', 'ovulation-day': 'var(--cycle-blue)'};
    stripe.style.width = length / scale * 100 + '%';
    stripe.style.background = phaseGradient(ranges, start, length, colors, 'var(--cycle-rail)');
    stripe.style.setProperty('--stripe-step', (100 / length) + '%');
    stripe.setAttribute('aria-hidden', 'true');
    if (spots.length) {
      const overlay = make('span', '', 'cycle-stripe-spotting');
      overlay.style.background = spottingGradient(spots, start, length);
      stripe.append(overlay);
    }
    return stripe;
  }

  function openHistoryDate(date) {
    screen = 'main';
    changeDate(date, true);
    window.scrollTo({top:0});
  }

  function renderHistory() {
    const list = $('history-list');
    const {cycles, averagePeriod, averageCycle} = summary;
    $('average-period').textContent = averagePeriod === null ? '—' : averagePeriod + ' 天';
    $('average-cycle').textContent = averageCycle === null ? '—' : averageCycle + ' 天';
    $('history-add').disabled = !storage;
    list.replaceChildren();
    if (!cycles.length && !spottingDates.length) {
      list.append(make('p', storage ? '补录一次经期后，这里会显示周期色带。' : '经期数据读取失败，请从完整备份恢复。', 'cycle-panel cycle-muted'));
      return;
    }
    const scale = cycles.reduce((longest, cycle) => Math.max(longest, duration(cycle.start, cycle.end)), 1);
    let lastYear;
    for (const cycle of cycles.slice().reverse()) {
      const length = duration(cycle.start, cycle.end);
      const year = cycle.start.slice(0, 4);
      if (year !== lastYear) list.append(make('h3', Number(year) + '年', 'cycle-year'));
      lastYear = year;
      const row = make('article', '', 'cycle-panel cycle-history-row');
      const open = make('button', '', 'cycle-history-choice');
      open.type = 'button';
      open.append(make('strong', (cycle.current ? '当前周期 · 第 ' : '周期 · ') + length + ' 天'),
        make('span', cycle.current ? '开始于 ' + format(cycle.start) : rangeText(cycle), 'cycle-muted'));
      open.onclick = () => openHistoryDate(cycle.start);
      const period = cycle.period;
      const ranges = [{start: period.start, end: period.end || period.start, kind: 'period'}];
      const ovulation = cycle.ovulation;
      if (ovulation && ovulation.start <= cycle.end) {
        ranges.push({start: ovulation.start, end: shift(ovulation.day, -1), kind: 'ovulation'},
          {start: ovulation.day, end: ovulation.day, kind: 'ovulation-day'},
          {start: shift(ovulation.day, 1), end: ovulation.end, kind: 'ovulation'});
      }
      const spots = spottingRanges(cycle.start, cycle.end);
      const periodText = period.end ? '实际经期 ' + rangeText(period) : '已记录开始，结束待补录';
      const ovulationText = ovulation && ovulation.end <= cycle.end ? ' · 预计易孕窗口 ' + rangeText(ovulation) : '';
      const spottingText = spots.length ? ' · ' + spottingLabel + ' ' + spots.length + ' 天' : '';
      row.append(open, historyStripe(cycle.start, length, scale, ranges, spots),
        make('p', periodText + ovulationText + spottingText, 'cycle-muted'));
      list.append(row);
    }
    const unassigned = new Map();
    for (const date of spottingDates) {
      if (cycles[0] && date >= cycles[0].start) break;
      const month = monthStart(date);
      if (!unassigned.has(month)) unassigned.set(month, []);
      unassigned.get(month).push(date);
    }
    if (unassigned.size) list.append(make('h3', '未归入周期的出血记录', 'cycle-year'));
    for (const [month, dates] of [...unassigned].reverse()) {
      const row = make('article', '', 'cycle-panel cycle-history-row');
      const dateButton = make('button', month.slice(0, 4) + '年' + Number(month.slice(5, 7)) + '月', 'cycle-history-choice');
      dateButton.type = 'button';
      dateButton.onclick = () => openHistoryDate(dates.at(-1));
      const length = duration(month, monthEnd(month));
      const spots = dates.map(date => ({start:date, end:date, kind:'spotting'}));
      row.append(dateButton, historyStripe(month, length, length, [], spots),
        make('p', spottingLabel + ' ' + dates.length + ' 天', 'cycle-muted'));
      list.append(row);
    }
  }

  function render() {
    const date = today();
    if (selected === now && date !== now && document.activeElement !== $('temperature')) {
      selected = date;
      expanded.clear();
    }
    now = date;
    const wasUnreadable = storage === null;
    try { storage = model.read(); } catch (_) { storage = null; }
    try { dailyMoods = mood.latestByDate(mood.read().data.entries); } catch (_) { dailyMoods = null; }
    if (wasUnreadable && storage) notify('save-status');
    const moodLabels = new Map(Array.from(dailyMoods || [], ([date, entry]) => [date, mood.stateText(entry.state)]));
    summary = model.summarize(storage?.data || model.empty(), now, moodLabels);
    notify('model-status');
    if (storage) {
      const data = withPredictionHistory(storage.data, summary);
      if (data !== storage.data) {
        try {
          // Opening the page may save a prediction, while preserving legacy entries as imported.
          const original = storage.raw ? JSON.parse(storage.raw) : storage.data;
          storage = {data, raw: model.save({...original, predictions: data.predictions}, storage.raw)};
        } catch (error) {
          notify('model-status', '预测历史未保存。' + error.message);
        }
      }
    }
    spottingDates = Object.keys(storage?.data.entries || {}).filter(date => date <= now && storage.data.entries[date].spotting).sort();
    $('main').hidden = screen !== 'main';
    $('history').hidden = screen !== 'history';
    if (screen === 'history') {
      renderHistory();
      return;
    }
    $('ring').hidden = view !== 'ring';
    $('dashboard').hidden = view !== 'ring';
    $('calendar-view').hidden = view !== 'calendar';
    $('calendar-content').hidden = view !== 'calendar';
    $('ring-toggle').setAttribute('aria-pressed', String(view === 'ring'));
    $('calendar-toggle').setAttribute('aria-pressed', String(view === 'calendar'));
    if (view === 'ring') {
      renderRing();
      panel.render(summary, storage?.data, now, format, todayMood());
      renderStateEditor();
      renderSignals();
      return;
    }
    const cycle = cycleFor(summary, selected);
    const state = phase(summary, selected);
    const elapsed = cycle && duration(cycle.start, selected);
    const overdue = cycle?.current && summary.forecast && selected > summary.forecast.start;
    let status = '尚无周期记录';
    let detail = selected > now ? '未来日期可查看预测' : '选择日期记录经期与当日感受';
    if (cycle) {
      status = selected > now ? '未开始新周期' : '周期第 ' + elapsed + ' 天';
      detail = cycle.current ? '开始于 ' + format(cycle.start) : '周期共 ' + duration(cycle.start, cycle.end) + ' 天';
      if (state === 'period') status = '经期第 ' + elapsed + ' 天';
      else if (state) status = phaseLabels[state];
      else if (!cycle.period.end && selected <= now) status = '经期结束待记录';
      if (state === 'forecast' && selected > now) detail = '等待确认实际开始日';
      else if (overdue && selected <= now) detail = '已过预计开始日 · 当前周期第 ' + elapsed + ' 天';
    }
    if (selected <= now && storage?.data.entries[selected]?.spotting) {
      if (state) detail += ' · ' + spottingLabel;
      else status = spottingLabel;
    }
    $('prev').disabled = !model.validDate(pageDate(-1));
    $('next').disabled = !model.validDate(pageDate(1));
    renderCalendar();
    renderDaily(cycle, status, detail);
    renderForecast();
    if (!storage) notify('save-status', '经期数据读取失败，请从完整备份恢复。');
  }

  function show(next) {
    screen = next;
    notify('save-status');
    render();
    window.scrollTo({top: 0});
  }

  function withPredictionHistory(data, analysis) {
    const predictions = model.predictionHistory(data.predictions, analysis, now);
    return predictions === data.predictions ? data : {...data, predictions};
  }

  function persist(data) {
    try {
      model.save(withPredictionHistory(data, model.summarize(data, now)), storage.raw);
      notify('save-status');
      render();
    } catch (error) {
      render();
      notify(view === 'ring' ? 'model-status' : 'save-status', '未保存。' + error.message);
    }
  }

  $('start').onchange = ({target}) => {
    const data = storage?.data;
    if (!data || selected > today()) return;
    const periods = data.periods.filter(period => period.start !== selected);
    if (target.checked) periods.push({start:selected, end:null});
    periods.sort((a, b) => a.start.localeCompare(b.start));
    persist({...data, periods});
  };
  $('end').onchange = ({target}) => {
    const data = storage?.data;
    if (!data || selected > today()) return;
    const period = data.periods.findLast(item => item.start <= selected);
    if (!period) return;
    const periods = data.periods.map(item => item === period ? {...item, end:target.checked ? selected : null} : item);
    persist({...data, periods});
  };

  function updateEntry(key, value) {
    const data = storage?.data;
    if (!data || selected > today()) return;
    const entries = {...data.entries};
    const entry = {...entries[selected]};
    if (value) entry[key] = value;
    else delete entry[key];
    if (Object.keys(entry).length) entries[selected] = entry;
    else delete entries[selected];
    persist({...data, entries});
  }

  $('spotting').onchange = ({target}) => updateEntry('spotting', target.checked);
  for (const [key, values] of Object.entries({...editorChoices, ...signalChoices})) {
    for (const [index, value] of values.entries()) {
      const button = make('button');
      button.type = 'button';
      button.value = value;
      button.append(make('span', value));
      if (key === 'bedtime') button.append(make('small', bedtimeRanges[index]));
      if (key === 'symptoms' && index >= choices.symptoms.length) {
        button.dataset.legacy = 'true';
        button.setAttribute('aria-label', value + '（旧记录）');
        button.hidden = true;
      }
      button.onclick = () => {
        const current = storage?.data.entries[selected]?.[key];
        if (key === 'symptoms') {
          const picked = new Set(current || []);
          if (picked.has(value)) picked.delete(value);
          else picked.add(value);
          updateEntry(key, picked.size ? [...picked] : null);
          if (button.hidden) $(key).focus();
        } else updateEntry(key, current === value ? null : value);
      };
      $(key).append(button);
    }
  }
  Object.assign($('temperature'), temperatureLimits);
  $('temperature').onchange = ({target}) => {
    if (target.reportValidity()) updateEntry('temperature', target.value ? target.valueAsNumber : null);
  };
  $('temperature-clear').onclick = () => {
    $('temperature').focus({preventScroll: true});
    updateEntry('temperature', null);
  };
  for (const key of eventFields) {
    $(key + '-switch').onchange = ({target}) => {
      if (target.checked) {
        expanded.add(key);
        render();
      } else {
        expanded.delete(key);
        updateEntry(key, null);
      }
    };
  }
  for (const key of eventFields) {
    const values = [...choices[key], ...(legacyChoices[key] || [])];
    for (const [index, value] of values.entries()) {
      const button = make('button', '', 'cycle-option');
      button.type = 'button';
      button.value = value;
      button.setAttribute('aria-pressed', 'false');
      if (index >= choices[key].length) {
        button.dataset.legacy = 'true';
        button.hidden = true;
        button.setAttribute('aria-label', value + '（旧记录）');
      }
      if (key === 'flow') {
        const drops = make('span', '', 'cycle-flow-drops');
        drops.setAttribute('aria-hidden', 'true');
        for (let i = 0; i <= index; i++) drops.append(make('i'));
        button.append(drops);
      }
      const legacy = index >= choices[key].length;
      if (key === 'sex') button.innerHTML = sexArt(index, legacy);
      button.append(make('span', key === 'sex' && !legacy ? sexLabels[index] : value));
      button.onclick = () => {
        expanded.add(key);
        const current = storage?.data.entries[selected]?.[key];
        updateEntry(key, current === value ? null : value);
        if (button.hidden) $(key + '-switch').focus();
      };
      $(key).append(button);
    }
  }

  for (const [kind, stage] of Object.entries(ringPhases)) {
    const button = make('button', '', 'cycle-ring-stage');
    button.type = 'button';
    button.dataset.kind = kind;
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', 'cycle-ring-info');
    button.append(make('i'), make('strong', stage.label), make('small', '预计'), make('span'));
    button.onclick = () => {
      openPhase = openPhase === kind ? null : kind;
      for (const item of $('ring-legend').children) {
        item.setAttribute('aria-expanded', String(openPhase === item.dataset.kind));
      }
      notify('ring-info', openPhase ? stage.label + ' · ' + stage.info : '');
    };
    $('ring-legend').append(button);
  }
  $('ring-chart').onclick = event => {
    if (!ring) return;
    const date = event.target.dataset.date;
    if (date) {
      changeDate(date);
      return;
    }
    if (!event.target.matches('.cycle-ring-arc, .cycle-ring-track')) return;
    const bounds = $('ring-chart').getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - .5;
    const y = (event.clientY - bounds.top) / bounds.height - .5;
    const angle = (Math.atan2(x, -y) + fullCircle) % fullCircle;
    changeDate(shift(ring.start, Math.floor(angle / fullCircle * ring.length)));
  };
  $('ring-prev').onclick = () => changeDate(shift(selected, -1));
  $('ring-next').onclick = () => changeDate(shift(selected, 1));
  $('ring-today').onclick = () => changeDate(today());
  $('ring-toggle').onclick = () => showView('ring');
  $('calendar-toggle').onclick = () => showView('calendar');
  $('analysis-open').onclick = () => {
    panel.renderDetails(summary, storage?.data, now, format, todayMood());
    $('analysis-dialog').showModal();
  };
  $('state-open').onclick = () => {
    showView('ring');
    $('state-heading').focus({preventScroll: true});
    $('state-heading').scrollIntoView({block: 'center'});
  };
  $('history-open').onclick = () => { show('history'); $('history-back').focus(); };
  $('history-back').onclick = () => { show('main'); $('history-open').focus(); };
  $('history-add').onclick = () => openHistoryDate(selected <= now ? selected : now);
  $('today').onclick = () => changeDate(today());
  $('prev').onclick = () => changeDate(pageDate(-1));
  $('next').onclick = () => changeDate(pageDate(1));
  const visible = () => !document.getElementById('cycle').hidden;
  window.addEventListener('storage', event => {
    if ((event.key === model.KEY || event.key === mood.KEY || event.key === null) && visible()) render();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && visible() && now !== today()) render();
  });
  setInterval(() => { if (visible() && now !== today()) render(); }, 30000);
  function enter() {
    screen = 'main';
    showView('calendar');
  }

  window.PawCycle = {enter, render};
})();
