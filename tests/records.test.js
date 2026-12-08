const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readXlsx } = require('../xlsx.js');
const { parseRecords, parseRange, parseValue, status, compare, matchTests } = require('../records.js');

let data;
test.before(async () => {
  data = parseRecords(await readXlsx(fs.readFileSync(path.join(__dirname, 'fixture.xlsx'))));
});
const T = name => data.groups.flatMap(g => g.tests).find(t => t.name === name);
const latest = t => t.results[t.results.length - 1];

test('checkups oldest first, dateless column ignored', () => {
  assert.deepEqual(data.checkups.map(c => c.date), ['2006-10-10', '2024-07-27', '2026-06-27']);
  assert.equal(data.checkups[0].note, 'Started diet');
  assert.equal(data.checkups[2].age, 50);
  assert.equal(data.checkups[1].note, '');
});

test('groups', () => {
  assert.deepEqual(data.groups.map(g => g.name), ['Body', 'DIABETIC SCREENING', 'RENAL', 'LIPID', 'SCAN']);
  assert.deepEqual(T('Weight').results.map(v => v && v.num), [null, 70, 72]);
  assert.equal(T('HBA1C').rangeText, '< 5.7');
  assert.equal(latest(T('HBA1C')).num, 5.1);
});

test('capped values', () => {
  assert.deepEqual(latest(T('eGFR')), { text: '> 90', num: 90, cmp: '>' });
});

test('parseRange', () => {
  assert.deepEqual(parseRange('3.9 - 6.0'), { kind: 'between', lo: 3.9, hi: 6 });
  assert.deepEqual(parseRange('< 5.7'), { kind: 'below', hi: 5.7 });
  assert.deepEqual(parseRange('<16'), { kind: 'below', hi: 16 });
  assert.deepEqual(parseRange('> 90'), { kind: 'above', lo: 90 });
  assert.deepEqual(parseRange(0), { kind: 'equals', num: 0 });
  assert.deepEqual(parseRange('Reactive'), { kind: 'text', text: 'Reactive' });
  assert.equal(parseRange(''), null);
  assert.equal(parseRange(null), null);
});

test('status', () => {
  const g = T('Blood Glucose'), ldl = T('LDL-C'), titre = T('Hepatitis B Antibody Titre');
  assert.equal(status(g.results[0], g.range), 'high');               // 6.5
  assert.equal(status(ldl.results[0], ldl.range), 'high');           // 2.6 vs < 2.56
  assert.equal(status(latest(T('HBA1C')), T('HBA1C').range), 'normal');
  assert.equal(status(latest(T('eGFR')), T('eGFR').range), 'normal'); // > 90 vs > 90
  assert.equal(status(T('eGFR').results[1], T('eGFR').range), 'low'); // 80
  assert.equal(status(titre.results[1], titre.range), 'normal');     // > 1000
  assert.equal(status(titre.results[0], titre.range), 'low');        // 0
  const hb = T('Hepatitis B Antibody');
  assert.equal(status(hb.results[0], hb.range), 'abnormal');         // Non-Reactive
  assert.equal(status(latest(hb), hb.range), 'normal');
  assert.equal(status(latest(T('ApoB (Estimates)')), null), null);
  assert.equal(status(parseValue('Negative'), parseRange('< 16')), null);
  assert.equal(status(null, parseRange('< 16')), null);
});

test('compare', () => {
  const ldl = T('LDL-C');
  assert.deepEqual(compare(ldl.results[1], latest(ldl), ldl.range), { dir: 'up', better: false });
  assert.deepEqual(compare(parseValue(1.6), parseValue(1.9), parseRange('> 1.10')), { dir: 'up', better: true });
  const g = T('Blood Glucose');
  assert.deepEqual(compare(g.results[1], latest(g), g.range), { dir: 'up', better: null });
  const apo = T('ApoB (Estimates)');
  assert.deepEqual(compare(apo.results[1], latest(apo), apo.range), { dir: 'up', better: null });
  assert.deepEqual(compare(parseValue(5), parseValue(5), parseRange('< 6')), { dir: 'same', better: null });
  assert.equal(compare(parseValue('Reactive'), parseValue('Reactive'), parseRange('Reactive')), null);
});

test('no Date row', () => {
  assert.throws(() => parseRecords([{ name: 'x', rows: [['Foo', 1]] }]), /Date/);
});

test('matchTests', () => {
  const names = q => matchTests(data, q).map(({ gi, ti }) => data.groups[gi].tests[ti].name);
  assert.deepEqual(names('  ldl '), ['LDL-C']);
  assert.deepEqual(names('LIPID'), ['LDL-C', 'ApoB (Estimates)', 'Hepatitis B Antibody', 'Hepatitis B Antibody Titre']);
  assert.deepEqual(names('zzz'), []);
  assert.equal(names('').length, 9);
});

test('numeric result vs unparseable range is not judged', () => {
  assert.equal(status(parseValue(85), parseRange('70-100 mg/dL')), null);
  assert.equal(status(parseValue(5), parseRange('≤ 5.7')), null);
});

test('capped value at edge of a between range is out of range', () => {
  assert.equal(status(parseValue('> 90'), parseRange('60 - 90')), 'high');
  assert.equal(status(parseValue('< 0.5'), parseRange('0.5 - 1.0')), 'low');
  assert.equal(status(parseValue(90), parseRange('60 - 90')), 'normal');
});

test('row with a range but no results yet is kept with all-null results', () => {
  const d = parseRecords([{ name: 's', rows: [['Date', null, 45000], ['New Test', '1 - 2'], ['Old', '1 - 2', 1.5]] }]);
  const t = d.groups[0].tests.find(x => x.name === 'New Test');
  assert.deepEqual(t.results, [null]);
});
