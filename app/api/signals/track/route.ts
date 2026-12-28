import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { CoinId, BINANCE_SYMS, BYBIT_SYMS } from '@/lib/coins';
import { detectEMASignals, DEFAULT_FILTER_PARAMS, OHLCV } from '@/lib/strategyCore';
import { checkCronAuth } from '@/lib/cronAuth';
import { exchangeFetch } from '@/lib/exchangeGuard';
import { firstVenueThatAnswers } from '@/lib/venueFallback';
import { reportHealth, healthError } from '@/lib/apiHealth';
import { catchUpFloor } from '@/lib/signalCatchUp';
import { CLOSE_SKEW_MS, dropForming } from '@/lib/candles';
import { isMissingColumnError } from '@/lib/journalStats';
import { selectAllRows } from '@/lib/selectAllRows';
import * as Sentry from '@sentry/nextjs';

export const dynamic = 'force-dynamic';

// Live outcome tracking - majors only, 1h + 4h, using the default (raw signal) filter
// validated in the backtest. Runs on a schedule: detects newly-confirmed EMA Ribbon signals using
// the exact same shared detectEMASignals core the Arena chart and backtest engine use,
// logs them, then checks previously-logged open signals against current price to
// resolve win/loss. See app/backtest for the historical validation this complements.

const TRACKED_COINS: CoinId[] = ['btc', 'eth', 'sol', 'xrp', 'bnb', 'ltc', 'bch', 'ada'];
const TRACKED_TFS = ['1h', '4h'] as const;

const TF_BN: Record<string, string> = { '1h': '1h', '4h': '4h' };
const TF_BY: Record<string, string> = { '1h': '60', '4h': '240' };
const TF_MS: Record<string, number> = { '1h': 3_600_000, '4h': 4 * 3_600_000 };

async function fetchBinanceFuturesKlines(sym: string, interval: string, limit: number): Promise<OHLCV[]> {
  const r = await exchangeFetch(
    `https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=${interval}&limit=${limit}`,
    { signal: AbortSignal.timeout(12_000) },
  );
  if (!r.ok) throw new Error(`Binance klines ${r.status}`);
  const raw = await r.json() as (string | number)[][];
  return raw.map(k => ({ time: +k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
}

async function fetchBybitKlines(sym: string, interval: string, limit: number): Promise<OHLCV[]> {
  const r = await exchangeFetch(
    `https://api.bybit.com/v5/market/kline?category=linear&symbol=${sym}&interval=${interval}&limit=${limit}`,
    { signal: AbortSignal.timeout(12_000) },
  );
  if (!r.ok) throw new Error(`Bybit klines ${r.status}`);
  const d = await r.json() as { result?: { list?: string[][] } };
  const list = [...(d?.result?.list ?? [])].reverse();
  return list.map(k => ({ time: +k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
}

/* THE THIRD CALL SITE OF THE #1263 SHAPE. This read:
 *
 *     if (bnSym) return fetchBinanceFuturesKlines(...);
 *     if (bySym) return fetchBybitKlines(...);
 *
 * which is not a fallback. The first branch returns on success AND throws on failure, so the Bybit
 * line was reachable only for a coin Binance does not list - the one case where it is not a fallback.
 * lib/venueFallback.ts's own header names this shape and the two call sites already converted
 * (useEMAStrategy, backtestEngine); this route was the third and was missed.
 *
 * MEASURED, because "has a fallback now" is worth less than how much of the route it covers: all 8 of
 * the 8 TRACKED_COINS carry BOTH a Binance and a Bybit symbol, so 100% of this route's fetches were
 * single-venue and all 8 gain a second one. There is no coin here for which this changes nothing. */
const FAILOVER_REPORT_EVERY_MS = 60 * 60_000;
const lastFailoverReportAt = new Map<string, number>();
async function fetchOHLCV(coin: CoinId, tf: string, limit: number): Promise<OHLCV[]> {
  const bnSym = BINANCE_SYMS[coin];
  const bySym = BYBIT_SYMS[coin];
  return firstVenueThatAnswers<OHLCV[]>([
    bnSym ? { venue: 'Binance futures', run: () => fetchBinanceFuturesKlines(bnSym, TF_BN[tf], limit) } : null,
    bySym ? { venue: 'Bybit',           run: () => fetchBybitKlines(bySym, TF_BY[tf], limit) } : null,
  ], `${coin}/${tf}`, (failed, _err, next) => {
    /* THE FAILOVER IS COUNTED (#1651): 'intermittent' becomes a rate. FIXED TEXT, tags only for the two venue names: nothing from the request, the coin or the error body leaves the process. */
    /* ONCE AN HOUR PER PAIR (#1651 triage): one outage sent 160 events and the error tracker's plan holds 1,000 a month. Every failover is still a log line. */
    console.warn(`[signals-track] venue failover: ${failed} -> ${next}`);
    const key = `${failed}>${next}`;
    const now = Date.now();
    if (now - (lastFailoverReportAt.get(key) ?? 0) < FAILOVER_REPORT_EVERY_MS) return;
    lastFailoverReportAt.set(key, now);
    Sentry.captureMessage('signals-track venue failover', { level: 'warning', tags: { route: 'signals-track', failed, next } });
  });
}

interface OpenRow {
  id: number; coin: string; tf: string; dir: 'long' | 'short';
  entry_price: number; sl: number; tp: number; signal_time: string; entry_time?: string | null;
}

async function runTracking(): Promise<{ logged: string[]; resolved: string[]; errors: string[] }> {
  const admin = getSupabaseAdmin();
  const logged: string[] = [];
  const resolved: string[] = [];
  const errors: string[] = [];

  // 1. Detect + log newly-confirmed signals
  for (const coin of TRACKED_COINS) {
    for (const tf of TRACKED_TFS) {
      try {
        /* M5 (PM's review, 2026-12-25): only CLOSED candles may log a signal; the forming one can still change and undo the cross. */
        const candles = dropForming(await fetchOHLCV(coin, tf, 500), TF_MS[tf], Date.now() - CLOSE_SKEW_MS);
        /* TOO FEW CANDLES IS UNKNOWN, NOT 'NO SIGNAL' (#1651): a venue that answers with an empty or short list used to fall through here exactly like a market with nothing to report, so the health row read healthy. It is counted as a failure of the pass for that coin/timeframe. */
        if (candles.length < 60) { errors.push(`${coin}/${tf}: only ${candles.length} candles, no read`); continue; }
        /* RULE CHANGE, 2026-12-26 (branch fix/arena-late-and-missing-marks): from this date no chased ribbon signal is logged (lib/chaseGuard.ts, more than
           3 ATR(14) from the 12-candle extreme); it counts as given and is only hidden, so the marks before and after it are unchanged. Rows written before
           that date stay as they are: the track record before and after it are two series, not one. */
        const { signalLongs, signalShorts } = detectEMASignals(candles, tf, DEFAULT_FILTER_PARAMS);
        const confirmed = [...signalLongs, ...signalShorts].sort((a, b) => a.timestamp - b.timestamp);
        if (confirmed.length === 0) continue;

        /* EVERY CONFIRMATION SINCE THE LAST ONE LOGGED, not only the latest (hunt D8): two signals in the window, or a cron outage, no longer leave signals that fired but are in no table.
           The floor is just after the last signal logged for this coin and timeframe (never more than 48 candles back); with none logged it is two candles, as before, so a first
           run does not backfill the fetched window. The (coin,tf,dir,signal_time) unique constraint rejects any the table already holds. A failed read of the last one falls back to two candles. */
        const { data: lastRow } = await admin.from(T.live_signals).select('signal_time').eq('coin', coin).eq('tf', tf).order('signal_time', { ascending: false }).limit(1);
        const lastMs = lastRow?.[0]?.signal_time ? Date.parse(lastRow[0].signal_time as string) : null;
        const floor = catchUpFloor(lastMs, Date.now(), TF_MS[tf]);

        /* ONE REQUEST PER COIN AND TIMEFRAME, AND A SIGNAL THE TABLE ALREADY HOLDS IS SKIPPED BY THE DATABASE, NOT REFUSED (PM 2026-12-17, #1185 AUD-19, the 409s of #1282).
           It was one INSERT per signal, and the (coin,tf,dir,signal_time) unique constraint answered "409 Conflict" to each one it already held: on prod, in a day, 23 of 30 inserts were 409s, at every
           15-minute tick (:03 :18 :33 :48) while a signal stayed in the window, and every one was a line in the database log for a thing that was working as designed. This is INSERT ... ON CONFLICT DO NOTHING
           (resolution=ignore-duplicates): a held signal is skipped quietly, nothing is lost and nothing is written twice. `.select()` returns only the rows that were really written, so `logged`
           counts those, not the attempts. A real failure (not a duplicate) used to be swallowed with the duplicates; it is reported now. */
        let fresh = confirmed.filter(x => x.timestamp >= floor);
        /* BUY AND SELL ALTERNATE (owner's order 2026-12-28, lib/strategyCore.ts detectEMASignals): the oldest signal in these 500 candles has none before it
           here to be checked against, so when it is about to be logged the long set is read once and the ribbon worked out on it; a signal it does not give
           (a repeat of the last direction) is not logged, as the chart hides it. A failed long read logs as before. */
        if (fresh.length > 0 && fresh[0] === confirmed[0]) {
          const long = dropForming(await fetchOHLCV(coin, tf, 1500).catch(() => [] as typeof candles), TF_MS[tf], Date.now() - CLOSE_SKEW_MS);
          if (long.length > candles.length) {
            const again = detectEMASignals(long, tf, DEFAULT_FILTER_PARAMS);
            const given = [...again.signalLongs, ...again.signalShorts];
            const first = fresh[0];
            if (!given.some(x => x.timestamp === first.timestamp && x.dir === first.dir)) fresh = fresh.slice(1);
          }
        }
        if (fresh.length > 0) {
          /* M5: the ENTRY is the confirmation close (the fill candle), later than the cross; its time is stored so the outcome is judged only after it. */
          const rowsOf = (withEntry: boolean) => fresh.map(sig => ({
            coin, tf, dir: sig.dir,
            entry_price: sig.entryPrice, sl: sig.sl, tp: sig.tp,
            signal_time: new Date(sig.timestamp).toISOString(),
            ...(withEntry && candles[sig.fillIndex] ? { entry_time: new Date(candles[sig.fillIndex].time).toISOString() } : {}),
            anti_chop_enabled: true,
          }));
          let { data: written, error: insErr } = await admin.from(T.live_signals)
            .upsert(rowsOf(true), { onConflict: 'coin,tf,dir,signal_time', ignoreDuplicates: true })
            .select('dir');
          // Before migration 20261225j is applied the column does not exist yet: the row is written without it, as before.
          if (insErr && isMissingColumnError(insErr)) {
            ({ data: written, error: insErr } = await admin.from(T.live_signals)
              .upsert(rowsOf(false), { onConflict: 'coin,tf,dir,signal_time', ignoreDuplicates: true })
              .select('dir'));
          }
          if (insErr) errors.push(`${coin}/${tf}: log signals: ${healthError(insErr.message)}`);
          else for (const r of written ?? []) logged.push(`${coin}/${tf}/${r.dir}`);
        }
      } catch (err) {
        errors.push(`${coin}/${tf}: ${String(err)}`);
      }
    }
  }

  // 2. Resolve open signals against current price action
  /* M5: every open signal, in pages (one answer stops at 1,000 rows), with its entry time when the column exists. */
  let openSignals: unknown[] | null; let openErr: unknown;
  ({ data: openSignals, error: openErr } = await selectAllRows('track:open-signals', 'id', () => admin
    .from(T.live_signals)
    .select('id, coin, tf, dir, entry_price, sl, tp, signal_time, entry_time')
    .eq('outcome', 'open')));
  if (openErr && isMissingColumnError(openErr as { code?: string; message?: string })) {
    ({ data: openSignals, error: openErr } = await selectAllRows('track:open-signals', 'id', () => admin
      .from(T.live_signals)
      .select('id, coin, tf, dir, entry_price, sl, tp, signal_time')
      .eq('outcome', 'open')));
  }
  // A failed read of the open signals is not 'no open signals' either: nothing was resolved because nothing could be read.
  if (openErr) errors.push(`open signals: ${healthError(String((openErr as { message?: unknown }).message ?? openErr))}`);

  // Each signal resolves independently (different coin/tf/id) - run them
  // concurrently instead of one sequential DB round-trip after another.
  await Promise.all(((openSignals ?? []) as OpenRow[]).map(async sig => {
    try {
      const candles = await fetchOHLCV(sig.coin as CoinId, sig.tf, 500);
      // M5: judged only on candles AFTER the entry (the fill candle); a row logged before the column existed keeps signal_time.
      const sinceTime = new Date(sig.entry_time ?? sig.signal_time).getTime();
      const forward = candles.filter(c => c.time > sinceTime);

      for (const c of forward) {
        const hitSL = sig.dir === 'long' ? c.low <= sig.sl : c.high >= sig.sl;
        const hitTP = sig.dir === 'long' ? c.high >= sig.tp : c.low <= sig.tp;
        // Conservative same-candle tie-break, same rule as the backtest engine.
        if (hitSL) {
          await admin.from(T.live_signals).update({
            outcome: 'loss', exit_price: sig.sl, exit_time: new Date(c.time).toISOString(), r_multiple: -1,
          }).eq('id', sig.id);
          resolved.push(`${sig.coin}/${sig.tf} LOSS`);
          break;
        }
        if (hitTP) {
          const riskDist   = Math.abs(sig.entry_price - sig.sl);
          const rewardDist = Math.abs(sig.tp - sig.entry_price);
          const r = riskDist > 0 ? rewardDist / riskDist : 0;
          await admin.from(T.live_signals).update({
            outcome: 'win', exit_price: sig.tp, exit_time: new Date(c.time).toISOString(), r_multiple: r,
          }).eq('id', sig.id);
          resolved.push(`${sig.coin}/${sig.tf} WIN`);
          break;
        }
      }
    } catch (err) {
      errors.push(`resolve #${sig.id}: ${String(err)}`);
    }
  }));

  /* THE PASS REPORTED NOTHING, SO AN OUTAGE HERE WAS INVISIBLE. Every failure above is swallowed into
   * `errors` and the route answers `ok: true` either way, so a run where all 16 coin/timeframe fetches
   * failed and a run that worked perfectly are the same 200 to the scheduler. /ops had no row for this
   * route to show otherwise.
   *
   * ONE report per pass, not per coin: 8 coins x 2 timeframes plus the resolve leg would be up to 16
   * writes an hour for one logical outcome, which is the waste lib/apiHealth's own coalescing comment
   * was written about. `ok` is false on ANY error rather than only on a total failure - a partial
   * outage that silently stops logging half the coins is exactly what this is for, and shouldWrite's
   * throttle already bounds how often that can write.
   *
   * The HTTP body is deliberately unchanged: it already returns `errors`, and flipping its status
   * would change what the external scheduler (cron-job.org, see docs/INFRASTRUCTURE.md) alerts on. */
  reportHealth(
    'signals-track', 'market', errors.length === 0,
    errors.length === 0
      ? `${logged.length} logged, ${resolved.length} resolved`
      : `${errors.length} failed - ${healthError(errors[0])}`,
    logged.length + resolved.length,
  );

  return { logged, resolved, errors };
}

export async function GET(req: Request) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Safety net - never exceed Render's 30s request limit, same pattern as the
  // Telegram alert route.
  let timerId: ReturnType<typeof setTimeout>;
  const timeout = new Promise<NextResponse>(res => {
    timerId = setTimeout(() => {
      // A pass cut off at the ceiling is an unknown pass, not a clean one: say so on /ops (the HTTP body stays as it was for the scheduler).
      reportHealth('signals-track', 'market', false, 'pass hit the 28 s ceiling, some checks skipped');
      res(NextResponse.json({ ok: true, note: 'timeout - some checks skipped' }));
    }, 28_000);
  });
  const result = await Promise.race([runTracking(), timeout]);
  clearTimeout(timerId!);
  if ('logged' in result) return NextResponse.json({ ok: true, ...result });
  return result;
}
