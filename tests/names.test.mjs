// Buttons with an aria-label must start with the words people can see on them, so voice control
// ("click Open") and screen readers agree with the screen (WCAG 2.5.3 Label in Name).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (f) => readFileSync(new URL('../public/' + f, import.meta.url), 'utf8');

test('the rewrites button is named by the words it shows', () => {
  assert.match(src('app.js'), /\$\('usageBtn'\)\.setAttribute\('aria-label', \$\('usageBtnText'\)\.textContent \+/);
});

test('saved applications: the Open or Showing button starts with its own word', () => {
  assert.match(src('app.js'), /open\.setAttribute\('aria-label', open\.textContent \+ ' the ' \+ t\.textContent \+ ' resume'\)/);
});

test('fix list: each line button holds the whole line, with no label that could differ from it', () => {
  const s = src('improve.js');
  assert.match(s, /b\.appendChild\(el\('span', 'fix-q', quote\(l\.text, Infinity\)\)\)/);
  assert.doesNotMatch(s, /'fix-line'[\s\S]{0,200}aria-label/);
  assert.match(src('styles.css'), /\.fix-q\{[^}]*-webkit-line-clamp:2/);
});
