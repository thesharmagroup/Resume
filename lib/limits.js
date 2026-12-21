import { LIMITS } from './config.js';
import { HttpError, hashTag } from './http.js';

const DAY_TTL = 60 * 60 * 48;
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

export function dailyLimits(env) {
  return {
    perIp: toInt(env.DAILY_PER_IP, LIMITS.perIpPerDay),
    total: toInt(env.DAILY_TOTAL, LIMITS.totalPerDay)
  };
}

/**
 * Reserve one rewrite for this visitor before Claude is called, because the cost happens on the call.
 * Fails closed: with no KV store bound there is no way to cap spending, so nothing runs.
 * KV counters are not atomic, so a burst of simultaneous requests can overshoot by a few; the
 * Anthropic Console spend limit is the hard backstop (see README).
 */
async function counterKeys(env, ipBucket, now) {
  const day = dayKey(now);
  return { ipKey: `ip:${day}:${await hashTag(env, ipBucket)}`, totalKey: `total:${day}` };
}

/** How much of today's allowance this visitor and the whole site have used, without reserving anything. */
export async function readUsage(env, ipBucket, now = new Date()) {
  const kv = env.SHORTLIST_KV;
  if (!kv) throw new HttpError(503, 'The resume service is not set up yet. Please try again later.');
  const { perIp, total } = dailyLimits(env);
  const { ipKey, totalKey } = await counterKeys(env, ipBucket, now);
  const [ipUsed, totalUsed] = (await Promise.all([kv.get(ipKey), kv.get(totalKey)])).map((v) => toInt(v, 0));
  const you = Math.min(ipUsed, perIp), site = Math.min(totalUsed, total);
  return {
    you: { used: you, limit: perIp, left: perIp - you },
    site: { used: site, limit: total, left: total - site },
    resets: '12 am Newfoundland time'
  };
}

export async function reserveRun(env, ipBucket, now = new Date()) {
  const kv = env.SHORTLIST_KV;
  if (!kv) throw new HttpError(503, 'The resume service is not set up yet. Please try again later.');
  const { perIp, total } = dailyLimits(env);
  const { ipKey, totalKey } = await counterKeys(env, ipBucket, now);
  const [ipUsed, totalUsed] = (await Promise.all([kv.get(ipKey), kv.get(totalKey)])).map((v) => toInt(v, 0));

  if (totalUsed >= total) {
    throw new HttpError(429, 'We have reached today’s limit of free rewrites for the whole site. It resets at 12 am Newfoundland time.', { code: 'daily_total' });
  }
  if (ipUsed >= perIp) {
    throw new HttpError(429, `You have used your ${perIp} free rewrites for today. They reset at 12 am Newfoundland time.`, { code: 'daily_ip' });
  }
  await Promise.all([
    kv.put(ipKey, String(ipUsed + 1), { expirationTtl: DAY_TTL }),
    kv.put(totalKey, String(totalUsed + 1), { expirationTtl: DAY_TTL })
  ]);
  // Undo this reservation when the run failed before anything was billed.
  const release = async () => {
    try {
      const [a, b] = (await Promise.all([kv.get(ipKey), kv.get(totalKey)])).map((v) => toInt(v, 0));
      await Promise.all([
        kv.put(ipKey, String(Math.max(0, a - 1)), { expirationTtl: DAY_TTL }),
        kv.put(totalKey, String(Math.max(0, b - 1)), { expirationTtl: DAY_TTL })
      ]);
    } catch (e) { console.error('Could not release a run', e); }
  };
  return { left: perIp - ipUsed - 1, release };
}
