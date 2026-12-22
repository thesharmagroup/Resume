import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onRequestPost } from '../functions/api/fixes.js';
import { FIX_PROMPT, FixSchema, validateFixes, buildFixContent, mapFixes } from '../lib/fixes.js';
import { memoryKV, memoryLimiter, mockClaude, sampleResult } from './helpers.mjs';

const S = sampleResult();
const ORIGIN = 'https://shortlist.example';
const R = S.result.resume;
const flagged = [
  { path: 'experience.0.bullets.2', text: R.experience[0].bullets[2], issue: '4 bullets have no number' },
  { path: 'summary', text: R.summary, issue: 'Summary doesn’t name the job' }
];
const gaps = [{ requirement: 'Track KPIs (delivery, cost, utilization)', strength: 'partial', where: 'Northwind: weekly KPI reports' }];
const body = { title: S.title, job: S.job, resume: R, lines: flagged, coverage: gaps };
const post = (b) => new Request(`${ORIGIN}/api/fixes`, {
  method: 'POST', body: JSON.stringify(b),
  headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': '203.0.113.7' }
});
const lines = async (res) => (await res.text()).trim().split('\n').map((l) => JSON.parse(l));

test('Claude is told to keep every fact, use [X] instead of guessing, and only suggest gap bullets that are true', () => {
  assert.match(FIX_PROMPT, /Never invent employers, tools, results, numbers/);
  assert.match(FIX_PROMPT, /write \[X\] exactly where the number goes/);
  assert.match(FIX_PROMPT, /ONLY if it is true for them/);
});

test('validates the request and keeps only real line paths', () => {
  assert.equal(validateFixes(body).ok, true);
  const v = validateFixes({ ...body, lines: [...flagged, { path: '__proto__.x', text: 'hack' }, { path: 'experience.0.bullets.1', text: '' }] });
  assert.deepEqual(v.value.lines.map((l) => l.path), ['experience.0.bullets.2', 'summary']);
  assert.deepEqual(Object.keys(validateFixes({ title: '', job: 'x', resume: null }).errors).sort(), ['job', 'lines', 'resume', 'title']);
  assert.equal(validateFixes({ ...body, lines: Array(40).fill(flagged[0]) }).value.lines.length, 20, 'at most 20 lines');
});

test('the prompt numbers the lines, the gaps and the jobs', () => {
  const t = buildFixContent(validateFixes(body).value)[0].text;
  assert.match(t, /L1 \(4 bullets have no number\): Produce weekly sales/);
  assert.match(t, /L2 \(Summary doesn’t name the job\): Reporting and data professional/);
  assert.match(t, /C1 \(partly covered\): Track KPIs/);
  assert.match(t, /0: Reporting Coordinator, Northwind Supply Co\.\n1: Assistant Store Manager/);
});

test('ids are mapped back to the visitor’s lines; unknown ids, empty answers and bad roles are dropped', () => {
  const input = validateFixes(body).value;
  const out = mapFixes(input, {
    lines: [{ id: 'L1', better: 'Produce weekly KPI reports for [X] managers', why: 'Adds scope.' }, { id: 'L9', better: 'made up', why: '' }, { id: 'L2', better: ' ', why: '' }],
    coverage: [{ id: 'C1', bullet: 'Tracked delivery times each week', role: 7, note: 'Only if true.' }, { id: 'C5', bullet: 'x', role: 0, note: '' }]
  });
  assert.deepEqual(out.lines, [{ path: 'experience.0.bullets.2', text: R.experience[0].bullets[2], better: 'Produce weekly KPI reports for [X] managers', why: 'Adds scope.' }]);
  assert.deepEqual(out.coverage, [{ requirement: gaps[0].requirement, bullet: 'Tracked delivery times each week', role: -1, note: 'Only if true.' }]);
});

test('the demo suggestions match the sample resume and the reply format', () => {
  const w = {}; new Function('window', readFileSync(new URL('../public/sample.js', import.meta.url), 'utf8'))(w);
  for (const l of w.SHORTLIST_SAMPLE.fixes.lines) {
    const v = l.path.split('.').reduce((o, k) => o[/^\d+$/.test(k) ? Number(k) : k], R);
    assert.equal(v, l.text, l.path);
  }
});

test('full request: one run, medium effort, suggestions mapped back by path', async () => {
  const reply = { lines: [{ id: 'L1', better: 'Produce weekly sales and inventory KPI reports for [X] department managers', why: 'Adds scope.' }], coverage: [{ id: 'C1', bullet: 'Tracked weekly stock turnover against targets', role: 0, note: 'Only if you tracked it.' }] };
  assert.doesNotThrow(() => FixSchema.parse(reply));
  const mock = await mockClaude({ reply: JSON.stringify(reply) });
  try {
    const kv = memoryKV(), lim = await memoryLimiter();
    const res = await onRequestPost({ request: post(body), env: { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: mock.url, SHORTLIST_KV: kv, LIMITER: lim } });
    const done = (await lines(res)).at(-1);
    assert.equal(done.t, 'done');
    assert.equal(done.data.lines[0].path, 'experience.0.bullets.2');
    assert.equal(done.data.coverage[0].role, 0);
    assert.equal(done.left, 4, 'uses one of the day’s rewrites');
    const sent = mock.seen[0].body;
    assert.equal(sent.output_config.effort, 'medium');
    assert.equal(sent.output_config.format.type, 'json_schema');
    assert.equal(sent.system[0].text, FIX_PROMPT);
  } finally { await mock.close(); }
});

test('nothing to fix is refused before Claude is called, and uses no rewrite', async () => {
  const kv = memoryKV(), lim = await memoryLimiter();
  const res = await onRequestPost({ request: post({ ...body, lines: [], coverage: [] }), env: { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: 'http://127.0.0.1:9', SHORTLIST_KV: kv, LIMITER: lim } });
  assert.equal(res.status, 400);
  assert.equal(lim.store.size, 0);
});
