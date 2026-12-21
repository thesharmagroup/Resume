import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OUTPUT_SCHEMA, OutputSchema, matchScores } from '../lib/schema.js';
import { sampleResult } from './helpers.mjs';

test('the sample result passes the same check Claude replies must pass', () => {
  assert.doesNotThrow(() => OutputSchema.parse(sampleResult().result));
});

test('a reply with a made-up status or a missing field is rejected', () => {
  const bad = structuredClone(sampleResult().result);
  bad.report.keywords[0].status = 'invented';
  assert.throws(() => OutputSchema.parse(bad));
  const missing = structuredClone(sampleResult().result);
  delete missing.resume.summary;
  assert.throws(() => OutputSchema.parse(missing));
});

test('every JSON Schema object lists all its properties as required and allows no extras', () => {
  const walk = (node) => {
    if (node.type === 'object') {
      assert.equal(node.additionalProperties, false);
      assert.deepEqual([...node.required].sort(), Object.keys(node.properties).sort());
      Object.values(node.properties).forEach(walk);
    }
    if (node.type === 'array') walk(node.items);
  };
  walk(OUTPUT_SCHEMA);
});

test('match score counts required terms double and agrees with the sample', () => {
  assert.deepEqual(matchScores(sampleResult().result.report.keywords), { before: 46, after: 83 });
  assert.deepEqual(matchScores([]), { before: 0, after: 0 });
  assert.deepEqual(matchScores([
    { term: 'a', importance: 'required', status: 'missing' },
    { term: 'b', importance: 'preferred', status: 'matched' }
  ]), { before: 33, after: 33 });
});

test('the prompt tells Claude to merge "X or Y" requirements and to credit evidenced soft skills', async () => {
  const { SYSTEM_PROMPT } = await import('../lib/prompt.js');
  assert.match(SYSTEM_PROMPT, /alternatives \("Power BI or Tableau"/);
  assert.match(SYSTEM_PROMPT, /Never list an alternative the candidate lacks/);
  assert.match(SYSTEM_PROMPT, /Soft skills and general terms/);
  assert.match(SYSTEM_PROMPT, /Never invent employers/);
});

test('the prompt asks for a real rewrite mapped to the job, not keyword stuffing', async () => {
  const { SYSTEM_PROMPT } = await import('../lib/prompt.js');
  for (const rule of [/core responsibilities/, /Rewrite every bullet from scratch/, /do not just append keywords/, /transferable/, /Never stuff them/, /coverage:/]) {
    assert.match(SYSTEM_PROMPT, rule);
  }
});

test('a reply without the coverage report, or with a made-up strength, is rejected', () => {
  const noCover = structuredClone(sampleResult().result);
  delete noCover.report.coverage;
  assert.throws(() => OutputSchema.parse(noCover));
  const bad = structuredClone(sampleResult().result);
  bad.report.coverage[0].strength = 'perfect';
  assert.throws(() => OutputSchema.parse(bad));
});

test('before/after pairs are required in the reply, and the prompt forbids inventing a "before"', async () => {
  const { SYSTEM_PROMPT } = await import('../lib/prompt.js');
  assert.match(SYSTEM_PROMPT, /never invent a "before"/i);
  const bad = structuredClone(sampleResult().result);
  delete bad.report.rewrites;
  assert.throws(() => OutputSchema.parse(bad));
});
