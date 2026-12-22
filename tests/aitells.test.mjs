// "Sounds AI-written" check, adapted for resumes from Wikipedia's "Signs of AI writing": AI vocabulary,
// puffed-up significance, "-ing" tails, negative parallelisms, em dashes, chatbot leftovers, markdown and emoji.
// These are signals, not proof: the check suggests rewording, it never blocks a download.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SYSTEM_PROMPT } from '../lib/prompt.js';
import { COVER_PROMPT } from '../lib/cover.js';
import { FIX_PROMPT } from '../lib/fixes.js';
import { sampleResult } from './helpers.mjs';

const window = {};
for (const f of ['aitells.js', 'fixit.js']) new Function('window', readFileSync(new URL('../public/' + f, import.meta.url), 'utf8'))(window);
const A = window.ShortlistAiTells, F = window.ShortlistFixit;
const ids = (t) => A.scan(t).map((m) => m.id);

test('flags AI vocabulary words, in any form', () => {
  for (const [line, word] of [
    ['Delved into customer data to find trends', 'delve'], ['A rich tapestry of retail experience', 'tapestry'],
    ['A testament to strong leadership', 'testament'], ['Played a pivotal part in the launch', 'pivotal'],
    ['Underscored the value of clean data', 'underscore'], ['Showcasing strong SQL skills', 'showcase'],
    ['Fostered a culture of feedback', 'foster'], ['Meticulously reviewed invoices', 'meticulous'],
    ['Leveraged Power BI to report sales', 'leverage'], ['Built a robust reporting process', 'robust'],
    ['Navigated the evolving landscape of retail', 'landscape'], ['Garnered praise from managers', 'garner'],
    ['Seamlessly moved reports to the cloud', 'seamless'], ['Experts in the realm of data', 'realm']
  ]) {
    const m = A.scan(line);
    assert.ok(m.some((x) => x.id === 'vocab' && x.word === word), line + ' -> ' + JSON.stringify(m));
  }
});

test('does not flag ordinary resume verbs or plain, specific bullets', () => {
  for (const line of [
    'Cut weekly reporting time by 40% by automating sales dashboards in SQL and Power BI',
    'Improved stock accuracy by 12% after redesigning the cycle count',
    'Streamlined onboarding for 15 new hires', 'Enhanced the returns process with a new checklist',
    'Led a team of 6 cashiers, 2021 – 2024', 'Managed key accounts in St. John’s'
  ]) assert.deepEqual(A.scan(line), [], line);
});

test('flags em dashes but not the en dash in date ranges', () => {
  assert.ok(ids('Led the rollout — and cut costs').includes('dash'));
  assert.ok(ids('Led the rollout—and cut costs').includes('dash'));
  assert.equal(ids('Sales Associate, 2019 – 2021').includes('dash'), false);
});

test('flags negative parallelisms', () => {
  for (const line of ['Not just a reporter, but a trusted partner', 'Not only cut costs but also raised quality',
    'It’s not about dashboards, it’s about decisions', "It's not just reporting, it's insight"]) assert.ok(ids(line).includes('parallel'), line);
});

test('flags puffed-up significance and copula swaps', () => {
  for (const line of ['Played a crucial role in the merger', 'Serves as the main contact for vendors', 'Stands as proof of my commitment to excellence',
    'Setting the stage for growth', 'Left an indelible mark on the team']) assert.ok(ids(line).includes('puffery'), line);
});

test('flags tacked-on "-ing" phrases after a comma', () => {
  assert.ok(ids('Rebuilt the stock report, ensuring accuracy for every store').includes('ing-tail'));
  assert.ok(ids('Trained new staff, highlighting the importance of service').includes('ing-tail'));
  assert.equal(ids('Ensuring compliance was part of the role').includes('ing-tail'), false);
});

test('flags chatbot leftovers, sentence-opening filler, stiff words, markdown and emoji', () => {
  assert.ok(ids('I hope this helps! Here is your resume.').includes('chatbot'));
  assert.ok(ids('Additionally, trained new staff').includes('filler'));
  assert.ok(ids('Moreover, ran weekly audits').includes('filler'));
  assert.ok(ids('Utilized Excel for pivot tables').includes('stiff'));
  assert.ok(ids('**Led** the audit').includes('markdown'));
  assert.ok(ids('🚀 Launched the new app').includes('emoji'));
});

test('each match says what was found and how to fix it', () => {
  const [m] = A.scan('Utilized Excel for pivot tables');
  assert.equal(m.word, 'utilized');
  assert.match(m.tip, /used/i);
  assert.ok(m.label.length > 3);
});

test('the fix-it checklist lists AI-sounding lines as a tip, pointing at each line', () => {
  const r = structuredClone(sampleResult().result.resume);
  r.summary = 'A testament to data skills — not just reports, but insight.';
  r.experience[0].bullets[1] = 'Leveraged Power BI to build dashboards, showcasing sales trends';
  const item = F.check(r).find((i) => i.id === 'ai-tells');
  assert.ok(item, 'item present');
  assert.equal(item.level, 'should');
  assert.deepEqual(item.lines.map((l) => l.path).sort(), ['experience.0.bullets.1', 'summary']);
  assert.match(item.title, /2 lines/);
  assert.match(item.tip, /signals, not proof|sound/i);
});

test('the demo sample itself passes the check', () => {
  assert.equal(F.check(structuredClone(sampleResult().result.resume)).some((i) => i.id === 'ai-tells'), false);
});

test('the resume, cover letter and fix prompts all carry the human-writing rules and every flagged word', () => {
  for (const [name, p] of [['resume', SYSTEM_PROMPT], ['cover', COVER_PROMPT], ['fixes', FIX_PROMPT]]) {
    assert.match(p, /Write like a person/, name);
    for (const w of A.VOCAB) assert.ok(p.toLowerCase().includes(w), name + ' prompt is missing ' + w);
    assert.match(p, /em dash/i, name);
  }
});

test('the site\'s own words pass the same check: page text and on-screen messages in the scripts', () => {
  const read = (f) => readFileSync(new URL('../public/' + f, import.meta.url), 'utf8');
  const html = read('index.html').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '\n');
  const lines = html.split('\n').map((s) => s.trim()).filter((s) => s.length > 3);
  for (const f of ['app.js', 'render.js', 'recruiter.js', 'suggest.js', 'improve.js', 'fixit.js', 'health.js', 'apps.js', 'preview.js', 'rescore.js', 'sample.js']) {
    for (const s of read(f).match(/'(?:[^'\\\n]|\\.){12,}'|"(?:[^"\\\n]|\\.){12,}"/g) || []) {
      const t = s.slice(1, -1);
      if (/[a-z] [a-z]/i.test(t)) lines.push(t);
    }
  }
  const flagged = lines.map((l) => [l, A.scan(l)]).filter(([, m]) => m.length).map(([l, m]) => m.map((x) => x.word).join(',') + ' | ' + l.slice(0, 90));
  assert.deepEqual(flagged, []);
});
