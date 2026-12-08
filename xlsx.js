'use strict';
// Minimal .xlsx reader: zip (stored/deflate) + regex XML. Runs in the browser and in Node.
// readXlsx(bytes) -> Promise<[{ name, rows: (string|number|null)[][] }]>

async function readXlsx(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const files = unzipIndex(bytes);
  if (!files || !files.has('xl/workbook.xml')) throw new Error('Not an Excel (.xlsx) file');
  const text = async name => (files.has(name) ? new TextDecoder().decode(await inflateEntry(bytes, files.get(name))) : '');

  const shared = [];
  for (const m of (await text('xl/sharedStrings.xml')).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
    shared.push(allText(m[1]));
  }

  // Number formats that mean "percent": built-in 9/10, or a custom code with %.
  const stylesXml = await text('xl/styles.xml');
  const pctFmts = new Set([9, 10]);
  for (const m of stylesXml.matchAll(/<numFmt\b([^>]*)\/?>/g)) {
    const id = +attr(m[1], 'numFmtId');
    const code = decode(attr(m[1], 'formatCode') || '');
    if (code.replace(/"[^"]*"|\\./g, '').includes('%')) pctFmts.add(id);
  }
  const pctStyles = [];
  const xfs = (stylesXml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/) || [, ''])[1];
  for (const m of xfs.matchAll(/<xf\b([^>]*?)\/?>/g)) pctStyles.push(pctFmts.has(+attr(m[1], 'numFmtId')));

  const rels = new Map();
  for (const m of (await text('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    rels.set(attr(m[1], 'Id'), attr(m[1], 'Target'));
  }

  const sheets = [];
  for (const m of (await text('xl/workbook.xml')).matchAll(/<sheet\b([^>]*)\/?>/g)) {
    let target = rels.get(attr(m[1], 'r:id')) || '';
    target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
    sheets.push({ name: decode(attr(m[1], 'name') || ''), rows: parseSheet(await text(target), shared, pctStyles) });
  }
  return sheets;
}

function parseSheet(xml, shared, pctStyles) {
  const rows = [];
  for (const m of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const a = m[1], body = m[2] || '';
    const ref = attr(a, 'r');
    if (!ref) continue;
    const [, letters, num] = ref.match(/^([A-Z]+)(\d+)$/);
    const r = +num - 1;
    let c = 0;
    for (const ch of letters) c = c * 26 + ch.charCodeAt(0) - 64;
    c -= 1;
    const t = attr(a, 't');
    const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
    let val = null;
    if (t === 's') val = v != null ? shared[+v] : null;
    else if (t === 'inlineStr') val = allText(body);
    else if (t === 'str' || t === 'e') val = v != null ? decode(v) : null;
    else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
    else if (v != null && v !== '') {
      let n = Number(v);
      if (pctStyles[+(attr(a, 's') || 0)]) n *= 100;
      val = Number(n.toPrecision(10));
    }
    if (val === '') val = null;
    if (val == null) continue;
    while (rows.length <= r) rows.push([]);
    const row = rows[r];
    while (row.length < c) row.push(null);
    row[c] = val;
  }
  for (const row of rows) for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = null;
  return rows;
}

// ---------- XML helpers ----------
function attr(s, name) {
  const m = s.match(new RegExp('(?:^|\\s)' + name.replace(':', '\\:') + '="([^"]*)"'));
  return m ? m[1] : null;
}
function allText(xml) {
  let out = '';
  // <rPh> holds phonetic hints, not cell text.
  for (const m of xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) out += m[1];
  return decode(out);
}
function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1));
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()];
  });
}

// ---------- zip ----------
function unzipIndex(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    if (p + 46 > b.length || dv.getUint32(p, true) !== 0x02014b50) return null;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nlen));
    files.set(name, { method, csize, local });
    p += 46 + nlen + xlen + clen;
  }
  return files;
}

async function inflateEntry(b, f) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const start = f.local + 30 + dv.getUint16(f.local + 26, true) + dv.getUint16(f.local + 28, true);
  const data = b.subarray(start, start + f.csize);
  if (f.method === 0) return data;
  if (f.method !== 8) throw new Error('Unsupported compression in Excel file');
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

if (typeof module !== 'undefined') module.exports = { readXlsx };
