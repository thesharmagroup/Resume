import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/tailor.js';
import { SYSTEM_PROMPT, JSON_RULES } from '../lib/prompt.js';
import { readJson } from '../lib/claude.js';
import { OutputSchema } from '../lib/schema.js';
import { memoryKV, memoryLimiter, mockClaude, sampleResult } from './helpers.mjs';

const S = sampleResult();
const ORIGIN = 'https://shortlist.example';

function post(body, headers = {}) {
  return new Request(`${ORIGIN}/api/tailor`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': '203.0.113.7', ...headers }
  });
}
const body = { title: S.title, job: S.job, resumeText: S.resume };

async function lines(res) {
  return (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
}

test('full rewrite: the SDK request is well-formed and the visitor gets the checked result', async () => {
  const mock = await mockClaude({ reply: JSON.stringify(S.result) });
  try {
    const env = { ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_BASE_URL: mock.url, SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter() };
    const res = await onRequestPost({ request: post(body), env });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /ndjson/);
    const out = await lines(res);
    assert.equal(out[0].t, 'wait');
    const done = out.at(-1);
    assert.equal(done.t, 'done');
    assert.deepEqual(done.data.scores, { before: 46, after: 83 });
    assert.equal(done.data.resume.name, 'Jordan Reyes');
    assert.equal(done.left, 4);

    const sent = mock.seen[0];
    assert.match(sent.url, /^\/v1\/messages/);
    assert.match(sent.headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
    assert.ok(sent.headers['x-api-key'] === 'test-key' || sent.headers.authorization === 'Bearer test-key');
    assert.equal(sent.body.model, 'claude-opus-5-5');
    assert.equal(sent.body.fallbacks, 'default');
    assert.equal(sent.body.stream, true);
    assert.deepEqual(sent.body.thinking, { type: 'adaptive' });
    assert.equal(sent.body.output_config.effort, 'high');
    // The resume format is too big for the API to enforce, so it is described in the prompt instead.
    assert.equal(sent.body.output_config.format, undefined);
    assert.equal(sent.body.system[0].text, SYSTEM_PROMPT + JSON_RULES);
    assert.match(JSON_RULES, /"coverage"/);
    const userText = sent.body.messages[0].content.map((c) => c.text || '').join('\n');
    assert.match(userText, /<job_description>[\s\S]*Harbourline[\s\S]*<\/job_description>/);
    assert.match(userText, /<current_resume>[\s\S]*Jordan Reyes/);
  } finally { await mock.close(); }
});

test('a PDF resume is sent to Claude as a document block', async () => {
  const mock = await mockClaude({ reply: JSON.stringify(S.result) });
  try {
    const pdf = Buffer.from('%PDF-1.7 test').toString('base64');
    const env = { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: mock.url, SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter() };
    await (await onRequestPost({ request: post({ ...body, resumeText: '', resumePdf: pdf }), env })).text();
    const doc = mock.seen[0].body.messages[0].content.find((c) => c.type === 'document');
    assert.equal(doc.source.media_type, 'application/pdf');
    assert.equal(doc.source.data, pdf);
  } finally { await mock.close(); }
});

test('Claude flagging bad input reaches the visitor as a plain message', async () => {
  const empty = { ...structuredClone(S.result), input_problem: 'The resume box contains a cover letter, not a resume.' };
  const mock = await mockClaude({ reply: JSON.stringify(empty) });
  try {
    const env = { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: mock.url, SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter() };
    const last = (await lines(await onRequestPost({ request: post(body), env }))).at(-1);
    assert.deepEqual([last.t, last.status, last.error], ['error', 422, empty.input_problem]);
  } finally { await mock.close(); }
});

test('a refusal, a cut-off answer and a malformed answer each give a safe error', async () => {
  for (const [opts, status, re] of [
    [{ reply: '{}', stop: 'refusal' }, 422, /could not rewrite/],
    [{ reply: '{"resume":', stop: 'max_tokens' }, 422, /too long/],
    [{ reply: '{"resume": 1}' }, 503, /incomplete/]
  ]) {
    const mock = await mockClaude(opts);
    try {
      const env = { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: mock.url, SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter() };
      const last = (await lines(await onRequestPost({ request: post(body), env }))).at(-1);
      assert.equal(last.t, 'error');
      assert.equal(last.status, status);
      assert.match(last.error, re);
    } finally { await mock.close(); }
  }
});

test('a bad API key is logged for us but shown to the visitor as "not available"', async () => {
  const mock = await mockClaude({ status: 401 });
  const origError = console.error; console.error = () => {};
  try {
    const env = { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: mock.url, SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter() };
    const last = (await lines(await onRequestPost({ request: post(body), env }))).at(-1);
    assert.equal(last.status, 503);
    assert.doesNotMatch(last.error, /key|401|auth/i);
  } finally { console.error = origError; await mock.close(); }
});

test('checks that run before Claude is called: origin, honeypot, fields, setup, daily limit', async () => {
  const env = { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: 'http://127.0.0.1:9', SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter() };
  assert.equal((await onRequestPost({ request: post(body, { origin: 'https://evil.example' }), env })).status, 403);
  assert.equal((await onRequestPost({ request: post({ ...body, website: 'spam.biz' }), env })).status, 400);
  const fieldsRes = await onRequestPost({ request: post({ title: '', job: 'x', resumeText: '' }), env });
  assert.equal(fieldsRes.status, 400);
  assert.ok((await fieldsRes.json()).fields.title);
  assert.equal((await onRequestPost({ request: post(body), env: { SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter() } })).status, 503);
  assert.equal((await onRequestPost({ request: post(body), env: { ...env, REQUIRE_TURNSTILE: 'true' } })).status, 403);
  const capped = { ...env, DAILY_PER_IP: '0' };
  const lim = await onRequestPost({ request: post(body), env: capped });
  assert.equal(lim.status, 429);
  assert.match((await lim.json()).error, /reset at 12 am Newfoundland time/);
});

test('a missing API key does not use up a visitor\'s daily rewrites', async () => {
  const kv = memoryKV(), lim = await memoryLimiter();
  await onRequestPost({ request: post(body), env: { SHORTLIST_KV: kv, LIMITER: lim } });
  assert.equal(lim.store.size, 0);
});

test('an oversized upload is refused from its declared size, before the body is read', async () => {
  const env = { ANTHROPIC_API_KEY: 'k', SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter() };
  const res = await onRequestPost({ request: post(body, { 'content-length': String(9 * 1024 * 1024) }), env });
  assert.equal(res.status, 413);
});

test('when the API rejects a request, the visitor sees its reason and keeps the daily rewrite', async () => {
  const http = await import('node:http');
  const server = http.createServer((req, res) => {
    req.resume(); req.on('end', () => {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'output_config.format.schema: too complex' } }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origError = console.error; console.error = () => {};
  try {
    const kv = memoryKV(), lim = await memoryLimiter();
    const env = { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}`, SHORTLIST_KV: kv, LIMITER: lim };
    const last = (await lines(await onRequestPost({ request: post(body), env }))).at(-1);
    assert.equal(last.status, 422);
    assert.equal(last.detail, 'output_config.format.schema: too complex');
    assert.equal(last.refund, undefined);
    assert.equal(lim.store.size, 0); // the reservation was given back
  } finally { console.error = origError; await new Promise((r) => server.close(r)); }
});

test('a malformed answer gets exactly one correction round before failing', async () => {
  const mock = await mockClaude({ reply: '{"resume": 1}' });
  const origError = console.error; console.error = () => {};
  try {
    const env = { ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: mock.url, SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter() };
    const last = (await lines(await onRequestPost({ request: post(body), env }))).at(-1);
    assert.equal(last.status, 503);
    assert.equal(mock.seen.length, 2);
    const fix = mock.seen[1].body.messages.at(-1).content;
    assert.match(fix, /not valid for the required format/);
  } finally { console.error = origError; await mock.close(); }
});

test('an answer wrapped in a code fence or extra words is still read', () => {
  const json = JSON.stringify(S.result);
  for (const text of ['```json\n' + json + '\n```', 'Here it is:\n' + json]) {
    const r = readJson({ content: [{ type: 'text', text }] }, OutputSchema);
    assert.equal(r.ok, true);
    assert.equal(r.value.resume.name, 'Jordan Reyes');
  }
  assert.equal(readJson({ content: [{ type: 'text', text: 'sorry' }] }, OutputSchema).ok, false);
});
