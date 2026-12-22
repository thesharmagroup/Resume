import { HttpError, hashTag } from './http.js';
import { counters } from './counter.js';

/*
  Owner sign-in for the admin page. The password is the ADMIN_PASSWORD Cloudflare secret; nothing about
  it is stored. A signed-in browser holds an HttpOnly cookie: "<expiry>.<HMAC of the expiry>", signed with
  a key made from the password, so changing the password signs every device out.
*/
export const COOKIE = 'sl_owner';
const SESSION_DAYS = 30;
const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;
const MAX_TRIES = 5;                 // wrong passwords before a lockout
const LOCK_MS = 15 * 60 * 1000;      // lockout length, per connection
const enc = new TextEncoder();

export function adminConfigured(env) {
  return typeof env.ADMIN_PASSWORD === 'string' && env.ADMIN_PASSWORD.length >= 8;
}

async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
const signingKey = (env) => `shortlist-owner|${env.ADMIN_PASSWORD}|${env.IP_SALT || ''}`;

async function makeToken(env, now) {
  const exp = String(Math.floor(now / 1000) + SESSION_SECONDS);
  return `${exp}.${await hmacHex(signingKey(env), 'owner|' + exp)}`;
}

function readCookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

/** Is this request from the signed-in owner? */
export async function isOwner(request, env, now = Date.now()) {
  if (!adminConfigured(env)) return false;
  const token = readCookie(request, COOKIE);
  const m = /^(\d{1,12})\.([0-9a-f]{64})$/.exec(token);
  if (!m || Number(m[1]) * 1000 < now) return false;
  return sameText(m[2], await hmacHex(signingKey(env), 'owner|' + m[1]));
}

export function sessionCookie(token) {
  return `${COOKIE}=${token}; Path=/; Max-Age=${SESSION_SECONDS}; HttpOnly; Secure; SameSite=Strict`;
}
export function clearCookie() {
  return `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
}

/** Check a password, with a lockout after too many wrong tries from one connection. Returns a session token.
 *  Each try is counted (in the Limiter, in one step) before the password is checked, so a burst of guesses
 *  sent at once still gets only MAX_TRIES checked. */
export async function login(env, password, ipBucket, now = Date.now()) {
  if (!adminConfigured(env)) throw new HttpError(503, 'The admin page is not set up yet: add the ADMIN_PASSWORD secret in Cloudflare.');
  const call = counters(env);
  const failKey = `adminfail:${await hashTag(env, ipBucket)}`;
  const tryNo = await call('attempt', failKey, MAX_TRIES, LOCK_MS, now);
  if (!tryNo.allowed) throw new HttpError(429, 'Too many wrong passwords. Wait 15 minutes, then try again.');
  const given = typeof password === 'string' ? password : '';
  const ok = sameText(await hmacHex('pw', given), await hmacHex('pw', env.ADMIN_PASSWORD));
  if (!ok) {
    const left = MAX_TRIES - tryNo.count;
    throw new HttpError(401, left > 0 ? `Wrong password. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Wrong password. Wait 15 minutes, then try again.');
  }
  await call('forget', failKey);
  return makeToken(env, now);
}
