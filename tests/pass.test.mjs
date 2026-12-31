// Pass codes: the owner makes one for a person; they type it once per device on the normal site and their
// browser keeps a signed pass, so the daily limit doesn't apply. Stored scrambled, guesses locked out after 5,
// revocable, and nothing about the person is recorded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { memoryKV, memoryLimiter } from './helpers.mjs';
import { reserveRun, readUsage, siteStats, saveLimits } from '../lib/limits.js';

const ORIGIN = 'https://resume.sharmagroup.dev';
const env = async () => ({ SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter(), ADMIN_PASSWORD: 'correct horse battery', IP_SALT: 'salt', DAILY_PER_IP: '3', DAILY_TOTAL: '15' });
const call = (e, path, { body, cookie = '', ip = '203.0.113.7', method } = {}) => worker.fetch(new Request(ORIGIN + path, {
  method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, origin: ORIGIN, cookie }, body: body ? JSON.stringify(body) : undefined }), e, { waitUntil() {} });
const owner = async (e) => (await call(e, '/api/admin/login', { body: { password: 'correct horse battery' }, ip: '10.0.0.1' })).headers.get('set-cookie').split(';')[0];
const make = async (e, label = 'Sadaf') => (await call(e, '/api/admin/passadd', { body: { label }, cookie: await owner(e) })).json();

test('only the owner can make, list or switch off pass codes', async () => {
  const e = await env();
  assert.equal((await call(e, '/api/admin/passadd', { body: { label: 'Sadaf' } })).status, 401);
  assert.equal((await call(e, '/api/admin/passes')).status, 401);
  assert.equal((await call(e, '/api/admin/passdel', { body: { id: 'x' } })).status, 401);
});

test('a new code starts with the name, is long and random, and is shown only once', async () => {
  const e = await env();
  const r = await make(e);
  assert.match(r.code, /^SADAF-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(r.passes.length, 1);
  assert.equal(r.passes[0].label, 'Sadaf');
  assert.equal(JSON.stringify(r.passes).includes(r.code), false, 'the list never shows the code');
  assert.equal(JSON.stringify([...e.SHORTLIST_KV.store.values()]).includes(r.code.replace(/-/g, '')), false, 'stored scrambled');
});

test('typing the code (any case, with or without dashes or spaces) gives this browser a secure pass', async () => {
  const e = await env();
  const { code } = await make(e);
  const res = await call(e, '/api/pass', { body: { code: ' ' + code.toLowerCase().replace(/-/g, ' ') + ' ' } });
  assert.equal(res.status, 200);
  const set = res.headers.get('set-cookie');
  for (const part of ['sl_pass=', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(set.includes(part), part);
  const usage = await (await call(e, '/api/usage', { cookie: set.split(';')[0] })).json();
  assert.equal(usage.you.unlimited, true);
  assert.equal(usage.you.reason, 'pass');
});

test('with a pass there is no daily limit and the runs do not use up the site total', async () => {
  const e = await env(); await saveLimits(e, 3, 15);
  for (let i = 0; i < 6; i++) assert.ok((await reserveRun(e, '203.0.113.7', undefined, { pass: true })).pass);
  const u = await readUsage(e, '198.51.100.2');
  assert.equal(u.site.used, 0);
  assert.equal((await siteStats(e)).today.pass, 6);
});

test('wrong codes: a clear message, then a lockout after 5 tries, even for the right code', async () => {
  const e = await env();
  const { code } = await make(e);
  const first = await call(e, '/api/pass', { body: { code: 'SADAF-AAAA-BBBB' } });
  assert.equal(first.status, 401);
  assert.match((await first.json()).error, /doesn’t work|4 tries left/);
  for (let i = 0; i < 4; i++) await call(e, '/api/pass', { body: { code: 'NOPE-' + i } });
  assert.equal((await call(e, '/api/pass', { body: { code } })).status, 429);
  assert.equal((await call(e, '/api/pass', { body: { code }, ip: '192.0.2.9' })).status, 200, 'another connection is fine');
});

test('50 guesses at once still only get 5 checked', async () => {
  const e = await env(); await make(e);
  const out = await Promise.all(Array.from({ length: 50 }, (_, k) => call(e, '/api/pass', { body: { code: 'GUESS-' + k }, ip: '198.51.100.66' }).then((r) => r.status)));
  assert.equal(out.filter((s) => s === 401).length, 5);
  assert.equal(out.filter((s) => s === 429).length, 45);
});

test('switching a code off stops it on every device straight away', async () => {
  const e = await env();
  const { code, passes } = await make(e);
  const cookie = (await call(e, '/api/pass', { body: { code } })).headers.get('set-cookie').split(';')[0];
  await call(e, '/api/admin/passdel', { body: { id: passes[0].id }, cookie: await owner(e) });
  const u = await (await call(e, '/api/usage', { cookie })).json();
  assert.notEqual(u.you.unlimited, true);
  assert.equal((await call(e, '/api/pass', { body: { code } })).status, 401, 'the code no longer works either');
});

test('a forged or edited pass is ignored', async () => {
  const e = await env();
  const { code } = await make(e);
  const real = (await call(e, '/api/pass', { body: { code } })).headers.get('set-cookie').split(';')[0];
  const [, val] = real.split('=');
  const parts = val.split('.');
  for (const bad of ['sl_pass=abc', 'sl_pass=' + parts[0] + '.9999999999.' + parts[2], 'sl_pass=' + parts[0] + '.' + parts[1] + '.' + 'f'.repeat(64)]) {
    assert.notEqual((await (await call(e, '/api/usage', { cookie: bad })).json()).you.unlimited, true, bad);
  }
});
