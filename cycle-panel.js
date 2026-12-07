(() => {
  'use strict';

  const model = window.PawCycleData;
  const $ = name => document.getElementById('cycle-' + name);
  const phases = {
    period: {
      label: '月经期',
      info: '雌激素和孕酮水平下降后，子宫内膜脱落并出血，通常持续 2–7 天。圆环使用实录起止日。',
      feelings: '有些人会腹部痉挛、疲倦或想多休息，情绪也可能随身体不适起伏。',
      advice: ['正常进餐，可搭配豆类、深绿叶菜等含铁食物。', '感觉舒服时可散步或轻柔拉伸。', '给自己留足睡眠时间。', '感到不适时，可以给日程多留一些余地。']
    },
    follicular: {
      label: '卵泡期',
      info: '卵泡继续发育，雌激素逐渐升高，子宫内膜重新增厚。圆环从实际经期结束后显示这一阶段。',
      feelings: '出血结束后，有些人的不适减轻、精力或心情回稳，也可能感受不到明显变化。',
      advice: ['保持三餐均衡，按饥饱感调整。', '按体力选择平时喜欢的活动。', '尽量保持固定的起床时间。', '给自己片刻停顿，留意今天的感受。']
    },
    ovulation: {
      label: '排卵期',
      info: '黄体生成素（LH）升高后，卵巢可能释放卵子。圆环标出预计排卵日，易孕窗口涵盖更长的一段日期。',
      feelings: '分泌物有时会更清滑，少数人会短暂下腹不适。精力和情绪可能与平时相同。',
      advice: ['照常均衡饮食和补水。', '根据身体舒适度选择运动。', '维持平常的作息。', '如愿意，可以简单记下身体变化。']
    },
    luteal: {
      label: '黄体期',
      info: '排卵后形成的黄体会分泌孕酮，基础体温有时略升。没有怀孕时，激素水平在下一次月经前下降。',
      feelings: '临近经期时，有些人会腹胀、乳房胀痛、疲倦或更敏感，也有人没有明显变化。',
      advice: ['保持饮食均衡，胀时可以试试少量多餐。', '可选散步或其他舒适的活动。', '为睡前放松和充足睡眠留出时间。', '心情有起伏时，可试试慢呼吸，或和信任的人聊聊。']
    }
  };
  const general = {
    feelings: '还没有足够信息判断今天的阶段。可以按实际感受记录身体、精力和心情。',
    info: '阶段由经期历史和可用的身体信号推算。你可点击圆环的阶段图例了解各阶段。',
    advice: ['照常均衡饮食和补水。', '按今天的体力活动。', '留足休息和睡眠时间。', '留一点时间感受自己的状态。']
  };
  const fields = {symptoms: '症状', moods: '心情', mucus: '分泌物'};
  const windows = {period: '实际经期', before: '实录经期前 5 天'};

  function append(parent, tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
  }

  function renderList(target, items) {
    target.replaceChildren();
    for (const [label, description] of items) {
      append(target, 'dt', label);
      append(target, 'dd', description);
    }
  }

  function renderLines(target, lines) {
    target.replaceChildren();
    for (const line of lines) append(target, 'li', line);
  }

  function compareDays(from, to) {
    const difference = model.daysBetween(from, to);
    return difference === 0 ? '同日' : (difference > 0 ? '晚 ' : '早 ') + Math.abs(difference) + ' 天';
  }

  function signalLines(summary, entry, now, format) {
    const {current, forecast, patterns} = summary;
    if (!current) return ['记录经期后，可按周期对照身体信号。'];
    const {rise, multipleRises, latestLH, lastPositive, reference} = current.signals;
    const baseline = current.baselineOvulation?.day;
    const lines = [];
    if (latestLH) lines.push('最近一次试纸为' + latestLH[1].lh + '（' + format(latestLH[0]) + '）。');
    if (rise) lines.push(format(rise) + '起记录到连续体温升高。');
    else if (multipleRises) lines.push('出现多段体温升高，暂无法选出参考日期。');
    if (reference) {
      lines.push('两项信号在时间上吻合，排卵参考日 ' + format(reference) +
        (baseline ? '，与日期模型相比为' + compareDays(baseline, reference) : '') + '。');
      if (forecast && !current.ovulation) lines.push('参考日已超出预计周期，暂不绘制该阶段。');
    } else if (rise || lastPositive) {
      if (baseline && lastPositive) {
        const difference = model.daysBetween(lastPositive, baseline);
        lines.push('预计排卵日处于最近一次试纸阳性后 1–2 天的范围' +
          (difference === 1 || difference === 2 ? '内' : '外') + '。');
      }
      lines.push('暂未形成可交叉核对的信号组合，阶段暂不校准。');
    } else if (!lines.length) {
      lines.push('尚无可交叉核对的体温与试纸记录。身体信号可按需选填。');
    }
    if (entry.mucus && ['蛋清样', '水样'].includes(entry.mucus) && current.ovulation) {
      const {start, end} = current.ovulation;
      lines.push('今天的' + entry.mucus + '分泌物落在预计易孕窗口' +
        (start <= now && now <= end ? '内' : '外') + '，作为辅助观察。');
    }
    const todayWindow = model.phase(summary, now) === 'period' ? 'period' :
      forecast && model.daysBetween(now, forecast.start) >= 1 && model.daysBetween(now, forecast.start) <= 5 ? 'before' : '';
    const repeated = patterns.filter(pattern => pattern.window === todayWindow &&
      [entry[pattern.key]].flat().includes(pattern.item));
    if (repeated.length) lines.push('今天记录的' + repeated.map(pattern => pattern.item).join('、') +
      '也曾在' + windows[todayWindow] + '重复出现。');
    if (current.lutealOffset) {
      const offset = current.lutealOffset + ' 天';
      lines.push(forecast && forecast.start !== current.baseline?.start
        ? '按本次双信号和个人参考间隔 ' + offset + '更新预计经期至 ' + format(forecast.start) + '。'
        : '历次双信号参考日至下次经期的个人间隔估计为 ' + offset + '。');
    }
    return lines;
  }

  function reportDateError(records, actualKey, predictedKey) {
    const paired = records.filter(row => row[actualKey] && row[predictedKey] &&
      row[actualKey] > row.createdOn);
    if (!paired.length) return '';
    const total = paired.reduce((sum, row) => sum + Math.abs(model.daysBetween(row[predictedKey], row[actualKey])), 0);
    return paired.length + ' 个周期，平均绝对偏差 ' + (total / paired.length).toFixed(1) + ' 天。';
  }

  function renderReport(summary, predictions, format) {
    const report = $('prediction-report');
    report.replaceChildren();
    const saved = Object.entries(predictions).sort(([a], [b]) => b.localeCompare(a));
    const replay = summary.cycles.filter(cycle => cycle.nextStart && cycle.baseline)
      .map(cycle => ({start: cycle.start, createdOn: cycle.period.end, nextStart: cycle.baseline.start, actualNextStart: cycle.nextStart}));
    append(report, 'p', '首次预计经期与实录 · ' +
      (reportDateError(saved.map(([, row]) => row), 'actualNextStart', 'nextStart') || '暂无可配对结果。'));
    append(report, 'p', '历史回测 · ' + (reportDateError(replay, 'actualNextStart', 'nextStart') || '暂无可回测周期。'));
    append(report, 'p', '首次预计排卵与双信号参考日 · ' +
      (reportDateError(saved.map(([, row]) => row), 'referenceOvulation', 'ovulationDay') || '暂无可配对结果。'));
    if (saved.length) {
      append(report, 'h4', '近期首次预测');
      const list = document.createElement('ul');
      list.className = 'cycle-analysis-lines';
      const cycles = new Map(summary.cycles.map(cycle => [cycle.start, cycle]));
      for (const [start, row] of saved.slice(0, 6)) {
        const actual = row.actualNextStart;
        const forecastRange = format(row.nextStart, true) + (row.nextEnd && row.nextEnd !== row.nextStart ?
          '至' + format(row.nextEnd, row.nextEnd.slice(0, 4) !== row.nextStart.slice(0, 4)) : '');
        const outcome = !cycles.has(start) ? '原周期已更正' : !actual ? '等待下次经期实录' :
          '实录开始 ' + format(actual, true) + (actual > row.createdOn ?
            '（起始偏差 ' + compareDays(row.nextStart, actual) + '）' : '（开始日期早于或等于保存日）');
        append(list, 'li', format(row.createdOn, true) + '保存 · 预计经期 ' + forecastRange + ' · ' + outcome);
        if (row.ovulationDay) append(list, 'li', '当时预计排卵 ' + format(row.ovulationDay, true) +
          (row.referenceOvulation ? ' · 双信号参考 ' + format(row.referenceOvulation, true) : ' · 等待双信号参考'));
      }
      report.append(list);
    }
    if (replay.length) {
      append(report, 'h4', '近期回测明细');
      const list = document.createElement('ul');
      list.className = 'cycle-analysis-lines';
      for (const row of replay.slice(-6).reverse()) {
        append(list, 'li', format(row.start, true) + '起 · 回测 ' + format(row.nextStart) +
          ' · 实录 ' + format(row.actualNextStart) + '（' + compareDays(row.nextStart, row.actualNextStart) + '）');
      }
      report.append(list);
    }
    append(report, 'p', '历史回测使用各周期开始前的间隔和已记录的出血日期重算，包含后来补录的日期。排卵参考日来自体温与试纸的时间对照，仍为估计。');
  }

  function render(summary, data, selected, now, format) {
    const stage = model.stageFor(summary, now);
    const copy = phases[stage?.kind] || general;
    $('state-stage').textContent = stage ? (stage.estimated ? '预计' : '实录') + copy.label : '阶段待推算';
    $('state-feelings').textContent = copy.feelings;
    $('state-hormones').textContent = copy.info;
    renderList($('state-advice'), ['饮食', '运动', '睡眠', '情绪'].map((label, index) => [label, copy.advice[index]]));

    const entry = selected <= now ? data?.entries[selected] || {} : {};
    $('record-heading').textContent = selected === now ? '今日记录' : '当日记录';
    $('record-date').textContent = format(selected, selected.slice(0, 4) !== now.slice(0, 4));
    const items = !data ? [['状态', '经期数据读取失败。']] : selected > now ? [['状态', '未来日期可查看预测。']] :
      [['身体症状', entry.symptoms?.join('、') || '未记录'], ['心情', entry.moods?.join('、') || '未记录']];
    const signals = [entry.temperature !== undefined && entry.temperature.toFixed(2) + ' °C',
      entry.lh && '试纸' + entry.lh, entry.mucus && entry.mucus + '分泌物'].filter(Boolean);
    if (signals.length) items.push(['身体信号', signals.join('、')]);
    if (entry.note) items.push(['备注', entry.note]);
    renderList($('record-items'), items);
    $('quick-actions').hidden = !data || selected > now;
    renderLines($('analysis-lines'), data ? signalLines(summary, data.entries[now] || {}, now, format) : ['经期数据读取失败。']);
    renderLines($('personal-patterns'), summary.patterns.length ? summary.patterns.map(pattern =>
      windows[pattern.window] + ' · ' + pattern.item + '（' + pattern.count + '／' + pattern.recorded +
        ' 个有' + fields[pattern.key] + '记录的周期）') : ['至少在两个已结束周期的同一时段有重复记录，才显示个人规律。']);
    if (!data) $('prediction-report').textContent = '经期数据读取失败。';
    else renderReport(summary, data.predictions || {}, format);
  }

  window.PawCyclePanel = {phases, render};
})();
