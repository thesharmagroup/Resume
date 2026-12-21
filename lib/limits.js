import { LIMITS } from './config.js';
import { HttpError, hashTag } from './http.js';

const DAY_TTL = 60 * 60 * 48;            // per-visitor counters: two days, then deleted
const HISTORY_TTL = 60 * 60 * 24 * 9;    // site totals: kept 9 days for the admin page's last 7 days
const SETTINGS_KEY = 'settings';
export const LIMIT_MAX = 1000;           // the most the admin page will allow for either limit

/** Days start at 12 am St. John's time (Newfoundland), for every visitor; daylight saving is handled by Intl. */
export const RESET_ZONE = 'America/St_Johns';
const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', { timeZone: RESET_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Today's date in St. John's as YYYY-MM-DD: the key the daily counters use. */
export function dayKey(now = new Date()) {
  return DAY_FORMAT.format(now);
}

const toInt = (v, fallback) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

function kvOf(env) {
  const kv = env.SHORTLIST_KV;
  if (!kv) throw new HttpError(503, 'The resume service is not set up yet. Please try again later.');
  return kv;
}

/** The limits from the variables (DAILY_PER_IP, DAILY_TOTAL) or the code defaults. */
export function dailyLimits(env) {
  return {
    perIp: toInt(env.DAILY_PER_IP, LIMITS.perIpPerDay),
    total: toInt(env.DAILY_TOTAL, LIMITS.totalPerDay)
  };
}

/** The limits in force: the admin page's saved settings win over the variables. */
export async function currentLimits(env) {
  const base = dailyLimits(env);
  const kv = env.SHORTLIST_KV;
  if (!kv) return base;
  let saved = null;
  try { saved = JSON.parse((await kv.get(SETTINGS_KEY)) || 'null'); } catch { saved = null; }
  if (!saved || typeof saved !== 'object') return base;
  return { perIp: toInt(saved.perIp, base.perIp), total: toInt(saved.total, base.total) };
}

export async function saveLimits(env, perIp, total) {
  await kvOf(env).put(SETTINGS_KEY, JSON.stringify({ perIp, total }));
}

async function counterKeys(env, ipBucket, now) {
  const day = dayKey(now);
  return { day, ipKey: `ip:${day}:${await hashTag(env, ipBucket)}`, totalKey: `total:${day}` };
}

/** How much of today's allowance this visitor and the whole site have used, without reserving anything. */
export async function readUsage(env, ipBucket, now = new Date(), { owner = false } = {}) {
  const kv = kvOf(env);
  const { perIp, total } = await currentLimits(env);
  const { ipKey, totalKey } = await counterKeys(env, ipBucket, now);
  const [ipUsed, totalUsed] = (await Promise.all([kv.get(ipKey), kv.get(totalKey)])).map((v) => toInt(v, 0));
  const you = Math.min(ipUsed, perIp), site = Math.min(totalUsed, total);
  return {
    you: owner ? { used: 0, limit: perIp, left: perIp, unlimited: true } : { used: you, limit: perIp, left: perIp - you },
    site: { used: site, limit: total, left: total - site },
    resets: '12 am Newfoundland time'
  };
}

/**
 * Reserve one rewrite for this visitor before Claude is called, because the cost happens on the call.
 * Fails closed: with no KV store bound there is no way to cap spending, so nothing runs.
 * The signed-in owner has no limit and does not use up the site total (their runs are counted apart).
 * KV counters are not atomic, so a burst of simultaneous requests can overshoot by a few; the
 * Anthropic Console spend limit is the hard backstop (see README).
 */
export async function reserveRun(env, ipBucket, now = new Date(), { owner = false } = {}) {
  const kv = kvOf(env);
  const { perIp, total } = await currentLimits(env);
  const { day, ipKey, totalKey } = await counterKeys(env, ipBucket, now);
  if (owner) {
    const ownerKey = `owner:${day}`;
    const used = toInt(await kv.get(ownerKey), 0);
    await kv.put(ownerKey, String(used + 1), { expirationTtl: HISTORY_TTL });
    const release = async () => {
      try { await kv.put(ownerKey, String(Math.max(0, toInt(await kv.get(ownerKey), 1) - 1)), { expirationTtl: HISTORY_TTL }); }
      catch (e) { console.error('Could not release an owner run', e); }
    };
    return { left: perIp, release, owner: true };
  }
  const [ipUsed, totalUsed] = (await Promise.all([kv.get(ipKey), kv.get(totalKey)])).map((v) => toInt(v, 0));

  if (totalUsed >= total) {
    throw new HttpError(429, 'We have reached today’s limit of free rewrites for the whole site. It resets at 12 am Newfoundland time.', { code: 'daily_total' });
  }
  if (ipUsed >= perIp) {
    throw new HttpError(429, `You have used your ${perIp} free rewrites for today. They reset at 12 am Newfoundland time.`, { code: 'daily_ip' });
  }
  await Promise.all([
    kv.put(ipKey, String(ipUsed + 1), { expirationTtl: DAY_TTL }),
    kv.put(totalKey, String(totalUsed + 1), { expirationTtl: HISTORY_TTL })
  ]);
  // Undo this reservation when the run failed before anything was billed.
  const release = async () => {
    try {
      const [a, b] = (await Promise.all([kv.get(ipKey), kv.get(totalKey)])).map((v) => toInt(v, 0));
      await Promise.all([
        kv.put(ipKey, String(Math.max(0, a - 1)), { expirationTtl: DAY_TTL }),
        kv.put(totalKey, String(Math.max(0, b - 1)), { expirationTtl: HISTORY_TTL })
      ]);
    } catch (e) { console.error('Could not release a run', e); }
  };
  return { left: perIp - ipUsed - 1, release };
}

const HISTORY_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** For the admin page: today's numbers and the last 7 days. Visitors are counted, never identified. */
export async function siteStats(env, now = new Date()) {
  const kv = kvOf(env);
  const limits = await currentLimits(env);
  const days = [];
  for (let i = 0; i < HISTORY_DAYS; i++) {
    const day = dayKey(new Date(now.getTime() - i * DAY_MS));
    if (days.some((d) => d.day === day)) continue;
    const [used, owner] = (await Promise.all([kv.get(`total:${day}`), kv.get(`owner:${day}`)])).map((v) => toInt(v, 0));
    days.push({ day, used, owner });
  }
  const today = days[0];
  const listed = await kv.list({ prefix: `ip:${today.day}:` });
  return { limits, today: { ...today, visitors: listed.keys.length }, days, resets: '12 am Newfoundland time' };
}

/** For the admin page: clear today's counters (the site total and every visitor's count). */
export async function resetToday(env, now = new Date()) {
  const kv = kvOf(env);
  const day = dayKey(now);
  let cursor, removed = 0;
  do {
    const page = await kv.list({ prefix: `ip:${day}:`, cursor });
    await Promise.all(page.keys.map((k) => kv.delete(k.name)));
    removed += page.keys.length;
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  await kv.delete(`total:${day}`);
  return { removed };
}
