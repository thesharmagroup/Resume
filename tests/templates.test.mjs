import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleResult } from './helpers.mjs';

// Load the browser scripts the same way the page does, with a bare window object.
const window = {};
for (const f of ['templates.js', 'render.js']) {
  new Function('window', 'document', 'requestAnimationFrame', readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'))(window, {}, () => {});
}
const T = window.SHORTLIST_TEMPLATES, R = window.ShortlistRender;
const resume = sampleResult().result.resume;
const SECTIONS = ['summary', 'skills', 'experience', 'projects', 'education', 'certifications', 'extra'];

test('there is one standard design, listing every section exactly once', () => {
  assert.deepEqual(T.map((t) => t.id), ['standard']);
  assert.deepEqual([...T[0].order].sort(), [...SECTIONS].sort());
});

test('the standard design keeps all the content, with clear section names', () => {
  const blocks = R.resumeBlocks(resume, R.template('standard'));
  assert.deepEqual(blocks.filter((b) => b.type === 'heading').map((b) => b.text), ['Professional Summary', 'Core Skills', 'Work Experience', 'Education']);
  const role = blocks.find((b) => b.type === 'role');
  assert.equal(role.text, 'Reporting Coordinator');
  assert.equal(role.dates.map((d) => d.sep ?? d.text).join(''), 'Mar 2022 – Present');
  assert.equal(blocks.find((b) => b.type === 'meta').text, "Northwind Supply Co., St. John's, NL");
  const bullets = blocks.filter((b) => b.type === 'bullet').length;
  assert.equal(bullets, resume.experience.reduce((n, j) => n + j.bullets.length, 0));
});

test('an old saved template id falls back to the standard design', () => {
  assert.equal(R.template('modern').id, 'standard');
});

test('an edit on the preview is written back to the right field', () => {
  const r = structuredClone(resume);
  R.setField(r, 'experience.0.bullets.1', 'Built 12 Power BI dashboards');
  R.setField(r, 'contact.phone', '(709) 555-0199');
  R.setField(r, 'skills.0.items', 'SQL,  Power BI , Excel');
  R.setField(r, 'name', 'Jordan A. Reyes');
  assert.equal(r.experience[0].bullets[1], 'Built 12 Power BI dashboards');
  assert.equal(r.contact.phone, '(709) 555-0199');
  assert.deepEqual(r.skills[0].items, ['SQL', 'Power BI', 'Excel']);
  assert.equal(r.name, 'Jordan A. Reyes');
  assert.equal(resume.name, 'Jordan Reyes'); // the original is untouched
});

test('every editable piece of the preview points at a real field', () => {
  const blocks = R.resumeBlocks(resume, R.template('classic'));
  const get = (path) => path.split('.').reduce((o, k) => o[/^\d+$/.test(k) ? Number(k) : k], resume);
  for (const b of blocks) for (const s of b.segs) if (s.path) {
    const v = get(s.path);
    assert.equal(Array.isArray(v) ? v.join(', ') : v, s.text, s.path);
  }
});
