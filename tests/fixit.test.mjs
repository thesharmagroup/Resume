import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleResult } from './helpers.mjs';
import { SYSTEM_PROMPT } from '../lib/prompt.js';
import { COVER_PROMPT } from '../lib/cover.js';

const window = {};
for (const f of ['fixit.js', 'improve.js']) new Function('window', readFileSync(new URL('../public/' + f, import.meta.url), 'utf8'))(window);
const F = window.ShortlistFixit, I = window.ShortlistImprove;
const sample = () => structuredClone(sampleResult().result);
const ids = (items) => items.map((i) => i.id);

test('an [X] blank is a must-fix that points at its line, and is counted', () => {
  const { resume } = sample();
  assert.equal(F.countBlanks(resume), 1);
  const blanks = F.check(resume).find((i) => i.id === 'blanks');
  assert.equal(blanks.level, 'must');
  assert.equal(blanks.title, 'Fill in 1 number marked [X]');
  assert.deepEqual(blanks.lines.map((l) => l.path), ['experience.0.bullets.1']);
  resume.experience[0].bullets[1] = resume.experience[0].bullets[1].replace('[X]', '6');
  assert.equal(F.countBlanks(resume), 0);
  assert.ok(!ids(F.check(resume)).includes('blanks'));
});

test('flags weak openers, repeated first words, "I/my", long bullets and missing numbers, line by line', () => {
  const { resume } = sample();
  resume.experience[0].bullets = [
    'Responsible for weekly reports',
    'Managed the store budget',
    'Managed stock counts every Friday',
    'Managed a team of 8 staff',
    'I built dashboards for my team',
    Array(40).fill('word').join(' ')
  ];
  const items = F.check(resume);
  const by = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.deepEqual(by.weak.lines.map((l) => l.path), ['experience.0.bullets.0']);
  assert.equal(by['repeat-managed'].lines.length, 4); // 3 here plus the second job's "Managed ordering…"
  assert.match(by['repeat-managed'].tip, /Led, Oversaw, Ran/);
  assert.deepEqual(by['first-person'].lines.map((l) => l.path), ['experience.0.bullets.4']);
  assert.deepEqual(by.long.lines.map((l) => l.path), ['experience.0.bullets.5']);
  assert.ok(by.numbers.lines.some((l) => l.path === 'experience.0.bullets.0'));
  assert.ok(!by.numbers.lines.some((l) => l.path === 'experience.0.bullets.3'), 'a bullet with a number is fine');
  assert.ok(items.every((i) => i.level === 'should'), 'only blanks are must-fix');
});

test('nudges to name the job in the summary only when neither summary nor headline does', () => {
  const { resume } = sample();
  assert.ok(!ids(F.check(resume, { jobTitle: 'Data Analyst' })).includes('title'));
  resume.headline = 'Reporting Specialist';
  resume.summary = 'Reporting professional with SQL and Power BI experience.';
  assert.ok(ids(F.check(resume, { jobTitle: 'Data Analyst' })).includes('title'));
});

test('each before/after pair is matched to its resume line, and still found after switching back', () => {
  const { resume, report } = sample();
  const changes = I.pairPaths(resume, report.rewrites);
  assert.equal(changes.length, report.rewrites.length);
  assert.equal(changes[0].path, 'summary');
  assert.equal(changes[1].path, 'experience.0.bullets.0');
  assert.equal(changes[1].before, 'Used SQL to get data from the company database', 'list markers are stripped');
  assert.ok(changes.every((c) => c.path), 'every sample pair is found');
  assert.equal(new Set(changes.map((c) => c.path)).size, changes.length, 'no two pairs share a line');
  // The visitor switches a line back to their original: reopening still finds it.
  resume.experience[0].bullets[0] = changes[1].before;
  const again = I.pairPaths(resume, report.rewrites);
  assert.equal(again[1].path, 'experience.0.bullets.0');
  assert.equal(I.getField(resume, again[1].path), changes[1].before);
});

test('a pair whose line no longer exists has no path, so it gets no keep/undo buttons', () => {
  const { resume, report } = sample();
  resume.experience[1].bullets = ['Something completely different'];
  const changes = I.pairPaths(resume, report.rewrites);
  assert.equal(changes.find((c) => c.after.startsWith('Compiled weekly sales')).path, null);
});

test('Claude is told to leave [X] blanks instead of guessing, and to pair every rewritten line', () => {
  assert.match(SYSTEM_PROMPT, /write \[X\] exactly where the number goes/);
  assert.match(SYSTEM_PROMPT, /at most 4 \[X\] blanks/);
  assert.match(SYSTEM_PROMPT, /one entry for every line of the new resume that you rewrote/);
  assert.match(COVER_PROMPT, /Never copy a placeholder or guess its value/);
});

test('a rewritten line still counts as rewritten once its [X] is filled in, also after reopening', () => {
  const { resume, report } = sample();
  assert.ok(I.isAfter('Cut report time by 25%', 'Cut report time by [X]%'));
  assert.ok(!I.isAfter('Cut report time by a lot', 'Cut report time by [X]%'));
  resume.experience[0].bullets[1] = resume.experience[0].bullets[1].replace('[X]', '6');
  const changes = I.pairPaths(resume, report.rewrites);
  assert.equal(changes[2].path, 'experience.0.bullets.1');
});
