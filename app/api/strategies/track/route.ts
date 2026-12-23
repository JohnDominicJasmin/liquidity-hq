import { exchangeFetch } from '@/lib/exchangeGuard';
import { NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { reportHealth } from '@/lib/apiHealth';
import { getClosedCandles, type EMASignalTF } from '@/lib/ribbonCandles';
import { persistAlertFires, type FireForOutcome, type FireLogTally } from '@/lib/alertOutcomes';
import { replayIndexes, mergedWithEarlier, rotationStart } from '@/lib/strategyReplay';
import { STRATEGIES } from '@/lib/strategies';
import { candlesWanted, historyEnds } from '@/lib/strategies/types';
import { TF_MS } from '@/lib/candles';
import { BINANCE_SYMS } from '@/lib/coins';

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
 *  - EVERY RECENT CLOSED CANDLE, not only the newest (lib/strategyReplay.ts): a 5m strategy on a 15-minute schedule saw one candle in three. */

/** The whole pass stops starting new units after this long. A unit in flight can still take its own read timeouts, so this sits well under the scheduler's limit. */
const BUDGET_MS = 20_000;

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

  for (let u = 0; u < units.length; u++) {
    if (Date.now() - startedAt > BUDGET_MS) break;
    const { def, tf, coin } = units[(start + u) % units.length];
    done++;
    const tfMs = TF_MS[tf];
    try {
      /* THE ONE SHARED SET (lib/ribbonCandles.ts getClosedCandles): the same closed array the AI read and the alerts read for this coin and timeframe, and the venue it came from, written on every fire. */
      const wanted = candlesWanted(def, tfMs, Date.now());
      const set = await getClosedCandles({ coin, tf: tf as EMASignalTF, limit: wanted });
      const closed = set?.candles ?? [];
      /* TOO FEW CANDLES IS UNKNOWN, NOT 'NO SIGNAL': counted as a failure of the pass, so the health row cannot read healthy on a silent venue. */
      if (closed.length < def.minCandles) { errors.push(`${def.id}/${coin}/${tf}: only ${closed.length} candles`); continue; }
      evaluated++;
      const btcAll = def.needsBtc && coin !== 'btc' ? (await getClosedCandles({ coin: 'btc', tf: tf as EMASignalTF }))?.candles : undefined;
      /* NO BTC READ IS UNKNOWN, NOT 'NO SIGNAL': a strategy that needs BTC is not evaluated for this coin when BTC came back short. */
      if (def.needsBtc && coin !== 'btc' && (btcAll?.length ?? 0) < 60) { errors.push(`${def.id}/${coin}/${tf}: no BTC candles`); continue; }
      /* A strategy that reads taker volume gets it from Binance futures klines for the coin (the split exists only there); a coin without it is skipped, not counted as 'no signal'. */
      let taker: Map<number, { buy: number; sell: number }> | undefined;
      if (def.needsTaker) {
        const sym = (BINANCE_SYMS as Record<string, string | undefined>)[coin];
        if (!sym) continue;
        const res = await exchangeFetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=${tf}&limit=300`, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
        if (!res.ok) { errors.push(`${def.id}/${coin}/${tf}: taker klines ${res.status}`); continue; }
        const raw = (await res.json()) as (string | number)[][];
        taker = new Map(raw.map(k => [+k[0], { buy: +k[9], sell: +k[5] - +k[9] }] as const));
      }
      /* EVERY RECENT CLOSED CANDLE, OLDEST FIRST (S2): the detector runs over the candles up to each one. A fire is dated at the close of the candle it was seen on, at that candle's close price, so its 24 h / 48 h
         outcome is measured from the right moment, and one signal that stays current for several candles is logged once. */
      const fires: FireForOutcome[] = [];
      const seenIds = new Set<string>();
      const stored: Array<{ dir: string; at: number }> = [];
      for (const k of replayIndexes(closed.length, tfMs, def.minCandles)) {
        const upTo = closed.slice(0, k + 1);
        const at = closed[k].time;
        const r = def.detect(upTo, { coin, tf, tfMs, historyComplete: historyEnds(closed.length, wanted), btcCandles: btcAll?.filter(c => c.time <= at), taker });
        if (r.verdict === 'wait' || !r.signalDir) continue;
        const id = `${r.signalDir}:${r.signalTimestamp ?? at}`;
        const closeAt = at + tfMs;
        if (seenIds.has(id) || mergedWithEarlier(stored, r.signalDir, closeAt, tfMs)) continue;
        seenIds.add(id);
        stored.push({ dir: r.signalDir, at: closeAt });
        fires.push({
          ruleKey: `strat_${def.id}_${tf}`,
          coin,
          dir: r.signalDir,
          /* The per-fire log of the derivatives strategies carries its sigma and window so the thresholds can be tuned after launch (PM, 2026-11-17). */
          label: `${def.id} ${r.verdict} ${coin.toUpperCase()} ${tf}${r.params.sigma != null ? ` sigma ${r.params.sigma} window ${r.params.n ?? ''}` : ''}`,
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
    } catch (err) {
      errors.push(`${def.id}/${coin}/${tf}: ${String(err).slice(0, 80)}`);
    }
  }

  const cut = done < units.length;
  const ok = errors.length === 0 && tally.failed === 0 && !cut;
  reportHealth(
    'strategies-track', 'market', ok,
    cut ? `cut by the time budget after ${done} of ${units.length} units, ${tally.stored} stored`
      : ok ? `${evaluated} evaluated, ${tally.stored} stored, ${tally.deduped} already logged`
        : `${errors.length} read failures, ${tally.failed} of ${tally.attempted} fires failed to store`,
    tally.stored,
  );
  /* THE HEARTBEAT (lib/scheduledJobs.json): ok = the run got through units and evaluated some, also when the time budget cut it or a read failed; `strategies-track` above stays the quality row. */
  reportHealth('strategies-run', 'market', evaluated > 0, `${evaluated} evaluated of ${done} tried`, evaluated);
  return NextResponse.json({ evaluated, units: units.length, done, cut, fires: tally, errors });
}
