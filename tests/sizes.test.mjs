// Text sizes in the downloads: job and school titles are bigger and bold so they stand out from the italic
// company line under them; section headings stay the biggest level. Word sizes are in half-points.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleResult } from './helpers.mjs';

const window = {};
for (const f of ['templates.js', 'render.js', 'docx.js']) {
  new Function('window', 'document', 'requestAnimationFrame', readFileSync(new URL('../public/' + f, import.meta.url), 'utf8'))(window, {}, () => {});
}
const R = window.ShortlistRender, D = window.ShortlistDocx;
const xml = D._documentXml(sampleResult().result.resume, R, R.template('standard'));
const paraWith = (text) => xml.split('<w:p>').find((p) => p.includes('>' + text + '<'));

test('Word: the job title is bold at 11.5 pt, and so are its dates', () => {
  const p = paraWith('Reporting Coordinator');
  assert.match(p, /<w:b\/>[^]*<w:sz w:val="23"\/>[^]*>Reporting Coordinator</);
  assert.match(p, /<w:b\/>[^]*<w:sz w:val="23"\/>[^]*>Mar 2022 – Present</);
});

test('Word: the company line stays italic at the body size (10.5 pt), smaller than the title', () => {
  const p = paraWith('Northwind Supply Co.');
  assert.match(p, /<w:i\/>/);
  assert.doesNotMatch(p, /<w:sz /, 'uses the 10.5 pt default');
});

test('Word: section headings are 12 pt, the biggest level after the name', () => {
  const p = paraWith('Work Experience');
  assert.match(p, /<w:sz w:val="24"\/>/);
});

test('PDF: titles at 11.5 pt and section headings at 12 pt, the same as Word', () => {
  const js = readFileSync(new URL('../public/pdfexport.js', import.meta.url), 'utf8');
  assert.match(js, /w\.role\(b\.text, dates, 11\.5\)/);
  assert.match(js, /w\.heading\(b\.text, 12\)/);
});

test('screen preview: the title is bigger than the company line', () => {
  const css = readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.paper \.r-role\{[^}]*font-size:1\.1em/);
});
