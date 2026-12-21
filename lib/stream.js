import { LIMITS } from './config.js';
import { HttpError } from './http.js';

/*
  The answer to a long Claude job is a stream of JSON lines: {"t":"wait"} every few seconds (so the
  connection stays open while Claude writes), then one {"t":"done","data":...} or
  {"t":"error","status":...,"error":...}.
*/
export function streamJob(job, quota, waitUntil) {
  const enc = new TextEncoder();
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const send = (obj) => writer.write(enc.encode(JSON.stringify(obj) + '\n')).catch(() => {});

  const beat = setInterval(() => send({ t: 'wait' }), LIMITS.heartbeatMs);
  send({ t: 'wait' });

  const work = (async () => {
    try {
      const data = await job();
      await send({ t: 'done', data, left: quota.left });
    } catch (err) {
      const e = err instanceof HttpError ? err : new HttpError(503, 'Something went wrong. Please try again.');
      if (!(err instanceof HttpError)) console.error('Job failed', err);
      const { refund, ...extra } = e.extra || {};
      if (refund && quota.release) await quota.release();
      await send({ t: 'error', status: e.status, error: e.message, ...extra });
    } finally {
      clearInterval(beat);
      writer.close().catch(() => {});
    }
  })();
  // Keep the Worker alive until the answer is written, even if the visitor's connection drops.
  if (typeof waitUntil === 'function') waitUntil(work);

  return new Response(readable, {
    headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
  });
}
