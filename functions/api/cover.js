import { LIMITS } from '../../lib/config.js';
import { HttpError, json, readJSON, assertSameOrigin, clientIp, ipBucket, verifyTurnstile } from '../../lib/http.js';
import { reserveRun } from '../../lib/limits.js';
import { isOwner } from '../../lib/admin.js';
import { hasPass } from '../../lib/passes.js';
import { makeClient, askClaude } from '../../lib/claude.js';
import { streamJob } from '../../lib/stream.js';
import { COVER_PROMPT, COVER_SCHEMA, CoverSchema, validateCover, buildCoverContent } from '../../lib/cover.js';

/* POST /api/cover: a cover letter from the tailored resume. Same checks and daily limits as /api/tailor. */

async function prepare(request, env) {
  assertSameOrigin(request);
  const body = await readJSON(request, LIMITS.requestMaxBytes);
  if (typeof body.website === 'string' && body.website.trim()) throw new HttpError(400, 'Request blocked.');
  const checked = validateCover(body);
  if (!checked.ok) throw new HttpError(400, Object.values(checked.errors)[0], { fields: checked.errors });
  const ip = clientIp(request);
  if (!(await verifyTurnstile(env, body.turnstile, ip))) {
    throw new HttpError(403, 'Please complete the “I am human” check and try again.', { code: 'turnstile' });
  }
  const client = makeClient(env);
  const quota = await reserveRun(env, ipBucket(ip), undefined, { owner: await isOwner(request, env), pass: await hasPass(request, env) }); // the owner has no limit
  return { client, input: checked.value, quota };
}

export async function onRequestPost({ request, env, waitUntil }) {
  try {
    const { client, input, quota } = await prepare(request, env);
    return streamJob(() => askClaude(client, {
      system: COVER_PROMPT,
      content: buildCoverContent(input),
      jsonSchema: COVER_SCHEMA,
      zodSchema: CoverSchema,
      effort: 'medium', // a short letter from an already-tailored resume: medium keeps it cheaper
      messages: {
        refusal: 'We could not write this cover letter. Please check the job description and try again.',
        tooLong: 'That cover letter ran too long. Please try again.'
      }
    }), quota, waitUntil);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message, ...err.extra }, err.status);
    console.error('Unhandled API error', err);
    return json({ error: 'Something went wrong on our side. Please try again in a minute.' }, 500);
  }
}

export function onRequest() {
  return json({ error: 'Use POST.' }, 405);
}
