// A free period: higher limits (a safety cap, not unlimited) until a set moment, then the normal limits come
// back by themselves. The owner can end it early from the admin page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { memoryKV, memoryLimiter } from './helpers.mjs';
import { currentLimits, reserveRun, readUsage, saveLimits } from '../lib/limits.js';

const UNTIL = '2027-01-02T03:30:00Z'; // 12:00 am Jan 2 in St. John's = Jan 1, 11:59 pm is the last minute
const env = async (extra = {}) => ({ SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter(), DAILY_PER_IP: '5', DAILY_TOTAL: '30',
  PROMO_UNTIL: UNTIL, PROMO_PER_IP: '20', PROMO_TOTAL: '100', ADMIN_PASSWORD: 'correct horse battery', IP_SALT: 's', ...extra });
const dec31 = new Date('2026-12-31T18:00:00Z'), jan1Late = new Date('2027-01-02T03:29:00Z'), jan2 = new Date('2027-01-02T03:30:00Z');

test('during the free period the safety cap applies: 20 per person, 100 for the site', async () => {
  const e = await env(); await saveLimits(e, 3, 15);
  const l = await currentLimits(e, dec31);
  assert.equal(l.perIp, 20); assert.equal(l.total, 100);
  assert.deepEqual(l.base, { perIp: 3, total: 15 });
  assert.equal(l.promo.until, Date.parse(UNTIL));
  assert.equal((await currentLimits(e, jan1Late)).perIp, 20, 'still on at 11:59 pm on Jan 1');
});

test('at 12:00 am on Jan 2 the normal 3 and 15 come back by themselves', async () => {
  const e = await env(); await saveLimits(e, 3, 15);
  const l = await currentLimits(e, jan2);
  assert.equal(l.perIp, 3); assert.equal(l.total, 15); assert.equal(l.promo, null);
});

test('a visitor can make 20 runs in the free period and is stopped at the 21st', async () => {
  const e = await env(); await saveLimits(e, 3, 15);
  for (let i = 0; i < 20; i++) await reserveRun(e, '203.0.113.7', dec31);
  await assert.rejects(reserveRun(e, '203.0.113.7', dec31), (x) => x.status === 429 && x.extra.code === 'daily_ip');
});

test('the usage bar is told about the free period and when it ends', async () => {
  const e = await env(); await saveLimits(e, 3, 15);
  const u = await readUsage(e, '203.0.113.7', dec31);
  assert.equal(u.you.limit, 20);
  assert.equal(u.promo.until, Date.parse(UNTIL));
  assert.match(u.promo.ends, /Jan 1.*11:59 pm/);
  assert.deepEqual(u.promo.after, { perIp: 3, total: 15 }, 'the panel can say what the limits go back to');
  assert.equal((await readUsage(e, '203.0.113.7', jan2)).promo, null);
});

test('changing the normal limits during the free period keeps the free period', async () => {
  const e = await env(); await saveLimits(e, 3, 15); await saveLimits(e, 4, 16);
  const l = await currentLimits(e, dec31);
  assert.equal(l.perIp, 20); assert.deepEqual(l.base, { perIp: 4, total: 16 });
});

test('the owner can end the free period early; nobody else can', async () => {
  const e = await env(); await saveLimits(e, 3, 15);
  const ORIGIN = 'https://resume.sharmagroup.dev';
  const call = (path, body, cookie = '') => worker.fetch(new Request(ORIGIN + path, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.1', origin: ORIGIN, cookie }, body: JSON.stringify(body || {}) }), e, { waitUntil() {} });
  assert.equal((await call('/api/admin/promoend')).status, 401);
  const cookie = (await call('/api/admin/login', { password: 'correct horse battery' })).headers.get('set-cookie').split(';')[0];
  const res = await call('/api/admin/promoend', {}, cookie);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).limits.promo, null);
  assert.equal((await currentLimits(e)).perIp, 3);
});

test('with no free period set, nothing changes', async () => {
  const e = await env({ PROMO_UNTIL: '' }); await saveLimits(e, 3, 15);
  const l = await currentLimits(e, dec31);
  assert.equal(l.perIp, 3); assert.equal(l.promo, null);
});
