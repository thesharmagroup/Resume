// Personal tracked links: the owner makes a link for one person on the admin page and can see whether, when
// and how often it was opened. Only the open time and a count are kept, never who or from where.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { memoryKV, memoryLimiter, memoryStorage } from './helpers.mjs';
import { CounterCore } from '../lib/counter.js';

const ORIGIN = 'https://resume.sharmagroup.dev';
const env = async () => ({ SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter(), ADMIN_PASSWORD: 'correct horse battery', IP_SALT: 's' });
const call = (e, path, { method = 'GET', body, cookie = '', ip = '203.0.113.7' } = {}) =>
  worker.fetch(new Request(ORIGIN + path, { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, origin: ORIGIN, cookie }, body: body ? JSON.stringify(body) : undefined }), e, { waitUntil() {} });
const signIn = async (e) => (await call(e, '/api/admin/login', { method: 'POST', body: { password: 'correct horse battery' }, ip: '10.0.0.1' })).headers.get('set-cookie').split(';')[0];

test('touch keeps a count with the first and last time, per link', async () => {
  const c = new CounterCore(memoryStorage());
  assert.deepEqual(await c.touch('open:a', 1000, 5), { n: 1, first: 5, last: 5 });
  assert.deepEqual(await c.touch('open:a', 1000, 9), { n: 2, first: 5, last: 9 });
  assert.deepEqual(await c.stamp('open:a', 9), { n: 2, first: 5, last: 9 });
  assert.equal(await c.stamp('open:none', 9), null);
});

test('only the owner can make, list and delete links', async () => {
  const e = await env();
  assert.equal((await call(e, '/api/admin/links')).status, 401);
  assert.equal((await call(e, '/api/admin/linkadd', { method: 'POST', body: { label: 'Priya' } })).status, 401);
  assert.equal((await call(e, '/api/admin/linkdel', { method: 'POST', body: { id: 'abc12345' } })).status, 401);
});

test('a new link has a short random id, the label, and starts as not opened', async () => {
  const e = await env(), cookie = await signIn(e);
  const res = await call(e, '/api/admin/linkadd', { method: 'POST', body: { label: '  Priya (Harbourline recruiter) ' }, cookie });
  assert.equal(res.status, 200);
  const { links } = await res.json();
  assert.equal(links.length, 1);
  assert.match(links[0].id, /^[a-z0-9]{8}$/);
  assert.equal(links[0].label, 'Priya (Harbourline recruiter)');
  assert.equal(links[0].opens, 0);
  assert.equal(links[0].first, null);
});

test('labels must be 1 to 60 characters', async () => {
  const e = await env(), cookie = await signIn(e);
  assert.equal((await call(e, '/api/admin/linkadd', { method: 'POST', body: { label: '   ' }, cookie })).status, 400);
  assert.equal((await call(e, '/api/admin/linkadd', { method: 'POST', body: { label: 'x'.repeat(61) }, cookie })).status, 400);
});

test('opening the link is counted once per connection per 30 minutes, with the first and last time', async () => {
  const e = await env(), cookie = await signIn(e);
  const { links } = await (await call(e, '/api/admin/linkadd', { method: 'POST', body: { label: 'Priya' }, cookie })).json();
  const id = links[0].id;
  assert.equal((await call(e, '/api/open', { method: 'POST', body: { r: id }, ip: '198.51.100.4' })).status, 204);
  await call(e, '/api/open', { method: 'POST', body: { r: id }, ip: '198.51.100.4' }); // a reload: not counted again
  await call(e, '/api/open', { method: 'POST', body: { r: id }, ip: '192.0.2.77' });   // another device: counted
  const list = (await (await call(e, '/api/admin/links', { cookie })).json()).links;
  assert.equal(list[0].opens, 2);
  assert.ok(list[0].first > 0 && list[0].last >= list[0].first);
});

test('the owner opening their own link, or a made-up id, records nothing', async () => {
  const e = await env(), cookie = await signIn(e);
  const { links } = await (await call(e, '/api/admin/linkadd', { method: 'POST', body: { label: 'Sam' }, cookie })).json();
  assert.equal((await call(e, '/api/open', { method: 'POST', body: { r: links[0].id }, cookie, ip: '10.0.0.1' })).status, 204);
  const before = e.LIMITER.store.size;
  assert.equal((await call(e, '/api/open', { method: 'POST', body: { r: 'zzzzzzzz' } })).status, 204);
  assert.equal((await call(e, '/api/open', { method: 'POST', body: { r: '../../etc' } })).status, 204);
  assert.equal(e.LIMITER.store.size, before, 'unknown ids store nothing');
  assert.equal((await (await call(e, '/api/admin/links', { cookie })).json()).links[0].opens, 0);
});

test('deleting a link removes it and its count', async () => {
  const e = await env(), cookie = await signIn(e);
  const { links } = await (await call(e, '/api/admin/linkadd', { method: 'POST', body: { label: 'Priya' }, cookie })).json();
  await call(e, '/api/open', { method: 'POST', body: { r: links[0].id }, ip: '198.51.100.4' });
  const after = await (await call(e, '/api/admin/linkdel', { method: 'POST', body: { id: links[0].id }, cookie })).json();
  assert.deepEqual(after.links, []);
  assert.equal([...e.LIMITER.store.keys()].some((k) => k.includes(links[0].id)), false);
});

test('the page sends the open once, then removes the code from the address bar', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../public/links.js', import.meta.url), 'utf8');
  assert.match(src, /\/api\/open/);
  assert.match(src, /replaceState/);
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /links\.js/);
  assert.match(html, /personal link/i, 'the privacy section says personal links record opens');
});
