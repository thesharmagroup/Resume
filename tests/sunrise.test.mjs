// The Sunrise design (modelled on the Dribbble shot the owner chose): orange first screen and closing card,
// cream and white panels, portraits from Unsplash, and motion that stays off for people who ask for less.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const pub = (f) => new URL('../public/' + f, import.meta.url);
const read = (f) => readFileSync(pub(f), 'utf8');
const pages = ['index.html', '404.html', 'guides/ats-friendly-resume/index.html', 'guides/resume-keywords/index.html',
  'guides/tailor-resume-to-job-description/index.html', 'resume-help-st-johns/index.html'];

function lum(hex) {
  const c = hex.match(/[0-9a-f]{2}/gi).map((h) => parseInt(h, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('one stylesheet: every page loads site.css and nothing else of ours, the admin page only admin.css', () => {
  for (const f of pages) {
    const links = [...read(f).matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]).filter((h) => !/^https:/.test(h));
    assert.deepEqual(links, [f === 'index.html' ? 'site.css' : '/site.css'], f);
  }
  for (const gone of ['styles.css', 'theme.css', 'sunrise.css']) assert.ok(!existsSync(pub(gone)), gone + ' is merged away');
  const admin = [...read('admin/index.html').matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]).filter((h) => !/^https:/.test(h));
  assert.deepEqual(admin, ['admin.css']);
  assert.equal((read('site.css').match(/^:root\{/gm) || []).length, 1, 'one :root holds every token');
  assert.equal((read('admin/admin.css').match(/^:root\{/gm) || []).length, 1);
});

test('text stays readable: dark text on the light panels, white text on the orange (4.5:1)', () => {
  const root = read('site.css').match(/:root\{([^}]*)\}/)[1];
  const tok = (n) => { const m = root.match(new RegExp('--' + n + ':(#[0-9a-fA-F]{6})')); assert.ok(m, n); return m[1]; };
  for (const fg of ['ink', 'text', 'muted', 'green-ink']) for (const bg of ['page', 'paper', 'chip', 'mist', 'gold']) {
    assert.ok(ratio(tok(fg), tok(bg)) >= 4.5, fg + ' on ' + bg + ' is ' + ratio(tok(fg), tok(bg)).toFixed(2));
  }
  assert.ok(ratio('#ffffff', tok('btn')) >= 4.5, 'white on the main button');
  assert.ok(ratio('#ffffff', tok('sun')) >= 4.5, 'white on the orange behind the headline');
});

test('there is one h1, on the orange first screen, and the tool keeps its own heading', () => {
  const html = read('index.html');
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.ok(html.indexOf('class="sr-h1"') < html.indexOf('id="tool"'));
  assert.match(html, /<h2 class="h-display" id="toolTitle">/);
});

test('no photos of people: the audience circles hold icons, and the only picture is the AI image', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /media\/(hero|who)-/);
  assert.equal((html.match(/<span class="who-ic" aria-hidden="true"><svg/g) || []).length, 4);
  assert.doesNotMatch(html, /Unsplash/);
  for (const f of ['who-first', 'who-new', 'who-change', 'who-many']) assert.ok(!existsSync(pub('media/' + f + '.webp')), f);
});

test('the orange ATS list keeps its tick icons (only the colour behind them changes)', () => {
  const css = read('site.css');
  assert.match(css, /#ats \.principles li::before\{background-color:#fff\}/);
  assert.doesNotMatch(css, /principles li::before\{background:/);
});

test('the first screen is plain orange: no portraits', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /hero-(left|right)\.webp|sr-face/);
  assert.ok(!existsSync(pub('media/hero-left.webp')) && !existsSync(pub('media/hero-right.webp')));
});

// ----- fixes from the "make my app look good" report -----
// the warm orange layer is the last part of site.css
const css = () => { const s = read('site.css'); const at = s.indexOf('/* ==== from sunrise.css ==== */'); assert.ok(at > 0); return s.slice(at); };
const rootless = () => css().replace(/:root\{[^}]*\}/, '');

test('1. jumping to a section leaves room for the floating menu', () => {
  assert.match(css(), /html\{[^}]*scroll-padding-top:/);
});

test('3. no borrowed brand: no lotus mark or lotus line art, the Shortlist mark instead', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /lotus|sr-word|sr-sub|resume tailor<\/span>/i);
  assert.ok(!existsSync(pub('lotus.svg')), 'lotus.svg is gone');
  assert.doesNotMatch(css(), /lotus/);
  const brand = html.slice(html.indexOf('class="sr-brand"'), html.indexOf('class="sr-h1"'));
  assert.match(brand, /<rect x="4" y="2.5" width="21" height="27"/, 'the hero shows the Shortlist page-and-tick mark');
});

test('4. calm motion: no looping glow, no glass, no word fill, no drifting cards, no pinned section', () => {
  const c = css();
  assert.doesNotMatch(c, /infinite/);
  assert.doesNotMatch(c, /backdrop-filter/);
  assert.doesNotMatch(c, /fill-on|story-pin|sr-sheet|sr-drift|sr-breathe/);
  const html = read('index.html');
  assert.doesNotMatch(html, /data-par|data-tilt|sr-sheet|sunrise\.js/);
  assert.ok(!existsSync(pub('sunrise.js')));
  for (const m of c.matchAll(/transition:([^;}]+)/g)) for (const d of m[1].matchAll(/(\d*\.?\d+)s\b/g)) assert.ok(+d[1] <= 0.3, 'transition ' + m[1] + ' is at most 300 ms');
});

test('5. no invented speed claim in the How it works picture', () => {
  assert.doesNotMatch(read('index.html'), /Read in 0\.4 s/);
});

test('6. one brand colour everywhere: orange tick in the icons, no old green, matching browser bar colour', () => {
  assert.match(read('favicon.svg'), /<circle[^>]+fill="#c2500f"/);
  for (const f of ['favicon.svg', 'index.html', '404.html', 'admin/index.html']) assert.doesNotMatch(read(f), /#00703c|#38966d/i, f);
  assert.doesNotMatch(readFileSync(new URL('../lib/maintenance.js', import.meta.url), 'utf8'), /#00703c|#38966d/i);
  for (const f of pages) assert.doesNotMatch(read(f), /theme-color" content="#f6f5f1"/, f);
});

test('7. Sunrise keeps every colour in one place: no raw colour codes outside :root (white aside)', () => {
  const left = (rootless().match(/#[0-9a-fA-F]{3,6}\b/g) || []).filter((h) => !/^#fff(fff)?$/i.test(h));
  assert.deepEqual(left, []);
});

test('8. readable decoration: no dimmed cards or faded words', () => {
  assert.doesNotMatch(css(), /opacity:\.[0-7]\d?\}|brightness\(/);
});

test('9. the job title row and the text boxes show a clear focus ring', () => {
  assert.match(css(), /\.cform \.title-row:focus-within\{[^}]*outline:2px solid/);
  assert.match(css(), /\.cform \.tabpanel textarea:focus-visible\{[^}]*outline:2px solid/);
});

test('10. icons are drawn, not typed: no check, warning or cross characters used as icons', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /<b>[✓!]<\/b>/);
  assert.match(html, /id="fileRemove" class="file-x" aria-label="Remove uploaded file"><svg/);
});

test('11. every button has one shared pressed and disabled look', () => {
  assert.match(css(), /:active\{transform:scale\(\.98\)\}/);
  assert.match(css(), /:disabled\{[^}]*cursor:not-allowed/);
});

test('How it works: three steps side by side on wide screens, each with its own picture', () => {
  assert.match(css(), /@media \(min-width:1025px\)\{[^@]*#how \.story-steps\{[^}]*grid-template-columns:repeat\(3,/);
  assert.match(css(), /#how \.step-pic\{display:grid/);
});
