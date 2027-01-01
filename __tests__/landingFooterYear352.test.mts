/* QA, row 352 (PM, 1 Jan; #3787): the landing footer's copyright line shows the CURRENT year by itself (components/LandingTerminal.tsx fills `{year}` of every language's dictionary line). The year of a faked clock: 2026, 2027, 2028.
 *   Y1 every landing dictionary's footer.copyright holds `{year}` and no written-out year (so no language can show a past year)
 *   Y2 the component's expression, cut out and run with a clock set to 2026-12-31, 2027-01-01 and 2028-06-15 (UTC noon): every language's line reads "© <that year> LiquidityHQ" and keeps the rest of its text
 *   Y3 the component fills it at draw time (not a module constant): the expression sits inside the component's render
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as dictionaries from '../lib/i18n/dictionaries.ts';

const SRC = readFileSync(new URL('../components/LandingTerminal.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const dicts = Object.entries(dictionaries).filter(([, v]) => v && typeof v === 'object' && (v as { footer?: { copyright?: string } }).footer?.copyright) as Array<[string, { footer: { copyright: string } }]>;

test('Y1. every language holds {year} and no written-out year', () => {
  assert.ok(dicts.length >= 5, `found ${dicts.length} dictionaries with a footer copyright (en, ko, zh, ru, ar at least)`);
  for (const [name, d] of dicts) {
    assert.match(d.footer.copyright, /© \{year\} LiquidityHQ/, `${name}: the line has no {year}: ${d.footer.copyright}`);
    assert.doesNotMatch(d.footer.copyright, /\b20\d\d\b/, `${name}: a year is written out: ${d.footer.copyright}`);
  }
});

const EXPR = /\{(dict\.footer\.copyright\.replace\(.*?\))\}\{' '\}/.exec(SRC);
test('Y3. the component fills it where it draws the footer', () => {
  assert.ok(EXPR, 'the footer line no longer fills the copyright with replace(...) in the component');
  const at = EXPR!.index, renderAt = SRC.indexOf('export default function LandingTerminal');
  assert.ok(renderAt > 0 && at > renderAt, 'the expression is outside the component (a module constant would freeze the year at load)');
  assert.match(EXPR![1], /new Date\(\)\.getFullYear\(\)/, 'the year is not the clock\'s');
});

test('Y2. the line reads the clock\'s year in every language: 2026, 2027, 2028', () => {
  assert.ok(EXPR, 'no expression to run');
  const realDate = Date;
  for (const [iso, year] of [['2026-12-31T12:00:00Z', '2026'], ['2027-01-01T12:00:00Z', '2027'], ['2028-06-15T12:00:00Z', '2028']] as const) {
    class Faked extends realDate { constructor(...a: unknown[]) { super((a.length ? a[0] : iso) as string); } static now() { return new realDate(iso).getTime(); } }
    for (const [name, d] of dicts) {
      const line = new Function('dict', 'Date', `return ${EXPR![1]};`)(d, Faked) as string;
      assert.ok(line.startsWith(`© ${year} LiquidityHQ`), `${name} at ${iso}: "${line}"`);
      assert.equal(line, d.footer.copyright.replace('{year}', year), `${name}: the rest of the line changed`);
    }
  }
});
