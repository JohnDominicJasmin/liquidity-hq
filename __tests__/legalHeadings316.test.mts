/* QA (1 Jan): the four legal pages give each section a real heading (#3778, row 316 of #3767): privacy, terms, refund and disclaimer render every section title as an <h2>, under one <h1>, with the look they had (same size, weight and colour).
 *   J1  each page has exactly one <h1>, no <h3>, and exactly one <h2> element, which is inside the SECTIONS map and holds the section's title (t(s.titleKey)), which is written nowhere else on the page; the <h1> comes first
 *   J2  the <h2> keeps the look: marginTop 0, fontSize var(--fs-card-title), fontWeight 700, color var(--txt), marginBottom 10, lineHeight 1.3
 *   J3  every section title on the four pages is a registered label with an English default, so no heading renders empty or as a key name
 * WHAT IT CANNOT PROVE: the pixels in dark and light at 390/768/1280 (the browser cells), the heading outline a screen reader announces. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const PAGES = ['privacy', 'terms', 'refund', 'disclaimer'] as const;
const count = (s: string, needle: string) => s.split(needle).length - 1;

for (const p of PAGES) {
  test(`J1. /${p}: one <h1>, no <h3>, one <h2> in the sections map holding the section title`, () => {
    const src = read(`app/(main)/${p}/page.tsx`);
    assert.equal(count(src, '<h1'), 1, 'exactly one <h1>'); assert.equal(count(src, '<h3'), 0, 'no <h3>');
    assert.equal(count(src, '<h2'), 1, 'one <h2> element (inside the map, so one per section)'); assert.equal(count(src, '</h2>'), 1);
    const map = src.indexOf('SECTIONS.map('); const h1 = src.indexOf('<h1'); const h2 = src.indexOf('<h2'); const end = src.indexOf('</h2>');
    assert.ok(map > 0 && h1 > 0 && h2 > map && end > h2, 'CONTROL: the sections map, the <h1> and the <h2> were found in this order');
    assert.ok(h1 < map, 'the page title comes before the sections');
    assert.equal(count(src, 't(s.titleKey)'), 1, 'the section title is written once');
    assert.ok(src.slice(h2, end).includes('{t(s.titleKey)}'), 'the <h2> must hold the section title');
    assert.ok(src.slice(map, h2).includes('<div key={s.titleKey}>'), 'each section is one keyed block with its heading first');
  });
  test(`J2. /${p}: the <h2> looks as the title did (size, weight, colour, margins)`, () => {
    const src = read(`app/(main)/${p}/page.tsx`);
    const h2 = src.slice(src.indexOf('<h2'), src.indexOf('</h2>')).replace(/\s+/g, ' ');
    for (const part of ["marginTop: 0", "fontSize: 'var(--fs-card-title)'", "fontWeight: 700", "color: 'var(--txt)'", "marginBottom: 10", "lineHeight: 1.3"]) assert.ok(h2.includes(part), `the <h2> lost ${part}`);
  });
}

test('legalHeadings316 J3. every section title is a registered label with an English default', () => {
  const KEYS = read('lib/labelKeys.ts'); const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  for (const p of PAGES) {
    const src = read(`app/(main)/${p}/page.tsx`); const titles = [...src.matchAll(/titleKey: '([A-Z0-9_]+)'/g)].map((m) => m[1]);
    assert.ok(titles.length >= 7, `CONTROL: /${p} lists its sections (${titles.length} found)`);
    for (const k of titles) { assert.ok(KEYS.includes(`'${k}'`), `${p}: ${k} is not registered`); assert.ok((EN[k] ?? '').trim().length > 0, `${p}: ${k} has no English default`); assert.notEqual(EN[k], k, `${p}: ${k} would print its own name`); }
    assert.equal(new Set(titles).size, titles.length, `${p}: two sections share a title key`);
  }
});
