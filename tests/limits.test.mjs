import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reserveRun, readUsage, dayKey } from '../lib/limits.js';
import { HttpError } from '../lib/http.js';
import { memoryKV, memoryLimiter } from './helpers.mjs';

const day = new Date('2026-12-20T15:00:00Z');

test('allows the default 5 rewrites per connection per day, then refuses', async () => {
  const env = { SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter(), DAILY_TOTAL: '50' };
  for (const left of [4, 3, 2, 1, 0]) assert.equal((await reserveRun(env, '203.0.113.7', day)).left, left);
  await assert.rejects(reserveRun(env, '203.0.113.7', day), (e) => e.status === 429 && e.extra.code === 'daily_ip');
  assert.equal((await reserveRun(env, '198.51.100.2', day)).left, 4); // another visitor is unaffected
  assert.equal((await reserveRun(env, '203.0.113.7', new Date('2026-12-21T04:00:00Z'))).left, 4); // next day (after 12 am St. John's) resets
});

test('the daily total caps everyone, and the IP never appears in storage', async () => {
  const kv = memoryKV(), lim = await memoryLimiter();
  const env = { SHORTLIST_KV: kv, LIMITER: lim, DAILY_TOTAL: '2', DAILY_PER_IP: '5' };
  await reserveRun(env, '203.0.113.7', day);
  await reserveRun(env, '198.51.100.2', day);
  await assert.rejects(reserveRun(env, '192.0.2.9', day), (e) => e.extra.code === 'daily_total');
  assert.equal([...lim.store.keys()].some((k) => k.includes('203.0.113')), false);
});

test('fails closed when no counter store is bound', async () => {
  await assert.rejects(reserveRun({}, '203.0.113.7', day), (e) => e instanceof HttpError && e.status === 503);
});

test('by default the whole site stops after 5 rewrites a day', async () => {
  const env = { SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter() };
  for (const ip of ['192.0.2.1', '192.0.2.2', '192.0.2.3', '192.0.2.4', '192.0.2.5']) await reserveRun(env, ip, day);
  await assert.rejects(reserveRun(env, '192.0.2.6', day), (e) => e.extra.code === 'daily_total');
});

test('a released run gives the rewrite back', async () => {
  const env = { SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter() };
  const first = await reserveRun(env, '203.0.113.7', day);
  assert.equal(first.left, 4);
  await first.release();
  assert.equal((await reserveRun(env, '203.0.113.7', day)).left, 4);
});

test('the day changes at 12 am St. John\'s time, not at midnight UTC', () => {
  assert.equal(dayKey(new Date('2026-12-21T03:29:00Z')), '2026-12-20'); // 11:59 pm NST
  assert.equal(dayKey(new Date('2026-12-21T03:30:00Z')), '2026-12-21'); // 12:00 am NST
  assert.equal(dayKey(new Date('2026-07-01T02:29:00Z')), '2026-06-30'); // 11:59 pm NDT (summer time)
  assert.equal(dayKey(new Date('2026-07-01T02:30:00Z')), '2026-07-01');
});

test('a run at 10 pm St. John\'s still counts for that day, after midnight UTC', async () => {
  const env = { SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter(), DAILY_PER_IP: '2' };
  await reserveRun(env, '203.0.113.7', new Date('2026-12-21T00:30:00Z')); // 9 pm NST on the 20th
  await reserveRun(env, '203.0.113.7', new Date('2026-12-21T02:30:00Z')); // 11 pm NST on the 20th
  await assert.rejects(reserveRun(env, '203.0.113.7', new Date('2026-12-21T03:00:00Z')), (e) => e.extra.code === 'daily_ip');
  assert.equal((await reserveRun(env, '203.0.113.7', new Date('2026-12-21T03:31:00Z'))).left, 1);
});

test('usage shows used and left for the visitor and the whole site without reserving', async () => {
  const env = { SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter(), DAILY_PER_IP: '5', DAILY_TOTAL: '30' };
  await reserveRun(env, '203.0.113.7', day);
  await reserveRun(env, '203.0.113.7', day);
  await reserveRun(env, '198.51.100.2', day);
  const u = await readUsage(env, '203.0.113.7', day);
  assert.deepEqual(u.you, { used: 2, limit: 5, left: 3 });
  assert.deepEqual(u.site, { used: 3, limit: 30, left: 27 });
  assert.deepEqual((await readUsage(env, '203.0.113.7', day)).you, u.you); // reading changes nothing
  assert.deepEqual((await readUsage(env, '192.0.2.9', day)).you, { used: 0, limit: 5, left: 5 });
});
