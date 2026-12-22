/* #3391 (142h): the Undo toast and the phone Undo row must be mounted where emptying the list cannot remove them.
 * Clearing Arena history, or deleting the LAST journal rule, empties a list whose JSX is gated on "has rows". A toast host inside that gate left with the list,
 * so nothing offered Undo (found on the local-DB run 50222455367: Arena Clear showed no toast at 1280 or 390).
 *   A1  Arena: `undo.node` is mounted outside the `history.length > 0 && (` block (and only once)
 *   A2  Arena: the phone row `undo.inlineFor('history')` is also mounted while the history is EMPTY (`history.length === 0 && ...`)
 *   A3  Journal: `undo.node` is outside the rules and thesis gates
 *   A4  Journal: the phone row `undo.inlineFor('rule')` is also mounted while the rules are EMPTY
 *   A5  the checker itself: each planted defect (host moved back inside the gate, empty-state host removed) makes it fail
 * WHAT IT CANNOT PROVE: that the toast is on screen. That is the browser run on the local database (qa/e2e/zz-142h-flows.spec.ts, same branch family). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string): string => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/** [start, end) of the parenthesised JSX after `needle` (the needle ends with the opening paren). Parentheses inside string literals and JSX comments are balanced in this repo. */
function gate(src: string, needle: string, from = 0): [number, number] {
  const at = src.indexOf(needle, from);
  assert.ok(at >= 0, `gate not found: ${needle}`);
  let depth = 0;
  for (let i = at + needle.length - 1; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')') { depth--; if (depth === 0) return [at, i + 1]; }
  }
  throw new Error(`gate never closes: ${needle}`);
}
const all = (src: string, needle: string): number[] => { const out: number[] = []; for (let i = src.indexOf(needle); i >= 0; i = src.indexOf(needle, i + 1)) out.push(i); return out; };
const inside = (pos: number, [a, b]: [number, number]) => pos >= a && pos < b;

export function arenaProblems(src: string): string[] {
  const out: string[] = [];
  const start = src.indexOf('{/* ── SESSION HISTORY ── */}');
  if (start < 0) return ['SESSION HISTORY marker missing'];
  const g = gate(src, '{history.length > 0 && (', start);
  const nodes = all(src, '{undo.node}').filter((p) => p > start - 2000);
  if (nodes.length !== 1) out.push(`want exactly one {undo.node} in the Arena page, found ${nodes.length}`);
  for (const p of nodes) if (inside(p, g)) out.push('Arena {undo.node} is inside the history gate');
  const empty = src.indexOf('history.length === 0 &&', start);
  if (empty < 0 || empty > g[0] || !src.slice(empty, g[0]).includes("undo.inlineFor('history')")) out.push("Arena has no phone row for an EMPTY history (history.length === 0 && undo.inlineFor('history'))");
  return out;
}

export function journalProblems(src: string): string[] {
  const out: string[] = [];
  const rules = gate(src, '{rules.length > 0 && (');
  const nodes = all(src, '{undo.node}');
  if (nodes.length !== 1) out.push(`want exactly one {undo.node} in the journal, found ${nodes.length}`);
  for (const p of nodes) if (inside(p, rules)) out.push('journal {undo.node} is inside the rules gate');
  const empty = src.indexOf("rules.length === 0 && undo.inlineFor('rule')");
  if (empty < 0 || empty > rules[0]) out.push("journal has no phone row for an EMPTY rules list (rules.length === 0 && undo.inlineFor('rule'))");
  if (!inside(src.indexOf("undo.inlineFor('rule')", rules[0]), rules)) out.push("journal lost the phone row inside the rules list");
  return out;
}

const ARENA = read('app/(main)/arena/page.tsx');
const JOURNAL = read('components/TradeJournal.tsx');

test('A1+A2 Arena: toast host and empty-state row sit outside the history gate', () => {
  assert.deepEqual(arenaProblems(ARENA), []);
});

test('A3+A4 Journal: toast host outside the rules gate, empty-state row for the last rule', () => {
  assert.deepEqual(journalProblems(JOURNAL), []);
});

test('A5 the checker fails on each planted defect', () => {
  // Arena: put the host back inside the gate (the original defect)
  const a1 = ARENA.replace('      {undo.node}\n      {history.length === 0', '      {history.length === 0').replace("            >{t('ARENA_SESSION_HISTORY_CLEAR_BUTTON')}</button>\n", "            >{t('ARENA_SESSION_HISTORY_CLEAR_BUTTON')}</button>\n            {undo.node}\n");
  assert.notEqual(a1, ARENA, 'mutation 1 did not change the source');
  assert.ok(arenaProblems(a1).some((m) => /inside the history gate/.test(m)), 'host back inside the gate was not caught');
  // Arena: drop the empty-state phone row
  /* the empty-history host, whatever else its box now holds (the desktop layout adds an empty-state line beside the Undo row, #3496): remove the whole expression */
  const a2 = ARENA.replace(/\{history\.length === 0 && <div style=\{\{ marginTop: 20 \}\}>\{undo\.inlineFor\('history'\)\}[\s\S]*?<\/div>\}/, () => '');
  assert.notEqual(a2, ARENA, 'mutation 2 did not change the source');
  assert.ok(arenaProblems(a2).some((m) => /EMPTY history/.test(m)), 'missing empty-state row was not caught');
  // Journal: drop the empty-state phone row
  const j1 = JOURNAL.replace(/\{rules\.length === 0 && undo\.inlineFor\('rule'\)[^\n]*\n/, '');
  assert.notEqual(j1, JOURNAL, 'mutation 3 did not change the source');
  assert.ok(journalProblems(j1).some((m) => /EMPTY rules/.test(m)), 'missing journal empty-state row was not caught');
  // Journal: host moved into the rules gate
  const j2 = JOURNAL.replace('      {undo.node}\n', '').replace("{undo.inlineFor('rule')}\n              <div", "{undo.inlineFor('rule')}{undo.node}\n              <div");
  assert.notEqual(j2, JOURNAL, 'mutation 4 did not change the source');
  assert.ok(journalProblems(j2).some((m) => /inside the rules gate/.test(m)), 'journal host inside the gate was not caught');
});
