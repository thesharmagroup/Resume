import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function load(storage) {
  const window = {};
  new Function('window', 'localStorage', readFileSync(new URL('../public/apps.js', import.meta.url), 'utf8'))(window, storage);
  return window.ShortlistApps;
}
function memoryStorage(limitBytes = Infinity) {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (v.length > limitBytes) throw new Error('QuotaExceededError'); m.set(k, String(v)); },
    removeItem: (k) => m.delete(k)
  };
}
const entry = (title) => ({ jobTitle: title, employer: 'Acme', tpl: 'classic', data: { resume: { name: 'A' } } });

test('saves newest first, updates, deletes and clears', () => {
  const A = load(memoryStorage());
  const a = A.add(entry('Data Analyst'));
  const b = A.add(entry('BI Developer'));
  assert.deepEqual(A.list().map((x) => x.jobTitle), ['BI Developer', 'Data Analyst']);
  A.update(a, { tpl: 'modern' });
  assert.equal(A.get(a).tpl, 'modern');
  A.remove(b);
  assert.deepEqual(A.list().map((x) => x.id), [a]);
  A.clear();
  assert.deepEqual(A.list(), []);
});

test('keeps only the last 10', () => {
  const A = load(memoryStorage());
  for (let i = 0; i < 13; i++) A.add(entry('Job ' + i));
  assert.equal(A.list().length, 10);
  assert.equal(A.list()[0].jobTitle, 'Job 12');
});

test('when storage is full, drops the oldest instead of failing', () => {
  const A = load(memoryStorage(500)); // room for about 3 entries of ~146 characters
  for (let i = 0; i < 6; i++) A.add(entry('Job ' + i));
  const titles = A.list().map((x) => x.jobTitle);
  assert.ok(titles.length >= 1 && titles.length < 6);
  assert.equal(titles[0], 'Job 5');
});

test('blocked storage (private window) never throws', () => {
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  const A = load(blocked);
  assert.deepEqual(A.list(), []);
  assert.equal(A.add(entry('X')), null);
  assert.doesNotThrow(() => { A.update('x', {}); A.remove('x'); A.clear(); });
});

test('restore puts a deleted or cleared list back exactly, in the same order (for Undo)', () => {
  const A = load(memoryStorage());
  const a = A.add(entry('Data Analyst')); const b = A.add(entry('BI Developer')); const c = A.add(entry('Receptionist'));
  const before = A.list();
  A.remove(b);
  A.restore(before);
  assert.deepEqual(A.list().map((x) => x.id), [c, b, a]);
  A.clear();
  A.restore(before);
  assert.deepEqual(A.list(), before);
});

test('the page offers Undo after Delete and Clear all instead of removing for good at once', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /function offerUndo\(/);
  const del = app.slice(app.indexOf("del.textContent = 'Delete'"), app.indexOf("var btns = document.createElement('div')"));
  assert.match(del, /offerUndo\(/);
  const clr = app.slice(app.indexOf("$('appsClear').addEventListener"), app.indexOf('/* ---------- cover letter'));
  assert.match(clr, /offerUndo\(/);
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /<div class="apps-undo" id="appsUndo" role="status" hidden>/);
});
