/* THE ACCEPTED CODE-REVIEW FIXES OF 2 JAN 2027 (PM): unit cells for Dev's branches fix/alert-run-stops-when-recipients-are-unreadable (9880353fc), fix/news-alert-headline-is-not-held-back (85c787937), fix/push-alerts-keep-their-own-mark (2367c8b0c) and the arena one (c36383132, its pins are in arenaHonestStates D4, chartBatch9GroupT T6x and writeCheckArena310); the price alert edit has its cells in priceAlertEditRearm E4 to E7.
 * The route's own functions are private to app/api/telegram/alert/route.ts, so each rule is held two ways: the TEXT of the route (source pins, exact lines) and, where the rule is a calculation, the calculation run on the REAL module it uses (lib/alertCooldown.ts with a fake clock).
 *   R1  plans or chats unreadable: the run ends with skipped 'recipients_unreadable' BEFORE any check runs, every staged mark is dropped, a health row says why, and the plan-ended / plan-back notices do not run on a failed plans read; both reads fine: the notices run as before
 *   R2  a headline or source that says "Infinity" or "NaN" goes out: the publisher's words are taken out before the broken-number scan; NaN in OUR OWN line is still held (the guard's regex run on the route's text, with the news call's user-text argument)
 *   R3  push keeps its own mark: every queue entry of the eight sites carries pushKey { key, ms: Math.max(wait - 120_000, wait / 2) }; Telegram failing for three runs gives ONE push; the same condition exactly one wait later, with the first push 7 s late, is pushed AGAIN (and is dropped with the old full wait: the control)
 * What these cannot prove: the route run end to end against a database (no single harness can); they are the rules, pinned. */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onCooldown, markSent, _resetAlertCooldownState } from '../lib/alertCooldown.ts';

const route = readFileSync(new URL('../app/api/telegram/alert/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const norm = (t: string) => t.replace(/\s+/g, ' ').trim();

test('R1. plans or chats unreadable: the run ends before any check, nothing is marked, the lapse notices wait', () => {
  assert.match(route, /let recipientsUnreadable: string \| null = null;/, 'the flag exists');
  assert.match(route, /if \(subsErr\) recipientsUnreadable = 'plans';/, 'an error on the plan read sets it'); assert.match(route, /if \(chatsErr\) recipientsUnreadable = recipientsUnreadable \? `\$\{recipientsUnreadable\} and chats` : 'chats';/, 'an error on the chats read sets it');
  assert.match(route, /if \(!subsErr\) \{\s*void sendPlanLapseNotices\(token, data \?\? \[\], now\);[^\n]*\n\s*void sendPlanBackNotices\(token, data \?\? \[\], now\);[^\n]*\n\s*\}/, 'the plan-ended and plan-back notices run only when the plan read worked');
  const at = route.indexOf('if (recipientsUnreadable) {'); assert.ok(at > 0, 'the stop is in the route'); const block = route.slice(at, at + 700);
  assert.ok(block.indexOf('discardStagedMarks();') > 0 && block.indexOf('discardStagedMarks();') < block.indexOf("skipped: 'recipients_unreadable'"), 'every staged mark is dropped before the answer');
  assert.match(block, /reportHealth\('alert:recipients', 'delivery', false,/, 'a health row says why'); assert.match(block, /skipped: 'recipients_unreadable'/);
  for (const first of ['checkRSI(', 'checkSqueezeAlerts(', 'checkPriceAlerts(']) { const i = route.indexOf(first, at); assert.ok(i > at, `CONTROL: ${first} is called after the stop`); }
  assert.ok(route.indexOf('const thresholdAudience') > at, 'the stop comes before the audience and the checks are worked out');
});

/* R2: the guard's regex and the scan, taken from the route (the regex literal is read from the text, so a change in it changes the test) */
const guardSrc = /if \((\/\\bNaN\\b[^\n]*?\/)\.test\(scanned\)\) \{/.exec(route)?.[1];
const guard = guardSrc ? new RegExp(guardSrc.slice(1, guardSrc.lastIndexOf('/')), guardSrc.slice(guardSrc.lastIndexOf('/') + 1)) : null;
const scan = (text: string, userText?: readonly string[]) => { let scanned = text; for (const u of userText ?? []) if (u) scanned = scanned.split(u).join(''); return !!guard && guard.test(scanned); };
test('R2. a headline that says Infinity or NaN goes out; NaN in our own line is still held', () => {
  assert.ok(guard, 'CONTROL: the guard regex was read from the route'); assert.match(route, /let scanned = text;\s*for \(const u of userText \?\? \[\]\) if \(u\) scanned = scanned\.split\(u\)\.join\(''\);/, 'the scan takes the user text out first (the mirror below is this loop)');
  const news = route.indexOf("Source: ${escapeHtml(String(item.source))}"); assert.ok(news > 0, 'CONTROL: the news send is found'); const call = route.slice(route.lastIndexOf('await tg(token, to,', news), news + 900);
  assert.match(call, /`, null, \[escapeHtml\(String\(item\.headline\)\), \.\.\.\(item\.source \? \[escapeHtml\(String\(item\.source\)\)\] : \[\]\)\]\);/, 'the news send passes the headline and the source as the publisher\'s words (fifth argument, after a null keyboard)');
  const head = 'Infinity Pool Capital raises a fund; NaN Labs answers'; const body = `🔴 <b>Breaking</b>\n\n<b>${head}</b>\nSource: Wire\nPublished: 14:05\n<i>stamp</i>`;
  assert.equal(scan(body, [head, 'Wire']), false, 'a headline with Infinity and NaN is sent when it is given as the publisher\'s words'); assert.equal(scan(body), true, 'CONTROL: the same body without the exemption is held (the guard is live)');
  assert.equal(scan(body.replace('14:05', 'NaN'), [head, 'Wire']), true, 'NaN in OUR line (the time) is still held even with the headline exempt');
  assert.equal(scan(`<b>${head}</b>\nMove: Infinity%`, [head]), true, 'Infinity in our own number is still held'); assert.equal(scan('Note: null', ['null']), false, 'the existing exemption for a customer note still works');
});

/* R3: the push mark */
const CD = (name: string) => { const m = new RegExp(`\\n  ${name}:\\s+([0-9_ *]+?)\\s*,`).exec(/const CD: Record<string, number> = \{([\s\S]*?)\n\};/.exec(route)?.[0] ?? ''); return m ? m[1].replace(/_/g, '').split('*').map((x) => Number(x.trim())).reduce((a, b) => a * b, 1) : NaN; };
test('R3. push keeps its own mark for every entry; three failing Telegram runs give one push; exactly one wait later is pushed again', () => {
  const sites = [...route.matchAll(/pushKey: \{ key: ([^,]+), ms: Math\.max\(CD(?:\.(\w+)|\[cd\]) - 120_000, CD(?:\.(\w+)|\[cd\]) \/ 2\) \}/g)]; assert.equal(sites.length, 8, 'the eight sites (rapid move, whale x2, open interest x2, CVD x2, distribution) carry the mark');
  for (const m of sites) assert.ok(m[2] === m[3], `the wait at ${m[1]} is taken from one CD entry on both sides of the Math.max`);
  const W = CD('whale'); assert.ok(W > 120_000 * 2 && Number.isFinite(W), `CONTROL: the whale wait is read from the route (${W})`); const pushMs = Math.max(W - 120_000, W / 2); assert.ok(pushMs < W && pushMs >= W / 2);
  mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 2, 12, 0, 0) }); _resetAlertCooldownState(); const key = 'push:whale_BTC:u1';   // the route marks `push:<key>:<user>`
  const pushedAt: number[] = []; const run = (ms: number) => { if (!onCooldown(key, ms)) { pushedAt.push(Date.now()); markSent(key); return true; } return false; };   // the dispatch: check the person's mark, send, mark
  const T0 = Date.now(); assert.equal(run(pushMs), true, 'run 1: the first push goes'); mock.timers.tick(5 * 60_000); assert.equal(run(pushMs), false, 'run 2, five minutes later, Telegram failing again: no second push'); mock.timers.tick(5 * 60_000); assert.equal(run(pushMs), false, 'run 3: still no'); assert.equal(pushedAt.length, 1, 'three failing runs: ONE push');
  /* the same condition exactly one wait after the CHECK, the first push having been sent 7 s after the check */
  _resetAlertCooldownState(); mock.timers.setTime(T0 + 7_000); markSent(key);   // the first push, 7 s late
  mock.timers.setTime(T0 + W); assert.equal(onCooldown(key, pushMs), false, 'one wait after the check (first push 7 s late) the person is pushed again with the new wait');
  assert.equal(onCooldown(key, W), true, 'CONTROL: with the old full wait the alert would have been dropped for that person (the fault the new wait removes)');
  mock.timers.setTime(T0 + 7_000 + pushMs - 1); assert.equal(onCooldown(key, pushMs), true, 'inside its own wait it is still held'); mock.timers.setTime(T0 + 7_000 + pushMs); assert.equal(onCooldown(key, pushMs), false, 'at the end of its own wait it is free');
});
