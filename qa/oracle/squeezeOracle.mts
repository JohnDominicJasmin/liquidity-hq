/* INDEPENDENT CHECK OF FUNDING + OI SQUEEZE (QA, 25 Dec 2026; owner's order: check every strategy and its numbers; PM: the public funding history and the 30-day open interest history are enough; only liquidation clusters need a recording).
 * THE WRITTEN RULE (header of lib/strategies/fundingOiSqueeze.ts and lib/strategies/liveInputs.ts), re-implemented HERE; the app's functions are called ONLY as the thing under test:
 *   FUNDING EXTREME: the live rate against the coin's OWN settled rates of the last 90 days (live rate not included, every rate on a per-8-hours basis): longs heavy = rate > 0 and at least 95% of them strictly lower; shorts heavy = rate < 0 and at least 95% strictly higher; needs 60+ settlements reaching back 30+ days, else "needs live data".
 *   OI EXTREME: the change over the last 6 candles against the coin's own changes over every 6 candles in the OI history (newest 500 rows of this timeframe, 30 days at most): live change > 0 and at least 80% of the earlier changes strictly lower; needs 120+ rows, the newest 7 one candle apart, else "needs live data".
 *   TRIGGER: the FIRST close through the last 3-bar swing (the last 20 candles before the trigger candle; a swing high is no lower than the 3 candles each side, a swing low no higher) AGAINST the crowd: long crowd = a close below the last swing low (SELL), short crowd = a close above the last swing high (BUY); the candle before was not already through; the trigger is one of the last 2 closed candles.
 *   Entry = that close. Stop = the swing extreme on the crowded side (last swing HIGH for a SELL, last swing LOW for a BUY), it must lie beyond the entry. Target = the first support / resistance level at least one risk distance away (liquidation clusters are NOT replayed: none were recorded, so the cluster target and the cluster note are not checked here), else none. R:R one decimal.
 *   [the support and resistance LEVELS are the chart's (lib/srLevels.ts computeSRLevels), taken as facts.]
 * "LIVE" AT A PAST CANDLE: the live funding rate is replaced by the latest SETTLED rate at that moment (the page's own live rate is a prediction that is not stored anywhere); the OI rows are those up to the candle boundary. A limit of this replay, stated in the result.
 * Run: node --import ./qa/alias-register.mjs qa/oracle/squeezeOracle.mts   (reads qa/fixtures/squeeze-2026-12-25, recorded by qa/oracle/recordSqueeze.mjs from public Binance futures data). */
import { readFileSync } from 'node:fs';
import { computeSRLevels } from '../../lib/srLevels.ts';
import { FUNDING_OI_SQUEEZE } from '../../lib/strategies/fundingOiSqueeze.ts';
import { fundingClassRelative, fundingPerEight, oiRelative } from '../../lib/strategies/liveInputs.ts';   // ONLY the things under test

type C = { time: number; open: number; high: number; low: number; close: number; volume: number; closeTime: number };
const DAY = 86_400_000;
const SYMS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT'], ['pepe', '1000PEPEUSDT'], ['xau', 'XAUUSDT'], ['tsla', 'TSLAUSDT']];
const TFS: Array<[string, number]> = [['15m', 900_000], ['1h', 3_600_000], ['4h', 14_400_000]];

/* my funding history: per-8-hours basis, each row's interval = the gap since the row before it (the first row takes the gap to the next) */
function mineFunding8(raw: Array<[number, string]>): Array<{ t: number; r: number }> {
  const rows = raw.map(([t, r]) => ({ t, r: +r })).sort((a, b) => a.t - b.t);
  return rows.map((x, i) => { const gap = i > 0 ? x.t - rows[i - 1].t : rows.length > 1 ? rows[1].t - x.t : 8 * 3_600_000; const hours = Math.max(1, Math.round(gap / 3_600_000)); return { t: x.t, r: x.r * (8 / hours) }; });
}
type FClass = 'longs_heavy' | 'shorts_heavy' | 'none' | null;
function mineFundingClass(f8: Array<{ t: number; r: number }>, now: number): { cls: FClass; rate?: number } {
  const settled = f8.filter((x) => x.t <= now); if (!settled.length) return { cls: null }; const live = settled[settled.length - 1];
  const hist = settled.slice(0, -1).filter((x) => x.t >= now - 90 * DAY);
  if (hist.length < 60 || now - Math.min(...hist.map((x) => x.t)) < 30 * DAY) return { cls: null, rate: live.r };
  const lower = hist.filter((x) => x.r < live.r).length / hist.length, higher = hist.filter((x) => x.r > live.r).length / hist.length;
  return { cls: live.r > 0 && lower >= 0.95 ? 'longs_heavy' : live.r < 0 && higher >= 0.95 ? 'shorts_heavy' : 'none', rate: live.r };
}
function mineOi(rows: Array<[number, string]>, tfMs: number): { ext: boolean; chg: number } | null {
  if (rows.length < 120) return null; const ts = rows.map((r) => r[0]), oi = rows.map((r) => +r[1]); const n = rows.length;
  const six = (i: number) => Math.abs(ts[i] - ts[i - 6] - 6 * tfMs) <= 6 * tfMs * 0.1;
  if (!six(n - 1)) return null;
  const chg: number[] = []; for (let i = 6; i < n; i++) if (six(i) && oi[i - 6] > 0) chg.push((oi[i] / oi[i - 6] - 1) * 100);
  const live = chg[chg.length - 1], hist = chg.slice(0, -1); if (hist.length < 113) return null;
  return { ext: live > 0 && hist.filter((c) => c < live).length / hist.length >= 0.8, chg: Math.round(live * 100) / 100 };
}
function swings(cs: C[]): { hi?: number; lo?: number } {   // the last 3-bar swing high and low among the last 20 candles
  const from = Math.max(3, cs.length - 20); let hi: number | undefined, lo: number | undefined;
  for (let i = from; i < cs.length - 3; i++) {
    let isHi = true, isLo = true; for (let j = i - 3; j <= i + 3; j++) { if (j === i) continue; if (cs[j].high > cs[i].high) isHi = false; if (cs[j].low < cs[i].low) isLo = false; }
    if (isHi) hi = cs[i].high; if (isLo) lo = cs[i].low;
  }
  return { hi, lo };
}
type Expect = { verdict: 'buy' | 'sell' | 'wait'; ts?: number; entry?: number; stop?: number; target?: number | null; rr?: number | null };
function expected(cs: C[], cls: FClass, oiExt: boolean | null): Expect {
  const n = cs.length; if (n < 40 || cls == null || oiExt == null || cls === 'none' || !oiExt) return { verdict: 'wait' };
  const crowdLong = cls === 'longs_heavy';
  for (const k of [n - 1, n - 2]) {
    const x = cs[k]; const sw = swings(cs.slice(0, k)); if (sw.lo == null || sw.hi == null) continue;
    const through = crowdLong ? x.close < sw.lo && cs[k - 1].close >= sw.lo : x.close > sw.hi && cs[k - 1].close <= sw.hi; if (!through) continue;
    const entry = x.close, stop = crowdLong ? sw.hi : sw.lo, risk = Math.abs(stop - entry); if (crowdLong ? !(stop > entry) : !(stop < entry)) continue;
    const lv = computeSRLevels(cs.map((c) => ({ high: c.high, low: c.low, close: c.close })), entry).map((l: { price: number }) => l.price);
    const cand = lv.filter((q) => (crowdLong ? entry - q : q - entry) > 0 && Math.abs(q - entry) >= risk).sort((a, b) => (crowdLong ? b - a : a - b)); const target = cand.length ? cand[0] : null;
    return { verdict: crowdLong ? 'sell' : 'buy', ts: x.time, entry, stop, target, rr: target == null ? null : Math.round((Math.abs(target - entry) / risk) * 10) / 10 };
  }
  return { verdict: 'wait' };
}

const near = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null ? a == b : Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-9));
const SIDES = { buy: 0, sell: 0 }; const T = { windows: 0, readings: 0, crowded: 0, signals: 0, equal: 0, different: 0, fMatch: 0, fDiff: 0, oMatch: 0, oDiff: 0 }; const diffs: string[] = [], per: string[] = [];
for (const [coin, sym] of SYMS) {
  const f8 = mineFunding8(JSON.parse(readFileSync(`qa/fixtures/squeeze-2026-12-25/${sym.toLowerCase()}-funding.json`, 'utf8')) as Array<[number, string]>);
  const rawF = (JSON.parse(readFileSync(`qa/fixtures/squeeze-2026-12-25/${sym.toLowerCase()}-funding.json`, 'utf8')) as Array<[number, string]>).map(([t, r]) => ({ time: t, rate: +r }));
  for (const [tf, tfMs] of TFS) {
    const d = JSON.parse(readFileSync(`qa/fixtures/squeeze-2026-12-25/${sym.toLowerCase()}-${tf}.json`, 'utf8')) as { candles: Array<[number, string, string, string, string, string, number]>; oi: Array<[number, string]> };
    const all: C[] = d.candles.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5], closeTime: r[6] }));
    let w = 0, readings = 0, crowded = 0, sig = 0, eq = 0, df = 0, fm = 0, fd = 0, om = 0, od = 0;
    for (let n = 60; n <= all.length; n++) {
      const cs = all.slice(Math.max(0, n - 500), n); const last = all[n - 1]; const now = last.time + tfMs;   // the candle boundary
      const oiRows = d.oi.filter((r) => r[0] <= now).slice(-500); if (oiRows.length < 120) continue;
      w++; T.windows++;
      const mf = mineFundingClass(f8, now), mo = mineOi(oiRows, tfMs);
      const af = fundingClassRelative(rawF.filter((p) => p.time <= now).length ? fundingPerEight(rawF.filter((p) => p.time <= now)).at(-1)?.rate : null, fundingPerEight(rawF.filter((p) => p.time <= now).slice(0, -1)), now);
      const ao = oiRelative(oiRows.map(([timestamp, s]) => ({ timestamp, sumOpenInterest: s })), tfMs);
      const fOk = (af?.fundingClass ?? null) === mf.cls; if (fOk) { fm++; T.fMatch++; } else { fd++; T.fDiff++; if (diffs.length < 40) diffs.push(`${coin} ${tf} ${new Date(last.time).toISOString()}: funding class app ${af?.fundingClass ?? null} vs mine ${mf.cls} (my live rate per 8h ${mf.rate})`); }
      const oOk = (ao ? ao.oiExtreme : null) === (mo ? mo.ext : null); if (oOk) { om++; T.oMatch++; } else { od++; T.oDiff++; if (diffs.length < 40) diffs.push(`${coin} ${tf} ${new Date(last.time).toISOString()}: OI extreme app ${ao?.oiExtreme ?? null} vs mine ${mo?.ext ?? null} (change app ${ao?.oiChange6Pct ?? null} vs mine ${mo?.chg ?? null})`); }
      if (mf.cls != null && mo != null) readings++;
      if (mf.cls != null && mf.cls !== 'none' && mo?.ext) crowded++;
      const e = expected(cs, mf.cls, mo ? mo.ext : null);
      const ctx = { coin, tf, tfMs, liqLevels: [], ...(af ? { fundingClass: af.fundingClass, fundingPct: af.fundingPct, ...(af.fundingPinned ? { fundingPinned: true } : {}) } : {}), ...(ao ? { oiChange6Pct: ao.oiChange6Pct, oiExtreme: ao.oiExtreme } : {}) };
      const a = FUNDING_OI_SQUEEZE.detect(cs.map(({ closeTime: _c, ...r }) => r), ctx as never);
      if (e.verdict === 'wait' && a.verdict === 'wait') continue;
      sig++; if ((e.verdict !== 'wait' ? e.verdict : a.verdict) === 'buy') SIDES.buy++; else SIDES.sell++;
      const p = a.params as Record<string, number | undefined>; const probs: string[] = [];
      if (e.verdict !== a.verdict) probs.push(`verdict ${a.verdict} vs ${e.verdict}`);
      else {
        if (a.signalTimestamp !== e.ts) probs.push(`candle ${a.signalTimestamp} vs ${e.ts}`);
        if (!near(p.entry, e.entry)) probs.push(`entry ${p.entry} vs ${e.entry}`); if (!near(p.stop, e.stop)) probs.push(`stop ${p.stop} vs ${e.stop}`);
        if (!near(p.target ?? null, e.target ?? null)) probs.push(`target ${p.target ?? null} vs ${e.target ?? null}`); if (!near(p.rr ?? null, e.rr ?? null)) probs.push(`rr ${p.rr ?? null} vs ${e.rr ?? null}`);
      }
      if (probs.length) { df++; diffs.push(`${coin} ${tf} window ending ${new Date(last.time).toISOString()}: ${probs.join('; ')}`); } else eq++;
    }
    per.push(`${coin} ${tf}: windows ${w}, funding class equal ${fm}/${w}, OI extreme equal ${om}/${w}, windows with both readings ${readings}, crowded (gate open) ${crowded}, signals in either ${sig}, equal ${eq}, different ${df}`);
    T.readings += readings; T.crowded += crowded; T.signals += sig; T.equal += eq; T.different += df;
  }
}
console.log(per.join('\n'));
console.log(`TOTAL funding_oi_squeeze: windows ${T.windows}, both readings ${T.readings}, gate open (crowded) ${T.crowded}, windows with a signal in either answer ${T.signals}, equal ${T.equal}, different ${T.different}; funding class equal ${T.fMatch}, different ${T.fDiff}; OI extreme equal ${T.oMatch}, different ${T.oDiff}`);
console.log(`BUY signal windows ${SIDES.buy}, SELL signal windows ${SIDES.sell}`);
console.log(T.signals < 20 ? `TOO FEW signals to prove the trigger: ${T.signals}` : `enough signal windows: ${T.signals}`);
console.log(diffs.length ? diffs.slice(0, 40).join('\n') : 'no differences');
