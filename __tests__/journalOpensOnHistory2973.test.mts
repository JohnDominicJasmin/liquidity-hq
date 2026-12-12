/* QA: PR #2973 (Journal redesign, owner picture): the Journal opens on History, Log Trade is a button, and an arrival from the position sizer (?entry=) still opens the form.
 * Source pins: the component has no DOM harness here; the rendered first view is in the runner pictures on the PR. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SRC = readFileSync(new URL('../components/TradeJournal.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('H1. the first tab is History, never the log form', () => {
  assert.match(SRC, /const \[tab,\s+setTab\]\s+=\s+useState<'log' \| 'history' \| 'stats' \| 'rules' \| 'shadow' \| 'bias' \| 'thesis'>\('history'\);/);
});

test('H2. an arrival with ?entry= (from the position sizer) still opens the log form', () => {
  assert.match(SRC, /useEffect\(\(\) => \{ if \(sp\.get\('entry'\)\) setTab\('log'\); \}, \[\]\);/);
});

test('H3. Log Trade is a button beside the title that opens the form; the tab row has no Log tab', () => {
  assert.match(SRC, /data-testid="journal-log-trade" onClick=\{\(\) => setTab\('log'\)\}>\{t\('TRADE_JOURNAL_TAB_LOG'\)\}/);
  const tabs = [...SRC.matchAll(/role="tab" aria-selected=\{tab === '(\w+)'\}/g)].map((m) => m[1]);
  assert.deepEqual(tabs, ['history', 'stats', 'rules', 'shadow', 'bias', 'thesis'], 'the tab row changed');
});

test('H4. the empty History offers the way to log the first trade', () => {
  assert.match(SRC, /<button type="button" className="tjx-primary" onClick=\{\(\) => setTab\('log'\)\}>\{t\('TRADE_JOURNAL_HISTORY_EMPTY_CTA'\)\}<\/button>/);
});

test('H5. ?tab=<name> opens that tab for exactly the six names; History (the default) is not one of them, and an unknown name sets nothing', () => {
  const at = SRC.indexOf("const asked = sp.get('tab');");
  assert.ok(at > 0, 'the ?tab effect is gone');
  const body = SRC.slice(at, SRC.indexOf('}, []);', at));
  const names = [...body.matchAll(/asked === '(\w+)'/g)].map((m) => m[1]);
  assert.deepEqual(names, ['log', 'stats', 'rules', 'shadow', 'bias', 'thesis']);
  assert.match(body, /\) setTab\(asked\);/);
  assert.ok(!/else/.test(body), 'an unknown name now does something');
});
