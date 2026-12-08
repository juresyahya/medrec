'use strict';

// ---------- storage ----------
const KEY = 'records-data-v1';
const fresh = () => ({ data: null, fileName: '', importedAt: 0 });
function load() {
  try { return Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY))); }
  catch { return fresh(); }
}
let store = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(store));

// Ask the browser not to evict our data.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

// ---------- helpers ----------
const $app = document.getElementById('app');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = iso => { const [y, m, d] = iso.split('-'); return `${+d} ${MONTHS[m - 1]} ${y}`; };
const fmtMonth = iso => { const [y, m] = iso.split('-'); return `${MONTHS[m - 1]} ${y}`; };
const fmtNum = n => String(Number(n.toPrecision(10)));
const testById = (gi, ti) => store.data.groups[gi].tests[ti];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const gearIcon = `
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="3"/>
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
  </svg>`;

// ---------- views ----------
let view = { name: 'home' };
let query = '';
let stack = []; // previous views, with scroll positions, for Back
function go(name, params = {}) {
  if (name === 'home' || name === 'settings') stack = [];
  else stack.push({ view, scroll: window.scrollY });
  view = { name, ...params }; render(); window.scrollTo(0, 0);
}
function back() {
  const prev = stack.pop();
  if (!prev) return go('home');
  view = prev.view; render(); window.scrollTo(0, prev.scroll);
}

function render() {
  if (!store.data && view.name !== 'settings') view = { name: 'home' };
  $app.innerHTML = ({ home, test, checkup, settings })[view.name]();
  afterRender();
}
let afterRender = () => {};

function home() {
  if (!store.data) {
    return `
      <header>
        <div><h1>Records</h1><div class="sub">Your medical checkups</div></div>
        <button class="icon-btn" data-action="settings" aria-label="Settings">${gearIcon}</button>
      </header>
      <div class="card">Import your Excel file to get started. It's read on this phone and never leaves it.</div>
      <button class="primary" data-action="import">Import Excel file</button>`;
  }
  const { checkups } = store.data;
  const latest = checkups[checkups.length - 1];
  return `
    <header>
      <div><h1>Records</h1><div class="sub">${plural(checkups.length, 'checkup')} · latest ${fmtDate(latest.date)}</div></div>
      <button class="icon-btn" data-action="settings" aria-label="Settings">${gearIcon}</button>
    </header>
    <div class="search-wrap">
      <input class="search" id="search" type="search" placeholder="Search tests…" value="${esc(query)}"
        autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
    </div>
    <div id="list">${testList()}</div>
    <div id="checkups" ${query.trim() ? 'hidden' : ''}>
    <h2>Checkups</h2>
    ${[...checkups.keys()].reverse().map(ci => {
      const c = checkups[ci];
      return `
      <button class="list-item" data-action="checkup" data-ci="${ci}">
        <div class="t">${fmtDate(c.date)}</div>
        <div class="s">${[c.note && esc(c.note), c.age != null && `Age ${c.age}`].filter(Boolean).join(' · ') || '&nbsp;'}</div>
      </button>`;
    }).join('')}
    </div>`;
}

// Index of the most recent checkup that has a result for this test, or -1.
const lastIdx = t => { for (let i = t.results.length - 1; i >= 0; i--) if (t.results[i]) return i; return -1; };
const flagHtml = st => (st && st !== 'normal' ? `<span class="flag">${st}</span>` : '');

function testList() {
  const hits = matchTests(store.data, query);
  if (!hits.length) return `<div class="empty">No tests match “${esc(query.trim())}”.</div>`;
  let html = '', open = -1;
  for (const { gi, ti } of hits) {
    if (gi !== open) {
      if (open >= 0) html += '</div>';
      html += `<h2>${esc(store.data.groups[gi].name)}</h2><div class="group">`;
      open = gi;
    }
    const t = testById(gi, ti), li = lastIdx(t), v = li >= 0 ? t.results[li] : null;
    html += `
      <button class="row" data-action="test" data-gi="${gi}" data-ti="${ti}">
        <span class="n">${esc(t.name)}</span>
        <span class="v">${v ? esc(v.text) + flagHtml(status(v, t.range)) : '—'}</span>
        ${sparkline(t)}
        <span class="chev" aria-hidden="true">›</span>
      </button>`;
  }
  return html + '</div>';
}

// Tiny trend line of a test's numeric results (evenly spaced), or an empty slot.
function sparkline(t) {
  const vs = t.results.filter(v => v && v.num != null).map(v => v.num);
  if (vs.length < 2) return '<span class="spark"></span>';
  const W = 64, H = 22, p = 3;
  const lo = Math.min(...vs), hi = Math.max(...vs);
  const x = i => p + i * (W - 2 * p) / (vs.length - 1);
  const y = v => (hi === lo ? H / 2 : H - p - (v - lo) / (hi - lo) * (H - 2 * p));
  const d = vs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}"/><circle cx="${x(vs.length - 1)}" cy="${y(vs[vs.length - 1])}" r="2.2"/></svg>`;
}

const backBtn = '<header><button class="link" data-action="back">‹ Back</button><span></span></header>';

function test() {
  const { checkups } = store.data;
  const t = testById(view.gi, view.ti);
  const idx = [...t.results.keys()].filter(i => t.results[i]);
  if (!idx.length) {
    chartData = null;
    return `${backBtn}<h1 class="title">${esc(t.name)}</h1>
      <div class="subtitle">${esc(store.data.groups[view.gi].name)}</div>
      <div class="card">No results yet.${t.rangeText ? ` Normal: ${esc(t.rangeText)}` : ''}</div>`;
  }
  const li = idx[idx.length - 1], pi = idx[idx.length - 2];
  const v = t.results[li], st = status(v, t.range);
  const cmp = pi != null ? compare(t.results[pi], v, t.range) : null;
  let verdict = '';
  if (cmp) {
    const arrow = { up: '↗', down: '↘', same: '→' }[cmp.dir];
    const word = cmp.better === true ? 'Better' : cmp.better === false ? 'Worse' : { up: 'Up', down: 'Down', same: 'Same' }[cmp.dir];
    const cls = cmp.better === true ? 'better' : cmp.better === false ? 'worse' : '';
    verdict = `<div class="verdict ${cls}"><span aria-hidden="true">${arrow}</span> ${word}</div>`;
  }
  const sub = [
    t.rangeText && `Normal: ${esc(t.rangeText)}`,
    pi != null && `was ${esc(t.results[pi].text)} on ${fmtDate(checkups[pi].date)}`,
  ].filter(Boolean).join(' · ');

  const numeric = idx.filter(i => t.results[i].num != null);
  chartData = numeric.length >= 2 ? { t, idx: numeric } : null;

  return `
    ${backBtn}
    <h1 class="title">${esc(t.name)}</h1>
    <div class="subtitle">${esc(store.data.groups[view.gi].name)}</div>
    <div class="card">
      <div class="stat">
        <div>
          <div class="stat-label">Latest · ${fmtDate(checkups[li].date)}</div>
          <div class="stat-value ${st && st !== 'normal' ? 'bad' : ''}">${esc(v.text)}${flagHtml(st)}</div>
        </div>
        ${verdict}
      </div>
      ${sub ? `<div class="stat-sub">${sub}</div>` : ''}
      ${chartData ? `<div id="chart" class="chart" role="img" aria-label="${esc(t.name)} over ${numeric.length} checkups"></div>` : ''}
    </div>
    <h2>All results</h2>
    ${[...idx].reverse().map(i => {
      const c = checkups[i], r = t.results[i];
      return `
      <button class="sess list-btn" data-action="checkup" data-ci="${i}">
        <div><div class="t">${fmtDate(c.date)}</div>
          <div class="s">${[c.age != null && `Age ${c.age}`, c.note && esc(c.note)].filter(Boolean).join(' · ')}</div></div>
        <div class="v">${esc(r.text)}${flagHtml(status(r, t.range))}</div>
      </button>`;
    }).join('')}`;
}

function checkup() {
  const { checkups, groups } = store.data;
  const ci = view.ci, c = checkups[ci];
  const sections = groups.map((g, gi) => {
    const rows = g.tests.map((t, ti) => ({ t, ti })).filter(({ t }) => t.results[ci]);
    if (!rows.length) return '';
    return `<h2>${esc(g.name)}</h2><div class="group">${rows.map(({ t, ti }) => {
      const r = t.results[ci];
      return `
        <button class="row row-c" data-action="test" data-gi="${gi}" data-ti="${ti}">
          <span class="n">${esc(t.name)}${t.rangeText ? `<span class="rng">${esc(t.rangeText)}</span>` : ''}</span>
          <span class="v">${esc(r.text)}${flagHtml(status(r, t.range))}</span>
          <span class="chev" aria-hidden="true">›</span>
        </button>`;
    }).join('')}</div>`;
  }).join('');
  const flagged = groups.reduce((n, g) => n + g.tests.filter(t => { const s = status(t.results[ci], t.range); return s && s !== 'normal'; }).length, 0);
  return `
    ${backBtn}
    <h1 class="title">${fmtDate(c.date)}</h1>
    <div class="subtitle">${[c.age != null && `Age ${c.age}`, c.note && esc(c.note), flagged ? `${flagged} outside normal range` : 'All within normal range'].filter(Boolean).join(' · ')}</div>
    ${sections}`;
}

// ---------- chart ----------
let chartData = null;
afterRender = () => { if (view.name === 'test' && chartData) drawChart(); };
window.addEventListener('resize', () => { if (view.name === 'test' && chartData) drawChart(); });

function niceTicks(lo, hi, count = 4) {
  if (lo === hi) { const pad = Math.abs(lo) * 0.1 || 1; lo -= pad; hi += pad; }
  const raw = (hi - lo) / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= raw);
  const start = Math.floor(lo / step) * step, end = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let t = start; t <= end + step / 2; t += step) ticks.push(+t.toFixed(6));
  return ticks;
}

function drawChart() {
  const box = document.getElementById('chart');
  if (!box) return;
  const { t, idx } = chartData;
  const { checkups } = store.data;
  const ms = iso => Date.parse(iso + 'T00:00:00Z');
  const pts = idx.map(i => ({ i, date: ms(checkups[i].date), v: t.results[i].num, r: t.results[i] }));
  const W = box.clientWidth, H = 220;
  const m = { l: 40, r: 14, t: 14, b: 26 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;

  // y extent covers the values and the edges of the normal range, so the band shows.
  const r = t.range, ext = pts.map(p => p.v);
  if (r && r.kind === 'between') ext.push(r.lo, r.hi);
  if (r && r.kind === 'below') ext.push(r.hi);
  if (r && r.kind === 'above') ext.push(r.lo);
  const ticks = niceTicks(Math.min(...ext), Math.max(...ext));
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const d0 = pts[0].date, d1 = pts[pts.length - 1].date;
  const x = d => (d1 === d0 ? m.l + iw / 2 : m.l + (d - d0) / (d1 - d0) * iw);
  const y = v => m.t + ih - (v - y0) / (y1 - y0) * ih;
  pts.forEach(p => { p.x = x(p.date); p.y = y(p.v); p.bad = !['normal', null].includes(status(p.r, r)); });

  let band = '';
  if (r && ['between', 'below', 'above'].includes(r.kind)) {
    const top = r.kind === 'above' ? y1 : r.hi, bot = r.kind === 'below' ? y0 : r.lo;
    band = `<rect class="band" x="${m.l}" width="${iw}" y="${y(top)}" height="${Math.max(0, y(bot) - y(top))}"/>`;
  }

  // Notes from the Remarks row as dashed lines with vertical labels.
  const notes = checkups.map(c => ({ ...c, d: ms(c.date) })).filter(c => c.note && c.d >= d0 && c.d <= d1);
  const noteSvg = notes.map(c => `
    <line class="note-line" x1="${x(c.d)}" x2="${x(c.d)}" y1="${m.t}" y2="${m.t + ih}"/>
    <text class="note" transform="translate(${x(c.d) + 3},${m.t + 2}) rotate(90)">${esc(c.note)}</text>`).join('');

  const line = pts.map((p, k) => `${k ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
  const yr = p => new Date(p.date).getUTCFullYear();
  const xl = [pts[0], pts[pts.length - 1]];
  if (pts.length > 2 && iw > 240) {
    const mid = (d0 + d1) / 2;
    xl.splice(1, 0, pts.reduce((a, b) => (Math.abs(b.date - mid) < Math.abs(a.date - mid) ? b : a)));
  }

  box.innerHTML = `
    <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      ${band}
      ${ticks.map(tk => `
        <line x1="${m.l}" x2="${W - m.r}" y1="${y(tk)}" y2="${y(tk)}" class="grid"/>
        <text x="${m.l - 8}" y="${y(tk) + 4}" class="axis" text-anchor="end">${fmtNum(tk)}</text>`).join('')}
      ${noteSvg}
      ${xl.map((p, k) => `<text x="${p.x}" y="${H - 6}" class="axis" text-anchor="${k === 0 ? 'start' : k === xl.length - 1 ? 'end' : 'middle'}">${yr(p)}</text>`).join('')}
      <path d="${line}" class="line"/>
      ${pts.map(p => `<circle cx="${p.x}" cy="${p.y}" r="4" class="dot ${p.bad ? 'bad' : ''}"/>`).join('')}
      <g class="cross" visibility="hidden">
        <line class="cross-line" y1="${m.t}" y2="${m.t + ih}"/>
        <circle r="6" class="dot"/>
      </g>
      <rect x="0" y="0" width="${W}" height="${H}" fill="transparent"/>
    </svg>
    <div class="tip" hidden></div>`;

  const svg = box.querySelector('svg'), cross = svg.querySelector('.cross');
  const cl = cross.querySelector('line'), cc = cross.querySelector('circle');
  const tip = box.querySelector('.tip');
  function show(ev) {
    const px = ev.clientX - svg.getBoundingClientRect().left;
    const p = pts.reduce((a, b) => (Math.abs(b.x - px) < Math.abs(a.x - px) ? b : a));
    const c = checkups[p.i];
    cross.setAttribute('visibility', 'visible');
    cl.setAttribute('x1', p.x); cl.setAttribute('x2', p.x);
    cc.setAttribute('cx', p.x); cc.setAttribute('cy', p.y);
    cc.setAttribute('class', 'dot' + (p.bad ? ' bad' : ''));
    tip.hidden = false;
    tip.innerHTML = `<strong>${esc(p.r.text)}</strong> · ${fmtMonth(c.date)}${c.note ? `<br>${esc(c.note)}` : ''}`;
    const tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(W - tw, p.x - tw / 2)) + 'px';
    tip.style.top = Math.max(0, p.y - tip.offsetHeight - 12) + 'px';
  }
  function hide() { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; }
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointermove', show);
  // Mouse: hide when the cursor leaves. Touch: keep it until you tap outside the chart.
  svg.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') hide(); });
  hideTip = hide;
}
let hideTip = () => {};
document.addEventListener('pointerdown', ev => { if (!ev.target.closest('#chart')) hideTip(); });

function settings() {
  return `
    <header><button class="link" data-action="home">‹ Back</button><span></span></header>
    <h1 style="margin:0">Settings</h1>
    <div class="settings">
      <h2>Data (stored only on this device)</h2>
      <div class="card">
        <div><div>Import Excel file</div>
          <div class="s">${store.data ? `Last: ${esc(store.fileName)} · ${fmtDate(new Date(store.importedAt).toISOString().slice(0, 10))}` : 'Nothing imported yet'}</div>
        </div>
        <button data-action="import">Import</button>
      </div>
      ${store.data ? `<div class="card"><span>Erase all records from this phone</span><button class="danger" data-action="erase">Erase</button></div>` : ''}
      <p class="muted" style="font-size:14px">To update, add the new checkup to your Excel file, then import it again. Importing replaces everything in the app.</p>
    </div>`;
}

// ---------- actions ----------
const actions = {
  home: () => go('home'),
  settings: () => go('settings'),
  back: () => back(),
  import: () => document.getElementById('import-file').click(),
  test: el => go('test', { gi: +el.dataset.gi, ti: +el.dataset.ti }),
  checkup: el => go('checkup', { ci: +el.dataset.ci }),
  erase() {
    if (!confirm('Erase all records from this phone? Your Excel file is not affected.')) return;
    store = fresh(); save(); go('home');
  },
};

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-action]');
  if (el && actions[el.dataset.action]) actions[el.dataset.action](el);
});

// Typing in search: refresh only the list, so the keyboard stays open.
$app.addEventListener('input', ev => {
  if (ev.target.id !== 'search') return;
  query = ev.target.value;
  document.getElementById('list').innerHTML = testList();
  document.getElementById('checkups').hidden = !!query.trim();
});
// Return/Search on the iPhone keyboard: close the keyboard.
$app.addEventListener('keydown', ev => { if (ev.target.id === 'search' && ev.key === 'Enter') ev.target.blur(); });

document.getElementById('import-file').addEventListener('change', async ev => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  let data;
  try {
    data = parseRecords(await readXlsx(await file.arrayBuffer()));
  } catch (e) {
    return alert('Could not read that file: ' + e.message);
  }
  const tests = data.groups.reduce((n, g) => n + g.tests.length, 0);
  const span = data.checkups.length ? ` (${data.checkups[0].date.slice(0, 4)}–${data.checkups[data.checkups.length - 1].date.slice(0, 4)})` : '';
  if (!data.checkups.length || !tests) return alert('Could not read that file: no checkups or tests found.');
  if (!confirm(`Import ${plural(data.checkups.length, 'checkup')}, ${plural(tests, 'test')}${span}? This replaces what's in the app.`)) return;
  const next = { data, fileName: file.name, importedAt: Date.now() };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { return alert('Could not save: this phone is out of storage for the app.'); }
  store = next;
  query = '';
  go('home');
});

// ---------- boot ----------
render();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    // Check for a new version every time the app is opened or brought back to the front.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update();
    });
  });
  // When a new version takes over, reload once to show it. Your data is untouched.
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
}
