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

test('the plain-text copy follows the chosen template', () => {
  const heads = R.toText(resume, 'executive').split('\n').filter((l) => /^[A-Z]{4,}$/.test(l));
  assert.deepEqual(heads, ['SUMMARY', 'EXPERIENCE', 'EDUCATION', 'SKILLS']);
});
