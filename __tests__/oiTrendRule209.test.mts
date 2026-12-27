/* QA: ROW 209 (PM 2026-12-26): "the 60-minute open interest trend is measured in dollars instead of contracts, so a price move alone produces New buyers opening" (Markets, Dashboard list, Briefing, AI read, Distribution alert).
 * WRITTEN FROM THE RULE, NOT FROM THE CODE. THE RULE: over the last hour (13 five-minute points) take the change of open interest IN CONTRACTS and the change of price, both between the SAME two moments (the open of the 5-minute candle
 * that starts at each point). A move counts only if open interest changed by at least 0.3 % AND price by at least 0.2 %. Then: contracts up and price up = new buyers; contracts up and price down = new sellers;
 * contracts down and price up = short covering; contracts down and price down = longs exiting; any move too small, or an end that is missing = NO answer (no signal); a reading older than its hour does not count.
 * The expectation function below is the rule alone (it never calls the app's classifier); the app is asked through its public entry points with Bybit-shaped data (open interest in CONTRACTS, 5-minute klines).
 *   Z1 price +1.2 %, contracts unchanged = no signal (the dollar value would say +1.2 % = new buyers: the fault)     Z2 price up, contracts down = short covering (the dollar value can hide it)
 *   Z3 price down, contracts up = new sellers     Z4 price up, contracts up = new buyers     Z5 price down, contracts down = longs exiting
 *   Z6 below the thresholds (contracts 0.29 %, price 0.19 %) = no signal; exactly at them = a signal     Z7 one end without contracts (or without a candle) = no answer
 *   Z8 the live poll: a reading is in contracts end to end: the same two cases through liveOiTrend, and a baseline older than its hour is not used (the answer is "not yet", the store keeps what it had)
 *   Z9 a grid: 200 seeded (contracts %, price %) pairs: the app's label equals the rule's, every one */
import test from 'node:test';
import assert from 'node:assert/strict';
import { bootstrapReadings, trendBetween, liveOiTrend, pushReading, OI_TREND_WINDOW_MS } from '../lib/oiTrendWindow.ts';

type Label = 'strong_up' | 'strong_down' | 'weak_up' | 'weak_down' | null;
/** the rule alone */
const rule = (oiPct: number, pricePct: number): Label => {
  if (!Number.isFinite(oiPct) || !Number.isFinite(pricePct)) return null;
  if (Math.abs(oiPct) < 0.3 || Math.abs(pricePct) < 0.2) return null;
  return oiPct > 0 ? (pricePct > 0 ? 'strong_up' : 'strong_down') : (pricePct > 0 ? 'weak_up' : 'weak_down');
};
const T1 = 1_798_270_800_000, T0 = T1 - OI_TREND_WINDOW_MS;
const WORDS: Record<string, string> = { strong_up: 'new buyers', strong_down: 'new sellers', weak_up: 'short covering', weak_down: 'longs exiting' };
/** Bybit-shaped data for a chosen change: 13 five-minute points newest first (contracts), and 5-minute klines (open at each start) */
function bybit(oiPct: number, pricePct: number, o: { contracts?: number; p0?: number; dropOldest?: boolean; zeroNewest?: boolean; dropCandle?: boolean } = {}) {
  const c0 = o.contracts ?? 1_000_000, p0 = o.p0 ?? 50_000;
  const c1 = c0 * (1 + oiPct / 100), p1 = p0 * (1 + pricePct / 100);
  const points = Array.from({ length: 13 }, (_, i) => { const t = T1 - i * 300_000; const f = i === 12 ? 0 : 1 - i / 12 * 0; return { openInterest: String(i === 0 ? (o.zeroNewest ? 0 : c1) : i === 12 ? c0 : c0 + (c1 - c0) * (1 - i / 12)), timestamp: String(t), f }; }).map(({ f: _f, ...p }) => p);
  const klines = Array.from({ length: 14 }, (_, i) => { const t = T0 + i * 300_000; return [t, String(t === T0 ? p0 : t === T1 ? p1 : p0 + (p1 - p0) * (i / 12)), '0', '0', '0', '0']; }).filter((k) => !(o.dropCandle && Number(k[0]) === T0));
  return { oi: o.dropOldest ? points.slice(0, 12) : points, klines };
}
const appLabel = (oiPct: number, pricePct: number, o?: Parameters<typeof bybit>[2]): Label | 'NO_READING' => {
  const d = bybit(oiPct, pricePct, o); const r = bootstrapReadings(d.oi, d.klines); if (!r) return 'NO_READING'; return trendBetween(r[0], r[1]);
};

test('Z1. price +1.2 %, contracts unchanged = no signal (in dollars it would read +1.2 % = new buyers)', () => {
  assert.equal(appLabel(0, 1.2), null, 'a price move alone produced a label: the open interest is measured in dollars'); assert.equal(appLabel(0, -1.2), null, 'a price fall alone produced a label');
  assert.equal(appLabel(0.1, 1.2), null, 'contracts +0.1 % with a price move produced a label');
});
test('Z2. price up, contracts down = short covering', () => { assert.equal(appLabel(-1, 1.2), 'weak_up', 'contracts -1 %, price +1.2 % is not read as short covering'); assert.equal(appLabel(-0.5, 0.25), 'weak_up'); });
test('Z3. price down, contracts up = new sellers', () => { assert.equal(appLabel(1, -1.2), 'strong_down', 'contracts +1 %, price -1.2 % is not read as new sellers'); assert.equal(appLabel(0.5, -0.25), 'strong_down'); });
test('Z4. price up, contracts up = new buyers', () => { assert.equal(appLabel(1, 1.2), 'strong_up'); assert.equal(appLabel(0.4, 0.3), 'strong_up'); });
test('Z5. price down, contracts down = longs exiting', () => { assert.equal(appLabel(-1, -1.2), 'weak_down'); assert.equal(appLabel(-0.4, -0.3), 'weak_down'); });
test('Z6. below the thresholds no signal, at them a signal', () => {
  assert.equal(appLabel(0.29, 5), null, 'contracts 0.29 % is a signal'); assert.equal(appLabel(5, 0.19), null, 'price 0.19 % is a signal');
  assert.equal(appLabel(-0.29, -5), null); assert.equal(appLabel(-5, -0.19), null);
  assert.equal(appLabel(0.31, 0.21), 'strong_up', 'just over both thresholds is not a signal');
});
test('Z7. one end without contracts, or without its candle, or no point an hour back = no answer', () => {
  assert.equal(appLabel(1, 1.2, { zeroNewest: true }), 'NO_READING', 'a missing newest reading gives an answer');
  assert.equal(appLabel(1, 1.2, { dropOldest: true }), 'NO_READING', 'no point an hour back gives an answer');
  assert.equal(appLabel(1, 1.2, { dropCandle: true }), 'NO_READING', 'a missing candle gives an answer');
});
test('Z8. the live poll reads contracts end to end, and a baseline older than its hour is not used', () => {
  const now = T1 + 300_000;
  const hist = [{ t: now - OI_TREND_WINDOW_MS, oi: 1_000_000, price: 50_000 }];   // oi in CONTRACTS, price in quote
  const up = liveOiTrend(hist, { t: now, oi: 1_000_000, price: 50_600 }, now);   // price +1.2 %, contracts unchanged
  assert.equal(up.answered, true, 'CONTROL: a baseline an hour old answers'); assert.equal(up.trend, null, 'a price move alone produced a label in the live poll');
  assert.equal(liveOiTrend(hist, { t: now, oi: 990_000, price: 50_600 }, now).trend, 'weak_up', 'live: contracts -1 %, price +1.2 % is not short covering');
  assert.equal(liveOiTrend(hist, { t: now, oi: 1_010_000, price: 49_400 }, now).trend, 'strong_down', 'live: contracts +1 %, price -1.2 % is not new sellers');
  const stale = [{ t: now - OI_TREND_WINDOW_MS - 11 * 60_000, oi: 1_000_000, price: 50_000 }];
  assert.equal(liveOiTrend(stale, { t: now, oi: 1_010_000, price: 50_600 }, now).answered, false, 'a baseline older than its hour (plus tolerance) answers');
  const kept = pushReading([{ t: now - 2 * 3600_000, oi: 1, price: 1 }, { t: now - 3600_000, oi: 1, price: 1 }], { t: now, oi: 1, price: 1 }, now);
  assert.deepEqual(kept.map((r) => now - r.t), [3600_000, 0], 'a reading older than its hour and tolerance is kept');
});
test('Z9. a grid of 200 seeded (contracts %, price %) pairs: the app\'s label equals the rule\'s, every one', () => {
  let s = 20261226; const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const bad: string[] = []; const seen = new Set<string>();
  for (let i = 0; i < 200; i++) { const oi = (rnd() - 0.5) * 6, pr = (rnd() - 0.5) * 3; const got = appLabel(oi, pr), want = rule(oi, pr); seen.add(String(want)); if (got !== want) bad.push(`contracts ${oi.toFixed(2)} % price ${pr.toFixed(2)} %: app ${got === 'NO_READING' ? 'no reading' : got ? WORDS[got] : 'no signal'}, rule ${want ? WORDS[want] : 'no signal'}`); }
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} of 200 differ`); assert.ok(seen.size >= 5, `CONTROL: the grid reached only ${seen.size} of the 5 outcomes`);
});

test('Z10. the live poll hands liveOiTrend open interest in CONTRACTS: the quantity is not built from the dollar value or multiplied by the price', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../components/MarketProvider.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const call = /liveOiTrend\([^)]*?\{ t: nowT, oi: ([A-Za-z_][A-Za-z0-9_.]*|[^,]+), price:/.exec(src); assert.ok(call, 'CONTROL: the liveOiTrend call is found');
  const expr = call![1].trim(); const def = /^[A-Za-z_][A-Za-z0-9_]*$/.test(expr) ? (new RegExp(`const ${expr}\\s*=[\\s\\S]*?;\\n`).exec(src)?.[0] ?? '') : expr;
  assert.ok(def.length > 0, `CONTROL: the definition of ${expr} is found`);
  assert.doesNotMatch(def, /openInterestValue|rawOIValue|OIValue/, `the live reading is the dollar value: ${def.slice(0, 120)}`);
  assert.match(def, /openInterest\b/, 'the live reading does not come from the contracts field (openInterest)');
});
