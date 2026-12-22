// The counters behind the daily limits and the admin lockout (lib/counter.js, run inside the Limiter
// Durable Object). Each check-and-count happens in one step, so requests arriving together cannot all
// read the same old number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CounterCore } from '../lib/counter.js';
import { memoryStorage, memoryKV, memoryLimiter } from './helpers.mjs';
import { reserveRun } from '../lib/limits.js';
import { login } from '../lib/admin.js';

const H = 3600e3, T0 = Date.UTC(2026, 11, 20, 15);
const core = () => new CounterCore(memoryStorage());
const res = (o) => ({ ipKey: 'ip:d:a', totalKey: 'total:d', perIp: 2, total: 3, ipTtl: 48 * H, totalTtl: 216 * H, now: T0, ...o });

test('reserve counts up to the per-person and site caps, then refuses with the reason', async () => {
  const c = core();
  assert.deepEqual(await c.reserve(res()), { ok: true, ipUsed: 1, totalUsed: 1 });
  assert.equal((await c.reserve(res())).ok, true);
  assert.deepEqual(await c.reserve(res()), { ok: false, code: 'daily_ip', ipUsed: 2, totalUsed: 2 });
  assert.equal((await c.reserve(res({ ipKey: 'ip:d:b' }))).ok, true);
  assert.deepEqual(await c.reserve(res({ ipKey: 'ip:d:c' })), { ok: false, code: 'daily_total', ipUsed: 0, totalUsed: 3 });
});

test('release gives one back and never goes below zero', async () => {
  const c = core();
  await c.reserve(res());
  await c.release(res());
  await c.release(res());
  assert.deepEqual(await c.read(['ip:d:a', 'total:d'], T0), [0, 0]);
});

test('counts expire: a visitor count is gone after 48 hours, and sweep deletes expired entries', async () => {
  const s = memoryStorage(), c = new CounterCore(s);
  await c.reserve(res());
  assert.deepEqual(await c.read(['ip:d:a', 'total:d'], T0 + 47 * H), [1, 1]);
  assert.deepEqual(await c.read(['ip:d:a', 'total:d'], T0 + 49 * H), [0, 1]);
  assert.equal(await c.sweep(T0 + 49 * H), 1);
  assert.equal(s.store.has('ip:d:a'), false);
  assert.equal(s.store.has('total:d'), true);
});

test('count and clear work by prefix, for the admin page', async () => {
  const c = core();
  for (const k of ['a', 'b', 'c']) await c.reserve(res({ ipKey: 'ip:d:' + k, perIp: 5, total: 9 }));
  assert.equal(await c.count('ip:d:', T0), 3);
  assert.equal(await c.clear('ip:d:'), 3);
  assert.equal(await c.count('ip:d:', T0), 0);
});

test('attempt allows max tries in a window, then blocks until it expires', async () => {
  const c = core();
  for (let i = 1; i <= 3; i++) assert.deepEqual(await c.attempt('fail:x', 3, 15 * 60e3, T0), { allowed: true, count: i });
  assert.deepEqual(await c.attempt('fail:x', 3, 15 * 60e3, T0), { allowed: false, count: 3 });
  assert.equal((await c.attempt('fail:x', 3, 15 * 60e3, T0 + 16 * 60e3)).allowed, true);
  await c.forget('fail:x');
  assert.deepEqual(await c.read(['fail:x'], T0), [0]);
});

test('RACE: 200 visitors pressing at the same moment never get past a site limit of 30', async () => {
  const env = { SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter({ delay: 8 }), DAILY_PER_IP: '5', DAILY_TOTAL: '30' };
  const out = await Promise.allSettled(Array.from({ length: 200 }, (_, i) => reserveRun(env, '100.0.' + (i >> 8) + '.' + (i & 255))));
  assert.equal(out.filter((r) => r.status === 'fulfilled').length, 30);
  assert.ok(out.filter((r) => r.status === 'rejected').every((r) => r.reason.extra.code === 'daily_total'));
});

test('RACE: one connection firing 50 requests at once gets exactly its 5', async () => {
  const env = { SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter({ delay: 8 }), DAILY_PER_IP: '5', DAILY_TOTAL: '1000' };
  const out = await Promise.allSettled(Array.from({ length: 50 }, () => reserveRun(env, '203.0.113.7')));
  assert.equal(out.filter((r) => r.status === 'fulfilled').length, 5);
});

test('RACE: 50 password guesses at once only get 5 checked; the rest are locked out', async () => {
  const env = { SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter({ delay: 8 }), ADMIN_PASSWORD: 'correct horse battery' };
  const out = await Promise.allSettled(Array.from({ length: 50 }, (_, k) => login(env, 'guess-' + k, '198.51.100.9')));
  const status = out.map((r) => r.reason && r.reason.status);
  assert.equal(status.filter((s) => s === 401).length, 5);
  assert.equal(status.filter((s) => s === 429).length, 45);
});

test('fails closed: no limiter bound means no rewrites and no sign-in', async () => {
  await assert.rejects(reserveRun({ SHORTLIST_KV: memoryKV() }, '203.0.113.7'), (e) => e.status === 503);
  await assert.rejects(login({ SHORTLIST_KV: memoryKV(), ADMIN_PASSWORD: 'correct horse battery' }, 'x', '1.2.3.4'), (e) => e.status === 503);
});
