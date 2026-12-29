import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { BINANCE_SYMS, BYBIT_SYMS, OKX_SYMS, bybitPriceFactor, coinRow, symbolDenominationFactor } from '@/lib/coins';
import { OKX_MAX_LIMIT, okxBarForBinanceInterval, okxCandlesParams, parseOkxCandles } from '@/lib/okx';
import { resultVenues, LEGACY_ORDER, type ResultVenue } from '@/lib/outcomeVenue';
import { checkCronAuth } from '@/lib/cronAuth';
import { exchangeFetch } from '@/lib/exchangeGuard';
import { reportHealth } from '@/lib/apiHealth';
import { outcomeTargetMs, intervalFor, closeAtOrBefore, STEP_MS, type Kline, type KlineInterval } from '@/lib/outcomePriceAt';

export const dynamic = 'force-dynamic';

// Resolves lhq_alert_fires outcomes at +24h and +48h: signed % move from
// price_at_fire to the current price, positive = favorable relative to dir.
// Same two-phase (log-then-resolve-later) shape as app/api/signals/track,
// just against wall-clock windows instead of SL/TP hits - most Telegram
// alerts (squeeze, RSI, whale, distribution, EMA cross) aren't structured
// trade calls with explicit levels, so "outcome" is defined as the honest
// price move by a fixed time, misses included.

interface FireRow { id: number; coin: string; dir: 'long' | 'short'; price_at_fire: number; fired_at?: string; rule_key?: string | null; source?: string | null }

async function fetchCurrentPrices(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const [bnR, bbR] = await Promise.allSettled([
    exchangeFetch('https://api.binance.com/api/v3/ticker/price', { cache: 'no-store', signal: AbortSignal.timeout(8_000) }),
    exchangeFetch('https://api.bybit.com/v5/market/tickers?category=linear', { cache: 'no-store', signal: AbortSignal.timeout(8_000) }),
  ]);
  if (bnR.status === 'fulfilled' && bnR.value.ok) {
    const data = await bnR.value.json() as Array<{ symbol: string; price: string }>;
    for (const item of data) {
      const coin = Object.entries(BINANCE_SYMS).find(([, s]) => s === item.symbol)?.[0];
      if (coin) out[coin] = parseFloat(item.price);
    }
  }
  if (bbR.status === 'fulfilled' && bbR.value.ok) {
    const data = await bbR.value.json() as { result?: { list?: Array<{ symbol: string; lastPrice: string }> } };
    for (const item of data.result?.list ?? []) {
      const coin = Object.entries(BYBIT_SYMS).find(([, s]) => s === item.symbol)?.[0];
      // bybitPriceFactor, not the raw lastPrice. 1000PEPEUSDT/1000BONKUSDT quote
      // per 1000 tokens, while price_at_fire is stored per token - so without
      // this the outcome maths compared two different units and produced
      // ±100,000% moves on those two coins.
      if (coin && out[coin] == null && item.lastPrice) {
        out[coin] = parseFloat(item.lastPrice) * bybitPriceFactor(coin);
      }
    }
  }
  return out;
}

/* THE PRICE AT THE TARGET TIME, FROM CANDLES (hunt D9). The outcome of an alert is what the price did a fixed time after it fired; the cron used to take the price at the moment it RAN, so a late run
   (an outage, a backlog past the row limit) stored a later price as the 24 h or 48 h outcome. Closes come from the 5-minute series (Binance spot, else Bybit linear) for targets within three days, the hourly
   series for older ones: one request per coin and series covering every due row of that coin (lib/outcomePriceAt.ts). A row whose series could not be read, or has no closed candle at its target, is left for
   the next run: it is never given another time's price. */
async function fetchKlines(coin: string, interval: KlineInterval, fromMs: number, toMs: number): Promise<Kline[] | null> {
  /* H3: ONE TRY PER VENUE. A Binance read that throws (refused, timed out) used to end in the shared catch and Bybit was never asked; now each venue has its own try. */
  const bn = BINANCE_SYMS[coin];
  if (bn) {
    try {
      const r = await exchangeFetch(`https://api.binance.com/api/v3/klines?symbol=${bn}&interval=${interval}&startTime=${fromMs}&endTime=${toMs}&limit=1000`, { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
      if (r.ok) {
        const raw = await r.json() as (string | number)[][];
        return raw.map(k => ({ startMs: Number(k[0]), close: parseFloat(String(k[4])) }));
      }
    } catch { /* Bybit is asked next */ }
  }
  const by = BYBIT_SYMS[coin];
  if (by) {
    try {
      const r = await exchangeFetch(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${by}&interval=${interval === '5m' ? '5' : '60'}&start=${fromMs}&end=${toMs}&limit=1000`, { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
      if (r.ok) {
        const d = await r.json() as { result?: { list?: string[][] } };
        const factor = bybitPriceFactor(coin);
        return (d.result?.list ?? []).map(k => ({ startMs: Number(k[0]), close: parseFloat(k[4]) * factor }));
      }
    } catch { /* a series that could not be read leaves its rows for the next run */ }
  }
  return null;
}

/* ONE VENUE'S CANDLES FOR A WINDOW (results are read from the same exchange as the entry, lib/outcomeVenue.ts). The symbols are the ones the entry's reader
   uses: the candle reader's (lib/ribbonCandles.ts venueSymbols, a coin outside the curated 50 from its universe row), and Bybit spot under the Binance symbol,
   as the alert route reads it. Null when the venue has no symbol for the coin, refused, or sent no candles: the next venue in the row's order is asked. */
async function fetchVenueKlines(venue: ResultVenue, coin: string, interval: KlineInterval, fromMs: number, toMs: number): Promise<Kline[] | null> {
  const universe = BINANCE_SYMS[coin] || BYBIT_SYMS[coin] ? undefined : coinRow(coin);
  const bn = BINANCE_SYMS[coin] ?? universe?.binance ?? undefined;
  const by = BYBIT_SYMS[coin] ?? universe?.bybit ?? undefined;
  const bybitInterval = interval === '5m' ? '5' : '60';
  try {
    if (venue === 'binance-futures' || venue === 'binance-spot') {
      if (!bn) return null;
      const base = venue === 'binance-futures' ? 'https://fapi.binance.com/fapi/v1/klines' : 'https://api.binance.com/api/v3/klines';
      const r = await exchangeFetch(`${base}?symbol=${bn}&interval=${interval}&startTime=${fromMs}&endTime=${toMs}&limit=${venue === 'binance-futures' ? 1500 : 1000}`, { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
      if (!r.ok) return null;
      const raw = await r.json() as (string | number)[][];
      const ks = raw.map(k => ({ startMs: Number(k[0]), close: parseFloat(String(k[4])) }));
      return ks.length > 0 ? ks : null;
    }
    if (venue === 'bybit-linear' || venue === 'bybit-spot') {
      const sym = venue === 'bybit-spot' ? bn : by;
      if (!sym) return null;
      const r = await exchangeFetch(`https://api.bybit.com/v5/market/kline?category=${venue === 'bybit-spot' ? 'spot' : 'linear'}&symbol=${sym}&interval=${bybitInterval}&start=${fromMs}&end=${toMs}&limit=1000`, { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
      if (!r.ok) return null;
      const d = await r.json() as { result?: { list?: string[][] } };
      const factor = venue === 'bybit-spot' ? 1 : symbolDenominationFactor(sym);   // the same factor the candle reader applies to a Bybit linear set
      const ks = (d.result?.list ?? []).map(k => ({ startMs: Number(k[0]), close: parseFloat(k[4]) * factor }));
      return ks.length > 0 ? ks : null;
    }
    /* OKX: the bars strictly older than `after`, newest first, at most OKX_MAX_LIMIT a call; the window of one group is at most a few hundred bars. */
    const inst = OKX_SYMS[coin];
    const bar = okxBarForBinanceInterval(interval);
    if (!inst || !bar) return null;
    const bars = Math.min(OKX_MAX_LIMIT, Math.ceil((toMs - fromMs) / STEP_MS[interval]) + 2);
    const r = await exchangeFetch(`https://www.okx.com/api/v5/market/candles?${okxCandlesParams(inst, bar, bars, toMs + STEP_MS[interval])}`, { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
    if (!r.ok) return null;
    const { candles, dropped } = parseOkxCandles(await r.json());
    if (dropped > 0 || candles.length === 0) return null;   // a half-broken window is refused, as the candle reader refuses it
    return candles.map(c => ({ startMs: c.time, close: c.close }));
  } catch {
    return null;   // refused or timed out: the next venue is asked
  }
}

/** The first venue in `venues` that gives candles for the window; the order before this change keeps its own reader (fetchKlines). */
async function fetchResultKlines(venues: readonly ResultVenue[], coin: string, interval: KlineInterval, fromMs: number, toMs: number): Promise<Kline[] | null> {
  if (venues === LEGACY_ORDER) return fetchKlines(coin, interval, fromMs, toMs);
  for (const venue of venues) {
    const ks = await fetchVenueKlines(venue, coin, interval, fromMs, toMs);
    if (ks) return ks;
  }
  return null;
}

export type PriceForRow = (row: FireRow) => number | null;
export type PriceLoader = (rows: FireRow[], hours: 24 | 48) => Promise<PriceForRow>;

/** Where a row's result is read (lib/outcomeVenue.ts): by its rule, its coin and the venue its entry recorded. */
function venuesFor(row: FireRow): readonly ResultVenue[] {
  const universe = BINANCE_SYMS[row.coin] || BYBIT_SYMS[row.coin] ? undefined : coinRow(row.coin);
  return resultVenues(row.rule_key, row.coin, row.source, { binance: !!(BINANCE_SYMS[row.coin] ?? universe?.binance), bybit: !!(BYBIT_SYMS[row.coin] ?? universe?.bybit) });
}

async function loadPriceAtTarget(rows: FireRow[], hours: 24 | 48): Promise<PriceForRow> {
  const now = Date.now();
  /* ONE READ PER COIN, SERIES AND VENUE ORDER: rows of one coin whose entries came from different markets are read from their own markets. */
  const keyOf = (row: FireRow, interval: KlineInterval) => `${row.coin}|${interval}|${venuesFor(row).join('>')}`;
  const groups = new Map<string, { coin: string; interval: KlineInterval; venues: readonly ResultVenue[]; lo: number; hi: number }>();
  for (const row of rows) {
    const t = outcomeTargetMs(row.fired_at, hours);
    if (t == null) continue;
    const interval = intervalFor(now, t);
    const key = keyOf(row, interval);
    const lo = t - 2 * STEP_MS[interval];
    const hi = t + STEP_MS[interval];
    const g = groups.get(key);
    if (!g) groups.set(key, { coin: row.coin, interval, venues: venuesFor(row), lo, hi }); else { g.lo = Math.min(g.lo, lo); g.hi = Math.max(g.hi, hi); }
  }
  const series = new Map<string, Kline[] | null>();
  const entries = [...groups.entries()];
  for (let i = 0; i < entries.length; i += 5) {
    await Promise.all(entries.slice(i, i + 5).map(async ([key, g]) => { series.set(key, await fetchResultKlines(g.venues, g.coin, g.interval, g.lo, g.hi)); }));
  }
  return row => {
    const t = outcomeTargetMs(row.fired_at, hours);
    if (t == null) return null;
    const interval = intervalFor(now, t);
    const ks = series.get(keyOf(row, interval));
    return ks ? closeAtOrBefore(ks, t, STEP_MS[interval]) : null;
  };
}

function outcomePct(dir: 'long' | 'short', entry: number, current: number): number {
  const raw = (current - entry) / entry * 100;
  return dir === 'long' ? raw : -raw;
}

// The two Supabase projects each hold their own copy of this function, named the
// same way the tables are (lib/tables.ts) - same pattern as lib/apiHealth.ts.
const RESOLVE_FN = process.env.NEXT_PUBLIC_APP_ENV === 'dev'
  ? 'lhq_dev_resolve_alert_outcomes'
  : 'lhq_resolve_alert_outcomes';

/* ROWS WAITING LONG PAST THEIR TIME (#1651, PM 2026-12-29). A row whose result market does not answer for its coin (RSI, squeeze and whales have one market
   only, lib/outcomeVenue.ts) is left for the next run, up to MAX_PRICED_AGE_MS. While the other coins resolve, the job stays ok, so it would wait unseen. A row
   whose target passed more than WAIT_ALARM_MS ago and that this run could not price is counted; the count and its coins go to their own health row
   (`alert-outcomes:waiting`), never to the job's heartbeat or its answer: the job still resolves everything else and answers as before. The read takes the
   oldest due rows first, so these rows are always in it; past 200 of them the batch is all of them and H3 below makes the job not ok anyway. */
export const WAIT_ALARM_MS = 6 * 3_600_000;
export interface Waiting { count: number; coins: string[] }

interface WindowResult { resolved: number; error?: string; waiting: Waiting }

/** The health row for the late rows: ok with none, not ok with the count and the coins (the first 20 named). */
export function waitingHealth(w: Waiting): { ok: boolean; detail: string } {
  if (w.count === 0) return { ok: true, detail: 'no row waiting more than 6 h past its time' };
  const named = w.coins.slice(0, 20).join(', ') + (w.coins.length > 20 ? ` and ${w.coins.length - 20} more` : '');
  return { ok: false, detail: `${w.count} rows waiting more than 6 h past their time: ${named}` };
}

/** The due rows this run could not price whose target passed more than WAIT_ALARM_MS before `nowMs`, with their coins. */
export function lateRows(due: readonly FireRow[], priced: ReadonlySet<number>, hours: 24 | 48, nowMs: number): Waiting {
  const late = due.filter(r => {
    if (priced.has(r.id)) return false;
    const t = outcomeTargetMs(r.fired_at, hours);
    return t != null && nowMs - t > WAIT_ALARM_MS;
  });
  return { count: late.length, coins: [...new Set(late.map(r => r.coin))].sort() };
}

/* H4: THE OLDEST DUE ROWS FIRST, AND ONLY ROWS THE CANDLES CAN STILL PRICE. One read per coin is 1,000 hourly candles (about 41 days), so a batch mixing a very old row with new ones could price neither end;
   oldest first keeps the backlog moving in order, and a row fired more than 40 days ago is left out (never given another time's price; not repaired here). */
const MAX_PRICED_AGE_MS = 40 * 24 * 3_600_000;

/* THE DATABASE SURFACE THIS ROUTE ACTUALLY USES, named so it can be doubled.
 *
 * Deliberately NOT `SupabaseClient`: a test double for the full client is not
 * writable in a few lines, and every branch below - an unreadable table, a
 * failing RPC, one window failing while the other succeeds - can only be forced
 * by controlling what the database returns. QA spiked the alternative first:
 * `node:test`'s `mock.module` works, but only behind
 * `--experimental-test-module-mocks`, which would put an unstable Node flag
 * under every test in the repo to buy one route's coverage.
 *
 * So the dependency is injected instead, the same move that made
 * `decideSnapshot` testable in #1404: take the collaborator as an argument with
 * a real default, and the call sites do not change. A double implements four
 * chained methods and `rpc`. */
export interface ResolverDb {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: boolean): {
        gte(column: string, value: string): {
          lte(column: string, value: string): {
            order(column: string, options: { ascending: boolean }): {
              limit(n: number): PromiseLike<{ data: unknown; error: { message: string } | null }>;
            };
          };
        };
      };
    };
  };
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export async function resolveWindow(
  hours: 24 | 48,
  prices: Record<string, number>,
  db: ResolverDb = getSupabaseAdmin() as unknown as ResolverDb,
  loadPrices?: PriceLoader,
): Promise<WindowResult> {
  const admin    = db;
  const resCol   = hours === 24 ? 'resolved_24h'    : 'resolved_48h';
  const cutoff   = new Date(Date.now() - hours * 3_600_000).toISOString();
  const floor    = new Date(Date.now() - MAX_PRICED_AGE_MS).toISOString();

  /* THE READ'S ERROR IS HANDLED, not dropped - the same rule as the RPC below,
   * and for the same reason this PR exists (QA's review of #1384).
   *
   * Destructuring only `data` made an unreadable table indistinguishable from a
   * quiet hour: `rows` comes back null, `updates` is empty, the function returns
   * `{ resolved: 0 }` with no error, and the route answers 200 with
   * `{ ok: true, resolved24h: 0, resolved48h: 0 }`. That is exactly the defect
   * named forty lines below about the loop this replaced - "ignored every update
   * error and counted the row as resolved anyway" - surviving on the read path
   * while being fixed on the write path.
   *
   * Returned rather than thrown so it travels the route's existing failure
   * machinery: `runResolve` collects it into `errors`, and the handler answers
   * 500 with `ok: false`, which is what makes the hourly n8n execution show the
   * failure instead of a green tick over a resolver that resolved nothing. */
  const { data: rows, error: readError } = await admin
    .from(T.alert_fires)
    .select('id, coin, dir, price_at_fire, fired_at, rule_key, source')
    .eq(resCol, false)
    .gte('fired_at', floor)
    .lte('fired_at', cutoff)
    .order('fired_at', { ascending: true })
    .limit(200);
  if (readError) {
    console.error(`[alert-outcomes/resolve] ${hours}h read of ${T.alert_fires} failed:`, readError.message);
    return { resolved: 0, error: `${hours}h read: ${readError.message}`, waiting: { count: 0, coins: [] } };
  }

  const updates: Array<{ id: number; price: number; pct: number }> = [];
  const due = (rows ?? []) as FireRow[];
  /* With a loader (production) the price is the one at fired_at + the window; without one (a test double) it is the live price, as before. */
  const priceFor: PriceForRow = loadPrices ? await loadPrices(due, hours) : row => prices[row.coin] ?? null;
  for (const row of due) {
    const current = priceFor(row);
    if (current == null) continue; // no price for this row's target time (or none live) - retried on the next cron tick
    updates.push({ id: row.id, price: current, pct: outcomePct(row.dir, row.price_at_fire, current) });
  }
  const waiting = lateRows(due, new Set(updates.map(u => u.id)), hours, Date.now());
  /* H3: ROWS DUE AND NONE PRICED IS NOT A QUIET HOUR (both venues refusing the candles looked exactly like nothing due): it is reported, so the job reads not ok; the rows stay for the next run. */
  if (waiting.count > 0) return { resolved: updates.length, error: `${hours}h: ${waiting.count} rows late`, waiting };
  if (updates.length === 0) return due.length > 0 ? { resolved: 0, error: `${hours}h: ${due.length} rows due, none could be priced`, waiting } : { resolved: 0, waiting };

  // #1282: ONE round trip per window. This used to be a PATCH per row, awaited
  // in a loop - up to 200 sequential writes per window, the two windows side by
  // side, which is where the hourly multi-second stalls came from. Each row
  // carries its own price and outcome, so a bulk PATCH (one payload per filter)
  // cannot express it; the RPC is an UPDATE ... FROM over the array, guarded
  // with `not resolved_Nh` so an overlapping or retried run cannot overwrite an
  // outcome that is already resolved. See 20260919a_resolve_alert_outcomes_batch.sql.
  //
  // A failure is LOGGED and RETURNED, not swallowed: the loop this replaces
  // ignored every update error and counted the row as resolved anyway. On error
  // no row is counted, all of them stay unresolved, and the next tick retries.
  const { data, error } = await admin.rpc(RESOLVE_FN, { p_hours: hours, p_rows: updates });
  if (error) {
    console.error(`[alert-outcomes/resolve] ${hours}h batch update failed (${RESOLVE_FN}):`, error.message);
    return { resolved: 0, error: `${hours}h: ${error.message}`, waiting };
  }
  // The function returns the rows it actually resolved (rows already resolved
  // by an overlapping run are skipped by its guard, so this can be < updates.length).
  return { resolved: typeof data === 'number' ? data : 0, waiting };
}

export interface ResolveDeps {
  db?: ResolverDb;
  fetchPrices?: () => Promise<Record<string, number>>;
  /** The price at each row's target time. Production reads candles; a run with an injected `db` (a test) keeps the live price unless it passes one. */
  loadPrices?: PriceLoader;
}

export async function runResolve(deps: ResolveDeps = {}): Promise<{ resolved24h: number; resolved48h: number; errors: string[]; waiting?: Waiting }> {
  const { db, fetchPrices = fetchCurrentPrices } = deps;
  const loadPrices: PriceLoader | undefined = deps.loadPrices ?? (db ? undefined : loadPriceAtTarget);
  const prices = await fetchPrices();

  /* NO PRICES AT ALL IS A FAILURE, not a quiet hour.
   *
   * `fetchCurrentPrices` swallows both upstreams with Promise.allSettled, so
   * Binance and Bybit both being down returns an empty map - and then every row
   * is skipped by the `current == null` guard below, the run resolves zero, and
   * the route answers 200. A resolver that cannot reach a single price looked
   * exactly like an hour with nothing due. That is the same defect this PR
   * exists to remove, one level up from the read error.
   *
   * An empty map is unambiguous: it is not "this coin has no price", it is "no
   * coin has a price", which cannot happen while either exchange is answering.
   * Reported as an error so the handler's 500 carries it, and the windows are
   * skipped because nothing could resolve without prices anyway. */
  if (Object.keys(prices).length === 0) {
    console.error('[alert-outcomes/resolve] no prices from either exchange - nothing can resolve this run');
    return { resolved24h: 0, resolved48h: 0, errors: ['no prices: both Binance and Bybit failed or returned nothing'] };
  }

  const [w24, w48] = await Promise.all([
    resolveWindow(24, prices, db, loadPrices),
    resolveWindow(48, prices, db, loadPrices),
  ]);
  const errors = [w24.error, w48.error].filter((e): e is string => !!e);
  /* the late rows of both windows, kept apart from `errors`: they never make the job fail */
  const waiting: Waiting = { count: w24.waiting.count + w48.waiting.count, coins: [...new Set([...w24.waiting.coins, ...w48.waiting.coins])].sort() };
  return { resolved24h: w24.resolved, resolved48h: w48.resolved, errors, waiting };
}

export async function GET(req: Request) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  /* WHAT A 200 MEANS ON THIS ROUTE, stated once because three separate defects
   * in this file came from not having said it:
   *
   *     200 means the work was done. Anything that stopped the work from being
   *     done is a non-2xx, even when nothing threw.
   *
   * "Nothing was due" is work done - zero rows needed resolving and zero were
   * resolved, which is a true success and must stay 200. "The table could not be
   * read", "no exchange answered" and "we ran out of time" are all the work NOT
   * being done, and each one used to answer 200 with a cheerful zero.
   *
   * Same 28s safety net as the other cron routes - never exceed Render's 30s
   * limit - but it now answers 503. Before this, a resolver that had become too
   * slow to finish reported success every hour while resolving less and less,
   * and the n8n execution history showed an unbroken run of green. 503 rather
   * than 500: the work did not fail, it did not fit, and a retry is the right
   * response. */
  let timerId: ReturnType<typeof setTimeout>;
  const timeout = new Promise<NextResponse>(res => {
    timerId = setTimeout(() => res(NextResponse.json(
      { ok: false, error: 'timeout', note: 'exceeded 28s - some rows unresolved, retried next run' },
      { status: 503 },
    )), 28_000);
  });
  const result = await Promise.race([runResolve(), timeout]);
  clearTimeout(timerId!);
  /* A HEARTBEAT AT EVERY RUN, also when nothing was due (lib/scheduledJobs.json): /api/health reports its age, so a scheduler that stopped calling this route is seen although the site is healthy. */
  if ('resolved24h' in result) reportHealth('alert-outcomes', 'market', result.errors.length === 0, `${result.resolved24h + result.resolved48h} resolved, ${result.errors.length} errors`, result.resolved24h + result.resolved48h);   /* ok = the pass finished and the database answered; a price that could not be read leaves its rows for the next run and is not an error */
  else reportHealth('alert-outcomes', 'market', false, 'timeout');
  /* ITS OWN ROW, NOT THE HEARTBEAT: rows waiting long past their time make `alert-outcomes:waiting` not ok; the job's heartbeat, its answer and the rest of the run are untouched. */
  if ('resolved24h' in result && result.waiting) {
    const h = waitingHealth(result.waiting);
    reportHealth('alert-outcomes:waiting', 'market', h.ok, h.detail, result.waiting.count);
  }
  // A failed window returns 500, not 200. The loop this replaced ignored every
  // update error and answered ok:true regardless, so a resolver that had stopped
  // resolving looked exactly like a healthy one - "unknown reads as fine". With a
  // 5xx the hourly n8n workflow's execution (docs/INFRASTRUCTURE.md) shows the
  // failure. The body still carries `ok: false` and `errors`, and the counts of
  // whatever did resolve (a window that succeeded is not rolled back; the failed
  // one's rows stay unresolved and the next tick retries them).
  if ('resolved24h' in result) {
    const { errors, ...counts } = result;
    return NextResponse.json(
      { ok: errors.length === 0, ...counts, ...(errors.length ? { errors } : {}) },
      { status: errors.length ? 500 : 200 },
    );
  }
  return result;
}
