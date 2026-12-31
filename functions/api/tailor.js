import { LIMITS } from '../../lib/config.js';
import { HttpError, json, readJSON, assertSameOrigin, clientIp, ipBucket, verifyTurnstile } from '../../lib/http.js';
import { validateRequest } from '../../lib/validate.js';
import { reserveRun } from '../../lib/limits.js';
import { isOwner } from '../../lib/admin.js';
import { hasPass } from '../../lib/passes.js';
import { makeClient, tailorResume } from '../../lib/claude.js';
import { streamJob } from '../../lib/stream.js';

/*
  POST /api/tailor
  Checks run first and answer with plain JSON errors. Once a rewrite starts, the answer streams as JSON
  lines (see lib/stream.js). Nothing the visitor sends is stored.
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
  const quota = await reserveRun(env, ipBucket(ip), undefined, { owner: await isOwner(request, env), pass: await hasPass(request, env) }); // the owner has no limit
  return { client, input: checked.value, quota };
}

export async function onRequestPost({ request, env, waitUntil }) {
  try {
    const { client, input, quota } = await prepare(request, env);
    return streamJob(() => tailorResume(client, input), quota, waitUntil);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message, ...err.extra }, err.status);
    console.error('Unhandled API error', err);
    return json({ error: 'Something went wrong on our side. Please try again in a minute.' }, 500);
  }
}

export function onRequest() {
  return json({ error: 'Use POST.' }, 405);
}
