import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleResult } from './helpers.mjs';

const window = {};
new Function('window', readFileSync(new URL('../public/health.js', import.meta.url), 'utf8'))(window);
const H = window.ShortlistHealth;
const good = sampleResult().result.resume;
const level = (results, title) => results.find((r) => r.title === title)?.level;

test('the sample resume passes the important checks', () => {
  const res = H.check(good);
  for (const t of ['Contact details', 'LinkedIn', 'Standard sections', 'Summary', 'Bullet length', 'Strong opening words', 'No “I” or “my”', 'Date format', 'Plain characters', 'Skills', 'Length', 'ATS-safe layout']) {
    assert.equal(level(res, t), 'ok', t);
  }
  assert.equal(H.summary(res).toFix, 0);
});

test('flags weak openers, "I/my", long bullets, emoji, mixed dates and missing contact details', () => {
  const r = structuredClone(good);
  r.contact.email = 'not-an-email';
  r.contact.links = [];
  r.experience[0].bullets = [
    'Responsible for weekly reports',
    'I built dashboards for my team ⭐',
    Array(40).fill('word').join(' ')
  ];
  r.experience[1].start = '06/2018';
  const res = H.check(r);
  assert.equal(level(res, 'Contact details'), 'fail');
  assert.equal(level(res, 'LinkedIn'), 'warn');
  assert.equal(level(res, 'Strong opening words'), 'warn');
  assert.equal(level(res, 'No “I” or “my”'), 'warn');
  assert.equal(level(res, 'Bullet length'), 'warn');
  assert.equal(level(res, 'Plain characters'), 'warn');
  assert.equal(level(res, 'Date format'), 'warn');
  assert.ok(H.summary(res).toFix >= 7);
});

test('no experience is a failure, and a job without bullets is a warning', () => {
  const none = { ...structuredClone(good), experience: [] };
  assert.equal(level(H.check(none), 'Experience section'), 'fail');
  const r = structuredClone(good);
  r.experience[1].bullets = [''];
  assert.equal(level(H.check(r), 'Jobs without bullets'), 'warn');
});
