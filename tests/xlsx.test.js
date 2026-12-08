const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readXlsx } = require('../xlsx.js');

const fixture = () => readXlsx(fs.readFileSync(path.join(__dirname, 'fixture.xlsx')));
const row = (rows, label) => rows.find(r => r[0] === label);

test('reads sheet name and cells', async () => {
  const sheets = await fixture();
  assert.equal(sheets[0].name, 'Test - Medical Checkup');
  assert.equal(sheets[0].rows[0][0], 'Remarks');
  assert.equal(sheets[0].rows[2][2], 46200);
});

test('scales percent cells', async () => {
  const r = row((await fixture())[0].rows, 'HBA1C');
  assert.equal(r[2], 5.1);
  assert.equal(r[3], 5.6);
});

test('cleans float noise', async () => {
  assert.equal(row((await fixture())[0].rows, 'Blood Glucose')[3], 4.6);
});

test('reads inline strings', async () => {
  assert.equal(row((await fixture())[0].rows, 'Hepatitis B Antibody')[4], 'Non-Reactive');
});

test('missing cells are null', async () => {
  assert.equal(row((await fixture())[0].rows, 'Weight')[4], null);
});

test('rejects non-xlsx', async () => {
  await assert.rejects(readXlsx(new TextEncoder().encode('hello')), /Not an Excel/);
});
