/* Cloudflare Worker entry: /api/tailor (resume) and /api/cover (cover letter); every other path is a file from public/. */
import * as tailor from '../functions/api/tailor.js';
import * as cover from '../functions/api/cover.js';

const ROUTES = { '/api/tailor': tailor, '/api/cover': cover };

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const route = ROUTES[pathname];
    if (route) {
      const context = { request, env, waitUntil: (p) => ctx.waitUntil(p) };
      return request.method === 'POST' ? route.onRequestPost(context) : route.onRequest();
    }
    return env.ASSETS.fetch(request);
  }
};
