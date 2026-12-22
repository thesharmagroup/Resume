import http from 'node:http';
import { readFileSync } from 'node:fs';

/** Fake KV namespace with the two methods the app uses. */
export function memoryKV() {
  const m = new Map();
  return {
    store: m,
    get: async (k) => (m.has(k) ? m.get(k) : null),
    put: async (k, v) => { m.set(k, v); },
    delete: async (k) => { m.delete(k); },
    list: async ({ prefix = '' } = {}) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true })
  };
}

/** In-memory stand-in for Durable Object storage (get, put, delete, list by prefix, alarms). */
export function memoryStorage({ delay = 0 } = {}) {
  const m = new Map();
  let alarm = null;
  const wait = () => (delay ? new Promise((r) => setTimeout(r, 1 + Math.random() * delay)) : null);
  return {
    store: m,
    get: async (k) => { await wait(); return m.get(k); },
    put: async (k, v) => { await wait(); m.set(k, v); },
    delete: async (k) => { const ks = Array.isArray(k) ? k : [k]; let n = 0; for (const x of ks) if (m.delete(x)) n++; return Array.isArray(k) ? n : n > 0; },
    list: async ({ prefix = '' } = {}) => new Map([...m.entries()].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1))),
    getAlarm: async () => alarm,
    setAlarm: async (t) => { alarm = t; }
  };
}

/** A LIMITER Durable Object namespace for tests: one real Limiter object over memory storage. Calls are
 *  handled one at a time, the way Cloudflare delivers requests to a Durable Object. */
export async function memoryLimiter(opts) {
  const { Limiter } = await import('../src/limiter.js');
  const storage = memoryStorage(opts);
  const obj = new Limiter({ storage }, {});
  let queue = Promise.resolve();
  const stub = { fetch: (url, init) => { const run = queue.then(() => obj.fetch(new Request(url, init))); queue = run.catch(() => {}); return run; } };
  return { store: storage.store, storage, obj, idFromName: (n) => n, get: () => stub };
}

/** Both stores the API needs: KV for settings, the LIMITER for counters. */
export async function memoryStores() {
  return { SHORTLIST_KV: memoryKV(), LIMITER: await memoryLimiter() };
}

/** The sample result from public/sample.js, loaded without a browser. */
export function sampleResult() {
  const src = readFileSync(new URL('../public/sample.js', import.meta.url), 'utf8');
  const window = {};
  new Function('window', src)(window);
  return window.SHORTLIST_SAMPLE;
}

/**
 * A local stand-in for the Claude Messages API. It records each request body and answers with
 * a streamed (SSE) message whose text is `reply` (string) and whose stop_reason is `stop`.
 */
export async function mockClaude({ reply, stop = 'end_turn', status = 200 } = {}) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      seen.push({ url: req.url, headers: req.headers, body: JSON.parse(raw || '{}') });
      if (status !== 200) {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'bad key' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      ev('message_start', { message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0 } } });
      ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: reply } });
      ev('content_block_stop', { index: 0 });
      ev('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 50 } });
      ev('message_stop', {});
      res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return { url: `http://127.0.0.1:${port}`, seen, close: () => new Promise((r) => server.close(r)) };
}
