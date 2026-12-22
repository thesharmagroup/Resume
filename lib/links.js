import { HttpError, hashTag } from './http.js';
import { counters } from './counter.js';

/*
  Personal tracked links. The owner names a link on the admin page ("Priya") and sends
  resume.sharmagroup.dev/?r=<id>. When it's opened, the page tells /api/open and we keep only a count with the
  first and last time. Nothing about the visitor is stored; a one-way code of their connection is kept for 30
  minutes only, so reloads aren't counted twice. The list lives in KV (rarely written); counts in the Limiter.
*/
const LIST_KEY = 'links';
const MAX_LINKS = 100;
const ID = /^[a-z0-9]{8}$/;
const OPEN_TTL = 400 * 24 * 60 * 60 * 1000;   // a count is kept about 13 months
const REPEAT_MS = 30 * 60 * 1000;             // the same connection counts once per 30 minutes

async function readList(env) {
  const kv = env.SHORTLIST_KV;
  if (!kv) throw new HttpError(503, 'The admin page needs the KV store.');
  let list = [];
  try { list = JSON.parse((await kv.get(LIST_KEY)) || '[]'); } catch { list = []; }
  return Array.isArray(list) ? list.filter((l) => l && ID.test(l.id)) : [];
}

function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
}

export async function listLinks(env, now = Date.now()) {
  const list = await readList(env);
  const stamps = list.length ? await counters(env)('stamps', list.map((l) => `open:${l.id}`), now) : [];
  return list.map((l, i) => ({ id: l.id, label: l.label, created: l.created, opens: stamps[i] ? stamps[i].n : 0, first: stamps[i] ? stamps[i].first : null, last: stamps[i] ? stamps[i].last : null }));
}

export async function addLink(env, label, now = Date.now()) {
  const name = typeof label === 'string' ? label.replace(/\s+/g, ' ').trim() : '';
  if (!name || name.length > 60) throw new HttpError(400, 'Give the link a name of 1 to 60 characters, like the person’s name.');
  const list = await readList(env);
  if (list.length >= MAX_LINKS) throw new HttpError(400, `You can keep up to ${MAX_LINKS} links. Delete an old one first.`);
  let id = newId();
  while (list.some((l) => l.id === id)) id = newId();
  await env.SHORTLIST_KV.put(LIST_KEY, JSON.stringify([{ id, label: name, created: now }, ...list]));
  return listLinks(env, now);
}

export async function deleteLink(env, id, now = Date.now()) {
  const list = await readList(env);
  if (typeof id === 'string' && list.some((l) => l.id === id)) {
    await env.SHORTLIST_KV.put(LIST_KEY, JSON.stringify(list.filter((l) => l.id !== id)));
    const call = counters(env);
    await call('forget', `open:${id}`);
    await call('clear', `openip:${id}:`);
  }
  return listLinks(env, now);
}

/** Count one open. Silently does nothing for unknown ids, the owner, or a repeat within 30 minutes. */
export async function recordOpen(env, id, ipBucket, { owner = false, now = Date.now() } = {}) {
  if (owner || typeof id !== 'string' || !ID.test(id)) return false;
  const list = await readList(env);
  if (!list.some((l) => l.id === id)) return false;
  const call = counters(env);
  const first = await call('attempt', `openip:${id}:${await hashTag(env, ipBucket)}`, 1, REPEAT_MS, now);
  if (!first.allowed) return false;
  await call('touch', `open:${id}`, OPEN_TTL, now);
  return true;
}
