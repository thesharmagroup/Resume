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

test('every page loads the Sunrise layer after the base theme, and its line art exists', () => {
  for (const f of pages) {
    const html = read(f);
    const a = html.search(/href="\/?theme\.css"/), b = html.search(/href="\/?sunrise\.css"/);
    assert.ok(a > 0 && b > a, f + ' loads sunrise.css after theme.css');
  }
  assert.ok(existsSync(pub('lotus.svg')));
});

test('text stays readable: dark text on the light panels, white text on the orange (4.5:1)', () => {
  const root = read('sunrise.css').match(/:root\{([^}]*)\}/)[1];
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

test('portraits are decorative, load lazily below the first screen, and the photographers are credited', () => {
  const html = read('index.html');
  for (const m of html.matchAll(/<img[^>]+src="media\/(hero|who)-[^"]+"[^>]*>/g)) assert.match(m[0], /alt=""/, m[0]);
  for (const m of html.matchAll(/<img[^>]+src="media\/who-[^"]+"[^>]*>/g)) assert.match(m[0], /loading="lazy"/);
  assert.match(html, /Photos by [^<]+ on <a href="https:\/\/unsplash\.com\//);
});

test('the motion script stops before any movement when reduced motion is asked for', () => {
  const js = read('sunrise.js');
  const stop = js.indexOf('if (calm) return;');
  assert.ok(stop > 0);
  for (const moving of ["classList.add('fill-on')", "addEventListener('scroll', ask", 'story-pin']) assert.ok(js.indexOf(moving) > stop, moving + ' only runs with motion allowed');
  assert.match(read('sunrise.css'), /prefers-reduced-motion:reduce/);
});

test('headings near the end of the page still fill in all the way (the page can end before they reach their spot)', () => {
  const js = read('sunrise.js');
  assert.match(js, /var atEnd = scrollY \+ vh >= document\.documentElement\.scrollHeight - 4;/);
  assert.match(js, /var p = atEnd \? 1 :/);
});

test('the orange ATS list keeps its tick icons (only the colour behind them changes)', () => {
  const css = read('sunrise.css');
  assert.match(css, /#ats \.principles li::before\{background-color:#fff\}/);
  assert.doesNotMatch(css, /principles li::before\{background:/);
});

test('the first screen is plain orange: no portraits', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /hero-(left|right)\.webp|sr-face/);
  assert.ok(!existsSync(pub('media/hero-left.webp')) && !existsSync(pub('media/hero-right.webp')));
});
