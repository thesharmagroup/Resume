export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra || {};
  }
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}

/** Wrap a handler so thrown HttpErrors become JSON and anything else becomes a safe 500. */
export function handle(fn) {
  return async (ctx) => {
    try {
      return await fn(ctx);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message, ...err.extra }, err.status);
      console.error('Unhandled API error', err);
      return json({ error: 'Something went wrong on our side. Please try again in a minute.' }, 500);
    }
  };
}

export async function readJSON(request, max = 4096) {
  const type = request.headers.get('content-type') || '';
  if (!type.includes('application/json')) throw new HttpError(415, 'Invalid request.');
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > max) throw new HttpError(413, 'That upload is too large. Use a file under 5 MB, or paste the text.');
  const text = await request.text();
  if (text.length > max) throw new HttpError(413, 'That upload is too large. Use a file under 5 MB, or paste the text.');
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Invalid request.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Invalid request.');
  return body;
}

/** Reject cross-site form posts (a light CSRF guard for JSON endpoints). */
export function assertSameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return;
  let host = '';
  try { host = new URL(origin).host; } catch { host = ''; }
  if (host !== new URL(request.url).host) throw new HttpError(403, 'Request blocked.');
}

export function clientIp(request) {
  return request.headers.get('cf-connecting-ip') || 'unknown';
}

/** Rate-limit bucket for a connection. IPv6 users get a whole /64, so rotating addresses does not help. */
export function ipBucket(ip) {
  if (!ip.includes(':')) return ip;
  const parts = ip.split('::')[0].split(':');
  return parts.slice(0, 4).join(':') + '::/64';
}

/** Short one-way hash (SHA-256) so IP addresses never appear in storage keys. */
export async function hashTag(env, text) {
  const data = new TextEncoder().encode(`${env.IP_SALT || 'shortlist'}|${text}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return [...digest.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Cloudflare Turnstile check. Without TURNSTILE_SECRET it is skipped, unless REQUIRE_TURNSTILE is "true"
 *  (set that for go-live so a missing secret fails closed instead of silently letting bots through). */
export async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return env.REQUIRE_TURNSTILE !== 'true';
  if (!token || typeof token !== 'string') return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  if (ip !== 'unknown') form.append('remoteip', ip);
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    const out = await res.json();
    return out.success === true;
  } catch (err) {
    console.error('Turnstile check failed', err);
    return false;
  }
}

