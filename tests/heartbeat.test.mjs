// Corvana's pixel heartbeat behind the prompt box (public/corvana.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const load = () => {
  const window = {};
  new Function('window', 'document', readFileSync(new URL('../public/corvana.js', import.meta.url), 'utf8'))(window, null);
  return window.ShortlistBeat;
};

test('the trace has four heartbeats, two on each side of the box, mirrored', () => {
  const B = load();
  const peaks = B.pixels().filter(p => p.r === B.PEAK_ROW).map(p => p.k).sort((a, b) => a - b);
  assert.equal(peaks.length, 4);
  assert.deepEqual(peaks.slice(0, 2).map(k => -k), peaks.slice(2).reverse());
  assert.ok(peaks.every(k => Math.abs(k) * B.GRID > 380), 'no spike hides behind the prompt box');
});

test('each spike rises about 60 reference px and drops about 47 below the line', () => {
  const B = load();
  const rows = B.pixels().map(p => p.r);
  assert.ok(Math.min(...rows) * B.GRID <= -55 && Math.min(...rows) * B.GRID >= -65);
  assert.ok(Math.max(...rows) * B.GRID >= 42 && Math.max(...rows) * B.GRID <= 52);
});

test('every pixel stays inside the 1514-wide frame and fades toward the ends', () => {
  const B = load();
  const px = B.pixels();
  assert.ok(px.every(p => Math.abs(p.k * B.GRID) <= B.HALF));
  assert.ok(px.every(p => p.a > 0 && p.a <= 1));
  const middle = px.filter(p => Math.abs(p.k * B.GRID) < 300 && p.r === 0);
  const ends = px.filter(p => Math.abs(p.k * B.GRID) > 720);
  assert.ok(middle.length > 50 && middle.every(p => p.a === 1), 'a solid line through the middle');
  assert.ok(ends.length > 0 && ends.every(p => p.a < 0.5), 'sparse, faint dots at the ends');
  assert.ok(ends.length < 12, 'the ends thin out');
});

test('no two pixels sit on the same spot', () => {
  const B = load();
  const keys = B.pixels().map(p => p.k + ':' + p.r);
  assert.equal(new Set(keys).size, keys.length);
});

test('the sweep runs left to right: each pixel gets its x position as a 0 to 1 fraction', () => {
  const B = load();
  const svg = B.svg(B.pixels());
  const ts = [...svg.matchAll(/--t:([\d.]+)/g)].map(m => Number(m[1]));
  assert.ok(ts.length > 150);
  assert.ok(ts.every(t => t >= 0 && t <= 1));
  assert.match(svg, /^<svg[^>]*aria-hidden="true"/);
  assert.doesNotMatch(svg, /<script|on\w+=/i);
});

test('the phone trace is its own narrower band with the same four-beat shape', () => {
  const B = load();
  const px = B.pixels(B.NARROW);
  const peaks = px.filter(p => p.r === B.PEAK_ROW).map(p => p.k).sort((a, b) => a - b);
  assert.equal(peaks.length, 4);
  assert.ok(px.every(p => Math.abs(p.k * B.GRID) <= B.NARROW.half));
  const keys = px.map(p => p.k + ':' + p.r);
  assert.equal(new Set(keys).size, keys.length);
  assert.match(B.svg(px, B.NARROW, 'b-narrow'), /^<svg class="b-narrow" viewBox="-460 -80 920 150"/);
});
