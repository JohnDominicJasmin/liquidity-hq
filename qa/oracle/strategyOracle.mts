/* INDEPENDENT CHECK OF THE STRATEGIES ON REAL CANDLES, WITH A LONG HISTORY (QA, 25 Dec 2026; the owner's first priority: "check every strategy and its numbers").
 * Each strategy is re-written HERE from the rule its own file states (qa/oracle/strat/<id>.mts), importing NOTHING from lib/strategies or lib/strategyCore to compute the expected answer. The app's detector is called only as the thing under test.
 * EVERY AVERAGE IS COMPUTED FROM THE WHOLE RECORDED HISTORY (up to about 3000 candles), never from the app's window: a window that is too short shows as a difference (PM found ema_stack's EMA 200 up to 11.9 percent off on 300 candles).
 * The app gets what the app reads: the last candlesWanted(def) closed candles ending at the same candle. The support / resistance levels are the chart's (lib/srLevels.ts) computed on that same window and taken as facts.
 * Data: qa/fixtures/long-2026-12-25 (public Binance futures candles, closed only; BTC, ETH, SOL, PEPE, gold, TSLA x 1m 5m 15m 30m 1h 2h 4h 1d; recorded by qa/oracle/recordLong.mjs).
 * Run: node --import ./qa/alias-register.mjs qa/oracle/strategyOracle.mts <strategy id> [...]     (ORACLE_WINDOWS=n limits the windows per recording; default 1100)
 * Prints per strategy: signals compared, equal, different, every difference with the candle time and both numbers, and which recordings fired too rarely. */
import { readFileSync, existsSync } from 'node:fs';
import { findStrategy } from '../../lib/strategies/index.ts';
import { candlesWanted } from '../../lib/strategies/types.ts';
import { strategyUnavailable } from '../../lib/strategies/availability.ts';
import { computeSRLevels } from '../../lib/srLevels.ts';
import { TF_MS } from '../../lib/candles.ts';
import type { C, Expect, Oracle } from './strat/types.mts';


const SYMS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT'], ['pepe', '1000PEPEUSDT'], ['xau', 'XAUUSDT'], ['tsla', 'TSLAUSDT']];
const TFS = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d'];
/** PM, 2026-11-19 (lib/strategies/marketGate.ts header): the session strategies (NY open breakout, session sweep, VWAP reclaim) on a tokenized STOCK answer wait on any candle that opened outside the US cash session: 09:30-16:00 New York time, Monday to Friday, US holidays not modelled. Written here from that sentence with Intl, not imported. */
const SESSION_STRATEGIES = new Set(['ny_open_breakout', 'session_sweep', 'vwap_reclaim']); const STOCKS = new Set(['tsla']);
const usCashOpen = (ms: number): boolean => { const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)); const g = (t: string) => p.find((x) => x.type === t)!.value; const mins = Number(g('hour')) * 60 + Number(g('minute')); return !['Sat', 'Sun'].includes(g('weekday')) && mins >= 570 && mins < 960; };
const WINDOWS = Number(process.env.ORACLE_WINDOWS ?? 1100);
const load = (sym: string, tf: string): C[] | null => { const p = `qa/fixtures/long-2026-12-25/${sym.toLowerCase()}-${tf}.json`; if (!existsSync(p)) return null; return (JSON.parse(readFileSync(p, 'utf8')) as Array<[number, string, string, string, string, string, number]>).map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] })); };
const near = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null ? a == b : Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-9));
const levelsOf = (win: C[], price: number): number[] => computeSRLevels(win.map((c) => ({ high: c.high, low: c.low, close: c.close })), price).map((l: { price: number }) => l.price);
export const helpers = { levelsOf };

const ids = process.argv.slice(2); if (!ids.length) { console.log('give at least one strategy id'); process.exit(1); }
for (const id of ids) {
  const def = findStrategy(id); if (!def) { console.log(`${id}: unknown strategy`); continue; }
  const mod = (await import(`./strat/${process.env.ORACLE_MODULE ?? id}.mts`)) as { oracle: Oracle; compare?: string[]; tieInfo?: (h: C[]) => string };
  const fields = mod.compare ?? ['entry', 'stop', 'target', 'rr'];
  const T = { windows: 0, signals: 0, equal: 0, different: 0, buy: 0, sell: 0, buyEq: 0, sellEq: 0 }; const diffs: string[] = []; const perRec: string[] = []; const rare: string[] = [];
  for (const [coin, sym] of SYMS) for (const tf of TFS) {
    const tfMs = TF_MS[tf]; if (strategyUnavailable(id, coin, tfMs)) continue;
    const all = load(sym, tf); if (!all) continue;
    const btcAll = coin !== 'btc' && def.needsBtc ? load('BTCUSDT', tf) : null;
    let signals = 0, equal = 0, different = 0, windows = 0;
    for (let k = Math.max(60, all.length - WINDOWS); k < all.length; k++) {
      const h = all.slice(0, k + 1); const W = candlesWanted(def, tfMs, all[k].time + tfMs); /* the window the app would ask for at THIS candle's own moment (the VWAP window depends on the time of day) */ const win = h.slice(-W); windows++; T.windows++;
      const btcUpTo = btcAll ? btcAll.filter((c) => c.time <= all[k].time) : undefined;   // the BTC candles the app reads: same timeframe, up to this moment, the last 300
      const ctx = { coin, tf, tfMs, ...(btcUpTo ? { btcCandles: btcUpTo.slice(-300) } : {}) } as never;
      const e: Expect = SESSION_STRATEGIES.has(id) && STOCKS.has(coin) && !usCashOpen(all[k].time) ? { verdict: 'wait' } : mod.oracle(h, win, { coin, tf, tfMs, btc: btcUpTo, levelsOf });
      const a = def.detect(win, ctx);
      if (e.verdict === 'wait' && a.verdict === 'wait') continue;
      signals++; T.signals++; const side = e.verdict !== 'wait' ? e.verdict : a.verdict; if (side === 'buy') T.buy++; else T.sell++;
      const p = a.params as Record<string, number | undefined>; const probs: string[] = [];
      if (e.verdict !== a.verdict) probs.push(`verdict app ${a.verdict} vs oracle ${e.verdict}`);
      else {
        if (a.signalTimestamp !== e.ts) probs.push(`candle app ${a.signalTimestamp == null ? null : new Date(a.signalTimestamp).toISOString()} vs oracle ${e.ts == null ? null : new Date(e.ts).toISOString()}`);
        if (a.signalDir !== (e.verdict === 'buy' ? 'long' : e.verdict === 'sell' ? 'short' : null)) probs.push(`direction app ${a.signalDir} vs oracle ${e.verdict}`);
        for (const f of fields) { const av = f === 'rr' ? p.rr ?? null : p[f] ?? null; const ev = (e as unknown as Record<string, number | null | undefined>)[f] ?? null; if (!near(av, ev)) probs.push(`${f} app ${av} vs oracle ${ev}`); }
      }
      if (probs.length) { different++; T.different++; diffs.push(`${coin} ${tf} candle ${new Date(all[k].time).toISOString()}: ${probs.join('; ')}${mod.tieInfo ? ' | ' + mod.tieInfo(h) : ''}`); } else { equal++; T.equal++; if (side === 'buy') T.buyEq++; else T.sellEq++; }
    }
    perRec.push(`${coin} ${tf}: windows ${windows}, signals in either ${signals}, equal ${equal}, different ${different}`); if (signals === 0) rare.push(`${coin} ${tf}`);
  }
  console.log(`\n=== ${id} ===`); console.log(perRec.filter((l) => !/signals in either 0,/.test(l)).join('\n') || '(no recording had a signal)');
  console.log(`TOTAL ${id}: windows ${T.windows}, windows with a signal in either answer ${T.signals}, equal ${T.equal}, different ${T.different}; BUY windows ${T.buy} (equal ${T.buyEq}), SELL windows ${T.sell} (equal ${T.sellEq})${Math.min(T.buy, T.sell) < 20 ? '  FEW ON ONE SIDE: ' + Math.min(T.buy, T.sell) : ''}`);
  console.log(`no signal at all in either answer on ${rare.length} of ${perRec.length} recordings${rare.length && rare.length < 14 ? ': ' + rare.join(', ') : ''}`);
  console.log(diffs.length ? diffs.slice(0, 30).join('\n') + (diffs.length > 30 ? `\n... ${diffs.length - 30} more` : '') : 'no differences');
}
