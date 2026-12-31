// An address that doesn't exist gets a real "page not found" page (status 404), not an empty response.
// Missing files (scripts, images) and unknown API paths still get a plain 404, and maintenance still comes first.
// The site also ships the icons browsers and phones ask for on their own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import worker from '../src/worker.js';
import { memoryKV, memoryLimiter } from './helpers.mjs';

const ORIGIN = 'https://resume.sharmagroup.dev';
const FILES = { '/': 'home', '/404.html': '<h1>Page not found</h1>' };
const assets = {
  fetch: async (req) => {
    const path = new URL(req.url ?? req).pathname;
    return path in FILES
      ? new Response(FILES[path], { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
      : new Response('', { status: 404 });
  }
};
const env = async (extra = {}) => ({ ASSETS: assets, SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter(), IP_SALT: 's', ...extra });
const get = async (path, extra) => worker.fetch(new Request(ORIGIN + path, { headers: { accept: 'text/html' } }), await env(extra), { waitUntil() {} });

test('an unknown page shows the not-found page with a 404 status', async () => {
  for (const path of ['/nope', '/guides/nope/', '/old-page.html']) {
    const res = await get(path);
    assert.equal(res.status, 404, path);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.match(await res.text(), /Page not found/);
  }
});

test('missing files and unknown API paths stay a plain 404', async () => {
  for (const path of ['/missing.js', '/media/none.png', '/api/nope']) {
    const res = await get(path);
    assert.equal(res.status, 404, path);
    assert.doesNotMatch(await res.text(), /Page not found/, path);
  }
});

test('pages that exist are untouched, and maintenance still answers first', async () => {
  assert.equal(await (await get('/')).text(), 'home');
  assert.equal((await get('/nope', { MAINTENANCE: 'true' })).status, 503);
});

test('the not-found page is in the site style, links home and is kept out of search', () => {
  const html = readFileSync(new URL('../public/404.html', import.meta.url), 'utf8');
  assert.match(html, /<link rel="stylesheet" href="\/theme.css">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /href="\/"/);
  assert.match(html, /<h1[^>]*>Page not found<\/h1>/);
});

test('the icons phones and browsers ask for exist and every page links them', () => {
  for (const f of ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png']) assert.ok(existsSync(new URL('../public/' + f, import.meta.url)), f);
  const png = readFileSync(new URL('../public/apple-touch-icon.png', import.meta.url));
  assert.equal(png.readUInt32BE(16), 180, 'apple-touch-icon is 180 px wide');
  for (const page of ['index.html', 'guides/ats-friendly-resume/index.html', 'guides/resume-keywords/index.html',
    'guides/tailor-resume-to-job-description/index.html', 'resume-help-st-johns/index.html', '404.html']) {
    const html = readFileSync(new URL('../public/' + page, import.meta.url), 'utf8');
    assert.match(html, /<link rel="apple-touch-icon" href="\/apple-touch-icon.png">/, page);
  }
});
