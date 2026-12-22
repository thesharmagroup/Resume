// Search basics: robots.txt and sitemap.xml, canonical and share tags, structured data, and guide pages that
// each have their own title, description and canonical, link to the tool, and read like a person wrote them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const SITE = 'https://resume.sharmagroup.dev';
const read = (p) => readFileSync(new URL('../public/' + p, import.meta.url), 'utf8');
const exists = (p) => existsSync(new URL('../public/' + p, import.meta.url));
const w = {};
new Function('window', read('aitells.js'))(w);
const scan = w.ShortlistAiTells.scan;
const GUIDES = ['guides/ats-friendly-resume/', 'guides/tailor-resume-to-job-description/', 'guides/resume-keywords/', 'resume-help-st-johns/'];
const textOf = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '\n').split('\n').map((s) => s.trim()).filter((s) => s.length > 3);

test('robots.txt allows the site, keeps admin and the API out, and points to the sitemap', () => {
  const r = read('robots.txt');
  assert.match(r, /User-agent: \*/);
  assert.match(r, /Disallow: \/admin\//);
  assert.match(r, /Disallow: \/api\//);
  assert.match(r, new RegExp('Sitemap: ' + SITE + '/sitemap.xml'));
});

test('the sitemap lists the home page and every guide, and each one exists', () => {
  const s = read('sitemap.xml');
  const urls = [...s.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.ok(urls.includes(SITE + '/'));
  for (const g of GUIDES) {
    assert.ok(urls.includes(SITE + '/' + g), g + ' missing from sitemap');
    assert.ok(exists(g + 'index.html'), g + ' page missing');
  }
  assert.equal(urls.some((u) => /admin|api/.test(u)), false);
});

test('the home page has a canonical, share tags with a real image, and structured data', () => {
  const h = read('index.html');
  assert.match(h, new RegExp('<link rel="canonical" href="' + SITE + '/">'));
  for (const p of ['og:title', 'og:description', 'og:url', 'og:type', 'og:image']) assert.match(h, new RegExp('property="' + p + '"'), p);
  assert.match(h, /name="twitter:card" content="summary_large_image"/);
  const img = h.match(/property="og:image" content="([^"]+)"/)[1];
  assert.ok(img.startsWith(SITE + '/'), 'absolute image address');
  assert.ok(exists(img.slice(SITE.length + 1)), 'share image file exists');
  const blocks = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const all = blocks.flatMap((b) => (b['@graph'] ? b['@graph'] : [b]));
  const app = all.find((x) => x['@type'] === 'WebApplication');
  assert.ok(app && app.offers && app.offers.price === '0');
  const faq = all.find((x) => x['@type'] === 'FAQPage');
  const asked = [...h.matchAll(/<summary>([^<]+)<\/summary>/g)].map((m) => m[1]);
  assert.deepEqual(faq.mainEntity.map((q) => q.name), asked, 'structured FAQ matches the visible FAQ');
});

test('each guide has its own title, description and canonical, one heading, and a link to the tool', () => {
  const titles = new Set();
  for (const g of GUIDES) {
    const h = read(g + 'index.html');
    const title = h.match(/<title>([^<]+)<\/title>/)[1];
    assert.ok(title.length <= 65, g + ' title too long: ' + title.length);
    assert.ok(!titles.has(title)); titles.add(title);
    const desc = h.match(/<meta name="description" content="([^"]+)">/)[1];
    assert.ok(desc.length >= 70 && desc.length <= 160, g + ' description length ' + desc.length);
    assert.match(h, new RegExp('<link rel="canonical" href="' + SITE + '/' + g + '">'));
    assert.equal((h.match(/<h1[\s>]/g) || []).length, 1, g + ' needs exactly one h1');
    assert.match(h, /href="\/#tool"/);
    assert.match(h, /property="og:image"/);
    assert.match(h, /"@type": ?"Article"/);
    assert.ok(textOf(h).join(' ').split(/\s+/).length >= 450, g + ' is too thin to rank');
  }
});

test('the guides and the home page pass the AI-writing check', () => {
  for (const p of ['index.html', ...GUIDES.map((g) => g + 'index.html')]) {
    const flagged = textOf(read(p)).filter((l) => scan(l).length).map((l) => scan(l).map((m) => m.word).join(',') + ' | ' + l.slice(0, 80));
    assert.deepEqual(flagged, [], p);
  }
});

test('the home page footer links to every guide', () => {
  const h = read('index.html');
  for (const g of GUIDES) assert.match(h, new RegExp('href="/' + g + '"'), g);
});

test('the admin page stays out of search', () => {
  assert.match(read('_headers'), /\/admin\/\*\n(?:  .+\n)*  X-Robots-Tag: noindex, nofollow/);
});
