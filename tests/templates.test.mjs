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
  const meta = blocks.find((b) => b.type === 'meta');
  assert.equal(meta.text, 'Northwind Supply Co.', 'company alone on the left');
  assert.equal(meta.place.map((d) => d.sep ?? d.text).join(''), "St. John's, NL", 'city on the right');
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

test('like the reference resume: certifications come before education, as "Licences & Certifications"', () => {
  const r = structuredClone(resume);
  r.certifications = ['First Aid, CPR Level C & AED', 'Class 5 Driver\'s Licence'];
  const heads = R.resumeBlocks(r, R.template('standard')).filter((b) => b.type === 'heading').map((b) => b.text);
  assert.deepEqual(heads, ['Professional Summary', 'Core Skills', 'Work Experience', 'Licences & Certifications', 'Education']);
});

test('education uses the same two lines: credential and dates, then school and city', () => {
  const r = structuredClone(resume);
  r.education = [{ credential: 'Project Management', school: 'Sheridan College', location: 'Mississauga, ON', end: 'Apr 2025', details: [] }];
  const b = R.resumeBlocks(r, R.template('standard'));
  const i = b.findIndex((x) => x.type === 'role' && x.text === 'Project Management');
  assert.equal(b[i].dates.map((d) => d.text).join(''), 'Apr 2025');
  assert.equal(b[i + 1].type, 'meta');
  assert.equal(b[i + 1].text, 'Sheridan College');
  assert.equal(b[i + 1].place.map((d) => d.text).join(''), 'Mississauga, ON');
});

test('a job with only a location still shows the city on the right', () => {
  const r = structuredClone(resume);
  r.experience[0].company = '';
  const meta = R.resumeBlocks(r, R.template('standard')).find((b) => b.type === 'meta');
  assert.equal(meta.text, '');
  assert.equal(meta.place.map((d) => d.text).join(''), "St. John's, NL");
});
