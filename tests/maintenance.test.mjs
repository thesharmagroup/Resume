// Maintenance mode (MAINTENANCE = "true"): visitors get a short "back soon" page with a 503 status, so search
// engines treat it as temporary, and the tool's endpoints refuse work. The signed-in owner still sees the real
// site, to preview changes live. The admin page and its sign-in keep working.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { memoryKV, memoryLimiter } from './helpers.mjs';

const ORIGIN = 'https://resume.sharmagroup.dev';
const assets = { fetch: async (req) => new Response('real page for ' + new URL(req.url ?? req).pathname, { status: 200, headers: { 'content-type': 'text/html' } }) };
const env = async (extra = {}) => ({ ASSETS: assets, SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter(), ADMIN_PASSWORD: 'correct horse battery', IP_SALT: 's', MAINTENANCE: 'true', ...extra });
const call = (e, path, { method = 'GET', body, cookie = '' } = {}) => worker.fetch(new Request(ORIGIN + path, {
  method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7', origin: ORIGIN, cookie }, body: body ? JSON.stringify(body) : undefined }), e, { waitUntil() {} });
const ownerCookie = async (e) => (await call(e, '/api/admin/login', { method: 'POST', body: { password: 'correct horse battery' } })).headers.get('set-cookie').split(';')[0];

test('visitors get the maintenance page with a 503, a retry time and no indexing', async () => {
  const e = await env();
  for (const path of ['/', '/index.html', '/guides/resume-keywords/', '/resume-help-st-johns/']) {
    const res = await call(e, path);
    assert.equal(res.status, 503, path);
    assert.equal(res.headers.get('retry-after'), '3600');
    assert.match(res.headers.get('cache-control'), /no-store/);
    const html = await res.text();
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.match(html, /new look/i);
    assert.match(html, /hello@sharmagroup\.dev/);
  }
});

test('the maintenance page uses no outside files and keeps the security policy strict', async () => {
  const res = await call(await env(), '/');
  const html = await res.text();
  assert.doesNotMatch(html, /<script|<link[^>]+stylesheet|src="http/);
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('the tool refuses new work for visitors during maintenance', async () => {
  const e = await env();
  for (const [path, method] of [['/api/tailor', 'POST'], ['/api/cover', 'POST'], ['/api/fixes', 'POST'], ['/api/usage', 'GET'], ['/api/pass', 'POST']]) {
    const res = await call(e, path, { method, body: method === 'POST' ? {} : undefined });
    assert.equal(res.status, 503, path);
    assert.match((await res.json()).error, /being updated/);
  }
});

test('the owner still sees the real site, with a bar saying maintenance is on, and can use the tool', async () => {
  const e = await env();
  const cookie = await ownerCookie(e);
  const page = await call(e, '/', { cookie });
  assert.equal(page.status, 200);
  assert.match(page.headers.get('cache-control'), /no-store/);
  const html = await page.text();
  assert.match(html, /real page for \//);
  assert.match(html, /Maintenance is on/);
  assert.match(html, /signed in as admin/);
  const usage = await call(e, '/api/usage', { cookie });
  assert.equal(usage.status, 200);
  assert.equal((await usage.json()).you.unlimited, true);
});

test('the admin page and sign-in keep working during maintenance', async () => {
  const e = await env();
  assert.equal((await call(e, '/admin/')).status, 200);
  assert.equal((await call(e, '/api/admin/me')).status, 200);
  assert.ok(await ownerCookie(e));
});

test('robots.txt, the sitemap and the icons stay reachable', async () => {
  const e = await env();
  for (const path of ['/robots.txt', '/sitemap.xml', '/favicon.svg', '/og-image.jpg']) assert.equal((await call(e, path)).status, 200, path);
});

test('with maintenance off, everyone gets the real site, and the owner gets no bar', async () => {
  const e = await env({ MAINTENANCE: 'false' });
  const res = await call(e, '/');
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'real page for /');
  const owner = await call(e, '/', { cookie: await ownerCookie(e) });
  assert.equal(await owner.text(), 'real page for /');
});

test('the bar goes just inside <body> on a real page', async () => {
  const { withOwnerBar } = await import('../lib/maintenance.js');
  const res = await withOwnerBar(new Response('<html><body class="x"><h1>Hi</h1></body></html>', { headers: { 'content-type': 'text/html; charset=utf-8', etag: '"abc"', 'content-length': '48' } }));
  const html = await res.text();
  assert.match(html, /^<html><body class="x"><div[^>]+role="status"[^>]*>.*Maintenance is on.*<\/div><h1>Hi<\/h1>/);
  assert.equal(res.headers.get('etag'), null);
  const css = await withOwnerBar(new Response('body{}', { headers: { 'content-type': 'text/css' } }));
  assert.equal(await css.text(), 'body{}');
});
