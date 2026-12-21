import { LIMITS } from './config.js';
import { HttpError, hashTag } from './http.js';

const DAY_TTL = 60 * 60 * 48;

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
export async function reserveRun(env, ipBucket, now = new Date()) {
  const kv = env.SHORTLIST_KV;
  if (!kv) throw new HttpError(503, 'The resume service is not set up yet. Please try again later.');
  const day = now.toISOString().slice(0, 10);
  const { perIp, total } = dailyLimits(env);
  const ipKey = `ip:${day}:${await hashTag(env, ipBucket)}`;
  const totalKey = `total:${day}`;
  const [ipUsed, totalUsed] = (await Promise.all([kv.get(ipKey), kv.get(totalKey)])).map((v) => toInt(v, 0));

  if (totalUsed >= total) {
    throw new HttpError(429, 'We have reached today’s limit of free rewrites. Please come back tomorrow.', { code: 'daily_total' });
  }
  if (ipUsed >= perIp) {
    throw new HttpError(429, `You have used your ${perIp} free rewrites for today. Please come back tomorrow.`, { code: 'daily_ip' });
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
