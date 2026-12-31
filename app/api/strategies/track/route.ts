import { exchangeFetch } from '@/lib/exchangeGuard';
import { NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { reportHealth } from '@/lib/apiHealth';
import { getClosedCandles, type EMASignalTF } from '@/lib/ribbonCandles';
import { persistAlertFires, type FireForOutcome, type FireLogTally } from '@/lib/alertOutcomes';
import { replayIndexes, mergedWithEarlier, rotationStart } from '@/lib/strategyReplay';
import { STRATEGIES } from '@/lib/strategies';
import { candlesWanted } from '@/lib/strategies/types';
import { TF_MS } from '@/lib/candles';
import { BINANCE_SYMS } from '@/lib/coins';
import { ALTERNATE_LOOKBACK, missingData, sharedRawCache, shownResult, type WalkOptions } from '@/lib/strategyAlternate';
import { liveFor } from '@/lib/arenaStrategyServer';

export const dynamic = 'force-dynamic';

/* THE ARENA STRATEGY FIRE LOG (owner-requested, 2026-11-14): every strategy on every tracked coin and logged timeframe is evaluated on CLOSED candles, and a fresh
 * buy/sell is written to lhq_alert_fires as `strat_<id>_<tf>` so the existing 24 h / 48 h resolver prices it. This is how a strategy earns a measured hit rate;
 * until then the card claims none. Run on a schedule, every 15 min (cron-job.org, owner's account): a re-detection of the same signal is deduplicated by
 * persistAlertFires (two candles of the strategy's own timeframe), so extra ticks are harmless.
 *
 * TWO LIMITS THAT USED TO BE MISSING (hunt S1 and S2, PM picks 2026-12-10):
 *  - A TIME BUDGET. About 312 evaluations run one after another and the fires were stored once at the very end, so a slow run that the scheduler gave up on stored nothing and never reported its health. Now a unit's
 *    fires are stored as soon as it is evaluated, the walk stops when the budget is spent, and the health row is written either way (a cut run reads as NOT ok). The walk starts at a different unit each minute
 *    (rotationStart) so a run that is always cut does not always drop the same units.
 *  - EVERY RECENT CLOSED CANDLE, not only the newest (lib/strategyReplay.ts): a 5m strategy on a 15-minute schedule saw one candle in three. *
 * RULE CHANGE, 2026-12-26 (branch fix/arena-late-and-missing-marks): from this date no chased signal is logged (lib/chaseGuard.ts: a Buy more than 3 ATR(14) above
 * the 12-candle low, a Sell the mirror; 4 ATR for liq_sweep_mss, bb_squeeze and ny_open_breakout). Rows written before it are left as they are, so the log
 * before and after that date are two series and must not be compared as one. */

/** The whole pass stops starting new units after this long. A unit in flight can still take its own read timeouts, so this sits well under the scheduler's limit. */
const BUDGET_MS = 20_000;

/** ROW 212: the longest one wait inside a unit may take (its candles, the BTC candles, the taker klines). Past it the unit is put aside, not waited for. */
const UNIT_READ_LIMIT_MS = 4_000;

/** A wait that passed UNIT_READ_LIMIT_MS: which read, and how long it had taken. Fields declared and assigned (no parameter properties: Node's type
 *  stripping refuses them, lib/pool.ts). */
class SlowRead extends Error {
  what: string;
  ms: number;
  constructor(what: string, ms: number) { super(`slow read: ${what} ${ms} ms`); this.what = what; this.ms = ms; }
}

/** `p`, or a SlowRead once UNIT_READ_LIMIT_MS has passed. `p` itself is not cancelled: a candle read goes on and fills the shared set for the next
 *  caller; its late failure is swallowed here so it is never an unhandled rejection. */
async function withinLimit<T>(p: Promise<T>, what: string): Promise<T> {
  const t0 = Date.now();
  p.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new SlowRead(what, Date.now() - t0)), UNIT_READ_LIMIT_MS); });
  try { return await Promise.race([p, limit]); } finally { clearTimeout(timer); }
}

const sumTally = (a: FireLogTally, b: FireLogTally): FireLogTally => ({ attempted: a.attempted + b.attempted, deduped: a.deduped + b.deduped, stored: a.stored + b.stored, failed: a.failed + b.failed });


const TRACKED_COINS = ['btc', 'eth', 'sol', 'xrp', 'bnb', 'ltc', 'bch', 'ada'] as const;

export async function GET(req: Request) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const startedAt = Date.now();
  const errors: string[] = [];
  let evaluated = 0;
  let tally: FireLogTally = { attempted: 0, deduped: 0, stored: 0, failed: 0 };

  const units: Array<{ def: (typeof STRATEGIES)[number]; tf: string; coin: (typeof TRACKED_COINS)[number] }> = [];
  for (const def of STRATEGIES) {
    for (const tf of def.logTfs) {
      if (!TF_MS[tf]) continue;
      for (const coin of TRACKED_COINS) units.push({ def, tf, coin });
    }
  }
  const start = rotationStart(startedAt, units.length);
  let done = 0;

  type Unit = (typeof units)[number];
  /** One unit: its reads (each within UNIT_READ_LIMIT_MS, a SlowRead past it), the replay and the store. Errors are pushed; a slow read is thrown. */
  const evalUnit = async ({ def, tf, coin }: Unit): Promise<void> => {
    const tfMs = TF_MS[tf];
    {
      /* THE ONE SHARED SET (lib/ribbonCandles.ts getClosedCandles): the same closed array the AI read and the alerts read for this coin and timeframe, and the venue it came from, written on every fire. */
      const wanted = candlesWanted(def, tfMs, Date.now());
      /* the strategy's own window plus the walk back of the alternation (lib/strategyAlternate.ts) */
      const set = await withinLimit(getClosedCandles({ coin, tf: tf as EMASignalTF, limit: wanted + ALTERNATE_LOOKBACK }), `${coin} ${tf}`);
      const closed = set?.candles ?? [];
      /* TOO FEW CANDLES IS UNKNOWN, NOT 'NO SIGNAL': counted as a failure of the pass, so the health row cannot read healthy on a silent venue. */
      if (closed.length < def.minCandles) { errors.push(`${def.id}/${coin}/${tf}: only ${closed.length} candles`); return; }
      const btcAll = def.needsBtc && coin !== 'btc' ? (await withinLimit(getClosedCandles({ coin: 'btc', tf: tf as EMASignalTF, limit: wanted + ALTERNATE_LOOKBACK }), `btc ${tf} (for ${coin})`))?.candles : undefined;
      /* NO BTC READ IS UNKNOWN, NOT 'NO SIGNAL': a strategy that needs BTC is not evaluated for this coin when BTC came back short. */
      if (def.needsBtc && coin !== 'btc' && (btcAll?.length ?? 0) < 60) { errors.push(`${def.id}/${coin}/${tf}: no BTC candles`); return; }
      /* A strategy that reads taker volume gets it from Binance futures klines for the coin (the split exists only there); a coin without it is skipped, not counted as 'no signal'. */
      let taker: Map<number, { buy: number; sell: number }> | undefined;
      if (def.needsTaker) {
        const sym = (BINANCE_SYMS as Record<string, string | undefined>)[coin];
        if (!sym) return;
        /* Its own read, not the shared set: the same limit, and the request itself is cut a second after it so nothing is left hanging. */
        const raw = await withinLimit((async () => {
          const res = await exchangeFetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=${tf}&limit=${Math.min(1500, wanted + ALTERNATE_LOOKBACK)}`, { cache: 'no-store', signal: AbortSignal.timeout(UNIT_READ_LIMIT_MS + 1_000) });
          if (!res.ok) return res.status;
          return (await res.json()) as (string | number)[][];
        })(), `taker ${coin} ${tf}`);
        if (typeof raw === 'number') { errors.push(`${def.id}/${coin}/${tf}: taker klines ${raw}`); return; }
        taker = new Map(raw.map(k => [+k[0], { buy: +k[9], sell: +k[5] - +k[9] }] as const));
        /* A TAKER READ THAT DOES NOT COVER THE CANDLES IS A FAILED READ (PM, 2026-12-28): fewer rows than candles, or none for the first candle a walk can need,
           would read as "no data" on the older candles, which ends a walk early and could let a repeat look new. The unit is skipped in this run. */
        if (taker.size < closed.length || !taker.has(closed[0].time)) { errors.push(`${def.id}/${coin}/${tf}: taker klines cover ${taker.size} of ${closed.length} candles`); return; }
      }
      /* the live funding and open interest of a live-data strategy (see below), read with the unit's other reads so the unit counts as evaluated only after it */
      const live = def.needsLive ? await withinLimit(liveFor(coin, tf as EMASignalTF), `live ${coin} ${tf}`) : null;
      evaluated++;
      /* EVERY RECENT CLOSED CANDLE, OLDEST FIRST (S2): the detector runs over the candles up to each one. A fire is dated at the close of the candle it was seen on, at that candle's close price, so its 24 h / 48 h
         outcome is measured from the right moment, and one signal that stays current for several candles is logged once. */
      const fires: FireForOutcome[] = [];
      const seenIds = new Set<string>();
      const stored: Array<{ dir: string; at: number }> = [];
      /* EACH CUT-OFF ON THE STRATEGY'S OWN WINDOW (the newest `wanted` candles ending there), as the page reads it; ALTERNATE (owner's order 2026-12-28):
         a signal in the same direction as the one before it is not logged (lib/strategyAlternate.ts). The walk gives the thread back as it goes, and the
         units run one after another, so one walk at a time. */
      const ctxAt = (k: number) => ({ coin, tf, tfMs, historyComplete: k + 1 - wanted <= 0 ? set?.historyEnded === true : false, btcCandles: btcAll?.filter(c => c.time <= closed[k].time), taker });
      /* No reader waits on the fire log, so its walk runs until the pass's own budget; a walk cut by it stores NOTHING for that signal, which the next run
         decides (a wrong row in the log is worse than a late one). The answers walked so far are kept (sharedRawCache), so the next run goes on from there. */
      /* A LIVE-DATA STRATEGY (funding_oi_squeeze; row 240, PM 2026-12-28) IS LOGGED GOING FORWARD ONLY: its funding and open interest exist as live readings,
         read here once per run, so only the newest closed candle can be judged, and only a signal ON that candle is logged, dated at its close. No earlier
         reading exists to walk back to, so no earlier signal of it is known: as on the page (no past marks), each one counts as shown. Missing live data is a
         failed read of this unit, never "no signal". */
      if (def.needsLive) {
        const k = closed.length - 1, at = closed[k].time;
        const r = def.detect(closed.slice(Math.max(0, k + 1 - wanted)), { ...ctxAt(k), ...(live ?? {}) });
        if (missingData(r.params)) { errors.push(`${def.id}/${coin}/${tf}: no live funding / open interest`); return; }
        if (r.verdict !== 'wait' && r.signalDir && r.signalTimestamp === at) {
          fires.push({
            ruleKey: `strat_${def.id}_${tf}`,
            coin,
            dir: r.signalDir,
            label: `${def.id} ${r.verdict} ${coin.toUpperCase()} ${tf}${r.params.sigma != null ? ` sigma ${r.params.sigma} window ${r.params.n ?? ''}` : ''}${r.params.rule4h === true ? ' rule 4h' : ''}${r.params.lineSet != null ? ` lines ${r.params.lineSet}` : ''}`,   // row 296: the 4h EMA stack's own rule; lines 2: the set of 31 Dec 2026
            price: closed[k].close,
            firedAt: new Date(at + tfMs).toISOString(),
            source: set?.venue,
            entry: typeof r.params.entry === 'number' ? r.params.entry : null,
            stop: typeof r.params.inv === 'number' ? r.params.inv : null,
            target: typeof r.params.target === 'number' ? r.params.target : null,
          });
          tally = sumTally(tally, await persistAlertFires(fires));
        }
        return;
      }
      let walk: WalkOptions | null = null;   // made only when a signal needs a walk (its kept answers too)
      const walkFor = (): WalkOptions => (walk ??= { window: wanted, ctxAt, cache: sharedRawCache(def.id, coin, tf), isCancelled: () => Date.now() - startedAt > BUDGET_MS });
      for (const k of replayIndexes(closed.length, tfMs, def.minCandles)) {
        const upTo = closed.slice(Math.max(0, k + 1 - wanted), k + 1);
        const at = closed[k].time;
        const r = def.detect(upTo, ctxAt(k));
        if (r.verdict === 'wait' || !r.signalDir) continue;
        const id = `${r.signalDir}:${r.signalTimestamp ?? at}`;
        const closeAt = at + tfMs;
        if (seenIds.has(id) || mergedWithEarlier(stored, r.signalDir, closeAt, tfMs)) continue;
        const alt = await shownResult(def, closed, { ts: r.signalTimestamp ?? at, dir: r.signalDir }, walkFor());
        if (alt.cancelled) continue;   // undecided: not logged now, not marked seen
        if (!alt.shown) { seenIds.add(id); continue; }
        seenIds.add(id);
        stored.push({ dir: r.signalDir, at: closeAt });
        fires.push({
          ruleKey: `strat_${def.id}_${tf}`,
          coin,
          dir: r.signalDir,
          /* The per-fire log of the derivatives strategies carries its sigma and window so the thresholds can be tuned after launch (PM, 2026-11-17). */
          label: `${def.id} ${r.verdict} ${coin.toUpperCase()} ${tf}${r.params.sigma != null ? ` sigma ${r.params.sigma} window ${r.params.n ?? ''}` : ''}${r.params.rule4h === true ? ' rule 4h' : ''}${r.params.lineSet != null ? ` lines ${r.params.lineSet}` : ''}`,   // row 296: the 4h EMA stack's own rule; lines 2: the set of 31 Dec 2026
          price: upTo[upTo.length - 1].close,
          firedAt: new Date(closeAt).toISOString(),
          /* The venue the candles came from (nullable column `source`, additive; nothing reads it yet): a track record is never averaged across a source change without saying so. */
          source: set?.venue,
          /* What the Arena shows for this call (nullable columns, nothing reads them yet): entry, stop (the "wrong if" level, always params.inv) and target. A rule that shows none stores null. */
          entry: typeof r.params.entry === 'number' ? r.params.entry : null,
          stop: typeof r.params.inv === 'number' ? r.params.inv : null,
          target: typeof r.params.target === 'number' ? r.params.target : null,
        });
      }
      /* STORED AS THEY COME (S1): this unit's fires are written now, so a run that is cut or killed later keeps them. */
      if (fires.length) tally = sumTally(tally, await persistAlertFires(fires));
    }
  };

  /** Runs one unit; a slow read comes back as its name and time, any other failure is pushed to `errors`. */
  const tryUnit = async (unit: Unit): Promise<{ what: string; ms: number } | null> => {
    try { await evalUnit(unit); return null; }
    catch (err) {
      if (err instanceof SlowRead) return { what: err.what, ms: err.ms };
      errors.push(`${unit.def.id}/${unit.coin}/${unit.tf}: ${String(err).slice(0, 80)}`);
      return null;
    }
  };

  /* ROW 212: ONE SLOW READ NO LONGER COSTS THE OTHER UNITS THEIR TURN. At 05:31 on 26 Dec one Binance read failed slowly and the Bybit fallback then read
     1,000 candles: about 12 of the 20 seconds, and the walk was cut after 240 of 312. Each wait in a unit now stops after UNIT_READ_LIMIT_MS; the unit is
     put aside and the walk goes on. The read itself keeps running and fills the ONE shared set (single-flight), so the job, the alerts and the AI read
     still share it. The units put aside get one more try at the end of the walk while budget is left; only what is still missing then is skipped. */
  const slow: Array<{ unit: Unit; what: string; ms: number }> = [];
  for (let u = 0; u < units.length; u++) {
    if (Date.now() - startedAt > BUDGET_MS) break;
    const unit = units[(start + u) % units.length];
    done++;
    const s = await tryUnit(unit);
    if (s) slow.push({ unit, ...s });
  }
  const skipped: Array<{ unit: Unit; what: string; ms: number }> = [];
  for (const s of slow) {
    if (Date.now() - startedAt > BUDGET_MS) { skipped.push(s); continue; }
    const again = await tryUnit(s.unit);
    if (again) skipped.push({ unit: s.unit, ...again });
  }
  for (const s of skipped) console.warn(`[strategies-track] slow read skipped: ${s.unit.def.id} ${s.what} ${s.ms} ms`);

  const cut = done < units.length;
  const skippedText = skipped.length
    ? `${skipped.length} unit${skipped.length === 1 ? '' : 's'} skipped: slow read (${skipped.map((s) => `${s.what} ${s.ms} ms`).join(', ')})`
    : '';
  const ok = errors.length === 0 && tally.failed === 0 && !cut && skipped.length === 0;
  reportHealth(
    'strategies-track', 'market', ok,
    [
      cut ? `cut by the time budget after ${done} of ${units.length} units, ${tally.stored} stored`
        : ok ? `${evaluated} evaluated, ${tally.stored} stored, ${tally.deduped} already logged`
          : errors.length || tally.failed ? `${errors.length} read failures, ${tally.failed} of ${tally.attempted} fires failed to store` : '',
      skippedText,
    ].filter(Boolean).join('; '),
    tally.stored,
  );
  /* THE HEARTBEAT (lib/scheduledJobs.json): ok = the run got through units and evaluated some, also when the time budget cut it or a read failed; `strategies-track` above stays the quality row. */
  reportHealth('strategies-run', 'market', evaluated > 0, `${evaluated} evaluated of ${done} tried`, evaluated);
  return NextResponse.json({ evaluated, units: units.length, done, cut, skipped: skipped.map((s) => `${s.unit.def.id} ${s.what} ${s.ms} ms`), fires: tally, errors });
}
