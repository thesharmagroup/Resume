/* Cloudflare Worker entry: /api/tailor (resume), /api/cover (cover letter) and /api/usage (today's allowance), /api/admin/* (owner page); every other path is a file from public/. */
import * as tailor from '../functions/api/tailor.js';
import * as cover from '../functions/api/cover.js';
import * as fixes from '../functions/api/fixes.js';
import * as usage from '../functions/api/usage.js';
import { adminRequest } from '../functions/api/admin.js';
export { Limiter } from './limiter.js';

const ROUTES = { '/api/tailor': tailor, '/api/cover': cover, '/api/fixes': fixes };

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const admin = /^\/api\/admin\/([a-z]+)$/.exec(pathname);
    if (admin) return adminRequest({ request, env }, admin[1]);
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
