// The PDF download uses Shortlist Sans: a trimmed, renamed copy of Carlito (the free font with Calibri's
// letter widths), so the PDF looks like the Word file. Licence rules: the reserved name "Carlito" is not used
// for the modified files, and the licence with the original credit ships with them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';

const pub = (p) => new URL('../public/' + p, import.meta.url);
const STYLES = ['Regular', 'Bold', 'Italic', 'BoldItalic'];

test('all four styles are on the site and small enough to keep PDFs light', () => {
  for (const s of STYLES) {
    const f = pub('vendor/fonts/ShortlistSans-' + s + '.ttf');
    assert.ok(existsSync(f), s);
    assert.ok(statSync(f).size < 150 * 1024, s + ' is ' + statSync(f).size + ' bytes');
  }
});

test('licence: OFL text and the original Carlito credit ship with the fonts, and no file uses the reserved name', () => {
  const lic = readFileSync(pub('vendor/fonts/LICENSE-ShortlistSans.txt'), 'utf8');
  assert.match(lic, /SIL Open Font License/);
  assert.match(lic, /tyPoland Lukasz Dziedzic/);
  assert.equal(readdirSync(pub('vendor/fonts')).some((n) => /carlito/i.test(n)), false);
});

test('the PDF maker loads all four styles, uses them for every text style, and falls back to Helvetica', () => {
  const js = readFileSync(pub('pdfexport.js'), 'utf8');
  for (const s of STYLES) assert.match(js, new RegExp('ShortlistSans-' + s + '\\.ttf'));
  assert.match(js, /addFileToVFS/);
  assert.match(js, /addFont\(/);
  assert.match(js, /'helvetica'/, 'fallback stays');
  assert.doesNotMatch(js, /doc\.setFont\('helvetica', style/, 'not hard-coded to Helvetica any more');
});
