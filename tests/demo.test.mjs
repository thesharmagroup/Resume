// The home page's "Live example" and "What you get" sections, and the job-title placeholder that types examples.
// Everything those animations show must come from the real sample (sample.js), so the page never shows a made-up
// rewrite, term or score.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleResult } from './helpers.mjs';

const read = (f) => readFileSync(new URL('../public/' + f, import.meta.url), 'utf8');
const S = sampleResult();
const html = read('index.html');

function loadDemo() {
  const window = { SHORTLIST_SAMPLE: S };
  new Function('window', 'document', read('demo.js'))(window, undefined);
  return window.ShortlistDemo;
}
const D = loadDemo();
const added = (term) => S.result.report.keywords.find((k) => k.term.toLowerCase() === term.toLowerCase());

test('typeSteps: types a word one letter at a time', () => {
  assert.deepEqual(D.typeSteps('Ab c'), ['A', 'Ab', 'Ab ', 'Ab c']);
  assert.deepEqual(D.typeSteps(''), []);
});

test('the example rewrites three real lines of the sample resume', () => {
  assert.equal(D.LINES.length, 3);
  const original = [].concat(S.resume).join('\n').split('\n').map((l) => l.trim().replace(/^- /, ''));
  const t = S.result.resume;
  for (const l of D.LINES) assert.ok(original.includes(l.before), 'before is in the sample resume: ' + l.before);
  assert.ok(t.summary.startsWith(D.LINES[0].after), 'the summary line is the start of the tailored summary');
  assert.ok(t.experience.some((e) => e.bullets.includes(D.LINES[1].after)), 'the bullet is in the tailored resume');
  const skills = t.skills.flatMap((g) => g.items);
  for (const item of D.LINES[2].after.split(', ')) assert.ok(skills.includes(item), 'skill is in the tailored resume: ' + item);
});

test('each line\'s job terms are sample keywords it really adds, and appear in its text', () => {
  for (const l of D.LINES) {
    assert.ok(l.terms.length > 0);
    for (const term of l.terms) {
      const k = added(term);
      assert.ok(k && k.status === 'added', term + ' is a keyword the rewrite adds');
      assert.ok(l.after.toLowerCase().includes(term.toLowerCase()), term + ' appears in: ' + l.after);
    }
  }
});

test('scoreSteps: the keyword match after each line, scored the way the site scores it', () => {
  const steps = D.scoreSteps(S.result.report.keywords, D.LINES);
  assert.deepEqual(steps, [46, 54, 58, 83]);
  // the same start and end as the results page: required terms count double
  let total = 0, before = 0, after = 0;
  for (const k of S.result.report.keywords) {
    const w = k.importance === 'required' ? 2 : 1;
    total += w; if (k.status === 'matched') before += w; if (k.status !== 'missing') after += w;
  }
  assert.equal(steps[0], Math.round((before / total) * 100));
  assert.equal(steps[steps.length - 1], Math.round((after / total) * 100));
  assert.deepEqual(D.scoreSteps([], D.LINES), []);
});

test('the page has the example, features and audience sections, each named by its heading', () => {
  for (const [id, title] of [['demo', 'demoTitle'], ['features', 'featTitle'], ['who', 'whoTitle']]) {
    assert.match(html, new RegExp('<section[^>]*id="' + id + '"[^>]*aria-labelledby="' + title + '"'), id);
    assert.match(html, new RegExp('<h2 id="' + title + '"'), title);
  }
  assert.ok(html.indexOf('<script src="sample.js">') < html.indexOf('<script src="demo.js">'), 'demo.js loads after sample.js');
});

test('the example can be paused, is labelled as a sample, and screen readers get it as text', () => {
  assert.match(html, /<button[^>]*id="demoPause"[^>]*aria-pressed="false"/);
  assert.match(html, /class="dc-tag">Sample</);
  const cap = html.match(/<figcaption[^>]*id="demoCap"[^>]*>([\s\S]*?)<\/figcaption>/);
  assert.ok(cap, 'the example has a text description');
  for (const l of D.LINES) assert.ok(cap[1].includes(l.before) && cap[1].includes(l.after.replace('[X]', '[X]')), 'description includes line: ' + l.part);
  assert.match(cap[1], /46%/); assert.match(cap[1], /83%/);
  assert.equal((html.match(/class="ds"/g) || []).length, 3, 'one step button per line');
});

test('the feature previews are decorative and show only sample numbers', () => {
  const feat = html.slice(html.indexOf('id="features"'), html.indexOf('id="ats"'));
  const uis = feat.match(/<div class="bc-ui"[^>]*>/g) || [];
  assert.equal(uis.length, 7, 'seven feature cards');
  for (const u of uis) assert.match(u, /aria-hidden="true"/);
  const [from, to] = D.scoreSteps(S.result.report.keywords, D.LINES).filter((_, i, a) => i === 0 || i === a.length - 1);
  assert.match(feat, new RegExp('data-count="' + from + ',' + to + '"'), 'the keyword ring counts the sample\'s real scores');
  for (const k of (feat.match(/<li class="[max]">([^<]+)<\/li>/g) || []).map((s) => s.replace(/<[^>]+>/g, ''))) {
    if (['Already there', 'Now worded in', 'Not on your resume'].includes(k)) continue;
    assert.ok(added(k), 'keyword chip is a sample keyword: ' + k);
  }
});

test('every in-page link in the nav, menu and footer points at a section that exists', () => {
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const m of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(m[1]), '#' + m[1] + ' exists');
});
