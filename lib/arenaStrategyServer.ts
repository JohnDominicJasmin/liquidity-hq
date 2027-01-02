import labelDefaults from './labelDefaults.en.json';
import type { LabelKey } from './labelKeys.ts';
import { binanceFuturesSymbol, coinRow, inArenaUnit } from './coins.ts';
import { deadlineSignal } from './deadlineSignal.ts';
import { exchangeFetch } from './exchangeGuard.ts';
import { EMA_SIGNAL_TFS, getClosedCandles, type EMASignalTF } from './ribbonCandles.ts';
import { FUNDING_WINDOW_DAYS, OI_ROWS, fundingClassRelative, fundingPerEight, newestIntervalHours, oiRelative, parseBinanceFunding, parseBybitFunding, type FundingPoint } from './strategies/liveInputs.ts';
import { candlesWanted, strategyModeKey } from './strategies/types.ts';
import { arenaStrategyRead, strategiesFor, type ArenaStrategyRead, type StrategyInputs } from './arenaStrategyRead.ts';
import { strategyUnavailable } from './strategies/availability.ts';
import { ALTERNATE_LOOKBACK, sharedRawCache, shownResult } from './strategyAlternate.ts';
import type { StrategyDef } from './strategies/types.ts';
import { btcUpTo } from './strategies/supplyDemand.ts';

/** The strategies among `defs` whose newest signal repeats the last shown direction (lib/strategyAlternate.ts): each read on its own window, then walked
 *  back. Only a strategy that HAS a signal on the newest candle walks, so a quiet read costs one detector call per strategy. */
/* ONE WALK PER STRATEGY, COIN, TIMEFRAME AND CLOSED CANDLE, SHARED (security review of #3684): the answer cannot change until a new candle closes, so it is
   kept in the process and every request on that candle, including the concurrent ones, shares the one walk.
   The walk has a total time limit; past it the signal is treated as shown (the bounded fallback). */
const REPEAT_CACHE_MAX = 600;
/** One deadline per AI read for its waits together (security review of #3684): past it the read stops waiting and treats the signal as shown. */
const REPEAT_READ_LIMIT_MS = 3_000;
/** Each shared walk's own budget, counted from when it starts running (not from the request that created it). */
const REPEAT_WALK_LIMIT_MS = 3_000;
/** At most this many walks waiting in the process; a request past it uses the fallback without queuing one. */
const REPEAT_QUEUE_MAX = 8;
const repeatCache = new Map<string, Promise<{ repeated: boolean; final: boolean }>>();
/* ONE WALK AT A TIME IN THE PROCESS (security review): a walk waits for the one before it, so many requests at once cannot run many walks at once. */
let walkQueue: Promise<unknown> = Promise.resolve();
let queued = 0;
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  queued++;
  const run = walkQueue.then(work, work).finally(() => { queued--; });
  walkQueue = run.catch(() => undefined);
  return run;
}
/** The shared answer for `key`, waited for at most until `deadline`. A walk stopped by its own budget, or one that failed, is NOT kept, so the next request
 *  on that candle walks again instead of reading a non-answer; a request that stops waiting gets the fallback (shown) and leaves the shared walk alone. */
async function repeatedOnce(key: string, deadline: number, work: (budgetEnd: () => number) => Promise<{ repeated: boolean; final: boolean }>): Promise<boolean> {
  let p = repeatCache.get(key);
  if (!p) {
    if (queued >= REPEAT_QUEUE_MAX) return false;
    const created: Promise<{ repeated: boolean; final: boolean }> = oneAtATime(() => { const end = Date.now() + REPEAT_WALK_LIMIT_MS; return work(() => end); })
      .then(r => { if (!r.final && repeatCache.get(key) === created) repeatCache.delete(key); return r; },
            () => { if (repeatCache.get(key) === created) repeatCache.delete(key); return { repeated: false, final: false }; });
    p = created;
    repeatCache.set(key, p);
    if (repeatCache.size > REPEAT_CACHE_MAX) { const oldest = repeatCache.keys().next().value; if (oldest !== undefined) repeatCache.delete(oldest); }
  }
  const left = deadline - Date.now();
  if (left <= 0) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<{ repeated: boolean; final: boolean }>(res => { timer = setTimeout(() => res({ repeated: false, final: false }), left); });
  try { return (await Promise.race([p, timeout])).repeated; } finally { clearTimeout(timer); }
}

async function repeatedIds(defs: readonly StrategyDef[], inp: StrategyInputs): Promise<Set<string>> {
  const out = new Set<string>();
  const candles = inp.candles, tfMs = inp.tfMs;
  if (!candles?.length || !tfMs) return out;
  const deadline = Date.now() + REPEAT_READ_LIMIT_MS;
  for (const def of defs) {
    if (def.needsLive || strategyUnavailable(def.id, inp.coin, tfMs) || candles.length < def.minCandles) continue;
    const wanted = candlesWanted(def, tfMs, Date.now());
    const wantsBtc = !!def.needsBtc && inp.coin !== 'btc';
    const ctxAt = (k: number) => ({
      coin: inp.coin, tf: inp.tf, tfMs, ...(inp.strict ? { strict: true } : {}), historyComplete: k + 1 - wanted <= 0 ? inp.historyComplete === true : false,
      ...(wantsBtc && inp.btcCandles ? { btcCandles: btcUpTo(inp.btcCandles, candles[k].time) } : {}),   // row 397: BTC on the same candle, or not at all
      ...(inp.taker ? { taker: inp.taker } : {}),
    });
    try {
      const k = candles.length - 1;
      const r = def.detect(candles.slice(Math.max(0, k + 1 - wanted)), ctxAt(k));
      if (r.verdict === 'wait' || r.signalTimestamp == null || !r.signalDir) continue;
      const sig = { ts: r.signalTimestamp, dir: r.signalDir };
      /* row 376: the venue is in both keys (this read's answer and the walk's kept answers), so an answer on another venue's candles is never reused */
      const venue = `${inp.venue ?? '?'}${wantsBtc ? `+btc:${inp.btcVenue ?? '?'}` : ''}`;
      const mode = strategyModeKey(def, inp.strict);   // row 388: the switch's mode is in both keys, so one mode's answers are never read for the other
      const key = `${mode}|${inp.coin}|${inp.tf}|${venue}|${candles[k].time}|${sig.dir}:${sig.ts}`;
      if (Date.now() > deadline) break;   // past this read's deadline: no further walk is started for it
      const repeated = await repeatedOnce(key, deadline, async budgetEnd => {
        const r = await shownResult(def, candles, sig, { window: wanted, ctxAt, cache: sharedRawCache(mode, inp.coin, inp.tf, venue), isCancelled: () => Date.now() > budgetEnd() });
        return { repeated: !r.shown, final: !r.cancelled };
      });
      if (repeated) out.add(def.id);
    } catch { /* a failed read is left to readStrategy, which says so */ }
  }
  return out;
}

/* THE SERVER COMPUTES THE PICKED STRATEGY ITSELF (owner order 2026-11-19). The request carries only the strategy's id; this reads the closed
 * candles of the request's coin and timeframe from the same shared, cached source the Arena's server chart and the strategy fire log use
 * (lib/ribbonCandles.ts fetchRibbonCandles + closedCandles), plus the live inputs a derivatives strategy needs, and runs the detector on them
 * (lib/arenaStrategyRead.ts). A strategy result sent by the browser is never read: there is no field for one.
 *
 * NEVER THROWS. A failed read becomes `status: 'none'` on the affected strategies (lib/arenaStrategyRead.ts), so the AI read still runs and the
 * prompt says the strategy has no reading. Inputs a request does not need are not fetched. */

const LABELS = labelDefaults as Record<string, string>;

/** The shipped English label for a key, with {placeholders} filled the way the page's t() fills them (lib/labels.ts interpolate). */
function tEn(key: LabelKey, vars?: Record<string, string | number>): string {
  const template = LABELS[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name) => (name in vars ? String(vars[name]) : whole));
}

const TF_MS: Record<EMASignalTF, number> = {
  '1m': 60_000, '5m': 300_000, '15m': 900_000, '30m': 1_800_000, '1h': 3_600_000, '2h': 7_200_000, '4h': 14_400_000, '1d': 86_400_000,
};

/** THE ONE SHARED SET (lib/ribbonCandles.ts getClosedCandles): the same closed array the track record and the alerts read for this coin and timeframe; it also says whether the coin has no older history (`historyEnded`). */
async function setFor(coin: string, tf: EMASignalTF, limit = 300): Promise<Awaited<ReturnType<typeof getClosedCandles>>> {
  try {
    return await getClosedCandles({ coin, tf, limit, caller: 'visitor' });   // row 366: an AI read is a visitor's read
  } catch {
    return null;
  }
}

/** Per-candle taker buy / sell volume from Binance futures klines (index 9 = taker buy base volume), the fire log's source. Undefined when unreadable. */
async function takerFor(coin: string, tf: EMASignalTF, limit = 300): Promise<StrategyInputs['taker']> {
  const sym = binanceFuturesSymbol(coin);
  if (!sym) return undefined;
  try {
    const res = await exchangeFetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=${tf}&limit=${limit}`, { cache: 'no-store', signal: deadlineSignal(9_000), caller: 'visitor' });
    if (!res.ok) return undefined;
    const raw = (await res.json()) as (string | number)[][];
    if (!Array.isArray(raw)) return undefined;
    const m = new Map<number, { buy: number; sell: number }>();
    for (const k of raw) {
      const vol = +k[5], buy = +k[9];
      if (Number.isFinite(vol) && Number.isFinite(buy)) m.set(+k[0], { buy, sell: vol - buy });
    }
    return m.size ? m : undefined;
  } catch {
    return undefined;
  }
}

/* THE FUNDING HISTORY, SERVER SIDE: the same rule as the browser's (lib/strategies/liveInputs.ts fundingClassRelative, the coin's own settled funding of the last 90 days paged by TIME), read straight from the exchange and kept 30 minutes per coin. */
const FUNDING_CACHE_MS = 30 * 60_000;
const fundingCache = new Map<string, { at: number; pts: FundingPoint[] }>();

async function fundingHistoryFor(coin: string): Promise<FundingPoint[] | null> {
  const hit = fundingCache.get(coin);
  const now = Date.now();
  if (hit && now - hit.at < FUNDING_CACHE_MS) return hit.pts;
  const start = now - FUNDING_WINDOW_DAYS * 86_400_000;
  const bn = binanceFuturesSymbol(coin);
  const by = coinRow(coin)?.bybit ?? undefined;
  const get = async (url: string): Promise<unknown> => {
    const r = await exchangeFetch(url, { cache: 'no-store', signal: deadlineSignal(6_000) });
    return r.ok ? r.json() : null;
  };
  const out: FundingPoint[] = [];
  try {
    if (bn) {
      let cursor = start;
      for (let page = 0; page < 6; page++) {
        const rows = parseBinanceFunding(await get(`https://fapi.binance.com/fapi/v1/fundingRate?symbol=${bn}&startTime=${cursor}&endTime=${now}&limit=1000`));
        if (!rows.length) break;
        out.push(...rows);
        const last = rows[rows.length - 1].time;
        if (rows.length < 1000 || last <= cursor) break;
        cursor = last + 1;
      }
    }
    if (!out.length && by) {
      let upper = now;
      for (let page = 0; page < 14; page++) {
        const rows = parseBybitFunding(await get(`https://api.bybit.com/v5/market/funding/history?category=linear&symbol=${by}&startTime=${start}&endTime=${upper}&limit=200`));
        if (!rows.length) break;
        out.push(...rows);
        const oldest = Math.min(...rows.map(p => p.time));
        if (rows.length < 200 || oldest <= start) break;
        upper = oldest - 1;
      }
      out.sort((a, b) => a.time - b.time);
    }
  } catch { /* what was read so far is judged below: too little history is no reading */ }
  if (!out.length) return null;
  const per8 = fundingPerEight(out);   // one basis with the live rate below and with the browser (PM's review, 2026-12-25)
  fundingCache.set(coin, { at: now, pts: per8 });
  return per8;
}

/** The inputs the page hands the squeeze strategy (lib/useStrategySignal.ts), judged the same way: funding against the coin's own 90 days, open interest against its own recent changes. Either missing is left absent. */
/** The live funding and open interest a live-data strategy reads (funding_oi_squeeze), for the page's server read and the signal log alike. */
export async function liveFor(coin: string, tf: EMASignalTF): Promise<Pick<StrategyInputs, 'fundingClass' | 'fundingPct' | 'oiChange6Pct' | 'oiExtreme'>> {
  const sym = binanceFuturesSymbol(coin);
  if (!sym) return {};
  const [rate, history, oi] = await Promise.all([
    exchangeFetch(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${sym}`, { cache: 'no-store', signal: deadlineSignal(6_000) })
      .then(async r => (r.ok ? Number(((await r.json()) as { lastFundingRate?: string }).lastFundingRate) : null))
      .catch(() => null),
    fundingHistoryFor(coin).catch(() => null),
    exchangeFetch(`https://fapi.binance.com/futures/data/openInterestHist?symbol=${sym}&period=${tf}&limit=${OI_ROWS}`, { cache: 'no-store', signal: deadlineSignal(6_000) })
      .then(async r => (r.ok ? oiRelative((await r.json()) as never, TF_MS[tf]) : null))
      .catch(() => null),
  ]);
  /* the live rate per 8 hours too: the exchange lists it per settlement, scaled by the newest settlement interval of the coin's own history */
  const rate8 = rate == null || !Number.isFinite(rate) ? rate : rate * (8 / newestIntervalHours(history));
  const funding = fundingClassRelative(rate8, history, Date.now());
  return { ...(funding ?? {}), oiChange6Pct: oi?.oiChange6Pct ?? null, oiExtreme: oi?.oiExtreme ?? null };
}

export async function serverStrategyRead(coin: string, tf: string, strategyId: string | null, selection: readonly string[], strict = false): Promise<ArenaStrategyRead> {
  const defs = strategiesFor(strategyId, selection);
  const supported = (EMA_SIGNAL_TFS as readonly string[]).includes(tf);
  const stf = tf as EMASignalTF;
  const inputs: StrategyInputs = { coin, tf, tfMs: supported ? TF_MS[stf] : undefined, candles: null, ...(strict ? { strict: true } : {}) };
  if (defs.length && supported) {
    const needsBtc = coin !== 'btc' && defs.some(d => d.needsBtc);
    /* the longest own window of the strategies asked for, plus the walk back of the alternation (lib/strategyAlternate.ts) */
    const wanted = Math.max(300, ...defs.map(d => candlesWanted(d, TF_MS[stf], Date.now()))) + ALTERNATE_LOOKBACK;
    const [set, btcSet, taker, live] = await Promise.all([
      setFor(coin, stf, wanted),
      needsBtc ? setFor('btc', stf, wanted) : Promise.resolve(undefined),
      defs.some(d => d.needsTaker) ? takerFor(coin, stf, Math.min(1500, wanted)) : Promise.resolve(undefined),
      defs.some(d => d.needsLive) ? liveFor(coin, stf) : Promise.resolve({}),
    ]);
    const candles = set?.candles ? inArenaUnit(coin, set.candles) : null;   // T3: the strategies read and quote prices in the chart's unit
    const btcCandles = needsBtc ? btcSet?.candles ?? null : undefined;
    Object.assign(inputs, { candles, btcCandles, taker, ...(set ? { historyComplete: set.historyEnded, venue: set.venue } : {}), ...(btcSet ? { btcVenue: btcSet.venue } : {}) }, live);
    inputs.repeated = await repeatedIds(defs, inputs);
  }
  return arenaStrategyRead(strategyId, selection, inputs, tEn);
}
