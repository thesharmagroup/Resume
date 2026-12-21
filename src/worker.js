/* Cloudflare Worker entry: /api/tailor (resume), /api/cover (cover letter) and /api/usage (today's allowance); every other path is a file from public/. */
import * as tailor from '../functions/api/tailor.js';
import * as cover from '../functions/api/cover.js';
import * as usage from '../functions/api/usage.js';

const ROUTES = { '/api/tailor': tailor, '/api/cover': cover };

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/usage') {
      return request.method === 'GET' ? usage.onRequestGet({ request, env }) : new Response('Method not allowed', { status: 405, headers: { allow: 'GET' } });
    }
    const route = ROUTES[pathname];
    if (route) {
      const context = { request, env, waitUntil: (p) => ctx.waitUntil(p) };
      return request.method === 'POST' ? route.onRequestPost(context) : route.onRequest();
    }
    return env.ASSETS.fetch(request);
  }
};
