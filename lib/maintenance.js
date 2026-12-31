import { isOwner } from './admin.js';

/*
  Maintenance mode, switched on with the MAINTENANCE = "true" variable (wrangler.toml) and a deploy.
  - Visitors asking for a page get a short "back soon" page with a 503 status and Retry-After, so search
    engines treat the outage as temporary and keep the site's place.
  - The tool's endpoints refuse new work with a 503 and a plain message.
  - The signed-in owner (admin cookie) still gets the real site and the tool, to preview changes live.
  - The admin page, its sign-in, robots.txt, the sitemap, icons and other files are left alone.
  Pages reach the Worker because wrangler.toml lists them under [assets] run_worker_first.
*/
const RETRY_SECONDS = '3600';
const TOOL_PATHS = new Set(['/api/tailor', '/api/cover', '/api/fixes', '/api/usage', '/api/pass']);
/** A page is a path with no file extension, or one ending in .html, outside /api/ and /admin. */
function isPage(pathname) {
  if (pathname.startsWith('/api/') || pathname === '/admin' || pathname.startsWith('/admin/')) return false;
  return pathname.endsWith('.html') || !/\.[A-Za-z0-9]+$/.test(pathname);
}

const OWNER_BAR = '<div role="status" style="position:fixed;z-index:2147483647;left:50%;bottom:12px;transform:translateX(-50%);'
  + 'width:max-content;max-width:calc(100% - 24px);padding:9px 14px;border-radius:12px;background:#16122e;color:#fff;'
  + 'font:600 13px/1.4 -apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Arial,sans-serif;'
  + 'box-shadow:0 10px 30px -10px rgba(0,0,0,.5),inset 4px 0 0 #ffb03b;pointer-events:none">'
  + 'Maintenance is on. Visitors see the “back soon” page. You see the real site because you’re signed in as admin.</div>';

/** Adds the "maintenance is on" bar to a page the signed-in owner is previewing. Other files pass through. */
export async function withOwnerBar(res) {
  if (!res.ok || !/text\/html/i.test(res.headers.get('content-type') || '')) return res;
  const html = await res.text();
  const body = /<body[^>]*>/i.exec(html);
  const out = body ? html.slice(0, body.index + body[0].length) + OWNER_BAR + html.slice(body.index + body[0].length) : OWNER_BAR + html;
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  headers.delete('etag');
  headers.set('cache-control', 'no-store');
  return new Response(out, { status: res.status, headers });
}

export function maintenanceOn(env) {
  return String(env.MAINTENANCE || '').trim().toLowerCase() === 'true';
}

/** The response to send instead of the normal one, or null to carry on as usual.
 *  The owner previewing a page gets the real page with a small "maintenance is on" bar. */
export async function maintenanceResponse(request, env, pathname) {
  const tool = TOOL_PATHS.has(pathname);
  const page = !tool && isPage(pathname);
  if (!tool && !page) return null;
  if (await isOwner(request, env)) return page ? withOwnerBar(await env.ASSETS.fetch(request)) : null;
  if (tool) {
    return new Response(JSON.stringify({ error: 'Shortlist is being updated right now. Please try again in a little while.' }), {
      status: 503,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'retry-after': RETRY_SECONDS }
    });
  }
  return new Response(PAGE, {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'retry-after': RETRY_SECONDS,
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin'
    }
  });
}

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Shortlist is getting a new look</title>
<meta name="robots" content="noindex">
<style>
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;display:grid;place-items:center;padding:24px 16px;font:17px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#16122e;background:#fdfcff;overflow-x:hidden}
.sky{position:fixed;inset:0;z-index:0;background:
  radial-gradient(40% 45% at 15% 18%,rgba(255,122,162,.55),transparent 70%),
  radial-gradient(38% 42% at 85% 15%,rgba(255,190,90,.55),transparent 70%),
  radial-gradient(45% 50% at 82% 85%,rgba(125,211,252,.6),transparent 70%),
  radial-gradient(42% 48% at 18% 88%,rgba(94,234,212,.55),transparent 70%),
  radial-gradient(40% 40% at 50% 50%,rgba(167,139,250,.35),transparent 75%),#fdfcff}
main{position:relative;z-index:1;width:min(560px,100%);padding:clamp(26px,5vw,40px);border-radius:28px;background:rgba(255,255,255,.9);box-shadow:0 30px 80px -34px rgba(91,61,245,.45),inset 0 0 0 1px #e6e3f3}
.mark{display:flex;align-items:center;gap:10px;font-weight:700;font-size:1.15rem;letter-spacing:-.02em}
.mark svg{width:32px;height:32px}
h1{margin:22px 0 10px;font-size:clamp(2rem,6vw,2.7rem);line-height:1.05;letter-spacing:-.03em}
p{margin:0 0 12px;color:#4a4566}
.bar{display:flex;height:6px;border-radius:99px;overflow:hidden;margin:22px 0}
.bar i{flex:1}
a{color:#4527d6}
.small{font-size:.92rem;color:#5f5a7a}
</style>
</head>
<body>
<div class="sky" aria-hidden="true"></div>
<main>
  <div class="mark"><svg viewBox="0 0 32 32" aria-hidden="true"><rect x="4" y="2.5" width="21" height="27" rx="3" fill="#16122e"/><path d="M9 9.5h11M9 14.5h11M9 19.5h6" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="24" cy="23.5" r="6.5" fill="#ff5c8a" stroke="#fff" stroke-width="2"/><path d="M21.2 23.7l1.9 1.9 3.6-3.8" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>Shortlist</div>
  <h1>Shortlist is getting a new look</h1>
  <p>We’re updating the site right now, so the resume tailor is paused for a little while. Please come back soon.</p>
  <div class="bar" aria-hidden="true"><i style="background:#ff5c8a"></i><i style="background:#ffb03b"></i><i style="background:#ffd23f"></i><i style="background:#34d399"></i><i style="background:#38bdf8"></i><i style="background:#8b5cf6"></i></div>
  <p class="small">Resumes saved under “My applications” stay in your browser and will be there when we’re back.</p>
  <p class="small">Questions? Email <a href="mailto:hello@sharmagroup.dev">hello@sharmagroup.dev</a> or visit <a href="https://sharmagroup.dev">Sharma Group</a>.</p>
</main>
</body>
</html>`;
