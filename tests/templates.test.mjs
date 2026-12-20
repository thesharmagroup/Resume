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

test('there are four templates, each listing every section exactly once', () => {
  assert.deepEqual(T.map((t) => t.id), ['classic', 'modern', 'executive', 'compact']);
  for (const t of T) assert.deepEqual([...t.order].sort(), [...SECTIONS].sort(), t.id);
});

test('each template keeps all the content, only in its own section order', () => {
  const words = (id) => R.resumeBlocks(resume, R.template(id)).filter((b) => b.type !== 'heading').map((b) => b.text).sort();
  const classic = words('classic');
  for (const t of T) assert.deepEqual(words(t.id), classic, t.id);
  const heads = (id) => R.resumeBlocks(resume, R.template(id)).filter((b) => b.type === 'heading').map((b) => b.text);
  assert.deepEqual(heads('modern'), ['Summary', 'Experience', 'Skills', 'Education']);
  assert.deepEqual(heads('executive'), ['Summary', 'Experience', 'Education', 'Skills']);
});

test('an unknown template id falls back to Classic', () => {
  assert.equal(R.template('fancy-two-column').id, 'classic');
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
