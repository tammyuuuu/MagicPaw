(() => {
  'use strict';

  const model = window.PawMoodData;
  const $ = id => document.getElementById(id);
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  function button(text, onClick, className = 'text-button') {
    const element = node('button', text, className);
    element.type = 'button';
    element.onclick = onClick;
    return element;
  }
  const newId = () => window.crypto.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2);
  const now = () => new Date().toISOString();
  const localDateTime = time => {
    const date = new Date(time);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const formatDateTime = time => new Date(time).toLocaleString('zh-CN', {
    year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });
  const compactTime = new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  const pointTime = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
    second: '2-digit', hourCycle: 'h23'
  });
  let toastTimer;
  function toast(message, error = false) {
    const target = $('mood-toast');
    clearTimeout(toastTimer);
    target.replaceChildren(...[].concat(message));
    target.classList.toggle('danger', error);
    toastTimer = setTimeout(() => { target.textContent = ''; }, error ? 4200 : 2200);
  }
  const situationFor = id => model.situations.find(situation => situation.id === id);
  const report = (id, message, error = false) => {
    const status = $(id);
    status.textContent = message;
    status.classList.toggle('danger', error);
  };
  let data = model.empty();
  let readError = false;
  let editingEntry = null;
  let editingDecision = null;
  let decisionState = null;
  let decisionFromGuide = false;
  let editingCard = null;
  let session = null;
  let preferredCard = null;
  let lastState = null;
  const chart = window.PawMoodChart(renderPoint);

  function commit(change, status) {
    try {
      const latest = model.read();
      change(latest.data);
      model.save(latest.data, latest.raw);
      if (status) report(status, '');
    } catch (error) {
      const message = '未保存。' + error.message;
      if (status) report(status, message, true);
      else toast(message, true);
      return false;
    }
    render();
    return true;
  }

  function update(items, original, next) {
    if (!original) {
      items.push(next);
      return;
    }
    const index = items.findIndex(item => item.id === original.id);
    if (index < 0 || JSON.stringify(items[index]) !== JSON.stringify(original)) {
      throw Error('这条内容已在另一窗口修改或删除，请重新打开。');
    }
    if (next) items[index] = next;
    else items.splice(index, 1);
  }

  document.querySelectorAll('[data-mood-close]').forEach(control => {
    control.onclick = () => control.closest('dialog').close();
  });

  $('mood-editor-state').append(...model.states.map(state => new Option(model.stateText(state.id), state.id)));
  $('mood-editor-state').value = 'neutral';

  function moodPick(state, onPick) {
    const control = button('', onPick ? () => onPick(state.id) : null, 'mood-pick');
    control.dataset.state = state.id;
    control.append(model.symbolNode(state.id), node('span', state.label));
    return control;
  }
  function moodLabel(id, tag = 'span') {
    const label = node(tag, undefined, 'mood-label');
    label.append(model.symbolNode(id), model.stateText(id));
    return label;
  }

  $('mood-after').append(...model.states.map(state => {
    const pick = moodPick(state);
    pick.dataset.value = state.id;
    return pick;
  }));
  const resultGroups = ['mood-after', 'mood-calm', 'mood-effect'];
  for (const id of resultGroups) {
    const options = $(id).querySelectorAll('button');
    for (const option of options) {
      option.setAttribute('aria-pressed', 'false');
      option.onclick = () => {
        const activate = option.getAttribute('aria-pressed') !== 'true';
        for (const item of options) item.setAttribute('aria-pressed', item === option && activate);
      };
    }
  }
  const resultValue = id => $(id).querySelector('[aria-pressed=true]')?.dataset.value ?? null;

  $('mood-emotions').append(...model.states.map(state => moodPick(state, saveQuickEntry)));
  const decisionPicks = model.states.map(state => moodPick(state, selectDecisionState));
  $('mood-decision-states').append(...decisionPicks);

  function selectDecisionState(state) {
    decisionState = state;
    for (const pick of decisionPicks) pick.setAttribute('aria-pressed', pick.dataset.state === state);
  }

  function saveQuickEntry(state) {
    const createdAt = now();
    const entry = {id: newId(), createdAt, date: model.dateOf(createdAt), state, note: ''};
    if (!commit(draft => draft.entries.push(entry))) return;
    toast(['已记录 · ', moodLabel(state)]);
  }

  function openEntry(entry = null) {
    editingEntry = entry;
    $('mood-editor-title').textContent = entry ? '编辑心情记录' : '补录心情';
    $('mood-editor-state').value = entry?.state ?? lastState ?? 'neutral';
    $('mood-editor-time').value = localDateTime(entry?.createdAt ?? now());
    $('mood-editor-time').max = localDateTime(now());
    $('mood-editor-note').value = entry?.note ?? '';
    $('mood-editor-delete').hidden = !entry;
    report('mood-editor-status', '');
    $('mood-entry-dialog').showModal();
  }

  $('mood-entry-add').onclick = () => openEntry();
  $('mood-editor').onsubmit = event => {
    event.preventDefault();
    const time = new Date($('mood-editor-time').value);
    if (!Number.isFinite(time.getTime()) || time.getTime() > Date.now()) {
      report('mood-editor-status', '请选择有效的过去时间。', true);
      return;
    }
    const previous = editingEntry;
    const unchanged = previous && $('mood-editor-time').value === localDateTime(previous.createdAt);
    const createdAt = unchanged ? previous.createdAt : time.toISOString();
    const entry = {
      id: previous?.id ?? newId(), createdAt, date: unchanged ? previous.date : model.dateOf(createdAt),
      state: $('mood-editor-state').value, note: $('mood-editor-note').value.trim()
    };
    if (!commit(draft => update(draft.entries, previous, entry), 'mood-editor-status')) return;
    $('mood-entry-dialog').close();
    toast(previous ? '修改已保存。' : '补录已保存。');
  };

  function deleteEntry(entry, status) {
    if (!window.confirm('删除这条心情记录？')) return false;
    if (!commit(draft => update(draft.entries, entry, null), status)) return false;
    toast('心情记录已删除。');
    return true;
  }

  $('mood-editor-delete').onclick = () => {
    if (deleteEntry(editingEntry, 'mood-editor-status')) $('mood-entry-dialog').close();
  };

  function renderPoint(entry, nearby = []) {
    const panel = $('mood-point-detail');
    const open = panel.querySelector('details')?.open;
    panel.hidden = !entry;
    panel.replaceChildren();
    if (!entry) return;
    const actions = node('div', undefined, 'mood-row-actions');
    const original = data.entries.find(item => item.id === entry.id);
    actions.append(button('编辑记录', () => openEntry(original)),
      button('删除记录', () => {
        if (deleteEntry(original)) $('mood-chart-now').focus({preventScroll: true});
      }, 'text-button danger'));
    panel.append(moodLabel(entry.state, 'strong'), node('p', pointTime.format(entry.time), 'muted'));
    if (entry.note) panel.append(node('p', entry.note, 'mood-note'));
    panel.append(actions);
    if (!nearby.length) return;
    const details = node('details', undefined, 'mood-nearby');
    details.open = Boolean(open);
    details.append(node('summary', '附近记录（' + nearby.length + '）'));
    const list = node('ul', undefined, 'mood-recent-list');
    for (const {record, select} of nearby) {
      const row = node('li');
      const control = button('', () => {
        select();
        panel.querySelector('summary')?.focus();
      });
      control.append(pointTime.format(record.time) + ' · ', moodLabel(record.state));
      if (record.note) control.append(' · ' + record.note);
      row.append(control);
      list.append(row);
    }
    details.append(list);
    panel.append(details);
  }

  const recentList = $('mood-recent-list');
  function closeRecentMenus(except) {
    for (const menu of recentList.querySelectorAll('details[open]')) {
      if (menu !== except) menu.open = false;
    }
  }

  document.addEventListener('click', event => {
    closeRecentMenus(event.target.closest('.mood-recent-menu'));
  });
  recentList.addEventListener('keydown', event => {
    const menu = event.target.closest('details[open]');
    if (event.key === 'Escape' && menu) {
      menu.open = false;
      menu.querySelector('summary').focus();
      event.preventDefault();
    }
  });

  function renderRecent() {
    const entries = [...data.entries].reverse().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3);
    $('mood-recent-empty').hidden = Boolean(entries.length);
    recentList.replaceChildren();
    for (const entry of entries) {
      const row = node('li', undefined, 'mood-recent-row');
      const time = compactTime.format(new Date(entry.createdAt));
      const menu = node('details', undefined, 'mood-recent-menu');
      const summary = node('summary', '···');
      summary.setAttribute('aria-label', time + ' ' + model.stateText(entry.state) + '的操作');
      const actions = node('div', undefined, 'mood-recent-actions');
      actions.append(button('编辑', () => {
        menu.open = false;
        summary.focus();
        openEntry(entry);
      }), button('删除', () => {
        if (deleteEntry(entry)) $('mood-entry-add').focus({preventScroll: true});
      }, 'text-button danger'));
      menu.append(summary, actions);
      const note = node('span', entry.note, 'mood-recent-note muted');
      row.append(moodLabel(entry.state, 'strong'), node('time', time, 'muted'), note, menu);
      row.querySelector('time').dateTime = entry.createdAt;
      recentList.append(row);
    }
  }

  function renderSessions() {
    const list = $('mood-sessions');
    list.replaceChildren();
    const results = [...data.sessions].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
    if (!results.length) list.append(node('p', '还没有调节记录。', 'muted'));
    const ratings = {yes: '有帮助', partly: '有一点帮助', no: '暂时没有帮助'};
    const recovery = {yes: '平静了', partly: '平静了一点', no: '还没有平静'};
    for (const result of results) {
      const row = node('article', undefined, 'mood-row');
      const time = node('p', formatDateTime(result.completedAt), 'muted');
      if (result.before) time.append(' · ', moodLabel(result.before));
      if (result.after) time.append(result.before ? ' → ' : ' · ', moodLabel(result.after));
      row.append(node('strong', situationFor(result.situation)?.label ?? '心情调节'), time);
      if (result.trigger) {
        const {events, noCause, note} = result.trigger;
        const context = noCause ? '没有明显原因' : events.join('、');
        if (context) row.append(node('p', context, 'muted'));
        if (note) row.append(node('p', note, 'mood-note'));
      }
      if (result.methods.length) row.append(node('p', result.methods.map(method => method.title).join('、')));
      const assessment = [recovery[result.calm], ratings[result.effect]].filter(Boolean);
      if (assessment.length) row.append(node('p', assessment.join(' · '), 'muted'));
      list.append(row);
    }
  }

  const decisionStatus = 'mood-decision-status';
  const decisionAction = $('mood-decision-action');

  function setDecisionForm(decision = null, defaultState = lastState) {
    editingDecision = decision;
    decisionAction.value = decision?.action ?? '';
    selectDecisionState(decision?.state ?? defaultState ?? 'neutral');
    $('mood-decisions-title').textContent = decision ? '编辑决定' : '决策缓冲';
    $('mood-decision-save').textContent = decision ? '保存修改' : '暂存';
    $('mood-decision-cancel').hidden = !decision;
    report(decisionStatus, '');
  }

  function focusDecision(id) {
    const edit = $('mood-decisions').querySelector('[data-decision-id="' + CSS.escape(id) + '"]');
    (edit || decisionAction).focus();
  }

  function renderDecisions() {
    const list = $('mood-decisions');
    list.replaceChildren();
    const decisions = [...data.decisions].reverse().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (!decisions.length) list.append(node('p', '还没有暂存的决定。', 'muted'));
    for (const decision of decisions) {
      const row = node('article', undefined, 'mood-row');
      const actions = node('div', undefined, 'mood-row-actions');
      const edit = button('编辑', () => {
        setDecisionForm(decision);
        decisionAction.focus();
      });
      edit.dataset.decisionId = decision.id;
      actions.append(edit, button('删除', () => {
        if (!window.confirm('删除这条决定？')) return;
        if (!commit(draft => update(draft.decisions, decision, null))) return;
        if (editingDecision?.id === decision.id) setDecisionForm();
        $('mood-decision-save').focus();
        toast('决定已删除。');
      }, 'text-button danger'));
      const time = node('time', formatDateTime(decision.createdAt));
      time.dateTime = decision.createdAt;
      const meta = node('div', undefined, 'mood-decision-meta');
      meta.append(moodLabel(decision.state), time);
      const footer = node('div', undefined, 'mood-decision-footer');
      footer.append(meta, actions);
      row.append(node('p', decision.action, 'mood-note'), footer);
      list.append(row);
    }
  }

  function openDecisionPage(fromGuide) {
    decisionFromGuide = fromGuide;
    setDecisionForm(null, fromGuide ? session.before : lastState);
    $('mood-decisions-back').textContent = fromGuide ? '← 返回调节' : '← 返回心情';
    $('mood-overview').hidden = true;
    $('mood-guide').hidden = true;
    $('mood-decision-page').hidden = false;
    window.scrollTo({top: 0});
    $('mood-decisions-back').focus();
  }

  $('mood-decisions-open').onclick = () => openDecisionPage(false);
  $('mood-guide-decision').onclick = () => openDecisionPage(true);
  $('mood-decisions-back').onclick = () => {
    $('mood-decision-page').hidden = true;
    $('mood-overview').hidden = decisionFromGuide;
    $('mood-guide').hidden = !decisionFromGuide;
    window.scrollTo({top: 0});
    $(decisionFromGuide ? 'mood-guide-decision' : 'mood-decisions-open').focus();
  };
  $('mood-decision-cancel').onclick = () => {
    const id = editingDecision.id;
    setDecisionForm();
    focusDecision(id);
  };

  $('mood-decision-form').onsubmit = event => {
    event.preventDefault();
    const action = decisionAction.value.trim();
    if (!action) {
      report(decisionStatus, '请填写想采取的行动。', true);
      decisionAction.focus();
      return;
    }
    const previous = editingDecision;
    const decision = {...(previous || {id: newId(), createdAt: now()}), state: decisionState, action};
    if (!commit(draft => update(draft.decisions, previous, decision), decisionStatus)) return;
    setDecisionForm();
    if (previous) focusDecision(previous.id);
    else $('mood-decision-save').focus();
    toast(previous ? '修改已保存。' : '决定已暂存。');
  };

  const stages = {
    start: '调整一下心情', events: '发生了什么？', stable: '先缓一缓',
    check: '把刚才的事分开看', result: '看看现在的状态'
  };
  const needsReflection = state => state === 'distressed' || state === 'unhappy';
  const isGentle = state => state === 'neutral' || state === 'happy';
  const activeMethods = () => session.before === 'excited' ? model.coolMethods : model.methods;
  const allCards = () => [...data.cards, ...model.situations.map(({id, title, reminder, action}) =>
    ({id, title, reminder, action, situation: id, builtIn: true}))];

  let guideState;
  const guidePicks = model.states.map(state => moodPick(state, selectGuideState));
  $('mood-guide-states').append(...guidePicks);

  function selectGuideState(state) {
    guideState = state;
    for (const pick of guidePicks) pick.setAttribute('aria-pressed', pick.dataset.state === state);
    $('mood-favorite-shortcuts').hidden = !needsReflection(state);
  }

  function renderShortcuts() {
    const target = $('mood-favorite-shortcuts');
    target.replaceChildren();
    const favorites = allCards().filter(card => data.favorites.includes(card.id));
    if (!favorites.length) return;
    const options = node('div', undefined, 'mood-options');
    for (const card of favorites) {
      const control = button(card.title, () => {
        preferredCard = preferredCard === card.id ? null : card.id;
        renderShortcuts();
        target.querySelectorAll('button')[favorites.indexOf(card)]?.focus();
      }, 'mood-chip');
      control.setAttribute('aria-pressed', preferredCard === card.id);
      options.append(control);
    }
    target.append(node('h4', '收藏的卡片'), options);
  }

  function showStage(stage) {
    for (const key of Object.keys(stages)) $('mood-guide-' + key).hidden = key !== stage;
    $('mood-session-history').hidden = stage !== 'start';
    const title = stage === 'stable' && session.before === 'excited' ? '稍微降温' :
      stage === 'result' && isGentle(session.before) ? '留住此刻' : stages[stage];
    $('mood-guide-title').textContent = title;
    $('mood-guide-title').focus();
    window.scrollTo({top: 0});
  }

  function showGuide(open) {
    $('mood-guide').hidden = !open;
    $('mood-overview').hidden = open;
    session = null;
    preferredCard = null;
    if (open) {
      selectGuideState(lastState ?? 'neutral');
      renderShortcuts();
      showStage('start');
    } else {
      $('mood-guide-open').focus();
      window.scrollTo({top: 0});
    }
  }
  $('mood-guide-open').onclick = () => showGuide(true);
  $('mood-guide-exit').onclick = () => showGuide(false);

  $('mood-guide-start').onsubmit = event => {
    event.preventDefault();
    const before = guideState;
    session = {id: newId(), before, startedAt: now(), methods: new Map(),
      trigger: {events: [], noCause: false, note: ''}};
    for (const id of resultGroups) $(id).querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
    report('mood-result-status', '');
    $('mood-guide-events').reset();
    const options = $('mood-event-options');
    const noCause = button('没有明显原因', () => {
      const next = noCause.getAttribute('aria-pressed') !== 'true';
      noCause.setAttribute('aria-pressed', next);
      if (next) for (const option of eventButtons) option.setAttribute('aria-pressed', 'false');
    }, 'mood-chip');
    const eventButtons = model.events[before].map(([label]) => {
      const option = button(label, () => {
        const next = option.getAttribute('aria-pressed') !== 'true';
        option.setAttribute('aria-pressed', next);
        if (next) noCause.setAttribute('aria-pressed', 'false');
      }, 'mood-chip');
      option.dataset.event = label;
      return option;
    });
    for (const option of [...eventButtons, noCause]) option.setAttribute('aria-pressed', 'false');
    options.replaceChildren(...eventButtons, noCause);
    $('mood-card-choice').selectedIndex = -1;
    showStage('events');
  };

  function leaveEvents(skip) {
    const chosen = [...$('mood-event-options').querySelectorAll('[aria-pressed=true]')];
    session.trigger = skip ? {events: [], noCause: false, note: ''} : {
      events: chosen.map(option => option.dataset.event).filter(Boolean),
      noCause: chosen.some(option => !option.dataset.event),
      note: $('mood-event-note').value.trim()
    };
    if (isGentle(session.before)) {
      showResult();
      return;
    }
    showStable();
  }

  $('mood-guide-events').onsubmit = event => {
    event.preventDefault();
    leaveEvents(false);
  };
  $('mood-events-skip').onclick = () => leaveEvents(true);
  $('mood-events-back').onclick = () => showStage('start');
  $('mood-stable-back').onclick = () => showStage('events');

  function showStable() {
    $('mood-stable-intro').textContent = model.guides[session.before][0];
    $('mood-methods').replaceChildren(...activeMethods().map(method => {
      const control = button(method.title, () => {
        const active = !session.methods.has(method.id);
        if (active) session.methods.set(method.id, {id: method.id, title: method.title});
        else session.methods.delete(method.id);
        control.setAttribute('aria-pressed', active);
        renderMethodDetail();
      }, 'mood-chip');
      control.setAttribute('aria-pressed', session.methods.has(method.id));
      return control;
    }));
    renderMethodDetail();
    showStage('stable');
  }

  function renderMethodDetail() {
    const detail = $('mood-method-detail');
    const chosen = activeMethods().filter(method => session.methods.has(method.id));
    detail.hidden = !chosen.length;
    detail.textContent = chosen.map(method => method.action).join(' ');
  }

  function renderCardChoice() {
    if (!session) return;
    const select = $('mood-card-choice');
    const [, title, reminder, action] = model.guides[session.before];
    const suggested = {id: '', title, reminder, action};
    const cards = allCards().sort((a, b) =>
      Number(b.situation === session.before) - Number(a.situation === session.before) ||
      Number(data.favorites.includes(b.id)) - Number(data.favorites.includes(a.id)));
    const selected = select.selectedIndex < 0 ? preferredCard : select.value;
    select.replaceChildren(...[suggested, ...cards].map(card => new Option(
      (data.favorites.includes(card.id) ? '★ ' : '') + card.title, card.id)));
    select.value = cards.some(card => card.id === selected) ? selected : '';
    renderCardPreview();
  }

  function renderCardPreview() {
    const choice = $('mood-card-choice').value;
    const [, title, reminder, action] = model.guides[session.before];
    const card = choice ? allCards().find(item => item.id === choice) : {id: 'mood-' + session.before, title, reminder, action};
    const preview = $('mood-card-preview');
    preview.replaceChildren();
    if (!card) return;
    const id = 'card:' + card.id;
    const control = button('采用建议', () => {
      if (session.methods.has(id)) session.methods.delete(id);
      else session.methods.set(id, {id, title: card.title});
      control.setAttribute('aria-pressed', session.methods.has(id));
    }, 'mood-chip');
    control.setAttribute('aria-pressed', session.methods.has(id));
    preview.append(node('p', card.reminder), node('p', card.action), control);
  }

  $('mood-guide-reflect').onclick = () => {
    if (!needsReflection(session.before)) {
      showResult();
      return;
    }
    const list = $('mood-event-reminders');
    const reminders = model.events[session.before].filter(([label]) => session.trigger.events.includes(label));
    list.replaceChildren(...reminders.map(([label, reminder]) => {
      const row = node('li');
      row.append(node('strong', label), document.createTextNode(' · ' + reminder));
      return row;
    }));
    list.hidden = !reminders.length;
    renderCardChoice();
    showStage('check');
  };
  $('mood-card-choice').onchange = renderCardPreview;
  $('mood-check-back').onclick = () => showStage('stable');
  $('mood-guide-assess').onclick = showResult;
  $('mood-result-back').onclick = () => {
    if (isGentle(session.before)) showStage('events');
    else showStage(needsReflection(session.before) ? 'check' : 'stable');
  };

  function showResult() {
    const gentle = isGentle(session.before);
    $('mood-result-assessment').hidden = gentle;
    $('mood-result-intro').hidden = !gentle;
    $('mood-result-intro').textContent = gentle ? model.guides[session.before][0] : '';
    showStage('result');
  }

  $('mood-guide-result').onsubmit = event => {
    event.preventDefault();
    const result = {
      ...session, completedAt: now(), date: model.today(), after: resultValue('mood-after'),
      calm: resultValue('mood-calm'), effect: resultValue('mood-effect'),
      methods: [...session.methods.values()]
    };
    if (!commit(draft => draft.sessions.push(result), 'mood-result-status')) return;
    showGuide(false);
    toast('本次调节已保存。');
  };

  $('mood-card-situation').append(new Option('任何情况', 'any'),
    ...model.states.map(state => new Option(model.stateText(state.id), state.id)),
    ...model.situations.map(situation => new Option(situation.label, situation.id)));

  function openCardForm(card = null) {
    editingCard = card;
    for (const field of ['title', 'reminder', 'action', 'situation']) {
      $('mood-card-' + field).value = card?.[field] ?? (field === 'situation' ? 'any' : '');
    }
    $('mood-card-form').hidden = false;
    report('mood-cards-status', '');
    $('mood-card-title').focus();
  }

  function closeCardForm() {
    editingCard = null;
    $('mood-card-form').hidden = true;
    $('mood-card-new').focus();
  }
  $('mood-card-new').onclick = () => openCardForm();
  $('mood-card-cancel').onclick = closeCardForm;
  $('mood-cards-open').onclick = () => {
    $('mood-card-form').hidden = true;
    report('mood-cards-status', '');
    renderCards();
    $('mood-cards-dialog').showModal();
  };
  $('mood-card-form').onsubmit = event => {
    event.preventDefault();
    const card = {id: editingCard?.id ?? newId()};
    for (const field of ['title', 'reminder', 'action', 'situation']) card[field] = $('mood-card-' + field).value.trim();
    if (!card.title || !card.reminder || !card.action) {
      report('mood-cards-status', '请填写标题、认知提醒和建议行动。', true);
      return;
    }
    if (commit(draft => update(draft.cards, editingCard, card), 'mood-cards-status')) closeCardForm();
  };

  function renderCards() {
    const list = $('mood-cards-list');
    list.replaceChildren();
    for (const card of allCards()) {
      const row = node('article', undefined, 'mood-row');
      row.append(node('strong', card.title),
        node('p', model.stateFor(card.situation)?.label ?? situationFor(card.situation)?.label ?? '任何情况', 'muted'),
        node('p', card.reminder, 'mood-note'), node('p', card.action, 'mood-note'));
      const actions = node('div', undefined, 'mood-row-actions');
      const favorite = button(data.favorites.includes(card.id) ? '已收藏' : '收藏', () => {
        const changed = commit(draft => {
          if (draft.favorites.includes(card.id)) draft.favorites = draft.favorites.filter(id => id !== card.id);
          else draft.favorites.push(card.id);
        }, 'mood-cards-status');
        if (changed) list.querySelector('[data-card-id="' + CSS.escape(card.id) + '"]')?.focus();
      });
      favorite.dataset.cardId = card.id;
      favorite.setAttribute('aria-pressed', data.favorites.includes(card.id));
      actions.append(favorite);
      if (!card.builtIn) {
        actions.append(button('编辑', () => openCardForm(card)), button('删除', () => {
          if (!window.confirm('删除这张调节卡片？')) return;
          if (commit(draft => {
            update(draft.cards, card, null);
            draft.favorites = draft.favorites.filter(id => id !== card.id);
          }, 'mood-cards-status')) {
            if (editingCard?.id === card.id) closeCardForm();
            else $('mood-card-new').focus();
          }
        }, 'text-button danger'));
      }
      row.append(actions);
      list.append(row);
    }
  }

  $('mood-clear').onclick = () => {
    if (!window.confirm('清除本机的全部心情记录、调节历史、暂存决定、自建卡片和收藏？')) return;
    try {
      localStorage.removeItem(model.KEY);
    } catch (error) {
      toast('清除失败。' + error.message, true);
      return;
    }
    render();
    setDecisionForm();
    toast('本机的心情数据已清除。');
  };

  function render() {
    try {
      data = model.read().data;
      readError = false;
    } catch (_) {
      data = model.empty();
      if (!readError) toast('心情数据读取失败，可在「我的」导出原始备份。', true);
      readError = true;
    }
    const current = now();
    lastState = data.entries.reduce((latest, entry) => {
      return entry.createdAt <= current && (!latest || entry.createdAt >= latest.createdAt) ? entry : latest;
    }, null)?.state ?? null;
    renderRecent();
    renderSessions();
    renderDecisions();
    chart.render(data.entries);
    renderShortcuts();
    if (!$('mood-guide-check').hidden) renderCardChoice();
    if ($('mood-cards-dialog').open) renderCards();
  }

  window.addEventListener('storage', event => {
    if ((event.key === model.KEY || event.key === null) && !$('mood').hidden) render();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !$('mood').hidden) render();
  });
  window.PawMood = {render};
})();
