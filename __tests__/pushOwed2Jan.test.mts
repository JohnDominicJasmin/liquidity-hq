/* fix/push-alerts-owed-past-the-deadline (Dev 712716609, PM 2 Jan 2027): a pass that reaches its deadline before push starts no longer loses those alerts. The entries are kept as OWED (app_config key 'push_owed'), the next pass pushes them first, each person's own push mark still stops a second send, an entry older than PUSH_OWED_MS (10 minutes) is dropped, and one entry is kept per push mark and coin.
 * THE REAL LINES RUN: the block from "Push owed past the deadline" to the end of persistPushOwed is cut out of app/api/telegram/alert/route.ts, its types stripped, and run against a fake app_config table and a fake clock (Date is mocked; the times below are explicit).
 *   P1  a pass past its deadline owes its entries; the next pass takes them FIRST and the list is empty after; the entries keep the mark they are judged by (cooldown or pushKey), so each person is pushed at most once
 *   P2  the owed copy and the same alert queued again by the next pass (same mark, same coin) are ONE entry, the newer; a different coin or a different mark is not merged
 *   P3  three late passes 6 minutes apart: the first entry keeps its first deadline (10 minutes) through the passes and is NOT pushed by the third; the second entry (owed 6 minutes later) still is
 *   P4  after a restart an EMPTIED list is written: the stored list held only an expired entry, so the hydrated list is empty and the store is written as [] (a lost write would offer the expired entry again to every later restart); with an empty store nothing is written (CONTROL: the write happens only when the list changed)
 *   P5  the route wires it: hydrate before the queue is built, the owed entries go first into oncePerMark, the push starts only when the deadline is not reached, otherwise the queue is owed, and the list is persisted after
 * What it cannot prove: the push itself (dispatchPush, the person's mark check) and the table against a real database. */
import test, { mock } from 'node:test';
import nodeModule from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const route = readFileSync(new URL('../app/api/telegram/alert/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const from = route.indexOf('/* ── Push owed past the deadline'); const fnAt = route.indexOf('async function persistPushOwed(): Promise<void> {'); const to = route.indexOf('\n}\n', fnAt) + 3;
assert.ok(from > 0 && fnAt > from && to > fnAt, 'CONTROL: the push-owed block was not found in the route');
const CODE = route.slice(from, to);
type Entry = { ruleKey: string; title: string; body: string; coin: string; cooldown?: { key: string; ms: number }; pushKey?: { key: string; ms: number }; onSent?: () => void; owed?: boolean };
type Mod = { hydratePushOwed(): Promise<void>; takePushOwed(now: number): Entry[]; oncePerMark(list: readonly Entry[]): Entry[]; owePush(entries: readonly Entry[], now: number): void; persistPushOwed(): Promise<void>; state(): { pushOwed: Array<Entry & { until: number }>; pushOwedSaved: string } };
/* the cut-out lines become a module (a data: URL, no eval) that takes its two outside names as arguments */
const FACTORY = await import('data:text/javascript,' + encodeURIComponent(`export function make(getSupabaseAdmin, T) {\n${strip(CODE)}\nreturn { hydratePushOwed, takePushOwed, oncePerMark, owePush, persistPushOwed, state: () => ({ pushOwed, pushOwedSaved }) };\n}`)) as { make: (g: () => unknown, t: { app_config: string }) => Mod };
const load = (stored: unknown, upserts: Array<Record<string, unknown>>): Mod => {
  const admin = { from: (_t: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: stored === undefined ? null : { value: stored } }) }) }), upsert: async (row: Record<string, unknown>) => { upserts.push(row); return {}; } }) };
  return FACTORY.make(() => admin, { app_config: 'lhq_app_config' });
};
const T0 = Date.UTC(2027, 0, 2, 12, 0, 0); const MIN = 60_000;
const e = (coin: string, key: string, title = 't'): Entry => ({ ruleKey: 'whale', title, body: 'b', coin, pushKey: { key, ms: 1_000_000 }, onSent: () => undefined });

test('P1. a late pass owes its entries; the next pass takes them first and the list is empty after; the mark is kept', () => {
  const m = load(undefined, []); const a = e('btc', 'whale_btc'), b = e('eth', 'whale_eth');
  m.owePush([a, b], T0); const owedNow = m.state().pushOwed; assert.equal(owedNow.length, 2, 'both entries are owed'); assert.ok(owedNow.every((x) => !('onSent' in x) && !('owed' in x)), 'the Telegram-only parts are not kept');
  const taken = m.takePushOwed(T0 + 1 * MIN); assert.deepEqual(taken.map((x) => x.coin), ['btc', 'eth'], 'the next pass takes them, in order'); assert.ok(taken.every((x) => x.pushKey && x.pushKey.key.startsWith('whale_')), 'each keeps the mark its person is judged by'); assert.ok(taken.every((x) => !('until' in x)), 'the deadline is not part of the entry');
  assert.equal(m.state().pushOwed.length, 0, 'the list is empty once taken'); assert.deepEqual(m.takePushOwed(T0 + 2 * MIN), [], 'nothing is pushed twice from the list');
});
test('P2. the owed copy and the same alert queued again are ONE entry (the newer); other coins and marks stay', () => {
  const m = load(undefined, []); const owed = e('btc', 'whale_btc', 'old copy'); m.owePush([owed], T0); const taken = m.takePushOwed(T0 + 6 * MIN);
  const again = e('btc', 'whale_btc', 'queued again'), other = e('eth', 'whale_eth'), otherMark = e('btc', 'oi_btc');
  const once = m.oncePerMark([...taken, again, other, otherMark]); assert.equal(once.length, 3, `one entry per mark and coin (got ${once.length})`); assert.equal(once.filter((x) => x.coin === 'btc' && x.pushKey!.key === 'whale_btc').length, 1); assert.equal(once.find((x) => x.coin === 'btc' && x.pushKey!.key === 'whale_btc')!.title, 'queued again', 'the newer copy is the one kept');
  assert.equal(m.oncePerMark([owed, owed]).length, 1, 'CONTROL: the same entry twice is one');
});
test('P3. three late passes 6 minutes apart: the first entry is not pushed by the third, the second still is', () => {
  const m = load(undefined, []); const first = e('btc', 'whale_btc'), second = e('eth', 'whale_eth');
  m.owePush([first], T0);                                                                   // pass 1, late: owes `first` until T0 + 10 min
  let q = m.oncePerMark([...m.takePushOwed(T0 + 6 * MIN), second]); assert.deepEqual(q.map((x) => x.coin), ['btc', 'eth'], 'pass 2 takes the owed first entry and has its own'); m.owePush(q, T0 + 6 * MIN);   // pass 2, late again
  const kept = m.state().pushOwed; assert.equal(kept.find((x) => x.coin === 'btc')!.until, T0 + 10 * MIN, 'the first entry keeps its FIRST deadline, it does not stay news for ever across slow passes'); assert.equal(kept.find((x) => x.coin === 'eth')!.until, T0 + 16 * MIN, 'the second is owed from its own pass');
  q = m.takePushOwed(T0 + 12 * MIN); assert.deepEqual(q.map((x) => x.coin), ['eth'], 'pass 3 at 12 minutes: the first entry (older than 10) is not pushed any more, the second is');
});
test('P4. after a restart an emptied list is written; an empty store writes nothing', async () => {
  mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: T0 });
  try {
    const up: Array<Record<string, unknown>> = []; const expired = { ruleKey: 'whale', title: 't', body: 'b', coin: 'btc', pushKey: { key: 'k', ms: 1 }, until: T0 - 1 * MIN };
    const m = load([expired], up); await m.hydratePushOwed(); assert.equal(m.state().pushOwed.length, 0, 'the expired entry is not loaded'); assert.equal(m.state().pushOwedSaved, JSON.stringify([expired]), 'what is stored is remembered'); await m.persistPushOwed();
    assert.equal(up.length, 1, 'the emptied list is written'); assert.deepEqual(up[0], { key: 'push_owed', value: [] }, 'as []');
    const up2: Array<Record<string, unknown>> = []; const m2 = load([], up2); await m2.hydratePushOwed(); await m2.persistPushOwed(); assert.equal(up2.length, 0, 'CONTROL: an empty store and an empty list write nothing');
    const up3: Array<Record<string, unknown>> = []; const m3 = load(undefined, up3); await m3.hydratePushOwed(); m3.owePush([e('btc', 'whale_btc')], Date.now()); await m3.persistPushOwed(); assert.equal(up3.length, 1, 'CONTROL: a list that changed is written'); assert.equal((up3[0].value as unknown[]).length, 1);
  } finally { mock.timers.reset(); }
});
test('P5. the route wires it: hydrate, owed first into oncePerMark, push only before the deadline, otherwise owe, then persist', () => {
  const a = route.indexOf('await hydratePushOwed();'); const b = route.indexOf('const pushQueue = oncePerMark([...takePushOwed(Date.now()), ...queue]);'); assert.ok(a > 0 && b > a, 'hydrate comes before the queue of owed entries is taken');
  assert.match(route, /if \(!deadlineReached\) void dispatchPush\(pushQueue, mutedByUser, thresholdsByUser, proUserIds\)\.then\(\(\) => persistAlertCooldown\(\)\)\.catch\(\(\) => \{\}\);\n\s*else owePush\(pushQueue, Date\.now\(\)\);/, 'push starts with the merged queue only before the deadline; after it the queue is owed');
  assert.ok(route.indexOf('await persistPushOwed();') > route.indexOf('else owePush(pushQueue, Date.now());'), 'the list is persisted after');
});
