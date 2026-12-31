import { json, HttpError, clientIp, ipBucket } from '../../lib/http.js';
import { readUsage } from '../../lib/limits.js';
import { isOwner } from '../../lib/admin.js';
import { hasPass } from '../../lib/passes.js';

/*
  GET /api/usage
  How many rewrites this visitor and the whole site have left today. Reads two counters, changes nothing.
*/
export async function onRequestGet({ request, env }) {
  try {
    return json(await readUsage(env, ipBucket(clientIp(request)), undefined, { owner: await isOwner(request, env), pass: await hasPass(request, env) }));
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.error('Usage lookup failed', err);
    return json({ error: 'Could not read today’s usage.' }, 500);
  }
}
