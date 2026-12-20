import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRequest } from '../lib/validate.js';
import { sampleResult } from './helpers.mjs';

const S = sampleResult();
const good = { title: S.title, job: S.job, resumeText: S.resume };

test('accepts the sample job and resume', () => {
  const r = validateRequest(good);
  assert.equal(r.ok, true);
  assert.equal(r.value.title, 'Data Analyst');
  assert.equal(r.value.resumePdf, '');
});

test('rejects a missing title, a one-line job and an empty resume, per field', () => {
  const r = validateRequest({ title: ' ', job: 'Analyst wanted', resumeText: '' });
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.errors).sort(), ['job', 'resume', 'title']);
});

test('accepts a PDF instead of text and drops the text', () => {
  const pdf = Buffer.from('%PDF-1.7 fake pdf body').toString('base64');
  const r = validateRequest({ ...good, resumeText: 'ignored', resumePdf: pdf });
  assert.equal(r.ok, true);
  assert.equal(r.value.resumeText, '');
  assert.equal(r.value.resumePdf, pdf);
});

test('rejects non-PDF uploads, broken base64 and files over 5 MB', () => {
  const png = Buffer.from('\x89PNG fake').toString('base64');
  assert.match(validateRequest({ ...good, resumePdf: png }).errors.resume, /not a PDF/);
  assert.match(validateRequest({ ...good, resumePdf: 'JVBER$$$' }).errors.resume, /could not be read/);
  const big = Buffer.alloc(5 * 1024 * 1024 + 10, 1);
  big.write('%PDF-');
  assert.match(validateRequest({ ...good, resumePdf: big.toString('base64') }).errors.resume, /over 5 MB/);
});

test('strips control characters and ignores non-string values', () => {
  const r = validateRequest({ title: 'Data\u0007 Analyst', job: { x: 1 }, resumeText: 42 });
  assert.equal(r.ok, false);
  const ok = validateRequest({ ...good, title: 'Data\u0007 Analyst' });
  assert.equal(ok.value.title, 'Data Analyst');
});
