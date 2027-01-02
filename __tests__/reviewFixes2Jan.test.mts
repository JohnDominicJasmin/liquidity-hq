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

/* R1 and R2 RUN THE ROUTE'S OWN LINES (Dev's review of #3816, 2 Jan 2027: a text match breaks on a rename or a line wrap and stays green on a behaviour break with the same words). The block is cut out of app/api/telegram/alert/route.ts by its start and by matching braces, types stripped, and run as a module (a data: URL, no eval) against stand-ins for what it reads. */
import nodeModule from 'node:module';
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
/** from the first `from` text to the brace that closes the first `{` after `openAt` (matching braces; strings and comments in these blocks hold no unbalanced braces except the regex, which has none) */
function block(from: string, openAt: string): string {
  const a = route.indexOf(from); assert.ok(a > 0, `CONTROL: "${from.slice(0, 50)}" was not found in the route`);
  const o = route.indexOf(openAt, a); assert.ok(o > a, `CONTROL: "${openAt.slice(0, 50)}" was not found after it`);
  let i = route.indexOf('{', o + openAt.length - 1), depth = 0; for (; i < route.length; i++) { const ch = route[i]; if (ch === '{') depth++; else if (ch === '}') { depth--; if (depth === 0) break; } }
  return route.slice(a, i + 1);
}
const R1_CODE = block('let recipientsUnreadable: string | null = null;', 'if (recipientsUnreadable) {');
const R1_MOD = await import('data:text/javascript,' + encodeURIComponent(strip(`export async function run(d: any): Promise<any> {
  const { getSupabaseAdmin, selectAllRows, T, PLAN_ROW_COLUMNS, planKindOfRow, proUserIds, trialUserIds, sendPlanLapseNotices, sendPlanBackNotices, token, loadHeldUserIds, CHAT_TZ, CHAT_LANG, tgLocaleOf, discardStagedMarks, reportHealth, NextResponse, sendTally } = d;
  let alertPhase = ''; let HELD_USERS = new Set<string>();
  ${R1_CODE}
  return { continued: true, recipients: recipients.length, alertPhase };
}`))) as { run: (d: unknown) => Promise<{ continued?: boolean; recipients?: number; body?: { skipped?: string; fired?: unknown[] } }> };
type Case = { plansError: boolean; chatsError: boolean };
async function r1(c: Case) {
  const log = { discarded: 0, health: [] as string[], lapse: 0, back: 0, reads: [] as string[] };
  const res = await R1_MOD.run({
    getSupabaseAdmin: () => ({}), T: { user_subscriptions: 'subs', user_settings: 'settings' }, PLAN_ROW_COLUMNS: 'x', planKindOfRow: () => 'pro', proUserIds: new Set<string>(), trialUserIds: new Set<string>(), token: 'tok',
    selectAllRows: async (name: string) => { log.reads.push(name); return name === 'alert:user_subscriptions' ? { data: c.plansError ? null : [{ user_id: 'u1' }], error: c.plansError ? { message: 'down' } : null } : { data: c.chatsError ? null : [{ user_id: 'u1', telegram_chat_id: '123', timezone: null, language: 'en' }], error: c.chatsError ? { message: 'down' } : null }; },
    sendPlanLapseNotices: () => { log.lapse++; }, sendPlanBackNotices: () => { log.back++; }, loadHeldUserIds: async () => new Set<string>(), CHAT_TZ: new Map(), CHAT_LANG: new Map(), tgLocaleOf: (x: unknown) => x,
    discardStagedMarks: () => { log.discarded++; }, reportHealth: (_a: string, _b: string, _ok: boolean, msg: string) => { log.health.push(msg); }, NextResponse: { json: (body: unknown) => ({ body }) }, sendTally: { ok: 0, failed: 0, reasons: new Set<string>() },
  });
  return { res, log };
}
test('R1. plans or chats unreadable: the run ends with skipped recipients_unreadable, nothing is marked, the lapse notices wait; both reads fine: it goes on', async () => {
  const ok = await r1({ plansError: false, chatsError: false }); assert.equal(ok.res.continued, true, 'CONTROL: with both reads fine the run goes on'); assert.equal(ok.res.recipients, 1, 'CONTROL: the connected chat is a recipient'); assert.equal(ok.log.discarded, 0); assert.equal(ok.log.lapse, 1, 'CONTROL: the plan notices run when the plans were read'); assert.equal(ok.log.back, 1);
  const plans = await r1({ plansError: true, chatsError: false }); assert.equal(plans.res.body?.skipped, 'recipients_unreadable', 'an unreadable plan read must end the run'); assert.equal(plans.log.discarded, 1, 'every staged mark is dropped'); assert.equal(plans.log.lapse + plans.log.back, 0, 'the plan-ended and plan-back notices must not run on a failed plans read'); assert.match(plans.log.health.join(' '), /plans/);
  const chats = await r1({ plansError: false, chatsError: true }); assert.equal(chats.res.body?.skipped, 'recipients_unreadable'); assert.equal(chats.log.discarded, 1); assert.match(chats.log.health.join(' '), /chats/); assert.equal(chats.log.lapse, 1, 'the plans were read, so their notices still run');
  const both = await r1({ plansError: true, chatsError: true }); assert.equal(both.res.body?.skipped, 'recipients_unreadable'); assert.match(both.log.health.join(' '), /plans and chats/); assert.deepEqual(both.res.body?.fired, [], 'nothing fired');
});

const R2_CODE = block('let scanned = text;', 'if (/\\bNaN\\b');
const R2_MOD = await import('data:text/javascript,' + encodeURIComponent(strip(`export function guard(text: string, userText: readonly string[] | undefined, ids: string[], sendTally: any, result: any): any {
  ${R2_CODE}
  return null;
}`))) as { guard: (text: string, userText: readonly string[] | undefined, ids: string[], sendTally: { failed: number; reasons: Set<string> }, result: { failed: number }) => { failed: number } | null };
const held = (text: string, userText?: readonly string[]) => { const tally = { failed: 0, reasons: new Set<string>() }; const result = { failed: 0 }; const r = R2_MOD.guard(text, userText, ['c1', 'c2'], tally, result); return { held: r !== null, tally }; };
test('R2. a headline that says Infinity or NaN goes out; NaN in our own line is still held', () => {
  const head = 'Infinity Pool Capital raises a fund; NaN Labs answers'; const body = `🔴 <b>Breaking</b>\n\n<b>${head}</b>\nSource: Wire\nPublished: 14:05\n<i>stamp</i>`;
  assert.equal(held(body).held, true, 'CONTROL: the same body without the exemption is held (the guard is live)'); assert.equal(held(body).tally.failed, 2, 'CONTROL: a held body counts one failure per chat');
  assert.equal(held(body, [head, 'Wire']).held, false, 'a headline with Infinity and NaN is sent when it is given as the publisher\'s words');
  assert.equal(held(body.replace('14:05', 'NaN'), [head, 'Wire']).held, true, 'NaN in OUR line (the time) is still held even with the headline exempt');
  assert.equal(held(`<b>${head}</b>\nMove: Infinity%`, [head]).held, true, 'Infinity in our own number is still held'); assert.equal(held('Note: null', ['null']).held, false, 'the existing exemption for a customer note still works');
  const flat = route.replace(/\s+/g, ''); assert.ok(flat.includes('null,[escapeHtml(String(item.headline)),'), 'the news send passes the headline as the publisher\'s words (the wiring the cut above cannot see)');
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
