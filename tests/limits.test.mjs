import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reserveRun } from '../lib/limits.js';
import { HttpError } from '../lib/http.js';
import { memoryKV } from './helpers.mjs';

const day = new Date('2026-12-20T15:00:00Z');

test('allows the default 5 rewrites per connection per day, then refuses', async () => {
  const env = { SHORTLIST_KV: memoryKV(), DAILY_TOTAL: '50' };
  for (const left of [4, 3, 2, 1, 0]) assert.equal((await reserveRun(env, '203.0.113.7', day)).left, left);
  await assert.rejects(reserveRun(env, '203.0.113.7', day), (e) => e.status === 429 && e.extra.code === 'daily_ip');
  assert.equal((await reserveRun(env, '198.51.100.2', day)).left, 4); // another visitor is unaffected
  assert.equal((await reserveRun(env, '203.0.113.7', new Date('2026-12-21T01:00:00Z'))).left, 4); // next day resets
});

test('the daily total caps everyone, and the IP never appears in storage', async () => {
  const kv = memoryKV();
  const env = { SHORTLIST_KV: kv, DAILY_TOTAL: '2', DAILY_PER_IP: '5' };
  await reserveRun(env, '203.0.113.7', day);
  await reserveRun(env, '198.51.100.2', day);
  await assert.rejects(reserveRun(env, '192.0.2.9', day), (e) => e.extra.code === 'daily_total');
  assert.equal([...kv.store.keys()].some((k) => k.includes('203.0.113')), false);
});

test('fails closed when no KV store is bound', async () => {
  await assert.rejects(reserveRun({}, '203.0.113.7', day), (e) => e instanceof HttpError && e.status === 503);
});

test('by default the whole site stops after 5 rewrites a day', async () => {
  const env = { SHORTLIST_KV: memoryKV() };
  for (const ip of ['192.0.2.1', '192.0.2.2', '192.0.2.3', '192.0.2.4', '192.0.2.5']) await reserveRun(env, ip, day);
  await assert.rejects(reserveRun(env, '192.0.2.6', day), (e) => e.extra.code === 'daily_total');
});

test('a released run gives the rewrite back', async () => {
  const env = { SHORTLIST_KV: memoryKV() };
  const first = await reserveRun(env, '203.0.113.7', day);
  assert.equal(first.left, 4);
  await first.release();
  assert.equal((await reserveRun(env, '203.0.113.7', day)).left, 4);
});
