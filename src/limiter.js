import { CounterCore, COUNTER_METHODS } from '../lib/counter.js';

/* The Limiter Durable Object: one instance holds every counter (see lib/counter.js). Cloudflare hands it one
   request at a time and holds new ones while it reads or writes storage, so each check-and-count is atomic.
   An alarm every 6 hours deletes expired counts. Only the Worker can reach it (no public route). */
const SWEEP_MS = 6 * 60 * 60 * 1000;

export class Limiter {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.core = new CounterCore(state.storage);
    this.alarmChecked = false;
  }
  async fetch(request) {
    let msg;
    try { msg = await request.json(); } catch { return new Response('bad request', { status: 400 }); }
    if (!msg || !COUNTER_METHODS.includes(msg.method) || !Array.isArray(msg.args)) return new Response('bad request', { status: 400 });
    if (!this.alarmChecked && this.state.storage.getAlarm) {
      this.alarmChecked = true;
      if (!(await this.state.storage.getAlarm())) await this.state.storage.setAlarm(Date.now() + SWEEP_MS);
    }
    const out = await this.core[msg.method](...msg.args);
    return new Response(JSON.stringify(out === undefined ? null : out), { headers: { 'content-type': 'application/json' } });
  }
  async alarm() {
    await this.core.sweep(Date.now());
    await this.state.storage.setAlarm(Date.now() + SWEEP_MS);
  }
}
