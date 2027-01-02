// Landing-page helpers (public/landing.js): heading word split, background-video rules, CSP for media.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const load = () => {
  const window = {};
  new Function('window', readFileSync(new URL('../public/landing.js', import.meta.url), 'utf8'))(window);
  return window.ShortlistLanding;
};

test('splitWords keeps words and turns any run of spaces or line breaks into one space', () => {
  const L = load();
  assert.deepEqual(L.splitWords('Your resume,\n   rewritten'), ['Your', ' ', 'resume,', ' ', 'rewritten']);
});

test('splitWords keeps punctuation attached and handles leading and trailing space', () => {
  const L = load();
  assert.deepEqual(L.splitWords('  isn’t kept. '), [' ', 'isn’t', ' ', 'kept.', ' ']);
});

test('splitWords returns nothing for empty or whitespace-free empty input', () => {
  const L = load();
  assert.deepEqual(L.splitWords(''), []);
  assert.deepEqual(L.splitWords(null), []);
});

test('videoSrc maps no players to files: the clean design has no background video', () => {
  const L = load();
  assert.equal(L.videoSrc('vHero'), null);
  assert.equal(L.videoSrc('vHow'), null);
  assert.equal(L.videoSrc('vCta'), null);
  assert.equal(L.videoSrc('vEvil'), null);
  assert.equal(L.videoSrc('__proto__'), null);
  assert.equal(L.videoSrc('toString'), null);
});

test('videos play only with motion allowed and no data saver', () => {
  const L = load();
  assert.equal(L.shouldPlayVideo({ motion: true, saveData: false }), true);
  assert.equal(L.shouldPlayVideo({ motion: false, saveData: false }), false);
  assert.equal(L.shouldPlayVideo({ motion: true, saveData: true }), false);
  assert.equal(L.shouldPlayVideo({}), false);
});

test('every video file the page names exists, with a poster image', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const L = load();
  const ids = [...html.matchAll(/<video\b[^>]*\bid="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids, [], 'the clean design has no video');
  for (const id of ids) {
    assert.match(html, new RegExp('id="' + id + '"'));
    assert.ok(existsSync(new URL('../public/' + L.videoSrc(id), import.meta.url)), id + ' file missing');
  }
  for (const m of html.matchAll(/poster="([^"]+)"/g)) assert.ok(existsSync(new URL('../public/' + m[1], import.meta.url)), m[1]);
});

test('the security policy lets the page load its own videos and nothing from other sites', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  const csp = headers.match(/Content-Security-Policy: (.+)/)[1];
  assert.match(csp, /media-src 'self'(;|$)/);
  assert.doesNotMatch(csp, /\*/);
  assert.match(csp, /default-src 'self'/);
});

test('videos also stay off on slow connections (2G and 3G)', () => {
  const L = load();
  for (const t of ['slow-2g', '2g', '3g']) assert.equal(L.shouldPlayVideo({ motion: true, saveData: false, effectiveType: t }), false, t);
  assert.equal(L.shouldPlayVideo({ motion: true, saveData: false, effectiveType: '4g' }), true);
  assert.equal(L.shouldPlayVideo({ motion: true, saveData: false }), true, 'unknown speed: play');
});

test('looksLikePdf accepts only files that start with %PDF-', () => {
  const L = load();
  const bytes = (s) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
  assert.equal(L.looksLikePdf(bytes('%PDF-1.7\n...')), true);
  assert.equal(L.looksLikePdf(bytes('\n%PDF-1.4')), true, 'a little leading whitespace is allowed');
  assert.equal(L.looksLikePdf(bytes('PK\u0003\u0004word')), false);
  assert.equal(L.looksLikePdf(new Uint8Array([0x9c, 0x11, 0x00, 0xfe, 0x20])), false);
  assert.equal(L.looksLikePdf(new Uint8Array([])), false);
});

test('the policy allows Cloudflare Web Analytics and still nothing else from outside', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  const csp = headers.match(/Content-Security-Policy: (.+)/)[1];
  assert.match(csp, /script-src [^;]*https:\/\/static\.cloudflareinsights\.com/);
  assert.match(csp, /connect-src [^;]*https:\/\/cloudflareinsights\.com/);
  assert.doesNotMatch(csp, /unsafe-inline'[^;]*;?\s*$|script-src[^;]*unsafe-inline/);
});

test('without JavaScript the form posts to /no-js (text stays out of the address bar) and says why', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /<form class="composer-shell" id="tool" method="post" action="\/no-js"/);
  assert.match(html, /<noscript>[^]*JavaScript[^]*<\/noscript>/);
});

test('every How it works step has a matching picture to show inside it on small screens', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const n of [0, 1, 2]) {
    assert.match(html, new RegExp('class="step" data-step="' + n + '"'));
    assert.match(html, new RegExp('class="stage" data-stage="' + n + '"'));
  }
});

test('activeStep: the last step whose top has passed the trigger line, never skipping one', () => {
  const L = load();
  assert.equal(L.activeStep([500, 900, 1300], 360), 0, 'before any step: the first');
  assert.equal(L.activeStep([300, 700, 1100], 360), 0);
  assert.equal(L.activeStep([-100, 350, 750], 360), 1);
  assert.equal(L.activeStep([-500, -100, 360], 360), 2);
  assert.equal(L.activeStep([-900, -500, -100], 360), 2, 'after the last: still the last');
  assert.equal(L.activeStep([], 360), 0);
});

test('the phone menu floats over the page instead of taking space under the form', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../public/site.css', import.meta.url), 'utf8');
  // site.css gives the first screen's direct children position:relative; the menu is one of them,
  // so it must be put back to fixed, or it sits in the page as a ~460px blank gap on phones
  const kids = css.search(/\.section-one>\*\{[^}]*position:relative/);
  if (kids >= 0) {
    // same specificity, so whichever rule comes later wins: the menu's own fixed rule must come after
    const own = css.slice(kids).search(/(^|[}\n])\.overlay\{[^}]*position:fixed/);
    const explicit = /\.section-one>\.overlay\{[^}]*position:fixed/.test(css);
    assert.ok(own >= 0 || explicit, 'the menu stays fixed');
  }
  // the first screen is its own layer (isolation) holding the fixed top bar and menu: it must sit above the panels
  const one = css.match(/\.section-one\{([^}]*)\}/)[1];
  if (/isolation:isolate/.test(one)) assert.match(one, /z-index:[1-9]/);
});
