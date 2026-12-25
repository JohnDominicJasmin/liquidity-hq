/* INDEPENDENT CHECK OF CVD ABSORPTION (QA, 25 Dec 2026; owner's order: check every strategy and its numbers; PM: cvd_absorption needs no live recording, the taker buy volume is in the public candle data).
 * THE WRITTEN RULE (header of lib/strategies/cvdAbsorption.ts), re-implemented HERE with nothing imported from lib/strategies or lib/strategyCore for the expected answer:
 *   taker delta of a candle = taker buy volume - taker sell volume (sell = volume - buy).
 *   THE WINDOW = the 8 candles immediately BEFORE the trigger candle. Its summed delta is compared with the 100 rolling 8-candle sums that END BEFORE the window: z = (delta - mean) / sd (population sd).
 *   BUY : z <= -1.5, AND price HELD: the window's lowest low is no more than 0.2 ATR below the lowest low of the 20 candles before the window, AND the window's net change (last close - first open) is at least -0.3 ATR; TRIGGER = a candle that closes above the previous candle's high.
 *   SELL: the mirror (z >= +1.5; highest high no more than 0.2 ATR above the prior 20-candle high; net change at most +0.3 ATR; trigger = a close below the previous candle's low).
 *   The trigger is the LAST closed candle. Entry = its close. Stop = the window low (BUY) / high (SELL). Target = the first support / resistance level at least one risk distance away, else none (no R:R). R:R = reward / risk, one decimal.
 *   ATR = the 14-candle average true range (mean of the last 14 true ranges, the first candle's true range being high - low), taken up to the window's last candle.
 *   [the support and resistance LEVELS are the chart's (lib/srLevels.ts computeSRLevels) and are taken as facts: the oracle checks the choice made from them]
 * Run: node --import ./qa/alias-register.mjs qa/oracle/cvdOracle.mts   (reads qa/fixtures/cvd-taker-2026-12-25: REAL Binance futures candles with the taker split, closed only, recorded 25 Dec 2026). Prints per recording and in total: windows, signals in either answer, equal, different, and every difference with the candle time and both numbers. */
import { readFileSync } from 'node:fs';
import { computeSRLevels } from '../../lib/srLevels.ts';
import { CVD_ABSORPTION } from '../../lib/strategies/cvdAbsorption.ts';   // ONLY the thing under test (the app's answer)

type Row = [number, string, string, string, string, string, number, string, number, string, string];
type C = { time: number; open: number; high: number; low: number; close: number; volume: number };
const cands = (rows: Row[]): C[] => rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
const WIN = 8, HIST = 100, Z = 1.5, HOLD = 0.2, NET = 0.3, PRIOR = 20, MIN_CANDLES = 132;

function atr(cs: C[]): number { const tr = cs.map((x, i) => (i === 0 ? x.high - x.low : Math.max(x.high - x.low, Math.abs(x.high - cs[i - 1].close), Math.abs(x.low - cs[i - 1].close)))); const w = tr.slice(-14); return w.reduce((a, v) => a + v, 0) / w.length; }
type Expect = { verdict: 'buy' | 'sell' | 'wait'; ts?: number; z?: number; entry?: number; stop?: number; target?: number | null; rr?: number | null };
function expected(cs: C[], delta: number[]): Expect {
  const n = cs.length; if (n < MIN_CANDLES) return { verdict: 'wait' };
  const k = n - 1, end = k - 1; if (end - HIST - WIN + 1 < 0 || end - WIN - PRIOR + 1 < 0) return { verdict: 'wait' };
  const sum = (e: number) => { let s = 0; for (let i = e - WIN + 1; i <= e; i++) s += delta[i]; return s; };
  const prev: number[] = []; for (let e = end - HIST; e < end; e++) prev.push(sum(e));   // the 100 window sums that end before the window
  const cur = sum(end); const mean = prev.reduce((a, v) => a + v, 0) / HIST; const sd = Math.sqrt(prev.reduce((a, v) => a + (v - mean) ** 2, 0) / HIST); if (!(sd > 0)) return { verdict: 'wait' };
  const z = (cur - mean) / sd;
  const win = cs.slice(end - WIN + 1, end + 1), before = cs.slice(end - WIN - PRIOR + 1, end - WIN + 1); const a = atr(cs.slice(0, end + 1));
  const net = win[WIN - 1].close - win[0].open; const lo = Math.min(...win.map((c) => c.low)), hi = Math.max(...win.map((c) => c.high)); const x = cs[k], p = cs[k - 1];
  const levels = (entry: number) => computeSRLevels(cs.map((c) => ({ high: c.high, low: c.low, close: c.close })), entry).map((l: { price: number }) => l.price);
  const pick = (entry: number, risk: number, long: boolean) => { const c = levels(entry).filter((q) => (long ? q - entry : entry - q) > 0 && Math.abs(q - entry) >= risk).sort((u, v) => (long ? u - v : v - u)); return c.length ? c[0] : null; };
  if (z <= -Z && lo >= Math.min(...before.map((c) => c.low)) - HOLD * a && net >= -NET * a && x.close > p.high) {
    const entry = x.close, risk = entry - lo; if (!(risk > 0)) return { verdict: 'wait' }; const target = pick(entry, risk, true);
    return { verdict: 'buy', ts: x.time, z, entry, stop: lo, target, rr: target == null ? null : Math.round((Math.abs(target - entry) / risk) * 10) / 10 };
  }
  if (z >= Z && hi <= Math.max(...before.map((c) => c.high)) + HOLD * a && net <= NET * a && x.close < p.low) {
    const entry = x.close, risk = hi - entry; if (!(risk > 0)) return { verdict: 'wait' }; const target = pick(entry, risk, false);
    return { verdict: 'sell', ts: x.time, z, entry, stop: hi, target, rr: target == null ? null : Math.round((Math.abs(target - entry) / risk) * 10) / 10 };
  }
  return { verdict: 'wait' };
}

const SYMS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT'], ['pepe', '1000PEPEUSDT']]; const TFS: Array<[string, number]> = [['15m', 900_000], ['1h', 3_600_000], ['4h', 14_400_000]];
const near = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null ? a == b : Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-9));
const total = { windows: 0, signals: 0, equal: 0, different: 0 }; const diffs: string[] = []; const perRec: string[] = [];
for (const [coin, sym] of SYMS) for (const [tf, tfMs] of TFS) {
  const rows = JSON.parse(readFileSync(`qa/fixtures/cvd-taker-2026-12-25/${sym.toLowerCase()}-${tf}.json`, 'utf8')) as Row[]; const all = cands(rows);
  const delta = rows.map((r) => 2 * +r[9] - +r[5]);   // buy - (volume - buy)
  const takerAll = new Map<number, { buy: number; sell: number }>(rows.map((r) => [r[0], { buy: +r[9], sell: +r[5] - +r[9] }]));
  let signals = 0, equal = 0, different = 0, buys = 0, sells = 0, windows = 0;
  for (let n = MIN_CANDLES; n <= all.length; n++) {
    const cs = all.slice(0, n); windows++; total.windows++;
    const e = expected(cs, delta); const a = CVD_ABSORPTION.detect(cs, { coin, tf, tfMs, taker: takerAll } as never);
    if (e.verdict === 'wait' && a.verdict === 'wait') continue;
    signals++; if (e.verdict === 'buy' || a.verdict === 'buy') buys++; if (e.verdict === 'sell' || a.verdict === 'sell') sells++;
    const p = a.params as Record<string, number | undefined>; const probs: string[] = [];
    if (e.verdict !== a.verdict) probs.push(`verdict ${a.verdict} vs ${e.verdict}`);
    else {
      if (a.signalTimestamp !== e.ts) probs.push(`candle ${a.signalTimestamp} vs ${e.ts}`);
      if (!near(p.entry, e.entry)) probs.push(`entry ${p.entry} vs ${e.entry}`); if (!near(p.stop, e.stop)) probs.push(`stop ${p.stop} vs ${e.stop}`);
      if (!near(p.target ?? null, e.target ?? null)) probs.push(`target ${p.target ?? null} vs ${e.target ?? null}`); if (!near(p.rr ?? null, e.rr ?? null)) probs.push(`rr ${p.rr ?? null} vs ${e.rr ?? null}`);
      if (p.sigma != null && e.z != null && Math.abs(p.sigma - Math.round(e.z * 100) / 100) > 0.0101) probs.push(`sigma ${p.sigma} vs ${Math.round(e.z * 100) / 100}`);
    }
    if (probs.length) { different++; diffs.push(`${coin} ${tf} candle ${new Date(all[n - 1].time).toISOString()}: ${probs.join('; ')}`); } else equal++;
  }
  perRec.push(`${coin} ${tf}: windows ${windows}, signals in either ${signals} (buy ${buys}, sell ${sells}), equal ${equal}, different ${different}`); total.signals += signals; total.equal += equal; total.different += different;
}
console.log(perRec.join('\n'));
console.log(`TOTAL cvd_absorption: windows ${total.windows}, windows with a signal in either answer ${total.signals}, equal ${total.equal}, different ${total.different}`);
console.log(total.signals < 20 ? `TOO FEW to prove anything: ${total.signals} signal windows in these recordings` : `enough signal windows: ${total.signals}`);
console.log(diffs.length ? diffs.slice(0, 40).join('\n') : 'no differences');
