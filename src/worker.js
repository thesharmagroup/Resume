/* Cloudflare Worker entry: /api/tailor runs the resume rewrite; every other path is a file from public/. */
import { onRequestPost, onRequest } from '../functions/api/tailor.js';

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/tailor') {
      const context = { request, env, waitUntil: (p) => ctx.waitUntil(p) };
      return request.method === 'POST' ? onRequestPost(context) : onRequest();
    }
    return env.ASSETS.fetch(request);
  }
};
