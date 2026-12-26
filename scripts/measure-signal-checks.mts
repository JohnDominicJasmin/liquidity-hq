/* MEASURE THE FIRST RULE OF THE COMBINED SIGNAL ON PAST CANDLES (#1413 part 2a). Not a test and not part of the app: a one-off measurement.
 *
 * For each strategy, coin and timeframe: every signal the strategy fired on the past candles (the bar it formed on), and for each the readings
 * that have history (trend at the trader's default lengths, the ticked indicators, VWAP, funding against its last 90 days) joined by
 * lib/signalChecks.ts combineSignalChecks. Then: how many signals there were, how many were still valid / weaker / no longer valid / had not
 * enough checks at the fire, and how each group did over the next H bars (share that moved the signal's way, average move).
 *
 * Liquidity, AI reads, macro and news have NO history, so they are absent here and the result says so: the live rule will have more readings.
 * Strategies that need live derivatives or taker data are skipped and named.
 *
 * Run:  node --import ./qa/alias-register.mjs scripts/measure-signal-checks.mts [--coins btc,eth,sol] [--tfs 15m,1h,4h,1d] [--bars 1000] [--h 10]
 * Prints a table to stdout. The numbers go to PM, not to GitHub (the repository is public). */
import { STRATEGIES, type StrategyDef } from '../lib/strategies/index.ts';
import { combineSignalChecks, trendLean, indicatorLeans, vwapLean, fundingLean, type Dir, type Agreement } from '../lib/signalChecks.ts';
import type { OHLCV } from '../lib/strategyCore.ts';

const arg = (name: string, def: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; };
const COINS = arg('coins', 'btc,eth,sol,bnb,xrp').split(',');
const TFS = arg('tfs', '15m,1h,4h,1d').split(',');
const BARS = Number(arg('bars', '1000'));
const H = Number(arg('h', '10'));
/** Leave out the most recent N candles of each timeframe, so a run can be made on OLDER candles than an earlier one looked at. */
const SKIP_RECENT = Number(arg('skip-recent', '0'));
const TF_MS: Record<string, number> = { '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000 };
const SCENARIOS: Array<{ name: string; selection: string[] }> = [
  { name: 'no indicators ticked', selection: [] },
  { name: 'SMA, BOLL, SAR, MACD ticked', selection: ['SMA', 'BOLL', 'SAR', 'MACD'] },
];

async function klines(coin: string, tf: string, total: number): Promise<OHLCV[]> {
  const sym = `${coin.toUpperCase()}USDT`;
  const out: OHLCV[] = [];
  let end = Date.now() - SKIP_RECENT * TF_MS[tf];
  while (out.length < total) {
    const limit = Math.min(1000, total - out.length);
    const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=${tf}&limit=${limit}&endTime=${end}`, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`klines ${sym} ${tf}: HTTP ${r.status}`);
    const rows = (await r.json()) as Array<[number, string, string, string, string, string]>;
    if (!rows.length) break;
    const batch = rows.map(k => ({ time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
    out.unshift(...batch);
    end = batch[0].time - 1;
    if (rows.length < limit) break;
  }
  const closedBefore = Date.now() - TF_MS[tf];
  return out.filter(c => c.time <= closedBefore);   // only closed candles
}

/** Funding settlements (time, rate) from Bybit, newest last; empty when it cannot be read (funding then has no reading). */
async function funding(coin: string, sinceMs: number): Promise<Array<{ t: number; r: number }>> {
  const out: Array<{ t: number; r: number }> = [];
  let end = Date.now();
  try {
    for (let page = 0; page < 20 && end > sinceMs; page++) {
      const r = await fetch(`https://api.bybit.com/v5/market/funding/history?category=linear&symbol=${coin.toUpperCase()}USDT&limit=200&endTime=${end}`, { signal: AbortSignal.timeout(20_000) });
      if (!r.ok) break;
      const j = (await r.json()) as { result?: { list?: Array<{ fundingRate: string; fundingRateTimestamp: string }> } };
      const list = j.result?.list ?? [];
      if (!list.length) break;
      for (const x of list) out.push({ t: +x.fundingRateTimestamp, r: +x.fundingRate });
      end = Math.min(...list.map(x => +x.fundingRateTimestamp)) - 1;
    }
  } catch { /* no funding readings */ }
  return out.sort((a, b) => a.t - b.t);
}

interface Row { result: Agreement; move: number }
/** Strategies left out on purpose, e.g. one whose rule is about to change (--exclude channel). */
const EXCLUDE = new Set(arg('exclude', '').split(',').filter(Boolean));
const runnable = STRATEGIES.filter(s => !s.needsLive && !s.needsTaker && !EXCLUDE.has(s.id));
const skipped = STRATEGIES.filter(s => !runnable.includes(s)).map(s => s.id + (EXCLUDE.has(s.id) ? ' (excluded)' : ''));

function firedSignals(def: StrategyDef, candles: OHLCV[], btc: OHLCV[] | undefined, coin: string, tf: string): Array<{ k: number; dir: Dir }> {
  const out: Array<{ k: number; dir: Dir }> = [];
  for (let k = Math.max(def.minCandles - 1, 250); k < candles.length - H; k++) {
    const upTo = candles.slice(0, k + 1);
    const at = candles[k].time;
    const r = def.detect(upTo, { coin, tf, tfMs: TF_MS[tf], btcCandles: btc?.filter(c => c.time <= at), historyComplete: true });
    // A signal FIRES on the bar it formed on: count it once, at that bar.
    if (r.verdict !== 'wait' && r.signalDir && r.signalTimestamp === at) out.push({ k, dir: r.signalDir });
  }
  return out;
}

const summary = new Map<string, Row[]>();
const add = (key: string, row: Row) => { const a = summary.get(key) ?? []; a.push(row); summary.set(key, a); };

for (const coin of COINS) {
  const fund = await funding(coin, Date.now() - 400 * 86_400_000).catch(() => []);
  for (const tf of TFS) {
    let candles: OHLCV[], btc: OHLCV[] | undefined;
    try {
      candles = await klines(coin, tf, BARS);
      btc = coin !== 'btc' ? await klines('btc', tf, BARS) : undefined;
    } catch (e) { console.error(`skip ${coin} ${tf}: ${(e as Error).message}`); continue; }
    for (const def of runnable) {
      if (def.needsBtc && coin !== 'btc' && !btc) continue;
      for (const { k, dir } of firedSignals(def, candles, btc, coin, tf)) {
        const t = candles[k].time;
        const past = fund.filter(f => f.t <= t);
        const cur = past.at(-1)?.r ?? null;
        const hist = past.filter(f => f.t > t - 90 * 86_400_000).slice(0, -1).map(f => f.r);
        const fwd = candles[k + H].close / candles[k].close - 1;
        const move = dir === 'long' ? fwd : -fwd;
        for (const sc of SCENARIOS) {
          const out = combineSignalChecks({
            dir,
            trend: trendLean(candles, undefined, k),
            indicators: indicatorLeans(candles, sc.selection, undefined, k),
            vwap: vwapLean(candles, k, TF_MS[tf]),
            strategyId: def.id,
            funding: fundingLean(cur, hist),
          });
          add(`${sc.name}|${def.id}|${tf}`, { result: out.agreement, move });
          add(`${sc.name}|ALL|${tf}`, { result: out.agreement, move });
          add(`${sc.name}|ALL|ALL`, { result: out.agreement, move });
        }
      }
    }
  }
}

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const stats = (rows: Row[]) => rows.length ? `${rows.length} sig, ${pct(rows.filter(r => r.move > 0).length / rows.length)} right way, avg ${pct(rows.reduce((a, r) => a + r.move, 0) / rows.length)}` : '0 sig';
console.log(`Measured ${new Date().toISOString()} | coins ${COINS.join(',')} | timeframes ${TFS.join(',')} | ${BARS} bars ending ${SKIP_RECENT} bars before now | outcome after ${H} bars`);
console.log(`Readings with history: trend, ticked indicators, VWAP, funding. WITHOUT history (absent here): liquidity, AI reads, macro, news.`);
console.log(`Skipped strategies (need live derivatives or taker data): ${skipped.join(', ') || 'none'}`);
for (const [key, rows] of [...summary.entries()].sort()) {
  const by = (res: Agreement) => rows.filter(r => r.result === res);
  console.log(`${key} | all: ${stats(rows)} | most agree: ${stats(by('most_agree'))} | split: ${stats(by('split'))} | most disagree: ${stats(by('most_disagree'))} | no reading: ${by('no_reading').length}`);
}
