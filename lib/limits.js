import { LIMITS } from './config.js';
import { HttpError, hashTag } from './http.js';
import { counters } from './counter.js';

const DAY_TTL = 48 * 60 * 60 * 1000;          // per-visitor counters: two days, then deleted (ms)
const HISTORY_TTL = 9 * 24 * 60 * 60 * 1000;  // site totals: kept 9 days for the admin page's last 7 days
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
  const call = counters(env);
  const { perIp, total } = await currentLimits(env);
  const { ipKey, totalKey } = await counterKeys(env, ipBucket, now);
  const [ipUsed, totalUsed] = await call('read', [ipKey, totalKey], now.getTime());
  const you = Math.min(ipUsed, perIp), site = Math.min(totalUsed, total);
  return {
    you: owner ? { used: 0, limit: perIp, left: perIp, unlimited: true } : { used: you, limit: perIp, left: perIp - you },
    site: { used: site, limit: total, left: total - site },
    resets: '12 am Newfoundland time'
  };
}

/**
 * Reserve one rewrite for this visitor before Claude is called, because the cost happens on the call.
 * The check and the count happen in one step inside the Limiter Durable Object, so a burst of requests
 * can't get past the limits. Fails closed: with no limiter bound, nothing runs.
 * The signed-in owner has no limit and does not use up the site total (their runs are counted apart).
 */
export async function reserveRun(env, ipBucket, now = new Date(), { owner = false } = {}) {
  const call = counters(env);
  const { perIp, total } = await currentLimits(env);
  const { day, ipKey, totalKey } = await counterKeys(env, ipBucket, now);
  const t = now.getTime();
  if (owner) {
    const ownerKey = `owner:${day}`;
    await call('add', ownerKey, 1, HISTORY_TTL, t);
    const release = async () => {
      try { await call('add', ownerKey, -1, HISTORY_TTL, Date.now()); }
      catch (e) { console.error('Could not release an owner run', e); }
    };
    return { left: perIp, release, owner: true };
  }
  const keys = { ipKey, totalKey, ipTtl: DAY_TTL, totalTtl: HISTORY_TTL };
  const r = await call('reserve', { ...keys, perIp, total, now: t });
  if (!r.ok && r.code === 'daily_total') {
    throw new HttpError(429, 'We have reached today’s limit of free rewrites for the whole site. It resets at 12 am Newfoundland time.', { code: 'daily_total' });
  }
  if (!r.ok) {
    throw new HttpError(429, `You have used your ${perIp} free rewrites for today. They reset at 12 am Newfoundland time.`, { code: 'daily_ip' });
  }
  // Undo this reservation when the run failed before anything was billed.
  const release = async () => {
    try { await call('release', { ...keys, now: Date.now() }); }
    catch (e) { console.error('Could not release a run', e); }
  };
  return { left: perIp - r.ipUsed, release };
}

const HISTORY_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** For the admin page: today's numbers and the last 7 days. Visitors are counted, never identified. */
export async function siteStats(env, now = new Date()) {
  const call = counters(env);
  const limits = await currentLimits(env);
  const dayList = [];
  for (let i = 0; i < HISTORY_DAYS; i++) {
    const day = dayKey(new Date(now.getTime() - i * DAY_MS));
    if (!dayList.includes(day)) dayList.push(day);
  }
  const values = await call('read', dayList.flatMap((d) => [`total:${d}`, `owner:${d}`]), now.getTime());
  const days = dayList.map((day, i) => ({ day, used: values[2 * i], owner: values[2 * i + 1] }));
  const today = days[0];
  const visitors = await call('count', `ip:${today.day}:`, now.getTime());
  return { limits, today: { ...today, visitors }, days, resets: '12 am Newfoundland time' };
}

/** For the admin page: clear today's counters (the site total and every visitor's count). */
export async function resetToday(env, now = new Date()) {
  const call = counters(env);
  const day = dayKey(now);
  const removed = await call('clear', `ip:${day}:`);
  await call('forget', `total:${day}`);
  return { removed };
}
