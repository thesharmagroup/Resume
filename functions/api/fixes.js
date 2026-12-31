import { LIMITS } from '../../lib/config.js';
import { HttpError, json, readJSON, assertSameOrigin, clientIp, ipBucket, verifyTurnstile } from '../../lib/http.js';
import { reserveRun } from '../../lib/limits.js';
import { isOwner } from '../../lib/admin.js';
import { hasPass } from '../../lib/passes.js';
import { makeClient, askClaude } from '../../lib/claude.js';
import { streamJob } from '../../lib/stream.js';
import { FIX_PROMPT, FIX_SCHEMA, FixSchema, validateFixes, buildFixContent, mapFixes } from '../../lib/fixes.js';

/* POST /api/fixes: suggested wording for flagged lines and bullets for coverage gaps. Same checks and
   daily limits as /api/tailor; one request covers the whole resume. */

async function prepare(request, env) {
  assertSameOrigin(request);
  const body = await readJSON(request, LIMITS.requestMaxBytes);
  if (typeof body.website === 'string' && body.website.trim()) throw new HttpError(400, 'Request blocked.');
  const checked = validateFixes(body);
  if (!checked.ok) throw new HttpError(400, Object.values(checked.errors)[0], { fields: checked.errors });
  const ip = clientIp(request);
  if (!(await verifyTurnstile(env, body.turnstile, ip))) {
    throw new HttpError(403, 'Please complete the “I am human” check and try again.', { code: 'turnstile' });
  }
  const client = makeClient(env);
  const quota = await reserveRun(env, ipBucket(ip), undefined, { owner: await isOwner(request, env), pass: await hasPass(request, env) });
  return { client, input: checked.value, quota };
}

export async function onRequestPost({ request, env, waitUntil }) {
  try {
    const { client, input, quota } = await prepare(request, env);
    return streamJob(async () => mapFixes(input, await askClaude(client, {
      system: FIX_PROMPT,
      content: buildFixContent(input),
      jsonSchema: FIX_SCHEMA,
      zodSchema: FixSchema,
      effort: 'medium',
      messages: {
        refusal: 'We could not suggest fixes for this resume. Please try again.',
        tooLong: 'The suggestions ran too long. Please try again with fewer lines.'
      }
    })), quota, waitUntil);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message, ...err.extra }, err.status);
    console.error('Unhandled API error', err);
    return json({ error: 'Something went wrong on our side. Please try again in a minute.' }, 500);
  }
}

export function onRequest() {
  return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
}
