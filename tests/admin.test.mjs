import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { memoryKV, memoryLimiter } from './helpers.mjs';
import { reserveRun, readUsage, currentLimits, dayKey } from '../lib/limits.js';
import { isOwner } from '../lib/admin.js';

const ORIGIN = 'https://resume.sharmagroup.dev';
const makeEnv = async (extra = {}) => ({ SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter(), ADMIN_PASSWORD: 'correct horse battery', IP_SALT: 's', DAILY_PER_IP: '5', DAILY_TOTAL: '30', ...extra });
const call = (env, path, { method = 'GET', body, cookie = '', ip = '203.0.113.7', origin = ORIGIN } = {}) =>
  worker.fetch(new Request(ORIGIN + path, {
    method,
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, origin, cookie },
    body: body ? JSON.stringify(body) : undefined
  }), env, { waitUntil() {} });
const cookieOf = (res) => (res.headers.get('set-cookie') || '').split(';')[0];

test('signing in sets a secure, HttpOnly cookie that makes the browser the owner', async () => {
  const env = await makeEnv();
  assert.deepEqual(await (await call(env, '/api/admin/me')).json(), { configured: true, owner: false });
  const res = await call(env, '/api/admin/login', { method: 'POST', body: { password: 'correct horse battery' } });
  assert.equal(res.status, 200);
  const set = res.headers.get('set-cookie');
  for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(set.includes(part), part);
  const me = await (await call(env, '/api/admin/me', { cookie: cookieOf(res) })).json();
  assert.equal(me.owner, true);
});

test('wrong passwords lock that connection out after 5 tries, even for the right password', async () => {
  const env = await makeEnv();
  for (let i = 0; i < 5; i++) assert.equal((await call(env, '/api/admin/login', { method: 'POST', body: { password: 'nope' } })).status, 401);
  const locked = await call(env, '/api/admin/login', { method: 'POST', body: { password: 'correct horse battery' } });
  assert.equal(locked.status, 429);
  const other = await call(env, '/api/admin/login', { method: 'POST', body: { password: 'correct horse battery' }, ip: '198.51.100.2' });
  assert.equal(other.status, 200, 'another connection is not locked');
});

test('a forged, tampered or expired cookie is not the owner, and changing the password signs everyone out', async () => {
  const env = await makeEnv();
  const good = cookieOf(await call(env, '/api/admin/login', { method: 'POST', body: { password: 'correct horse battery' } }));
  const req = (cookie) => new Request(ORIGIN, { headers: { cookie } });
  assert.equal(await isOwner(req(good), env), true);
  assert.equal(await isOwner(req(good.replace(/.$/, (c) => (c === '0' ? '1' : '0'))), env), false);
  assert.equal(await isOwner(req('sl_owner=99999999999.' + 'a'.repeat(64)), env), false);
  assert.equal(await isOwner(req(good), env, Date.now() + 31 * 24 * 3600 * 1000), false, 'expires after 30 days');
  assert.equal(await isOwner(req(good), { ...env, ADMIN_PASSWORD: 'a brand new password' }), false);
});

test('without ADMIN_PASSWORD the admin page is off and nobody is the owner', async () => {
  const env = await makeEnv({ ADMIN_PASSWORD: undefined });
  assert.equal((await call(env, '/api/admin/login', { method: 'POST', body: { password: 'x' } })).status, 503);
  assert.deepEqual(await (await call(env, '/api/admin/me')).json(), { configured: false, owner: false });
});

test('stats, limits and reset need the owner, and POSTs from another site are blocked', async () => {
  const env = await makeEnv();
  for (const [path, method] of [['/api/admin/stats', 'GET'], ['/api/admin/limits', 'POST'], ['/api/admin/reset', 'POST']]) {
    assert.equal((await call(env, path, { method, body: method === 'POST' ? { perIp: 1, total: 1 } : undefined })).status, 401, path);
  }
  const cookie = cookieOf(await call(env, '/api/admin/login', { method: 'POST', body: { password: 'correct horse battery' } }));
  assert.equal((await call(env, '/api/admin/reset', { method: 'POST', body: {}, cookie, origin: 'https://evil.example' })).status, 403);
  assert.equal((await call(env, '/api/admin/limits', { method: 'POST', body: { perIp: -1, total: 30 }, cookie })).status, 400);
});

test('the owner changes the limits without a redeploy, sees today and 7 days, and can reset today', async () => {
  const env = await makeEnv();
  const now = new Date();
  await reserveRun(env, '198.51.100.2', now);
  await reserveRun(env, '198.51.100.2', now);
  await reserveRun(env, '192.0.2.9', now);
  const cookie = cookieOf(await call(env, '/api/admin/login', { method: 'POST', body: { password: 'correct horse battery' } }));
  const stats = await (await call(env, '/api/admin/stats', { cookie })).json();
  assert.equal(stats.today.day, dayKey(now));
  assert.equal(stats.today.used, 3);
  assert.equal(stats.today.visitors, 2);
  assert.equal(stats.days.length, 7);
  assert.deepEqual({ perIp: stats.limits.perIp, total: stats.limits.total }, { perIp: 5, total: 30 });
  assert.equal(stats.limits.promo, null);

  const changed = await (await call(env, '/api/admin/limits', { method: 'POST', body: { perIp: 8, total: 50 }, cookie })).json();
  assert.deepEqual(changed.limits.base, { perIp: 8, total: 50 });
  assert.equal(changed.limits.perIp, 8);
  assert.deepEqual((await currentLimits(env)).base, { perIp: 8, total: 50 });

  const reset = await (await call(env, '/api/admin/reset', { method: 'POST', body: {}, cookie })).json();
  assert.equal(reset.today.used, 0);
  assert.equal(reset.today.visitors, 0);
  assert.equal(reset.cleared, 2);
});

test('the owner has no daily limit, does not use up the site total, and is counted apart', async () => {
  const env = await makeEnv({ DAILY_PER_IP: '1', DAILY_TOTAL: '1' });
  for (let i = 0; i < 4; i++) assert.ok((await reserveRun(env, '203.0.113.7', undefined, { owner: true })).owner);
  await reserveRun(env, '198.51.100.2'); // a visitor still gets the site's one run
  await assert.rejects(reserveRun(env, '192.0.2.9'), (e) => e.extra.code === 'daily_total');
  assert.equal((await readUsage(env, '203.0.113.7', undefined, { owner: true })).you.unlimited, true);
  const cookie = cookieOf(await call(env, '/api/admin/login', { method: 'POST', body: { password: 'correct horse battery' } }));
  const stats = await (await call(env, '/api/admin/stats', { cookie })).json();
  assert.equal(stats.today.owner, 4);
  assert.equal(stats.today.used, 1);
  const usage = await (await call(env, '/api/usage', { cookie })).json();
  assert.equal(usage.you.unlimited, true);
});

test('POST /no-js answers with a plain page asking for JavaScript, without echoing what was sent', async () => {
  const env = await makeEnv();
  const res = await worker.fetch(new Request(ORIGIN + '/no-js', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'title=Secret+Title&resume=my+private+resume' }), env, { waitUntil() {} });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  const text = await res.text();
  assert.match(text, /JavaScript/);
  assert.doesNotMatch(text, /Secret Title|private resume/);
});
