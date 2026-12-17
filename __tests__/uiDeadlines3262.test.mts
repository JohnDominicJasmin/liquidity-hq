/* QA: PR #3262 (a hung request ends in the error line instead of a spinner). D1 the REAL deadlineSignal aborts after its time on the native path and on the fallback (no AbortSignal.timeout); D2 the six Alerts handlers and the two Dashboard widget reads carry a 15 s deadline,
 * every one of them sits inside a try with a catch of its own, and nothing else on the Alerts page is left without a deadline except the three first-visit default-seeding calls (the known gap, listed below); D3 the deadline is the shared helper (never AbortSignal.timeout directly: it throws on older Safari).
 * (The three first-visit seeding calls used to have no deadline and were awaited in the page's load path; since #3262's second commit they carry one and every Alerts fetch is covered.)
 * WHAT THIS CANNOT PROVE: the screen after 15 s (a browser cell with the request blocked, as the PR's how-to-test says). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deadlineSignal } from '../lib/deadlineSignal.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
function fetchCalls(s: string): Array<{ at: number; call: string }> {
  const out: Array<{ at: number; call: string }> = []; let i = 0;
  while ((i = s.indexOf('fetch(', i)) >= 0) { let d = 0, j = i + 5; for (; j < s.length; j++) { const c = s[j]; if (c === '(') d++; else if (c === ')') { d--; if (d === 0) break; } } out.push({ at: i, call: s.slice(i, j + 1) }); i = j; }
  return out;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('D1. deadlineSignal aborts after its time with a TimeoutError, on the native path and on the fallback used where AbortSignal.timeout does not exist', async () => {
  const native = deadlineSignal(25); assert.equal(native.aborted, false); await sleep(120); assert.equal(native.aborted, true); assert.equal((native.reason as { name?: string }).name, 'TimeoutError');
  const orig = AbortSignal.timeout;
  try {
    (AbortSignal as unknown as { timeout?: unknown }).timeout = undefined;
    const fb = deadlineSignal(25); assert.equal(fb.aborted, false, 'the fallback aborted at once'); await sleep(120); assert.equal(fb.aborted, true, 'the fallback never aborted'); assert.equal((fb.reason as { name?: string }).name, 'TimeoutError');
  } finally { (AbortSignal as unknown as { timeout: unknown }).timeout = orig; }
});

test('D2. the five Alerts handlers carry a 15 s deadline and each sits in a try with a catch; every other Alerts fetch has one too, but the three seeding calls', () => {
  const src = read('app/(main)/alerts/page.tsx'); const calls = fetchCalls(src);
  const url = (c: string) => /fetch\((['`][^'`]*['`])/.exec(c)?.[1] ?? '?';
  const six: Array<[string, RegExp]> = [['mute toggle', /key, muted: willMute/], ['add price alert', /target_price: parseFloat\(paPrice\)/], ['delete price alert', /method: 'DELETE',[\s\S]*price-alerts|price-alerts\?id=/], ['get link code', /link-code['`], \{\s*method: 'POST'/], ['disconnect', /link-code['`], \{\s*method: 'DELETE'/]];
  for (const [name, re] of six) {
    const c = calls.find((x) => re.test(x.call)); assert.ok(c, `CONTROL: the ${name} request was not found`);
    assert.ok(c!.call.includes('signal: deadlineSignal(15_000)'), `${name}: no 15 s deadline`);
    const after = src.slice(c!.at, c!.at + 1500); assert.ok(/\} catch/.test(after), `${name}: no catch of its own after the request`); assert.ok(src.lastIndexOf('try {', c!.at) > src.lastIndexOf('\n  const ', c!.at) - 400 || src.lastIndexOf('try {', c!.at) > c!.at - 600, `${name}: the request is not inside a try`);
  }
  /* RE-ANCHORED for #3007 (owner mockup): the page no longer has its own 'Check connection' request (/api/telegram/test); the connected card's 'Send a test alert' lives in TelegramTestAlertButton. */
  assert.equal(calls.some((c) => /['`]\/api\/telegram\/test['`]/.test(c.call)), false, 'the removed Check connection request is back on the Alerts page');
  const without = calls.filter((c) => !/deadlineSignal\(/.test(c.call));
  /* RE-ANCHORED (Dev, ff825c539): the three first-visit seeding calls carry the deadline too, so EVERY fetch on the Alerts page now has one. */
  assert.deepEqual(without.map((c) => url(c.call)), [], 'an Alerts request has no deadline');
  assert.equal(calls.filter((c) => /deadlineSignal\(15_000\)/.test(c.call)).length >= 11, true, 'fewer than eleven 15 s deadlines on the Alerts page (the six handlers, the three seeding calls and the loads)');
  for (const c of calls.filter((x) => /muted: true/.test(x.call) && /seeded|coin:|ema_signal_|marker/.test(x.call))) assert.ok(c.call.includes('deadlineSignal(15_000)') && /[.]catch/.test(src.slice(c.at, c.at + c.call.length + 20)), 'a seeding call lost its deadline or its catch: ' + c.call.slice(0, 60));
  assert.ok(src.includes("import { deadlineSignal } from '@/lib/deadlineSignal';"));
});

test('D3. the Dashboard widget\'s Fear & Greed history and BTC long/short reads carry the same deadline; the deadline is always the shared helper', () => {
  const w = read('components/MarketConditionsWidget.tsx'); const calls = fetchCalls(w);
  assert.equal(calls.length, 2, 'the widget now makes a different number of reads');
  for (const c of calls) assert.ok(c.call.includes('signal: deadlineSignal(15_000)'), 'a widget read has no 15 s deadline: ' + c.call.slice(0, 70));
  assert.ok(w.includes("import { deadlineSignal } from '@/lib/deadlineSignal';"));
  for (const f of ['app/(main)/alerts/page.tsx', 'components/MarketConditionsWidget.tsx']) assert.ok(!/AbortSignal\.timeout\(/.test(read(f)), `${f} calls AbortSignal.timeout directly (it throws on older Safari)`);
});
