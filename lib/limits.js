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

async function readSettings(env) {
  const kv = env.SHORTLIST_KV;
  if (!kv) return null;
  try {
    const saved = JSON.parse((await kv.get(SETTINGS_KEY)) || 'null');
    return saved && typeof saved === 'object' ? saved : null;
  } catch { return null; }
}

const ENDS_FORMAT = new Intl.DateTimeFormat('en-CA', { timeZone: RESET_ZONE, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
/** "Jan 1, 11:59 pm": the last minute of a free period, in Newfoundland time. */
function lastMinute(untilMs) {
  return ENDS_FORMAT.format(new Date(untilMs - 60 * 1000)).replace(/\.|\u202f/g, (m) => (m === '.' ? '' : ' ')).replace(/ ?([ap])m/i, (m, x) => ' ' + x.toLowerCase() + 'm');
}

/** A free period set by PROMO_UNTIL (an ISO time) with its own, higher safety cap (PROMO_PER_IP, PROMO_TOTAL).
 *  It ends by itself at that moment, or earlier if the owner ends it on the admin page. */
function promoOf(env, saved, now) {
  const until = Date.parse(env.PROMO_UNTIL || '');
  if (!Number.isFinite(until) || now.getTime() >= until) return null;
  if (saved && saved.promoEnded === env.PROMO_UNTIL) return null;
  return { until, perIp: toInt(env.PROMO_PER_IP, 20), total: toInt(env.PROMO_TOTAL, 100), ends: lastMinute(until) };
}

/** The limits in force: the admin page's saved settings win over the variables, and a free period's
 *  safety cap wins over both while it lasts. base is always the normal limits. */
export async function currentLimits(env, now = new Date()) {
  const vars = dailyLimits(env);
  const saved = await readSettings(env);
  const base = saved ? { perIp: toInt(saved.perIp, vars.perIp), total: toInt(saved.total, vars.total) } : vars;
  const promo = promoOf(env, saved, now);
  if (!promo) return { ...base, base, promo: null };
  return { perIp: Math.max(base.perIp, promo.perIp), total: Math.max(base.total, promo.total), base, promo };
}

/** Save the normal limits (kept through a free period, which goes on until its own end). */
export async function saveLimits(env, perIp, total) {
  const saved = (await readSettings(env)) || {};
  await kvOf(env).put(SETTINGS_KEY, JSON.stringify({ ...saved, perIp, total }));
}

/** End the current free period now (the admin page's button). */
export async function endPromo(env) {
  const saved = (await readSettings(env)) || {};
  await kvOf(env).put(SETTINGS_KEY, JSON.stringify({ ...saved, promoEnded: env.PROMO_UNTIL || '' }));
}

async function counterKeys(env, ipBucket, now) {
  const day = dayKey(now);
  return { day, ipKey: `ip:${day}:${await hashTag(env, ipBucket)}`, totalKey: `total:${day}` };
}

/** How much of today's allowance this visitor and the whole site have used, without reserving anything. */
export async function readUsage(env, ipBucket, now = new Date(), { owner = false, pass = false } = {}) {
  const call = counters(env);
  const { perIp, total, promo, base } = await currentLimits(env, now);
  const { ipKey, totalKey } = await counterKeys(env, ipBucket, now);
  const [ipUsed, totalUsed] = await call('read', [ipKey, totalKey], now.getTime());
  const you = Math.min(ipUsed, perIp), site = Math.min(totalUsed, total);
  return {
    you: owner || pass ? { used: 0, limit: perIp, left: perIp, unlimited: true, reason: owner ? 'owner' : 'pass' } : { used: you, limit: perIp, left: perIp - you },
    site: { used: site, limit: total, left: total - site },
    resets: '12 am Newfoundland time',
    promo: promo ? { until: promo.until, ends: promo.ends + ' Newfoundland time', after: { perIp: base.perIp, total: base.total } } : null
  };
}

/**
 * Reserve one rewrite for this visitor before Claude is called, because the cost happens on the call.
 * The check and the count happen in one step inside the Limiter Durable Object, so a burst of requests
 * can't get past the limits. Fails closed: with no limiter bound, nothing runs.
 * The signed-in owner, and anyone with a pass code, has no limit and does not use up the site total
 * (their runs are counted apart, as owner:<day> and pass:<day>).
 */
export async function reserveRun(env, ipBucket, now = new Date(), { owner = false, pass = false } = {}) {
  const call = counters(env);
  const { perIp, total } = await currentLimits(env, now);
  const { day, ipKey, totalKey } = await counterKeys(env, ipBucket, now);
  const t = now.getTime();
  if (owner || pass) {
    const apartKey = `${owner ? 'owner' : 'pass'}:${day}`;
    await call('add', apartKey, 1, HISTORY_TTL, t);
    const release = async () => {
      try { await call('add', apartKey, -1, HISTORY_TTL, Date.now()); }
      catch (e) { console.error('Could not release an unlimited run', e); }
    };
    return owner ? { left: perIp, release, owner: true } : { left: perIp, release, pass: true };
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
  const limits = await currentLimits(env, now);
  const dayList = [];
  for (let i = 0; i < HISTORY_DAYS; i++) {
    const day = dayKey(new Date(now.getTime() - i * DAY_MS));
    if (!dayList.includes(day)) dayList.push(day);
  }
  const values = await call('read', dayList.flatMap((d) => [`total:${d}`, `owner:${d}`, `pass:${d}`]), now.getTime());
  const days = dayList.map((day, i) => ({ day, used: values[3 * i], owner: values[3 * i + 1], pass: values[3 * i + 2] }));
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
