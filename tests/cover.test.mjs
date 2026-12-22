import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/cover.js';
import { COVER_PROMPT, CoverSchema, validateCover, resumeText } from '../lib/cover.js';
import { memoryKV, memoryLimiter, mockClaude, sampleResult } from './helpers.mjs';

const S = sampleResult();
const ORIGIN = 'https://shortlist.example';
const body = { title: S.title, job: S.job, employer: 'Harbourline Logistics', resume: S.result.resume };
const post = (b, headers = {}) => new Request(`${ORIGIN}/api/cover`, {
  method: 'POST', body: JSON.stringify(b),
  headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': '203.0.113.7', ...headers }
});
const lines = async (res) => (await res.text()).trim().split('\n').map((l) => JSON.parse(l));

test('the sample letter matches the format Claude must answer in', () => {
  assert.doesNotThrow(() => CoverSchema.parse(S.cover));
  assert.match(COVER_PROMPT, /Use only experience, skills, results and numbers that appear in the resume/);
  assert.match(COVER_PROMPT, /Say nothing about the employer that the job description doesn't say/);
});

test('needs a job title, the job posting and a valid tailored resume', () => {
  assert.equal(validateCover(body).ok, true);
  const bad = validateCover({ title: '', job: 'short', resume: { name: 'x' } });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['job', 'resume', 'title']);
});

test('the resume is given to Claude as readable text', () => {
  const t = resumeText(S.result.resume);
  assert.match(t, /^Jordan Reyes\nData Analyst/);
  assert.match(t, /Reporting Coordinator, Northwind Supply Co\. \| St\. John's, NL \| Mar 2022 – Present/);
  assert.match(t, /- Write SQL queries/);
});

test('full letter: medium effort, the resume and job in the request, the checked letter back', async () => {
  const mock = await mockClaude({ reply: JSON.stringify(S.cover) });
  try {
    const kv = memoryKV(), lim = await memoryLimiter();
    const res = await onRequestPost({ request: post(body), env: { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: mock.url, SHORTLIST_KV: kv, LIMITER: lim } });
    const done = (await lines(res)).at(-1);
    assert.equal(done.t, 'done');
    assert.equal(done.data.signature, 'Jordan Reyes');
    assert.equal(done.data.paragraphs.length, 4);
    const sent = mock.seen[0].body;
    assert.equal(sent.model, 'claude-opus-5-5');
    assert.equal(sent.output_config.effort, 'medium');
    assert.equal(sent.system[0].text, COVER_PROMPT);
    const text = sent.messages[0].content[0].text;
    assert.match(text, /Employer: Harbourline Logistics/);
    assert.match(text, /<resume>\nJordan Reyes/);
    assert.match(text, /<job_description>[\s\S]*Power BI or Tableau/);
    assert.equal(done.left, 4); // a letter uses one of the day's rewrites
  } finally { await mock.close(); }
});

test('a broken request is refused before Claude is called, and uses no rewrite', async () => {
  const kv = memoryKV(), lim = await memoryLimiter();
  const env = { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: 'http://127.0.0.1:9', SHORTLIST_KV: kv, LIMITER: lim };
  const res = await onRequestPost({ request: post({ ...body, resume: null }), env });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /resume is missing/);
  assert.equal((await onRequestPost({ request: post(body, { origin: 'https://evil.example' }), env })).status, 403);
  assert.equal(lim.store.size, 0);
});
