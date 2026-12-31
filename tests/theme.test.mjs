// The clean design (modelled on the GPTZero "Clean Trust" DESIGN.md the owner chose): warm off-white page,
// charcoal text, one green accent, Inter only, and the tool as a white card with its tabs across the top.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

const pub = (f) => new URL('../public/' + f, import.meta.url);
const read = (f) => readFileSync(pub(f), 'utf8');
const pages = ['index.html', 'guides/ats-friendly-resume/index.html', 'guides/resume-keywords/index.html',
  'guides/tailor-resume-to-job-description/index.html', 'resume-help-st-johns/index.html'];

test('every page loads the one theme file, and the old colourful theme and its hero script are gone', () => {
  for (const f of pages) {
    const html = read(f);
    assert.match(html, /<link rel="stylesheet" href="\/?theme\.css">/, f);
    assert.doesNotMatch(html, /aurora\.css|corvana\.js/, f);
  }
  assert.equal(existsSync(pub('aurora.css')), false);
  assert.equal(existsSync(pub('corvana.js')), false);
});

test('Inter is the only web font, on every page', () => {
  for (const f of pages) {
    const links = read(f).match(/fonts\.googleapis\.com\/css2\?[^"]+/g) || [];
    assert.equal(links.length, 1, f);
    assert.match(links[0], /family=Inter:/, f);
    assert.doesNotMatch(links[0], /Outfit/, f);
  }
});

test('nothing on the page points at a media file that is not there', () => {
  const html = read('index.html');
  for (const m of html.matchAll(/(?:src|poster)="(media\/[^"]+)"/g)) assert.ok(existsSync(pub(m[1])), m[1]);
  const left = existsSync(pub('media')) ? readdirSync(pub('media')) : [];
  for (const f of left) assert.ok(html.includes('media/' + f), 'unused file public/media/' + f);
});

test('the tool card puts its tabs first, before the fields they open', () => {
  const html = read('index.html');
  const form = html.slice(html.indexOf('id="tool"'), html.indexOf('id="working"'));
  const list = form.indexOf('role="tablist"');
  assert.ok(list > 0, 'tablist inside the form');
  for (const id of ['panelTitle', 'panelJob', 'panelResume']) assert.ok(form.indexOf('id="' + id + '"') > list, id + ' after the tabs');
  assert.ok(form.indexOf('id="exampleBtn"') > form.indexOf('id="panelResume"'), 'the example sits under the fields');
  assert.ok(form.indexOf('id="sendBtn"') > form.indexOf('id="exampleBtn"'), 'the send button is last');
});

test('the banner and the guide card link to guide pages that exist', () => {
  const html = read('index.html');
  for (const cls of ['gz-banner', 'gz-promo']) {
    const at = html.indexOf('class="' + cls);
    assert.ok(at > 0, cls);
    const href = html.slice(at).match(/href="(\/guides\/[^"]+\/)"/)[1];
    assert.ok(existsSync(pub(href.slice(1) + 'index.html')), href);
  }
});

// WCAG contrast between two #rrggbb colours
function lum(hex) {
  const c = hex.match(/[0-9a-f]{2}/gi).map((h) => parseInt(h, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('text colours in the theme are readable on every background they sit on (4.5:1)', () => {
  const css = read('theme.css');
  const root = css.match(/:root\{([^}]*)\}/)[1];
  const tok = (n) => { const m = root.match(new RegExp('--' + n + ':(#[0-9a-fA-F]{6})')); assert.ok(m, n); return m[1]; };
  const backs = ['page', 'paper', 'chip', 'tab-off', 'banner', 'mist'];
  for (const fg of ['ink', 'text', 'muted']) for (const bg of backs) {
    assert.ok(ratio(tok(fg), tok(bg)) >= 4.5, fg + ' on ' + bg + ' is ' + ratio(tok(fg), tok(bg)).toFixed(2));
  }
  for (const bg of ['page', 'paper', 'banner', 'green-wash']) {
    assert.ok(ratio(tok('green-ink'), tok(bg)) >= 4.5, 'green-ink on ' + bg + ' is ' + ratio(tok('green-ink'), tok(bg)).toFixed(2));
  }
  assert.ok(ratio('#ffffff', tok('btn')) >= 4.5, 'white on the main button');
});
