// "Recruiter's 10-second read": the original resume's score and first impression, 3 red flags with their
// fixes, and how a busy hiring manager skims each section of the new resume. Plus the XYZ bullet formula.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OutputSchema, OUTPUT_SCHEMA } from '../lib/schema.js';
import { SYSTEM_PROMPT } from '../lib/prompt.js';
import { sampleResult } from './helpers.mjs';

const window = {};
new Function('window', readFileSync(new URL('../public/recruiter.js', import.meta.url), 'utf8'))(window);
const R = window.ShortlistRecruiter;
const sample = () => structuredClone(sampleResult().result);
const withScores = (d) => ({ ...d, scores: { before: 46, after: 83 } });

test('the reply format asks for the recruiter read, and the sample passes it', () => {
  const rr = OUTPUT_SCHEMA.properties.report.properties.recruiter_read;
  assert.deepEqual(Object.keys(rr.properties).sort(), ['first_impression', 'red_flags', 'skim']);
  assert.deepEqual(rr.properties.skim.items.properties.verdict.enum, ['read', 'skim', 'skip']);
  assert.doesNotThrow(() => OutputSchema.parse(sample()));
});

test('a skim verdict outside read, skim or skip is rejected', () => {
  const bad = sample();
  bad.report.recruiter_read.skim[0].verdict = 'love it';
  assert.throws(() => OutputSchema.parse(bad));
});

test('the prompt asks for the XYZ bullet formula without inventing results, and for 3 red flags', () => {
  assert.match(SYSTEM_PROMPT, /XYZ formula/);
  assert.match(SYSTEM_PROMPT, /measured by/);
  assert.match(SYSTEM_PROMPT, /recruiter_read/);
  assert.match(SYSTEM_PROMPT, /first 10 seconds/);
  assert.match(SYSTEM_PROMPT, /ORIGINAL resume/);
});

test('verdict for the original score: under 50 filtered out, 50-74 skimmed, 75+ through', () => {
  assert.equal(R.verdict(37).level, 'stretch');
  assert.match(R.verdict(37).text, /filtered out/);
  assert.equal(R.verdict(50).level, 'good');
  assert.equal(R.verdict(74).level, 'good');
  assert.equal(R.verdict(75).level, 'strong');
});

test('view: original score, first impression, at most 3 numbered red flags, and the skim in resume order', () => {
  const d = withScores(sample());
  d.report.recruiter_read.red_flags.push({ flag: 'extra', fix: 'extra' });
  const v = R.view(d);
  assert.equal(v.before, 46);
  assert.equal(v.after, 83);
  assert.ok(v.impression.length > 10);
  assert.equal(v.flags.length, 3);
  assert.deepEqual(v.flags.map((f) => f.n), [1, 2, 3]);
  assert.ok(v.skim.every((s) => ['Read', 'Skimmed', 'Skipped'].includes(s.label)));
});

test('view: a result saved before this feature (no recruiter read) shows nothing instead of breaking', () => {
  const d = withScores(sample());
  delete d.report.recruiter_read;
  assert.equal(R.view(d), null);
  assert.equal(R.view(null), null);
});

test('the page has the panel, and loads the script before render.js', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="recruiterBlock"/);
  assert.ok(html.indexOf('recruiter.js') > 0 && html.indexOf('recruiter.js') < html.indexOf('render.js'));
});
