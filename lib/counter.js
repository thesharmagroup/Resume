import { HttpError } from './http.js';

/*
  Counters for the daily limits and the admin lockout. They live in one Durable Object (src/limiter.js),
  which Cloudflare runs one request at a time, so "check the count, then add one" is a single step: requests
  that arrive together can no longer all read the same old number (the hole KV counters had).
  Each entry is { n, exp }: a count and when it expires (ms). Expired entries read as 0 and are swept by the
  object's alarm, so visitor counts are still deleted after two days.
*/
export class CounterCore {
  constructor(storage) { this.s = storage; }

  async value(key, now) {
    const e = await this.s.get(key);
    return e && e.exp > now ? e.n : 0;
  }
  async set(key, n, ttl, now) {
    if (n <= 0) await this.s.delete(key);
    else await this.s.put(key, { n, exp: now + ttl });
  }

  /** Reserve one run for a visitor if both their count and the site's are under the caps. */
  async reserve({ ipKey, totalKey, perIp, total, ipTtl, totalTtl, now }) {
    const ipUsed = await this.value(ipKey, now), totalUsed = await this.value(totalKey, now);
    if (totalUsed >= total) return { ok: false, code: 'daily_total', ipUsed, totalUsed };
    if (ipUsed >= perIp) return { ok: false, code: 'daily_ip', ipUsed, totalUsed };
    await this.set(ipKey, ipUsed + 1, ipTtl, now);
    await this.set(totalKey, totalUsed + 1, totalTtl, now);
    return { ok: true, ipUsed: ipUsed + 1, totalUsed: totalUsed + 1 };
  }
  /** Give a reserved run back (the call failed before anything was billed). */
  async release({ ipKey, totalKey, ipTtl, totalTtl, now }) {
    await this.add(ipKey, -1, ipTtl, now);
    await this.add(totalKey, -1, totalTtl, now);
  }
  async add(key, delta, ttl, now) {
    const n = Math.max(0, (await this.value(key, now)) + delta);
    await this.set(key, n, ttl, now);
    return n;
  }
  async read(keys, now) {
    const out = [];
    for (const k of keys) out.push(await this.value(k, now));
    return out;
  }
  async count(prefix, now) {
    let n = 0;
    for (const e of (await this.s.list({ prefix })).values()) if (e && e.exp > now) n++;
    return n;
  }
  async clear(prefix) {
    const keys = [...(await this.s.list({ prefix })).keys()];
    for (let i = 0; i < keys.length; i += 128) await this.s.delete(keys.slice(i, i + 128));
    return keys.length;
  }
  /** One try against a limit (admin sign-in): counted before the password is checked. */
  async attempt(key, max, ttl, now) {
    const e = await this.s.get(key);
    const live = e && e.exp > now ? e : null;
    if (live && live.n >= max) return { allowed: false, count: live.n };
    const count = (live ? live.n : 0) + 1;
    await this.s.put(key, { n: count, exp: live ? live.exp : now + ttl });
    return { allowed: true, count };
  }
  /** Personal links: count an open and keep the first and last time. */
  async touch(key, ttl, now) {
    const e = await this.s.get(key);
    const live = e && e.exp > now ? e : null;
    const next = { n: (live ? live.n : 0) + 1, exp: now + ttl, first: live && live.first ? live.first : now, last: now };
    await this.s.put(key, next);
    return { n: next.n, first: next.first, last: next.last };
  }
  async stamp(key, now) {
    const e = await this.s.get(key);
    return e && e.exp > now ? { n: e.n, first: e.first || null, last: e.last || null } : null;
  }
  async stamps(keys, now) {
    const out = [];
    for (const k of keys) out.push(await this.stamp(k, now));
    return out;
  }
  async forget(key) { await this.s.delete(key); }
  async sweep(now) {
    const dead = [];
    for (const [k, e] of await this.s.list({ prefix: '' })) if (!e || !(e.exp > now)) dead.push(k);
    for (let i = 0; i < dead.length; i += 128) await this.s.delete(dead.slice(i, i + 128));
    return dead.length;
  }
}

export const COUNTER_METHODS = ['reserve', 'release', 'add', 'read', 'count', 'clear', 'attempt', 'forget', 'touch', 'stamp', 'stamps'];
const OBJECT_NAME = 'shortlist-counters';

/** Call the counters from the Worker. Fails closed: with no LIMITER bound there is no way to cap use. */
export function counters(env) {
  const ns = env.LIMITER;
  if (!ns) throw new HttpError(503, 'The resume service is not set up yet. Please try again later.');
  const stub = ns.get(ns.idFromName(OBJECT_NAME));
  return async (method, ...args) => {
    const res = await stub.fetch('https://limiter.internal/', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, args })
    });
    if (!res.ok) throw new Error('Limiter error ' + res.status);
    return res.json();
  };
}
