(() => {
  'use strict';

  const HOUR = 3600000;
  const DAY = 24 * HOUR;
  const DAYS = [1, 3, 7, 14, 30, 90];
  const ALL = DAYS.length;
  const GAP = 48 * HOUR;
  const model = window.PawMoodData;
  const $ = id => document.getElementById(id);
  const tick = new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  const timeTick = new Intl.DateTimeFormat('zh-CN', {hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
  const dateTick = new Intl.DateTimeFormat('zh-CN', {month:'numeric', day:'numeric'});
  const yearTick = new Intl.DateTimeFormat('zh-CN', {year:'numeric', month:'numeric', day:'numeric'});
  const y = state => 90 - model.states.findIndex(item => item.id === state) * 20;

  window.PawMoodChart = function createChart(onSelect) {
    const plot = $('mood-plot');
    const points = $('mood-chart-points');
    const lines = $('mood-chart-lines');
    const pointers = new Map();
    let entries = [];
    let end = Date.now();
    let level = DAYS.indexOf(7);
    let span = DAYS[level] * DAY;
    let followNow = true;
    let initialGesture = null;
    let dragged = false;
    let suppressClickUntil = 0;
    let selectedId = null;
    let frame;

    for (const state of [...model.states].reverse()) {
      const label = document.createElement('li');
      label.append(model.symbolNode(state.id));
      label.setAttribute('aria-label', model.stateText(state.id));
      $('mood-chart-labels').append(label);
    }

    const oldest = () => entries[0]?.time ?? Date.now();
    const minEnd = () => level === ALL ? Date.now() : Math.min(Date.now(), oldest() + span / 2);
    const spanAt = index => index === ALL
      ? Math.max(DAY, Date.now() - oldest())
      : DAYS[index] * DAY;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const x = time => 100 * (time - (end - span)) / span;

    function select(entry) {
      selectedId = entry?.id ?? null;
      for (const point of points.children) point.setAttribute('aria-pressed', point.dataset.id === selectedId);
      const threshold = span * 22 / (points.clientWidth || 250);
      const nearby = entry ? entries.filter(item =>
        item.id !== selectedId && item.time >= end - span && item.time <= end &&
        Math.abs(item.time - entry.time) <= threshold
      ) : [];
      onSelect(entry, nearby.map(record => ({record, select: () => select(record)})));
    }

    function line(x1, y1, x2, y2, className) {
      const element = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      for (const [key, value] of Object.entries({x1, y1, x2, y2})) element.setAttribute(key, value);
      element.setAttribute('class', className);
      element.setAttribute('vector-effect', 'non-scaling-stroke');
      return element;
    }

    function draw() {
      const chartLines = document.createDocumentFragment();
      const chartPoints = document.createDocumentFragment();
      const start = end - span;
      const visible = entries.filter(entry => entry.time >= start && entry.time <= end);
      const focusedId = points.contains(document.activeElement) ? document.activeElement.dataset.id : null;
      let restoreFocus;
      for (let index = 1; index < entries.length; index++) {
        const from = entries[index - 1];
        const to = entries[index];
        if (from.time > end) break;
        if (to.time < start) continue;
        chartLines.append(line(x(from.time) * 10, y(from.state), x(to.time) * 10, y(to.state),
          to.time - from.time >= GAP ? 'mood-segment mood-gap' : 'mood-segment'));
      }
      for (const entry of visible) {
        const point = document.createElement('button');
        point.type = 'button';
        point.className = 'mood-point';
        point.style.left = x(entry.time) + '%';
        point.style.top = y(entry.state) + '%';
        point.dataset.id = entry.id;
        point.dataset.state = entry.state;
        point.setAttribute('aria-label', tick.format(entry.time) + ' · ' + model.stateText(entry.state));
        point.setAttribute('aria-pressed', selectedId === entry.id);
        point.onclick = event => {
          if (event.detail && performance.now() < suppressClickUntil) return;
          select(entry);
        };
        if (entry.id === focusedId) restoreFocus = point;
        chartPoints.append(point);
      }
      lines.replaceChildren(chartLines);
      points.replaceChildren(chartPoints);
      restoreFocus?.focus({preventScroll: true});
      $('mood-chart-empty').hidden = Boolean(visible.length);
      const axisTick = level === 0 ? timeTick : span >= 365 * DAY ? yearTick : dateTick;
      const ticks = [start, start + span / 2, end].map(time => {
        const element = document.createElement('span');
        element.textContent = axisTick.format(time);
        element.title = tick.format(time);
        return element;
      });
      $('mood-chart-dates').replaceChildren(...ticks);
      const windowLabel = level === ALL ? '全部' : DAYS[level] + '天';
      if ($('mood-chart-window').textContent !== windowLabel) $('mood-chart-window').textContent = windowLabel;
      $('mood-chart-prev').disabled = level === ALL || end <= minEnd();
      $('mood-chart-next').disabled = level === ALL || followNow;
      $('mood-chart-in').disabled = level === 0;
      $('mood-chart-out').disabled = level === ALL;
      if (selectedId) select(visible.find(entry => entry.id === selectedId) ?? null);
    }

    function drawSoon() {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        draw();
      });
    }

    function setWindow(nextEnd, nextLevel = level) {
      level = nextLevel;
      span = spanAt(level);
      const current = Date.now();
      end = clamp(nextEnd, minEnd(), current);
      followNow = end >= current - 1000;
      if (followNow) end = current;
      drawSoon();
    }

    function zoomTo(nextLevel) {
      nextLevel = clamp(nextLevel, 0, ALL);
      const selected = entries.find(entry => entry.id === selectedId);
      const nextSpan = spanAt(nextLevel);
      const nextEnd = selected
        ? selected.time + (end - selected.time) * nextSpan / span
        : followNow ? Date.now() : end + (nextSpan - span) / 2;
      setWindow(nextEnd, nextLevel);
    }

    $('mood-chart-prev').onclick = () => setWindow(end - span * 0.75);
    $('mood-chart-next').onclick = () => setWindow(end + span * 0.75);
    $('mood-chart-now').onclick = () => setWindow(Date.now());
    $('mood-chart-in').onclick = () => zoomTo(level - 1);
    $('mood-chart-out').onclick = () => zoomTo(level + 1);
    $('mood-chart-day').onclick = () => zoomTo(0);
    $('mood-chart-all').onclick = () => zoomTo(ALL);

    function closestLevel(target, initialLevel) {
      let best = initialLevel;
      let distance = Math.abs(Math.log(target / spanAt(best)));
      for (let index = 0; index <= ALL; index++) {
        if (index === ALL && initialLevel !== ALL && spanAt(ALL) <= DAYS.at(-1) * DAY) continue;
        const difference = Math.abs(Math.log(target / spanAt(index)));
        if (difference < distance) {
          best = index;
          distance = difference;
        }
      }
      return best;
    }

    function gesture() {
      const [first, second] = pointers.values();
      return {
        center: second === undefined ? first : (first + second) / 2,
        distance: second === undefined ? 0 : Math.abs(second - first)
      };
    }

    function beginGesture() {
      initialGesture = {...gesture(), end, span, level};
    }
    plot.addEventListener('pointerdown', event => {
      if (event.button !== 0 || pointers.size >= 2) return;
      if (!pointers.size) dragged = false;
      pointers.set(event.pointerId, event.clientX);
      beginGesture();
    });
    plot.addEventListener('pointermove', event => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, event.clientX);
      const current = gesture();
      const delta = current.center - initialGesture.center;
      if (!dragged && Math.abs(delta) < 5 && Math.abs(current.distance - initialGesture.distance) < 5) return;
      dragged = true;
      if (!plot.hasPointerCapture(event.pointerId)) plot.setPointerCapture(event.pointerId);
      const rect = points.getBoundingClientRect();
      if (!rect.width) return;
      const nextLevel = current.distance > 0 && initialGesture.distance > 0
        ? closestLevel(initialGesture.span * initialGesture.distance / current.distance, initialGesture.level)
        : initialGesture.level;
      const nextSpan = spanAt(nextLevel);
      const startRatio = (initialGesture.center - rect.left) / rect.width;
      const currentRatio = (current.center - rect.left) / rect.width;
      const anchor = initialGesture.end - initialGesture.span * (1 - startRatio);
      setWindow(anchor + nextSpan * (1 - currentRatio), nextLevel);
    });
    function finishGesture(event) {
      if (!pointers.delete(event.pointerId)) return;
      if (dragged) suppressClickUntil = performance.now() + 350;
      if (pointers.size) beginGesture();
    }
    window.addEventListener('pointerup', finishGesture);
    window.addEventListener('pointercancel', finishGesture);

    return {
      render(records) {
        entries = records.map(entry => ({...entry, time: Date.parse(entry.createdAt)})).sort((a, b) => a.time - b.time);
        span = spanAt(level);
        end = followNow ? Date.now() : clamp(end, minEnd(), Date.now());
        draw();
      }
    };
  };
})();
