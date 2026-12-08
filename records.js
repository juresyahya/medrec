'use strict';
// Turns spreadsheet rows into checkups + tests, and judges results against normal ranges.
// Pure functions; loaded by the browser and by Node tests.

const NUM = /^\s*-?\d+(\.\d+)?\s*$|^\s*-?\.\d+\s*$/;
const clean = n => Number(n.toPrecision(10));
const label = x => (x == null ? '' : String(x).trim());

function parseValue(x) {
  if (x == null || x === '') return null;
  if (typeof x === 'number') return { text: String(clean(x)), num: clean(x), cmp: null };
  const s = String(x).trim();
  if (!s) return null;
  if (NUM.test(s)) return parseValue(Number(s));
  const m = s.match(/^([<>])\s*(-?\d*\.?\d+)$/);
  if (m) return { text: `${m[1]} ${clean(+m[2])}`, num: clean(+m[2]), cmp: m[1] };
  return { text: s, num: null, cmp: null };
}

function parseRange(x) {
  if (x == null) return null;
  if (typeof x === 'number') return { kind: 'equals', num: clean(x) };
  const s = String(x).trim();
  if (!s) return null;
  let m;
  if ((m = s.match(/^(-?\d*\.?\d+)\s*[-–]\s*(-?\d*\.?\d+)$/))) return { kind: 'between', lo: +m[1], hi: +m[2] };
  if ((m = s.match(/^<\s*=?\s*(-?\d*\.?\d+)$/))) return { kind: 'below', hi: +m[1] };
  if ((m = s.match(/^>\s*=?\s*(-?\d*\.?\d+)$/))) return { kind: 'above', lo: +m[1] };
  if (NUM.test(s)) return { kind: 'equals', num: +s };
  return { kind: 'text', text: s };
}

function excelDate(serial) {
  return new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000).toISOString().slice(0, 10);
}

function parseRecords(sheets) {
  const isLabel = (row, name) => label(row && row[0]).toLowerCase() === name;
  const sheet = sheets.find(s => s.rows.some(r => isLabel(r, 'date')));
  if (!sheet) throw new Error('Could not find a "Date" row in the spreadsheet');
  const rows = sheet.rows;
  const dateRow = rows.find(r => isLabel(r, 'date'));
  const ageRow = rows.find(r => isLabel(r, 'age')) || [];
  const noteRow = rows.find(r => isLabel(r, 'remarks')) || [];

  // Checkup columns: C onwards with a numeric date. Sorted oldest first.
  const cols = [];
  for (let c = 2; c < dateRow.length; c++) if (typeof dateRow[c] === 'number') cols.push(c);
  cols.sort((a, b) => dateRow[a] - dateRow[b]);
  const checkups = cols.map(c => ({
    date: excelDate(dateRow[c]),
    age: typeof ageRow[c] === 'number' ? ageRow[c] : (NUM.test(label(ageRow[c])) ? +label(ageRow[c]) : null),
    note: label(noteRow[c]),
  }));

  const groups = [];
  let group = null;
  for (const row of rows) {
    const name = label(row[0]);
    if (!name || ['date', 'age', 'remarks'].includes(name.toLowerCase())) continue;
    const results = cols.map(c => parseValue(row[c]));
    const rangeRaw = row[1];
    const hasRange = rangeRaw != null && label(rangeRaw) !== '';
    if (!hasRange && results.every(v => v == null)) {
      group = { name, tests: [] };
      groups.push(group);
      continue;
    }
    if (!group) { group = { name: 'Body', tests: [] }; groups.push(group); }
    group.tests.push({ name, rangeText: hasRange ? label(rangeRaw) : '', range: parseRange(rangeRaw), results });
  }
  return { sheet: sheet.name, checkups, groups: groups.filter(g => g.tests.length) };
}

function status(v, r) {
  if (!v || !r) return null;
  if (r.kind === 'text') {
    // A number against a range we couldn't read (e.g. "70-100 mg/dL") can't be judged.
    if (v.num != null) return null;
    return v.text.toLowerCase() === r.text.toLowerCase() ? 'normal' : 'abnormal';
  }
  if (v.num == null) return null;
  const n = v.num;
  switch (r.kind) {
    // "> 90" against 60 - 90 is above the range; "< 0.5" against 0.5 - 1.0 is below it.
    case 'between': return n < r.lo || (n === r.lo && v.cmp === '<') ? 'low'
      : n > r.hi || (n === r.hi && v.cmp === '>') ? 'high' : 'normal';
    case 'below': return n > r.hi || (n === r.hi && v.cmp !== '<') ? 'high' : 'normal';
    case 'above': return n < r.lo || (n === r.lo && v.cmp !== '>') ? 'low' : 'normal';
    case 'equals': return n > r.num ? 'high' : n < r.num ? 'low' : 'normal';
  }
  return null;
}

function compare(prev, cur, r) {
  if (!prev || !cur || prev.num == null || cur.num == null) return null;
  const d = cur.num - prev.num;
  const dir = d > 0 ? 'up' : d < 0 ? 'down' : 'same';
  if (dir === 'same' || !r) return { dir, better: null };
  let better = null;
  if (r.kind === 'below') better = dir === 'down';
  else if (r.kind === 'above') better = dir === 'up';
  else if (r.kind === 'between' || r.kind === 'equals') {
    const dist = x => (r.kind === 'equals' ? Math.abs(x - r.num) : Math.max(r.lo - x, 0, x - r.hi));
    const a = dist(prev.num), b = dist(cur.num);
    better = b < a ? true : b > a ? false : null;
  }
  return { dir, better };
}

// Tests whose name or group name contains the query (trimmed, case-insensitive).
function matchTests(data, query) {
  const q = String(query || '').trim().toLowerCase();
  const out = [];
  data.groups.forEach((g, gi) => {
    const groupHit = g.name.toLowerCase().includes(q);
    g.tests.forEach((t, ti) => { if (groupHit || t.name.toLowerCase().includes(q)) out.push({ gi, ti }); });
  });
  return out;
}

if (typeof module !== 'undefined') module.exports = { parseRecords, parseRange, parseValue, status, compare, matchTests };
