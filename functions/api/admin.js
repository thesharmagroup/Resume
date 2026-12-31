import { HttpError, json, readJSON, assertSameOrigin, clientIp, ipBucket, handle } from '../../lib/http.js';
import { adminConfigured, isOwner, login, sessionCookie, clearCookie } from '../../lib/admin.js';
import { siteStats, saveLimits, resetToday, endPromo, LIMIT_MAX } from '../../lib/limits.js';
import { listPasses, addPass, deletePass } from '../../lib/passes.js';

/*
  /api/admin/*: the owner's admin page. Only the signed-in owner can read stats or change anything.
  POSTs must come from this site (origin check), and the cookie is SameSite=Strict.
*/

function withCookie(res, cookie) {
  res.headers.append('set-cookie', cookie);
  return res;
}
async function requireOwner(request, env) {
  if (!(await isOwner(request, env))) throw new HttpError(401, 'Please sign in.');
}
function limitValue(v, name) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > LIMIT_MAX) throw new HttpError(400, `${name} must be a whole number from 0 to ${LIMIT_MAX}.`);
  return n;
}

const ROUTES = {
  'GET me': async ({ request, env }) => json({ configured: adminConfigured(env), owner: await isOwner(request, env) }),
  'POST login': async ({ request, env }) => {
    assertSameOrigin(request);
    const body = await readJSON(request, 1024);
    const token = await login(env, body.password, ipBucket(clientIp(request)));
    return withCookie(json({ owner: true }), sessionCookie(token));
  },
  'POST logout': async ({ request }) => {
    assertSameOrigin(request);
    return withCookie(json({ owner: false }), clearCookie());
  },
  'GET stats': async ({ request, env }) => {
    await requireOwner(request, env);
    return json(await siteStats(env));
  },
  'POST limits': async ({ request, env }) => {
    assertSameOrigin(request);
    await requireOwner(request, env);
    const body = await readJSON(request, 1024);
    const perIp = limitValue(body.perIp, 'Per person');
    const total = limitValue(body.total, 'Whole site');
    await saveLimits(env, perIp, total);
    return json(await siteStats(env));
  },
  'POST promoend': async ({ request, env }) => {
    assertSameOrigin(request);
    await requireOwner(request, env);
    await endPromo(env);
    return json(await siteStats(env));
  },
  'GET passes': async ({ request, env }) => {
    await requireOwner(request, env);
    return json({ passes: await listPasses(env) });
  },
  'POST passadd': async ({ request, env }) => {
    assertSameOrigin(request);
    await requireOwner(request, env);
    const body = await readJSON(request, 1024);
    return json(await addPass(env, body.label));
  },
  'POST passdel': async ({ request, env }) => {
    assertSameOrigin(request);
    await requireOwner(request, env);
    const body = await readJSON(request, 1024);
    return json({ passes: await deletePass(env, String(body.id || '')) });
  },
  'POST reset': async ({ request, env }) => {
    assertSameOrigin(request);
    await requireOwner(request, env);
    const { removed } = await resetToday(env);
    return json({ ...(await siteStats(env)), cleared: removed });
  }
};

export async function adminRequest(context, action) {
  const route = ROUTES[`${context.request.method} ${action}`];
  if (!route) return json({ error: 'Not found.' }, 404);
  return handle(route)(context);
}
