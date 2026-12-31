/* Cloudflare Worker entry: /api/tailor (resume), /api/cover (cover letter) and /api/usage (today's allowance), /api/admin/* (owner page); every other path is a file from public/. */
import * as tailor from '../functions/api/tailor.js';
import * as cover from '../functions/api/cover.js';
import * as fixes from '../functions/api/fixes.js';
import * as usage from '../functions/api/usage.js';
import { adminRequest } from '../functions/api/admin.js';
import { redeemPass, passCookie } from '../lib/passes.js';
import { maintenanceOn, maintenanceResponse } from '../lib/maintenance.js';
import { readJSON, assertSameOrigin, clientIp, ipBucket, handle, json } from '../lib/http.js';
export { Limiter } from './limiter.js';

const ROUTES = { '/api/tailor': tailor, '/api/cover': cover, '/api/fixes': fixes };

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (maintenanceOn(env)) {
      const paused = await maintenanceResponse(request, env, pathname);
      if (paused) return paused;
    }
    const admin = /^\/api\/admin\/([a-z]+)$/.exec(pathname);
    if (admin) return adminRequest({ request, env }, admin[1]);
    if (pathname === '/api/usage') {
      return request.method === 'GET' ? usage.onRequestGet({ request, env }) : new Response('Method not allowed', { status: 405, headers: { allow: 'GET' } });
    }
    if (pathname === '/no-js') return noJsPage();
    if (pathname === '/api/pass') {
      return request.method === 'POST' ? passRequest(request, env) : new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
    }
    const route = ROUTES[pathname];
    if (route) {
      const context = { request, env, waitUntil: (p) => ctx.waitUntil(p) };
      return request.method === 'POST' ? route.onRequestPost(context) : route.onRequest();
    }
    return env.ASSETS.fetch(request);
  }
};

/* The form posts here only when JavaScript is off. The text is never read or shown back. */
function noJsPage() {
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>Shortlist needs JavaScript</title><meta name="robots" content="noindex"></head>'
    + '<body style="font-family:system-ui,sans-serif;max-width:36rem;margin:12vh auto;padding:0 20px;line-height:1.6;color:#2a1a12;background:#f6f0e7">'
    + '<h1 style="font-weight:500">Please turn on JavaScript</h1>'
    + '<p>Shortlist reads your resume and writes the tailored version in your browser, so it needs JavaScript. Nothing you typed was saved or sent anywhere.</p>'
    + '<p><a href="/" style="color:#8a3a18">Back to Shortlist</a></p></body></html>';
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/* A visitor typed a pass code (the "Have a pass code?" box). On success the browser gets the sl_pass cookie. */
const passRequest = (request, env) => handle(async () => {
  assertSameOrigin(request);
  const body = await readJSON(request, 512);
  const token = await redeemPass(env, body.code, ipBucket(clientIp(request)));
  const res = json({ pass: true });
  res.headers.append('set-cookie', passCookie(token));
  return res;
})();
