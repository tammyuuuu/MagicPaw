// Run with node tests/cycle-model.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../cycle-data.js'), 'utf8'), {window});
const {summarize, shift, predictionHistory, validate} = window.PawCycleData;

const starts = Array.from({length: 6}, (_, index) => shift('2026-07-01', 29 * index));
const periods = starts.map(start => ({start, end: shift(start, 4)}));
const current = starts.at(-1);
const expected = shift(current, 29);
const reference = shift(current, 20);
const late = shift(current, 24);

function pairedSignals(reference, entries) {
  for (let offset = -5; offset <= 3; offset++) {
    const date = shift(reference, offset);
    entries[date] = {...entries[date], temperature: offset > 0 ? 36.6 : 36.35};
  }
  entries[shift(reference, -1)].lh = '阳性';
}

const entries = {};
for (const start of starts.slice(0, 3)) {
  pairedSignals(shift(start, 17), entries);
  entries[shift(start, 27)] = {symptoms: ['腹胀'], moods: ['敏感'], mucus: '黏稠'};
  entries[shift(start, 28)] = {symptoms: ['腹胀']};
}

const data = {periods, entries};
assert.equal(summarize({periods: periods.slice(0, 2), entries}, late).forecast, null);
const early = shift(current, 6);
const earlySummary = summarize(data, early);
assert.equal(earlySummary.forecast.start, expected);
assert.equal(earlySummary.current.lutealOffset, 12);
assert.equal(earlySummary.current.ovulation.day, shift(expected, -12));
assert.equal(earlySummary.cycles[0].baseline, null);
assert.equal(earlySummary.cycles[2].baseline.start, starts[3]);
assert.equal(earlySummary.cycles[2].lutealOffset, null, 'replay excludes signals from its own and later cycles');
const recurring = earlySummary.patterns.find(pattern => pattern.item === '腹胀');
assert(!earlySummary.patterns.some(pattern => pattern.key === 'moods'), 'legacy cycle moods are retained without contributing to patterns');
assert.equal(recurring.count, 3, 'two days in one cycle count once');
assert.equal(recurring.recorded, 3, 'missing days do not count as symptom absence');
const dailyMoods = new Map();
for (const start of starts.slice(0, 2)) {
  const date = shift(start, 27);
  entries[date] = {...entries[date], bodyFeeling: '不适', energy: '偏低', note: '休息了一会儿'};
  dailyMoods.set(date, '开心');
}
const withState = summarize(data, early, dailyMoods);
assert.equal(withState.forecast.start, earlySummary.forecast.start);
assert.equal(withState.current.ovulation.day, earlySummary.current.ovulation.day);
for (const [key, item] of [['bodyFeeling', '不适'], ['energy', '偏低'], ['sharedMood', '开心']]) {
  const pattern = withState.patterns.find(pattern => pattern.key === key);
  assert.equal(pattern.item, item);
  assert.equal(pattern.count, 2);
  assert.equal(pattern.recorded, 2);
}

const first = predictionHistory(undefined, earlySummary, early);
assert.equal(first[current].createdOn, early);
assert.equal(first[current].nextStart, expected);
assert.equal(first[current].nextEnd, shift(expected, 4));
assert.equal(first[current].ovulationDay, shift(expected, -12));
assert.equal(first[current].fertile.end, shift(expected, -11));
assert.equal(predictionHistory(first, earlySummary, shift(early, 1)), first, 'capture only once');
assert.equal(predictionHistory(undefined, summarize(data, expected), expected), undefined, 'no retroactive first forecasts');

entries[reference] = {symptoms: ['腹胀', '头痛'], moods: ['低落'], mucus: '蛋清样', temperature:36.9};
assert.equal(summarize(data, late).forecast.start, expected, 'subjective records and one temperature leave the forecast alone');
entries[reference].lh = '阳性';
assert.equal(summarize(data, late).forecast.start, expected, 'an isolated positive test does not calibrate');
delete entries[reference].lh;
pairedSignals(reference, entries);
const positive = shift(reference, -1);
delete entries[positive].lh;
assert.equal(summarize(data, late).current.ovulation.day, shift(expected, -12), 'BBT alone does not calibrate');
entries[positive].lh = '阳性';
const incomplete = summarize(data, shift(reference, 2));
assert.equal(incomplete.current.signals.reference, null, 'future measurements are excluded');
const calibrated = summarize(data, late);
assert.equal(calibrated.current.signals.reference, reference);
assert.equal(calibrated.current.ovulation.day, reference);
assert.equal(calibrated.forecast.start, shift(reference, 12));
assert.equal(calibrated.current.baseline.start, expected);
assert.equal(summarize(data, late).cycles[2].baseline.start, earlySummary.cycles[2].baseline.start);

const recordedStart = shift(expected, 4);
const completed = {periods:[...periods, {start:recordedStart, end:null}], entries};
const actual = predictionHistory(first, summarize(completed, recordedStart), recordedStart);
assert.equal(actual[current].nextStart, expected, 'calibration leaves the saved first forecast intact');
assert.equal(actual[current].actualNextStart, recordedStart);
assert.equal(actual[current].referenceOvulation, reference);
assert.equal(actual[current].ovulationDay, shift(expected, -12));
assert.equal(window.PawCycleData.phase(summarize(completed, recordedStart), recordedStart), 'period');
validate({...completed, predictions: actual});
assert.throws(() => validate({...data, entries:{[late]:{temperature:'36.45'}}}), /每日经期记录/);
assert.throws(() => validate({...data, predictions:{[current]:{createdOn:early, nextStart:early}}}), /预测历史/);

const correctedStart = shift(recordedStart, 1);
const corrected = {...completed, periods:[...periods, {start:correctedStart, end:null}]};
const afterCorrection = predictionHistory(actual, summarize(corrected, correctedStart), correctedStart);
assert.equal(afterCorrection[current].actualNextStart, correctedStart);
const afterRemoval = predictionHistory(afterCorrection, summarize(data, correctedStart), correctedStart);
assert.equal(afterRemoval[current].actualNextStart, undefined);
assert.equal(afterRemoval[current].nextStart, expected);
const lastEnd = shift(recordedStart, 4);
const ended = {...completed, periods: [...periods, {start:recordedStart, end:lastEnd}]};
assert.equal(predictionHistory(actual, summarize(ended, lastEnd), lastEnd)[current].actualNextEnd, lastEnd);

const irregular = {periods:['2026-01-01', '2026-01-30', '2026-02-28', '2026-04-30']
  .map(start => ({start, end:shift(start, 4)})), entries:{}};
assert.equal(summarize(irregular, '2026-05-06').forecast.start, '2026-05-29', 'median resists one long interval');

console.log('PASS cycle baseline, chronological replay, signal agreement, personalized calibration, forecast history and legacy validation');
