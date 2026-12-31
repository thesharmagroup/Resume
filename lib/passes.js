import { HttpError, hashTag } from './http.js';
import { counters } from './counter.js';

/*
  Pass codes. The owner makes one on the admin page for a person ("Sadaf"), tells them the code, and they type
  it once per device in the small "Have a pass code?" box. Their browser then keeps a signed pass (cookie
  sl_pass) and the daily limit doesn't apply; their runs are counted apart, as pass:<day>.
  - A code is stored only as a salted one-way hash; the list keeps id, label and date, never the code.
  - Each try is counted before checking (Limiter attempt), so guesses lock out after 5 for 15 minutes, even in
    a burst.
  - Switching a code off removes it from the list, and every pass made from it stops working at once.
  - Nothing about the person or what they do is recorded.
*/
export const PASS_COOKIE = 'sl_pass';
const LIST_KEY = 'passes';
const MAX_PASSES = 20;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L, so a code is easy to read out
const PASS_DAYS = 400;                                 // the longest a browser keeps a cookie
const MAX_TRIES = 5;
const LOCK_MS = 15 * 60 * 1000;
const enc = new TextEncoder();

function secret(env) {
  const s = env.IP_SALT || env.ADMIN_PASSWORD || '';
  if (!s) throw new HttpError(503, 'Pass codes are not set up yet.');
  return 'shortlist-pass|' + s;
}
async function hmacHex(key, text) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
/** Upper case, letters and digits only: "sadaf 7q4k-m2xp" and "SADAF-7Q4K-M2XP" are the same code. */
export function normalizeCode(code) {
  return typeof code === 'string' ? code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40) : '';
}
const codeHash = (env, code) => hmacHex(secret(env), 'code|' + normalizeCode(code));

async function readList(env) {
  const kv = env.SHORTLIST_KV;
  if (!kv) throw new HttpError(503, 'Pass codes need the KV store.');
  try {
    const list = JSON.parse((await kv.get(LIST_KEY)) || '[]');
    return Array.isArray(list) ? list.filter((p) => p && /^[a-z0-9]{10}$/.test(p.id) && typeof p.hash === 'string') : [];
  } catch { return []; }
}
const publicList = (list) => list.map((p) => ({ id: p.id, label: p.label, created: p.created }));
export async function listPasses(env) { return publicList(await readList(env)); }

function randomChars(n) {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
}

/** Make a code like SADAF-7Q4K-M2XP. The code is returned once; only its hash is kept. */
export async function addPass(env, label, now = Date.now()) {
  const name = typeof label === 'string' ? label.replace(/\s+/g, ' ').trim() : '';
  if (!name || name.length > 40) throw new HttpError(400, 'Give the code a name of 1 to 40 characters, like the person’s first name.');
  const list = await readList(env);
  if (list.length >= MAX_PASSES) throw new HttpError(400, `You can keep up to ${MAX_PASSES} pass codes. Switch an old one off first.`);
  const prefix = name.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'PASS';
  const body = randomChars(8);
  const code = `${prefix}-${body.slice(0, 4)}-${body.slice(4)}`;
  const id = randomChars(10).toLowerCase();
  const next = [{ id, label: name, created: now, hash: await codeHash(env, code) }, ...list];
  await env.SHORTLIST_KV.put(LIST_KEY, JSON.stringify(next));
  return { code, passes: publicList(next) };
}

export async function deletePass(env, id) {
  const list = await readList(env);
  await env.SHORTLIST_KV.put(LIST_KEY, JSON.stringify(list.filter((p) => p.id !== id)));
  return publicList(list.filter((p) => p.id !== id));
}

const cookieToken = async (env, id, exp) => `${id}.${exp}.${await hmacHex(secret(env), 'pass|' + id + '|' + exp)}`;
export function passCookie(token) {
  return `${PASS_COOKIE}=${token}; Path=/; Max-Age=${PASS_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;
}

/** Check a typed code. Returns the browser pass token, or throws 401 (with tries left) or 429 (locked). */
export async function redeemPass(env, code, ipBucket, now = Date.now()) {
  const call = counters(env);
  const failKey = `passfail:${await hashTag(env, ipBucket)}`;
  const tryNo = await call('attempt', failKey, MAX_TRIES, LOCK_MS, now);
  if (!tryNo.allowed) throw new HttpError(429, 'Too many tries. Wait 15 minutes, then try the code again.');
  const hash = normalizeCode(code).length >= 8 ? await codeHash(env, code) : '';
  const pass = hash ? (await readList(env)).find((p) => same(p.hash, hash)) : null;
  if (!pass) {
    const left = MAX_TRIES - tryNo.count;
    throw new HttpError(401, left > 0 ? `That code doesn’t work. Check it and try again (${left} ${left === 1 ? 'try' : 'tries'} left).` : 'That code doesn’t work. Wait 15 minutes, then try again.');
  }
  await call('forget', failKey);
  const exp = Math.floor(now / 1000) + PASS_DAYS * 86400;
  return cookieToken(env, pass.id, exp);
}

function readCookie(request, name) {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

/** Does this browser hold a valid pass, made from a code that is still switched on? */
export async function hasPass(request, env, now = Date.now()) {
  const m = /^([a-z0-9]{10})\.(\d{1,12})\.([0-9a-f]{64})$/.exec(readCookie(request, PASS_COOKIE));
  if (!m || !env.SHORTLIST_KV || (!env.IP_SALT && !env.ADMIN_PASSWORD)) return false;
  if (Number(m[2]) * 1000 < now) return false;
  if (!same(m[3], (await cookieToken(env, m[1], m[2])).split('.')[2])) return false;
  return (await readList(env)).some((p) => p.id === m[1]);
}
