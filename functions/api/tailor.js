import { LIMITS } from '../../lib/config.js';
import { HttpError, json, readJSON, assertSameOrigin, clientIp, ipBucket, verifyTurnstile } from '../../lib/http.js';
import { validateRequest } from '../../lib/validate.js';
import { reserveRun } from '../../lib/limits.js';
import { makeClient, tailorResume } from '../../lib/claude.js';

/*
  POST /api/tailor
  Checks run first and answer with plain JSON errors. Once a rewrite starts, the answer is a stream of
  JSON lines: {"t":"wait"} every few seconds (so the connection stays open while Claude writes), then
  one {"t":"done","data":...} or {"t":"error","status":...,"error":...}. Nothing the visitor sends is stored.
*/

async function prepare(request, env) {
  assertSameOrigin(request);
  const body = await readJSON(request, LIMITS.requestMaxBytes);
  if (typeof body.website === 'string' && body.website.trim()) {
    throw new HttpError(400, 'Request blocked.'); // honeypot field only bots fill in
  }
  const checked = validateRequest(body);
  if (!checked.ok) throw new HttpError(400, 'Please fix the highlighted fields.', { fields: checked.errors });

  const ip = clientIp(request);
  if (!(await verifyTurnstile(env, body.turnstile, ip))) {
    throw new HttpError(403, 'Please complete the “I am human” check and try again.', { code: 'turnstile' });
  }
  const client = makeClient(env); // fails before a run is reserved if the key is missing
  const quota = await reserveRun(env, ipBucket(ip));
  return { client, input: checked.value, quota };
}

function streamRun(client, input, quota, waitUntil) {
  const enc = new TextEncoder();
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const send = (obj) => writer.write(enc.encode(JSON.stringify(obj) + '\n')).catch(() => {});

  const beat = setInterval(() => send({ t: 'wait' }), LIMITS.heartbeatMs);
  send({ t: 'wait' });

  const work = (async () => {
    try {
      const data = await tailorResume(client, input);
      await send({ t: 'done', data, left: quota.left });
    } catch (err) {
      const e = err instanceof HttpError ? err : new HttpError(503, 'Something went wrong. Please try again.');
      if (!(err instanceof HttpError)) console.error('Rewrite failed', err);
      await send({ t: 'error', status: e.status, error: e.message, ...e.extra });
    } finally {
      clearInterval(beat);
      writer.close().catch(() => {});
    }
  })();
  // Keep the Worker alive until the answer is written, even if the visitor's connection drops.
  if (typeof waitUntil === 'function') waitUntil(work);

  return new Response(readable, {
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}

export async function onRequestPost({ request, env, waitUntil }) {
  try {
    const { client, input, quota } = await prepare(request, env);
    return streamRun(client, input, quota, waitUntil);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message, ...err.extra }, err.status);
    console.error('Unhandled API error', err);
    return json({ error: 'Something went wrong on our side. Please try again in a minute.' }, 500);
  }
}

export function onRequest() {
  return json({ error: 'Use POST.' }, 405);
}
