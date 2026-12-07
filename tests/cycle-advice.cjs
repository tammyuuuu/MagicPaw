const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const window = {};
const context = vm.createContext({window});
for (const file of ['cycle-data.js', 'cycle-advice.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
}

const {forDay} = window.PawCycleAdvice;
const date = '2026-12-07';
const days = [date, '2026-12-08', '2026-12-09'];
const stages = ['period', 'follicular', 'ovulation', 'luteal'];
const categories = ['diet', 'activity', 'sleep', 'emotion'];
for (const stage of [...stages, undefined]) {
  const copies = days.map(day => forDay(day, stage));
  assert.deepEqual(Object.keys(copies[0]), categories);
  for (const category of categories) {
    const texts = copies.map(copy => copy[category]);
    assert(texts.every(text => text.length));
    assert.equal(new Set(texts).size, 3, stage + ' rotates ' + category + ' across dates');
  }
  assert.deepEqual(forDay(date, stage), copies[0], 'refreshing the same day preserves the text');
}
assert.equal(new Set(stages.map(stage => forDay(date, stage).diet)).size, stages.length);

const general = forDay(date);
const state = {bodyFeeling: '不适', energy: '充沛', symptoms: ['腹痛', '腹胀']};
const personal = forDay(date, 'follicular', state, '好难受');
assert.match(personal.diet, /腹胀/);
assert.match(personal.activity, /疼痛/);
assert.match(personal.emotion, /不好受|信任/);
for (const stage of [...stages, undefined]) {
  assert.deepEqual(forDay(date, stage, state, '好难受'), personal, 'recorded experience takes precedence');
}
assert.notEqual(forDay(date, undefined, {bodyFeeling: '不适'}).activity, general.activity);
assert.notEqual(forDay(date, undefined, {energy: '偏低'}).sleep, general.sleep);
assert.notEqual(forDay(date, undefined, {}, '过度兴奋').sleep, general.sleep);
assert.equal(forDay(date, 'period', {moods: ['焦虑']}).emotion, forDay(date, 'period').emotion);
assert.equal(forDay(date, 'period', {}, '不爽').emotion, personal.emotion);
assert.notEqual(forDay(date, 'period', {moods: ['焦虑']}, '开心').emotion, personal.emotion);
assert.deepEqual(forDay(date, undefined, {note: '随手记'}), general);
assert(forDay('1969-12-31', 'period').diet);
console.log('PASS phase libraries, stable date rotation, actual state priority, and fallback advice');
