(() => {
  'use strict';

  const KEY = 'paw-mood-v1';
  const {today, shift, validDate} = window.PawCycleData;
  const states = [
    {id: 'distressed', label: '好难受', mark: 'M5 5l6 6m0-6-6 6'},
    {id: 'unhappy', label: '一般不爽', mark: 'M4 8h8'},
    {id: 'neutral', label: '无事发生', mark: 'M11.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0'},
    {id: 'happy', label: '开心', mark: 'M4 6l4 4 4-4'},
    {id: 'excited', label: '过度兴奋', mark: 'M4 8h8M8 4v8'}
  ];
  const stateFor = id => states.find(state => state.id === id);
  const stateText = id => stateFor(id).label;
  function symbolNode(id) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('class', 'mood-symbol');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', stateFor(id).mark);
    svg.append(path);
    return svg;
  }
  const dateOf = time => {
    const date = new Date(time);
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((part, i) => String(part).padStart(i ? 2 : 4, '0')).join('-');
  };
  const situations = [
    ['angry', '我很生气', '先给回应留点时间', '感到受伤，并不代表对方一定有过错。', '先把想说的话留在草稿里。等缓下来，再挑一句最想表达的话。'],
    ['waiting', '我不喜欢等待', '给等待划一个小段', '眼下的等待，还不能说明最后的结果。', '定一个下次查看的时间。先去倒杯水，或做完手边的一件小事。'],
    ['rejected', '我感到被拒绝', '把这件事放回原处', '一次负面反馈不代表整体的否定。眼下的一次选择也不代表长期偏好。', '用一句话记下对方实际说了什么。等有余力时，再决定要不要问清楚。'],
    ['loss', '我害怕失去', '先回到今天', '不必为了尚未发生的损失提前承担痛苦。', '看看现在有什么是确定的。只选一件今天做得到的小事。'],
    ['thinking', '我想得太多了', '允许问题先放一放', '可以暂时没有答案，也可以不喜欢某个结果而不急着重新评价整段关系。', '记下反复出现的那个问题，约个稍晚的时间再看。'],
    ['burden', '我感到亏欠或负担', '分清感谢和承诺', '对方的自愿付出，不自动构成我的债务。', '想一想自己实际答应了什么。可以先道谢，等有余力时再决定怎么回应。'],
    ['rough', '我的整体情绪状态不好', '先照顾眼前的需要', '此刻很难受，可以先照顾自己，晚一点再考虑长期决定。', '喝点水，吃点东西，或者去安静的地方坐一会儿。'],
    ['unsure', '我暂时不知道怎么了', '留一点空白', '暂时说不清，也可以先休息。', '留意身体哪里最紧。放松那一处，或者换个舒服的姿势。']
  ].map(([id, label, title, reminder, action]) => ({id, label, title, reminder, action}));
  const guides = {
    distressed: ['先停一下，把重要决定留到缓过来之后。', '先照顾自己', '现在很难受，可以先让自己舒服一点。', '暂停当前互动，找个安静的地方待一会儿。'],
    unhappy: ['先从让你不舒服的事里退一步。', '把事情和感受分开', '可以不喜欢这个结果，再决定要不要回应。', '用一句话记下发生了什么，等想清楚再回复。'],
    neutral: ['留一点时间，看看现在需要什么。', '做一件眼前的小事', '今天平平淡淡，也可以照自己的节奏过。', '挑一件顺手的小事，做完就可以停。'],
    happy: ['可以先停一下，留意此刻让你开心的事。', '留住一点开心', '这份开心值得感受，也可以慢慢享受。', '记下一件想记住的小事，或和熟悉的人分享。'],
    excited: ['先放慢一点，把重要承诺和决定留到缓下来之后。', '让节奏慢下来', '有好点子可以先记着，等缓下来再决定。', '把想做的事写下来，先挑一件小事，其他晚些再看。']
  };
  const methods = [
    {id: 'breathe', title: '慢一点呼吸', action: '轻轻吸气，慢慢呼气，按舒服的节奏重复几次。'},
    {id: 'sleep', title: '先睡一觉', action: '把手边的事放一放，找个安静舒服的地方躺一会儿。'},
    {id: 'hot-drink', title: '喝杯热的', action: '倒一杯温水或热饮，等到温度合适，慢慢喝几口。'},
    {id: 'exercise', title: '运动一下', action: '做几次轻柔的伸展，或活动一下肩膀和手脚。'},
    {id: 'go-out', title: '出门散心', action: '去附近熟悉的地方走一小段，看看周围的景物。'},
    {id: 'buy-food', title: '买一份食物', action: '选一份想吃的东西，找个舒服的地方慢慢吃。'}
  ];
  const events = {
    distressed: [
      ['被拒绝或冷落', '这一次的回应不代表别人对你的整体看法。'],
      ['感到愤怒', '先分清发生了什么，以及你希望什么有所改变。'],
      ['害怕失去', '区分已经发生的事和还在担心的可能。'],
      ['遭遇挫折', '这一次没成功，只说明这一次遇到了困难。'],
      ['感到孤独', '此刻缺少陪伴，可以先想想今天能联系谁。'],
      ['身心疲惫', '累的时候，先把需要判断的事放一放。'],
      ['压力太大', '挑出眼下最紧要的一件，其他的晚些再看。']
    ],
    unhappy: [
      ['期待落空', '可以失望，同时把这次结果和以后的可能分开。'],
      ['不喜欢等待', '等待只说明结果还没来，可以定个时间再查看。'],
      ['被打扰了', '可以给自己留一点空间，再决定怎么说清需要。'],
      ['事情不顺利', '只看眼前卡住的这一步，下一步可以小一点。'],
      ['想得太多', '把还没有答案的问题先记下来，给自己一点休息时间。'],
      ['感到亏欠或负担', '分清你答应过的事和别人自愿做的事。'],
      ['身体不舒服', '先看看身体需要什么，其他事可以稍后再想。']
    ],
    neutral: ['普通的一天', '享受独处', '忙自己的事', '没有特别的感受'].map(label => [label]),
    happy: ['愉快的相处', '收到好消息', '完成了一件事', '获得认可', '享受美食', '做了喜欢的事'].map(label => [label]),
    excited: ['强烈的情感反馈', '取得重要成果', '对未来充满期待', '想法特别多', '行动欲望强烈',
      '消费冲动', '难以入睡'].map(label => [label])
  };
  const coolMethods = [
    {id: 'cool-rest', title: '休息一会儿', action: '放下手边的事，找个舒服的地方坐一会儿。'},
    {id: 'cool-stimulation', title: '减少刺激', action: '把声音和灯光调低一点，给自己几分钟安静时间。'},
    {id: 'cool-spending', title: '暂缓消费', action: '先把想买的东西列下来，等缓一缓再决定。'}
  ];
  const empty = () => ({entries: [], sessions: [], decisions: [], cards: [], favorites: []});
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const text = (value, max) => typeof value === 'string' && value.length <= max;
  const filled = (value, max) => text(value, max) && Boolean(value.trim());
  const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value;
  const situation = value => situations.some(item => item.id === value);
  const rating = (value, options) => value === null || options.includes(value);
  const unique = values => new Set(values).size === values.length;
  const collection = (items, isValid) => Array.isArray(items) &&
    items.every(item => object(item) && filled(item.id, 110) && isValid(item)) &&
    unique(items.map(item => item.id));

  function validate(data) {
    if (!object(data) ||
        !collection(data.entries, entry => timestamp(entry.createdAt) && validDate(entry.date) &&
          stateFor(entry.state) && text(entry.note, 1000)) ||
        !collection(data.sessions, session => timestamp(session.startedAt) && timestamp(session.completedAt) &&
          validDate(session.date) && (session.situation === undefined ? stateFor(session.before) : situation(session.situation)) &&
          (session.before === null || stateFor(session.before)) && (session.after === null || stateFor(session.after)) &&
          (session.trigger === undefined || (object(session.trigger) && Array.isArray(session.trigger.events) &&
            session.trigger.events.length <= 7 && session.trigger.events.every(event => filled(event, 40)) &&
            unique(session.trigger.events) && typeof session.trigger.noCause === 'boolean' &&
            (!session.trigger.noCause || session.trigger.events.length === 0) && text(session.trigger.note, 500))) &&
          rating(session.calm, ['yes', 'partly', 'no']) && rating(session.effect, ['yes', 'partly', 'no']) &&
          collection(session.methods, method => filled(method.title, 60))) ||
        !collection(data.decisions, decision => timestamp(decision.createdAt) && filled(decision.action, 500) &&
          stateFor(decision.state)) ||
        !collection(data.cards, card => filled(card.title, 60) && (card.situation === 'any' || situation(card.situation) || stateFor(card.situation)) &&
          filled(card.reminder, 240) && filled(card.action, 240)) ||
        data.cards.some(card => situation(card.id)) ||
        !Array.isArray(data.favorites) || !unique(data.favorites) ||
        data.favorites.some(id => !situation(id) && !data.cards.some(card => card.id === id))) {
      throw Error('心情数据格式异常');
    }
    return data;
  }

  function read() {
    const raw = localStorage.getItem(KEY);
    return {raw, data: raw === null ? empty() : validate(JSON.parse(raw))};
  }

  function save(data, expectedRaw) {
    const next = JSON.stringify(validate(data));
    if (localStorage.getItem(KEY) !== expectedRaw) throw Error('心情数据已在另一窗口更新，请重试。');
    if (next !== expectedRaw) localStorage.setItem(KEY, next);
  }

  function latestByDate(entries, at = new Date().toISOString()) {
    const days = new Map();
    for (const entry of entries) {
      const previous = days.get(entry.date);
      if (entry.createdAt <= at && (!previous || entry.createdAt >= previous.createdAt)) days.set(entry.date, entry);
    }
    return days;
  }

  function toggleDayMood(date, state, expected) {
    const {data, raw} = read();
    const current = latestByDate(data.entries).get(date);
    if (JSON.stringify(current) !== JSON.stringify(expected)) throw Error('这天的心情已更新，请重试。');
    if (current) {
      const index = data.entries.indexOf(current);
      if (current.state === state) data.entries.splice(index, 1);
      else data.entries[index] = {...current, state};
    } else {
      const createdAt = date === today() ? new Date().toISOString() : new Date(date + 'T12:00:00').toISOString();
      const id = window.crypto.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2);
      data.entries.push({id, createdAt, date, state, note: ''});
    }
    save(data, raw);
  }

  window.PawMoodData = {KEY, states, stateFor, stateText, symbolNode, dateOf, situations, guides, methods, coolMethods,
    events, empty, validate, read, save, today, shift, latestByDate, toggleDayMood};
})();
