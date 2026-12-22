// Live score after edits (public/rescore.js): a keyword that was missing counts once its words really appear
// in the resume; one that was written word-for-word in the tailored resume stops counting if it's deleted;
// keywords Claude judged from meaning (no exact words) are never dropped by a word search.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchScores } from '../lib/schema.js';
import { sampleResult } from './helpers.mjs';

const window = {};
new Function('window', readFileSync(new URL('../public/rescore.js', import.meta.url), 'utf8'))(window);
const S = window.ShortlistRescore;
const data = () => structuredClone(sampleResult().result);

test('finds whole words and phrases, ignoring case, hyphens and simple plurals', () => {
  const t = S.normalize('Built Power-BI dashboards and wrote SQL queries; used C++ and A/B tests in Excel.');
  assert.equal(S.has(t, 'Power BI'), true);
  assert.equal(S.has(t, 'dashboard'), true, 'plural in the text');
  assert.equal(S.has(t, 'sql query'), true, 'plural of the last word');
  assert.equal(S.has(t, 'C++'), true);
  assert.equal(S.has(t, 'A/B test'), true);
  assert.equal(S.has(t, 'Excel'), true);
  assert.equal(S.has(t, 'SQ'), false, 'no partial words');
  assert.equal(S.has(t, 'Python'), false);
});

test('alternatives: "X / Y" and "X or Y" count when either appears, but A/B stays one term', () => {
  assert.deepEqual(S.variants('Snowflake / cloud data warehouse'), ['snowflake', 'cloud data warehouse']);
  assert.deepEqual(S.variants('Power BI or Tableau'), ['power bi', 'tableau']);
  assert.deepEqual(S.variants('A/B testing'), ['a/b testing']);
});

test('nothing edited: the score is exactly the one Claude reported', () => {
  const d = data();
  const r = S.rescore(d.report.keywords, d.resume, S.seen(d.report.keywords, d.resume));
  assert.deepEqual(r.scores, matchScores(d.report.keywords));
  assert.deepEqual(r.upgraded, []);
  assert.deepEqual(r.removed, []);
});

test('adding a missing keyword to the resume raises the score and says which term did it', () => {
  const d = data();
  const seen = S.seen(d.report.keywords, d.resume);
  d.resume.skills[1].items.push('Power Query');
  const r = S.rescore(d.report.keywords, d.resume, seen);
  assert.deepEqual(r.upgraded, ['Power Query']);
  assert.ok(r.scores.after > matchScores(d.report.keywords).after);
  assert.equal(r.scores.before, matchScores(d.report.keywords).before, 'the "before" score never changes');
  const k = r.keywords.find((x) => x.term === 'Power Query');
  assert.equal(k.status, 'added');
  assert.equal(k.byEdit, 'added');
});

test('a gap bullet that names the missing tool counts too', () => {
  const d = data();
  const seen = S.seen(d.report.keywords, d.resume);
  d.resume.experience[0].bullets.push('Loaded warehouse tables into Snowflake for the weekly report');
  assert.deepEqual(S.rescore(d.report.keywords, d.resume, seen).upgraded, ['Snowflake / cloud data warehouse']);
});

test('deleting a keyword that was written word-for-word lowers the score again', () => {
  const d = data();
  const seen = S.seen(d.report.keywords, d.resume);
  assert.ok(seen.includes('Power BI'));
  d.resume.summary = d.resume.summary.replace(/Power BI/g, 'BI');
  d.resume.skills.forEach((g) => { g.items = g.items.filter((i) => !/Power BI/.test(i)); });
  d.resume.experience.forEach((j) => { j.bullets = j.bullets.map((b) => b.replace(/Power BI/g, 'reporting')); });
  const r = S.rescore(d.report.keywords, d.resume, seen);
  assert.deepEqual(r.removed, ['Power BI']);
  assert.equal(r.keywords.find((x) => x.term === 'Power BI').status, 'missing');
  assert.ok(r.scores.after < matchScores(d.report.keywords).after);
});

test('keywords judged from meaning (not written word-for-word) are never dropped', () => {
  const d = data();
  const seen = S.seen(d.report.keywords, d.resume);
  assert.equal(seen.includes('2+ years in a data or reporting role'), false);
  const r = S.rescore(d.report.keywords, d.resume, seen);
  assert.equal(r.keywords.find((x) => x.term === '2+ years in a data or reporting role').status, 'matched');
});

test('the original keyword list is never changed (a new list is returned)', () => {
  const d = data();
  const before = JSON.stringify(d.report.keywords);
  d.resume.skills[1].items.push('Python');
  S.rescore(d.report.keywords, d.resume, S.seen(d.report.keywords, d.resume));
  assert.equal(JSON.stringify(d.report.keywords), before);
});
