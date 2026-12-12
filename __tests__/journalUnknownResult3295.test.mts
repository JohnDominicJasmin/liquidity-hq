/* QA: PR #3295. The Journal's History card must not crash on a stored trade result it has no word for: the page went to the site error screen (TypeError: Cannot read properties of undefined (reading 'replace'), from t(undefined) -> plainText) for the test account.
 *   J1  the REAL result-word line is taken out of components/TradeJournal.tsx and RUN against every known result and against odd ones (a lower-case word, an empty string, an unknown word): known results give their label, odd ones are shown as written, none throws
 *   J2  the same rule everywhere in the history card: no `t(SOME_MAP[value])` whose map lookup is unguarded (a lookup that can be undefined)
 *   J3  CONTROL: the unguarded form (what shipped before) DOES throw in the stand-in, so J1 can fail
 * WHAT THIS CANNOT PROVE: the crash on the live page (the browser probe on the PR's head does that), or a null `trade.result` (the card still calls `.toLowerCase()` on it: see the note in the PR). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { plainText } from '../lib/plainText.ts';

const src = readFileSync(new URL('../components/TradeJournal.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const words = /const RESULT_WORD = (\{[^}]*\}) as const/.exec(src)?.[1];
const line = src.split('\n').find((l) => l.includes('tjx-status')) ?? '';
const expr = /\{(\(RESULT_WORD as Record<string, LabelKey \| undefined>\)\[trade\.result\][^}]*)\}<\/span>/.exec(line)?.[1];

const t = (k: string | undefined) => plainText(`<${k as string}>` && (k as string)); /* the real provider runs plainText(text) on the label it found: text is undefined for an unknown key */
function render(result: string, guarded: string): string { return new Function('RESULT_WORD', 't', 'trade', `return ${guarded.replace(/ as Record<string, LabelKey \| undefined>/g, '').replace(/ as Record<string, LabelKey>/g, '')};`)(JSON.parse((words as string).replace(/'/g, '"').replace(/(\w+):/g, '"$1":')), (k: string) => plainText(k), { result }) as string; }

test('J1. the result-word expression: known results get their label, odd ones are shown as written, nothing throws', () => {
  assert.ok(words && expr, `CONTROL: the result-word line was not found (${!!words}, ${!!expr})`);
  for (const [r, want] of [['OPEN', 'TRADE_JOURNAL_HISTORY_RESULT_OPEN'], ['WIN', 'TRADE_JOURNAL_HISTORY_RESULT_WIN'], ['LOSS', 'TRADE_JOURNAL_HISTORY_RESULT_LOSS'], ['BE', 'TRADE_JOURNAL_HISTORY_RESULT_BE']] as const) assert.equal(render(r, expr!), want, r);
  for (const odd of ['win', '', 'PARTIAL', 'CLOSED', 'Win']) assert.doesNotThrow(() => render(odd, expr!), `${JSON.stringify(odd)} throws`);
  assert.equal(render('PARTIAL', expr!), 'PARTIAL'); assert.equal(render('', expr!), '');
});

test('J2. every t(MAP[trade.<field>]) in the Journal page is guarded in the same expression (a stored value with no word must not reach t())', () => {
  const loose: string[] = [];
  for (const m of src.matchAll(/t\(([A-Z_]+)\[(trade\.[a-z_]+)\]\)/g)) { const before = src.slice(Math.max(0, (m.index ?? 0) - 90), m.index ?? 0); if (!before.includes(`${m[1]}[${m[2]}] ?`) && !/as Record<string, LabelKey>\)\[trade\.result\] \?\s*$/.test(before)) loose.push(m[0]); }
  assert.deepEqual(loose, [], `a stored trade field goes straight into t() with no guard: ${loose.join(' ; ')}`);
  assert.ok([...src.matchAll(/t\(([A-Z_]+)\[(trade\.[a-z_]+)\]\)/g)].length >= 1, 'CONTROL: the check found no guarded lookup to judge');
});

test('J3. CONTROL: the old unguarded form throws on an unknown result', () => {
  assert.throws(() => render('PARTIAL', 't(RESULT_WORD[trade.result])'), /replace|undefined|Cannot/i, 'the stand-in does not reproduce the crash, so J1 could not fail');
});
