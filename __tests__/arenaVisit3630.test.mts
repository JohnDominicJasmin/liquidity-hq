/* QA, #3630 (row 203): opened from the menu, the Arena comes back to the coin and timeframe of this visit. lib/arenaVisit.ts is pure and run as it is; the page's own rules are pinned by their source.
 *   V1 parseArenaVisit: malformed JSON, a missing coin / tf / stamp, a non-string uid: null / null uid; coinLocked is true only for true
 *   V2 arenaVisitChoice: another account or another stamp gives nothing; a locked coin is not brought back (the timeframe is); a coin or timeframe the page no longer offers is dropped; otherwise both come back
 *   V3 arenaDefaultsStamp changes when either default changes
 *   V4 storage blocked (a throwing sessionStorage, or none): read and write throw nothing; a written entry is read back
 *   P1 the page applies the visit only when no link named the coin / timeframe and the visitor did not pick one while the settings loaded
 *   P2 the write waits for the settings and the page's own seeding; and writes the lock the way the PR states: the plan unknown (pending or null) and a coin outside the Free list is locked; Pro and Free-listed coins are not; once the plan arrives the entry is written again
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { ARENA_VISIT_KEY, arenaDefaultsStamp, arenaVisitChoice, parseArenaVisit, readArenaVisit, writeArenaVisit } from '../lib/arenaVisit.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const page = readFileSync(new URL('../app/(main)/arena/page.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const COINS = ['btc', 'eth', 'sol', 'xrp'], TFS = ['15m', '1h', '4h'];
const visit = (over: Record<string, unknown> = {}) => ({ coin: 'eth', tf: '4h', stamp: 'btc|15m', uid: 'u1', coinLocked: false, ...over });

test('V1. parseArenaVisit: junk is no entry; coinLocked is true only for true', () => {
  for (const bad of [null, '', 'not json', '{', '[]', '{"coin":"eth"}', '{"coin":"eth","tf":"4h"}', '{"coin":1,"tf":"4h","stamp":"s"}', '{"tf":"4h","stamp":"s"}', '{"coin":"eth","stamp":"s"}']) assert.equal(parseArenaVisit(bad as never), null, `junk ${String(bad)}`);
  assert.deepEqual(parseArenaVisit(JSON.stringify({ coin: 'eth', tf: '4h', stamp: 's', uid: 'u1', coinLocked: true })), { coin: 'eth', tf: '4h', stamp: 's', uid: 'u1', coinLocked: true });
  assert.equal(parseArenaVisit(JSON.stringify({ coin: 'eth', tf: '4h', stamp: 's', uid: 5 }))!.uid, null, 'a uid that is not a string'); for (const lk of [1, 'true', null, undefined, 0]) assert.equal(parseArenaVisit(JSON.stringify({ coin: 'eth', tf: '4h', stamp: 's', uid: 'u', coinLocked: lk }))!.coinLocked, false, `coinLocked ${String(lk)}`);
});

test('V2. arenaVisitChoice: the right account, the same defaults, offered values only; a locked coin stays out', () => {
  assert.deepEqual(arenaVisitChoice(visit(), 'u1', 'btc|15m', COINS, TFS), { coin: 'eth', tf: '4h' }, 'CONTROL: everything matches');
  assert.deepEqual(arenaVisitChoice(visit(), 'u2', 'btc|15m', COINS, TFS), { coin: null, tf: null }, 'another account'); assert.deepEqual(arenaVisitChoice(visit(), null, 'btc|15m', COINS, TFS), { coin: null, tf: null }, 'signed out against an account entry');
  assert.deepEqual(arenaVisitChoice(visit({ uid: null }), null, 'btc|15m', COINS, TFS), { coin: 'eth', tf: '4h' }, 'a signed-out entry for a signed-out visit');
  assert.deepEqual(arenaVisitChoice(visit(), 'u1', 'sol|1h', COINS, TFS), { coin: null, tf: null }, 'the defaults changed in Settings');
  assert.deepEqual(arenaVisitChoice(visit({ coinLocked: true }), 'u1', 'btc|15m', COINS, TFS), { coin: null, tf: '4h' }, 'a coin locked when picked is not brought back, the timeframe is');
  assert.deepEqual(arenaVisitChoice(visit({ coin: 'doge' }), 'u1', 'btc|15m', COINS, TFS), { coin: null, tf: '4h' }, 'a coin the page does not offer'); assert.deepEqual(arenaVisitChoice(visit({ tf: '3m' }), 'u1', 'btc|15m', COINS, TFS), { coin: 'eth', tf: null }, 'a timeframe it does not offer');
  assert.deepEqual(arenaVisitChoice(null, 'u1', 'btc|15m', COINS, TFS), { coin: null, tf: null }, 'no entry');
});

test('V3. arenaDefaultsStamp changes when either default changes', () => {
  const base = arenaDefaultsStamp('btc', '15m'); assert.notEqual(arenaDefaultsStamp('eth', '15m'), base); assert.notEqual(arenaDefaultsStamp('btc', '1h'), base); assert.equal(arenaDefaultsStamp('btc', '15m'), base, 'the same defaults give the same stamp'); assert.equal(arenaDefaultsStamp(null, undefined), '|', 'no defaults');
  assert.notEqual(arenaDefaultsStamp('b', 'tc|15m'), arenaDefaultsStamp('btc', '15m'), 'the separator keeps two different pairs apart');
});

test('V4. blocked storage: nothing throws; a written entry is read back', () => {
  const g = globalThis as { window?: unknown }; const saved = g.window;
  try {
    delete g.window; assert.equal(readArenaVisit(), null, 'no window'); assert.doesNotThrow(() => writeArenaVisit(visit() as never));
    g.window = { sessionStorage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } } }; assert.equal(readArenaVisit(), null, 'a throwing read'); assert.doesNotThrow(() => writeArenaVisit(visit() as never), 'a throwing write');
    const mem = new Map<string, string>(); g.window = { sessionStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } } };
    writeArenaVisit(visit({ uid: 'u9' }) as never); assert.ok(mem.has(ARENA_VISIT_KEY), 'written under the key'); assert.equal(ARENA_VISIT_KEY, 'lhq-arena-visit'); assert.deepEqual(readArenaVisit(), visit({ uid: 'u9' }), 'read back as written');
  } finally { if (saved === undefined) delete g.window; else g.window = saved; }
});

test('P1. the page applies the visit only when no link named the coin / timeframe and the visitor did not pick one first', () => {
  assert.match(page, /if \(visit\.coin && !hadCoinParamAtMount && !coinTouchedRef\.current\) setSelectedCoin\(visit\.coin as CoinId\);/); assert.match(page, /const wanted = \{ handTf: tfTouchedRef\.current \? readTf : null, linkTf, visitTf: visit\?\.tf \? visit\.tf as ChartTf : null, savedTf: saved \};/, 'the visit timeframe goes to the opening decision (item U), which a link or a hand pick still beats');
  assert.match(page, /arenaVisitChoice\(readArenaVisit\(\), user\?\.id \?\? null, arenaDefaultsStamp\(settings\.default_coin, settings\.default_tf\), UNIVERSE_COINS as string\[\], CHART_TFS\)/, 'the choice is made for this account under the saved defaults, among the coins and timeframes the page offers');
  assert.ok(page.indexOf('const visit = arenaVisitChoice(') > page.indexOf('The timeframe is not set here: the opening decision below sets it once (item U).'), 'the visit replaces the defaults, it does not run before them');
});

test('P2. the write waits for the settings and the seeding, and the lock follows the plan', () => {
  const eff = /useEffect\(\(\) => \{\n\s*if \(settingsLoadStatus !== 'ready' \|\| !arenaInitRef\.current \|\| !tfReady\) return;\n\s*writeArenaVisit\(\{ coin: selectedCoin, tf: readTf, stamp: arenaDefaultsStamp\(settings\.default_coin, settings\.default_tf\), uid: user\?\.id \?\? null, coinLocked: visitCoinLocked \}\);\n\s*\}, \[selectedCoin, readTf, settingsLoadStatus, settings\.default_coin, settings\.default_tf, user\?\.id, visitCoinLocked, tfReady\]\);/;
  assert.match(page, eff, 'the write effect: gated, and run again when the lock changes');
  const expr = /const visitCoinLocked = (coinLocked \|\| \(\(signalPlan === 'pending' \|\| signalPlan === null\) && !\(FREE_SIGNAL_COINS as readonly string\[\]\)\.includes\(selectedCoin\)\));/.exec(page); assert.ok(expr, 'CONTROL: the lock expression');
  const body = strip(`function f(coinLocked: boolean, signalPlan: string | null, selectedCoin: string, FREE_SIGNAL_COINS: readonly string[]) { return ${expr![1]}; }`); const f = new Function(`${body}\nreturn f;`)() as (a: boolean, b: string | null, c: string, d: readonly string[]) => boolean; const FREE = ['btc', 'eth', 'sol'];
  assert.equal(f(false, 'pending', 'xrp', FREE), true, 'plan pending, a coin outside the Free list'); assert.equal(f(false, null, 'xrp', FREE), true, 'a failed plan read (null)'); assert.equal(f(false, 'pro', 'xrp', FREE), false, 'Pro, the same coin'); assert.equal(f(false, 'free', 'btc', FREE), false, 'Free, a Free-list coin');
  assert.equal(f(false, 'pending', 'btc', FREE), false, 'pending, a Free-list coin'); assert.equal(f(true, 'pro', 'xrp', FREE), true, 'a coin the plan locks stays locked'); assert.equal(f(false, 'pending', 'xrp', FREE) && !f(false, 'pro', 'xrp', FREE), true, 'pending then pro on the same coin: the lock goes from true to false, which re-runs the write effect');
});
