/* QA: PR #3305, the Briefing says "balanced" only when something was measured.
 *   T1  the predicate, taken from the component and RUN: true only with a coin that has a price AND at least two inputs (sq.enough)
 *   T2  the empty line picks the balanced words when it is true and the "data is not in yet" words when it is not
 *   T3  the "(n qualifying)" count shows only when something was read, or when coins are listed
 * WHAT THIS CANNOT PROVE: the drawn page. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/BriefingTerminal.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const decl = /const positioningRead = (coinRows\.some\(r => [^;]+\));/.exec(src);

test('T1. the predicate: a priced coin with enough inputs, and nothing else', () => {
  assert.ok(decl, 'the predicate is gone');
  const read = new Function('coinRows', `return ${decl[1]};`) as (rows: unknown[]) => boolean;
  const row = (price: number | null, enough: boolean) => ({ c: price == null ? undefined : { price }, sq: { enough } });
  assert.equal(read([]), false);
  assert.equal(read([row(100, false), row(5, false)]), false, 'priced coins with too few inputs read as measured');
  assert.equal(read([row(null, true), row(0, true)]), false, 'a coin with no price counts');
  assert.equal(read([row(100, false), row(5, true)]), true);
});

test('T2. the empty line: balanced only when read, otherwise the data line', () => {
  assert.equal((src.match(/\{positioningRead \? t\('BRIEFING_NO_SETUPS2'\) : t\('BRIEFING_NO_SETUPS_DATA'\)\}/g) ?? []).length, 1);
  assert.equal((src.match(/t\('BRIEFING_NO_SETUPS2'\)/g) ?? []).length, 1, 'the balanced words are also said somewhere else');
});

test('T3. the count is left out until something was read', () => {
  assert.ok(src.includes("{positioningRead || top3Setups.length > 0 ? ` ${t('BRIEFING_TOP_SETUPS_QUALIFY', { n: top3Setups.length })}` : ''}"), 'the count is shown unconditionally again');
});
