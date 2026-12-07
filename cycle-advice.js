(() => {
  'use strict';

  const {daysBetween} = window.PawCycleData;
  const categories = ['diet', 'activity', 'sleep', 'emotion'];
  // Stage copy offers general self-care. Activity intensity and emotional support follow recorded experience.
  const byPhase = {
    period: {
      diet: ['均衡进餐，可搭配豆类或深绿叶菜。', '正餐可搭配豆腐、全谷物和蔬菜。', '可按口味搭配富含铁的食物，例如扁豆或瘦肉。'],
      activity: ['按舒适度选择平时的活动。', '愿意活动时，可选散步或轻柔拉伸。', '按照平时的节奏活动，中途可停下来休息。'],
      sleep: ['给今晚的睡眠留足时间。', '睡前留一小段时间慢下来。', '尽量维持平常的起床时间。'],
      emotion: ['给日程留一点可以调整的空间。', '问问自己今天需要什么支持。', '如果想独处或找人聊聊，都可以。']
    },
    follicular: {
      diet: ['按饥饱感安排三餐，可搭配全谷物和蔬菜。', '选一餐搭配豆类、蛋或鱼等蛋白质来源。', '喝水方便时随手补水，三餐照常吃。'],
      activity: ['按今天的体力选择喜欢的活动。', '可以走一段喜欢的路，速度以舒服为准。', '有运动计划的话，按平时的节奏开始。'],
      sleep: ['尽量规律起床，晚上按困意入睡。', '如果方便，白天到户外接触自然光。', '睡前可以把手机放到伸手够不到的地方。'],
      emotion: ['留意今天哪件小事让你舒服。', '按自己的节奏挑一件想做的小事。', '有想法时，可简单记下当下的感受。']
    },
    ovulation: {
      diet: ['选喜欢的蔬果，搭配主食和蛋白质。', '外出时可带水，按口渴感补水。', '忙碌时也给正餐留一点时间。'],
      activity: ['按平时习惯活动，强度随舒适度调整。', '选一种喜欢的活动，也可以把它拆成短段。', '按当下体力决定走多久、做多少。'],
      sleep: ['保持平常的睡前节奏。', '临睡前把灯光调暗，留些安静时间。', '如果午后喝咖啡会影响睡眠，可把它提前。'],
      emotion: ['留意此刻需要独处还是陪伴。', '给自己留个短暂的停顿，感受现在的状态。', '可随手记下一件今天想记住的事。']
    },
    luteal: {
      diet: ['保持三餐均衡，按饥饱感调整份量。', '可以提前备好一份容易准备的正餐。', '如果一顿吃太多会不舒服，可把份量分开。'],
      activity: ['选择今天觉得舒适的活动。', '有平时的训练计划，可以按体感调整节奏。', '可选散步或熟悉的运动，途中随时调整。'],
      sleep: ['睡前放松，给睡眠留足时间。', '今晚可安排一段安静的睡前时间。', '如果担心明天的事，可以先把待办写下来。'],
      emotion: ['忙的时候也可给自己一小段休息。', '想放松时，可试试慢呼吸。', '有需要时，和信任的人说说近况。']
    },
    general: {
      diet: ['均衡进餐，按需要补水。', '正餐可搭配主食、蛋白质和蔬菜。', '按饥饱感安排一顿喜欢的饭。'],
      activity: ['按今天的体力安排活动。', '愿意活动时，可选一段舒适的散步。', '可以把活动分成几小段。'],
      sleep: ['给睡眠留足时间。', '尽量保持平常的起床时间。', '睡前给自己留一段安静时间。'],
      emotion: ['留意自己的感受。', '留一点时间给喜欢的事。', '需要时可以向信任的人开口。']
    }
  };

  const byFeeling = {
    bloating: {
      diet: ['腹胀时可试试少量多餐，选自己吃着舒服的食物。', '腹胀时可以把一餐分开吃，按舒适度调整份量。']
    },
    pain: {
      activity: ['今天有疼痛，可先休息。舒服时再试短距离散步。', '疼痛时先减轻活动量，感觉舒服后再恢复。'],
      sleep: ['疼痛时可留足休息时间，选舒服的姿势入睡。', '今晚可把安排放轻一些，为休息留出时间。']
    },
    uncomfortable: {
      activity: ['今天感觉不适，可以先休息，舒服时再活动。', '不适时可把活动缩短，随时停下来休息。'],
      emotion: ['今天身体不适，可给日程留些缓冲。', '感到不适时可以告诉身边的人你需要什么。']
    },
    tired: {
      diet: ['精力有限时，可选容易准备的均衡一餐。', '可以先吃一顿简单的饭，例如主食搭配蛋和蔬菜。'],
      activity: ['今天精力偏低，可以缩短活动时间，或先休息。', '觉得疲倦时，把活动拆短，按体力决定是否继续。'],
      sleep: ['今天觉得累，可为今晚留足睡眠时间。', '今天精力有限，可以早点开始睡前放松。']
    },
    steady: {
      activity: ['按现在的体感维持平常的活动节奏。', '选一种熟悉的活动，途中留意自己的体感。']
    },
    distressed: {
      sleep: ['如果脑子停不下来，可把挂心的事写下来，留到明天。', '睡前可以安排一段让自己安静下来的时间。'],
      emotion: ['今天感觉不好受，可以先缓一缓，再处理费力的事。', '如果愿意，可找信任的人说说感受，或先试几次舒缓呼吸。']
    },
    excited: {
      sleep: ['如果睡前还很兴奋，可以调暗灯光，做些安静的事。', '可用熟悉的睡前流程慢慢收尾，比如阅读或听轻音乐。'],
      emotion: ['可以留住这份好心情，也给自己留点安静下来的时间。', '想做的事很多时，可以先挑一件，其他记下来慢慢做。']
    },
    settled: {
      emotion: ['可以留一点时间给让你放松的小事。', '如果愿意，记下今天还不错的一刻。']
    },
    observed: {
      emotion: ['如果愿意，可以补记身体变化和平时的差别。', '给自己一点时间留意身体变化，按需要调整安排。']
    }
  };

  function forDay(date, phase, entry = {}, mood) {
    const symptoms = new Set(entry.symptoms);
    const legacyMood = new Set(entry.moods);
    const pain = ['腹痛', '腰痛', '腰酸', '头痛', '乳房胀痛'].some(value => symptoms.has(value));
    const upset = mood ? ['好难受', '一般不爽'].includes(mood) :
      ['焦虑', '低落', '悲伤', '生气', '烦躁', '敏感'].some(value => legacyMood.has(value));
    const settled = mood ? ['开心', '无事发生'].includes(mood) :
      ['开心', '放松', '平静'].some(value => legacyMood.has(value));
    const activeRules = [
      [symptoms.has('腹胀'), 'bloating'],
      [pain, 'pain'],
      [entry.energy === '偏低' || symptoms.has('疲劳'), 'tired'],
      [upset, 'distressed'],
      [mood === '过度兴奋', 'excited'],
      [settled, 'settled'],
      [entry.bodyFeeling === '不适', 'uncomfortable'],
      [entry.bodyFeeling || entry.energy, 'steady'],
      [symptoms.size, 'observed']
    ];
    // Discomfort takes priority for activity. Reported mood takes priority for emotional support.
    const pools = activeRules.filter(([applies]) => applies).map(([, key]) => byFeeling[key]);
    const fallback = byPhase[phase] || byPhase.general;
    const day = daysBetween('1970-01-01', date);
    return Object.fromEntries(categories.map(category => {
      const options = pools.find(pool => pool[category])?.[category] || fallback[category];
      return [category, options[((day % options.length) + options.length) % options.length]];
    }));
  }

  window.PawCycleAdvice = {forDay};
})();
