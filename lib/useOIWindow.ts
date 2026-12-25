'use client';
import { useEffect, useRef, useState } from 'react';
import { deadlineSignal } from './deadlineSignal.ts';
import type { CoinId } from './marketStore.ts';
import { COIN_UNIVERSE } from './coinUniverse.generated.ts';
import { oiHistChange } from './oiTrend1h.ts';
import type { OI1hData } from './useOI1h.ts';

/* X1 (owner, 2026-12-25): THE ARENA'S OPEN INTEREST FOLLOWS THE CHART'S TIMEFRAME. The change in open interest over one selected timeframe, measured back
 * from now, and the label says which ("Open Interest (4h)"). Only the Arena's market strip and card read this; the AI read, the Confluence score, the
 * Dashboard and the alerts keep the 1 hour change (lib/useOI1h.ts, unchanged).
 *
 * THE SAMPLES. One sample size that both venues offer (Binance openInterestHist periods; Bybit open-interest intervalTime has no 2h), and enough of them to
 * span the window. 1m shows the 5 minute change and says (5m): neither venue keeps anything finer. 1w has no period of its own on Binance (it answers an
 * empty list), so it is built from 4h samples. 1M is about 30 days, which is all Binance keeps: when the samples do not span the window the existing
 * short-window state shows, never a shorter window under a 1M label. The span check is oiHistChange's, with a tolerance of one sample. */
export interface OIWindow { label: string; period: '5m' | '15m' | '30m' | '1h' | '4h' | '1d'; samples: number; ms: number }
const M = 60_000, H = 60 * M, D = 24 * H;
export const OI_WINDOWS: Readonly<Record<string, OIWindow>> = {
  '1m':  { label: '5m',  period: '5m',  samples: 2,  ms: 5 * M },
  '5m':  { label: '5m',  period: '5m',  samples: 2,  ms: 5 * M },
  '15m': { label: '15m', period: '15m', samples: 2,  ms: 15 * M },
  '30m': { label: '30m', period: '30m', samples: 2,  ms: 30 * M },
  '1h':  { label: '1h',  period: '5m',  samples: 13, ms: H },
  '2h':  { label: '2h',  period: '1h',  samples: 3,  ms: 2 * H },
  '4h':  { label: '4h',  period: '1h',  samples: 5,  ms: 4 * H },
  '1d':  { label: '1d',  period: '1h',  samples: 25, ms: D },
  '1w':  { label: '1w',  period: '4h',  samples: 43, ms: 7 * D },
  '1M':  { label: '1M',  period: '1d',  samples: 31, ms: 30 * D },
};
const PERIOD_MS: Record<OIWindow['period'], number> = { '5m': 5 * M, '15m': 15 * M, '30m': 30 * M, '1h': H, '4h': 4 * H, '1d': D };
const BYBIT_INTERVAL: Record<OIWindow['period'], string> = { '5m': '5min', '15m': '15min', '30m': '30min', '1h': '1h', '4h': '4h', '1d': '1d' };
export const oiWindowFor = (tf: string): OIWindow => OI_WINDOWS[tf] ?? OI_WINDOWS['1h'];

const BINANCE_OI: Partial<Record<CoinId, string>> = Object.fromEntries(COIN_UNIVERSE.filter(r => r.binance).map(r => [r.id, r.binance as string]));
const BYBIT_OI: Partial<Record<CoinId, string>> = Object.fromEntries(COIN_UNIVERSE.filter(r => r.bybit).map(r => [r.id, r.bybit as string]));

export type OIWindowData = OI1hData & { tf: string; window: string };
type Result = Omit<OIWindowData, 'loading'>;

/* Going back to a coin and timeframe read in the last minute answers from memory. */
const MEMORY_MS = 60_000;
const memory = new Map<string, { at: number; result: Result }>();

export async function readOIWindow(coin: CoinId, tf: string): Promise<Result> {
  const w = oiWindowFor(tf);
  const tol = PERIOD_MS[w.period];
  let result: Result = { coin, tf, window: w.label, oiUsd: null, pct: null, pricePct: null, reason: 'failed' };
  const binSym = BINANCE_OI[coin];
  const bbtSym = BYBIT_OI[coin];
  if (binSym) {
    try {
      const r = await fetch(`/api/proxy?type=oi-hist&symbol=${binSym}&period=${w.period}&limit=${w.samples}`, { cache: 'no-store', signal: deadlineSignal(20_000) });
      if (r.ok) {
        const d = await r.json() as Array<{ sumOpenInterest: string; sumOpenInterestValue?: string; timestamp?: number }>;
        result = { ...result, reason: 'short-window' };
        if (Array.isArray(d) && d.length >= 2) {
          const change = oiHistChange(d, { ms: w.ms, toleranceMs: tol });
          const rawUsd = parseFloat(d[d.length - 1].sumOpenInterestValue ?? '');
          result = { ...result, oiUsd: Number.isFinite(rawUsd) ? rawUsd : null, pct: change?.oiPct ?? null, pricePct: change?.pricePct ?? null, reason: change?.oiPct == null ? 'short-window' : 'ok' };
        }
      }
    } catch { /* no answer: the Bybit fallback below */ }
  }
  if (result.reason === 'failed' && bbtSym) {
    try {
      const r = await fetch(`/api/proxy?type=open-interest-1&symbol=${bbtSym}&intervalTime=${BYBIT_INTERVAL[w.period]}&limit=${w.samples}`, { cache: 'no-store', signal: deadlineSignal(20_000) });
      if (r.ok) {
        const d = await r.json() as { result?: { list?: Array<{ openInterest: string; timestamp?: string }> } };
        const list = d.result?.list ?? [];
        result = { ...result, reason: 'short-window' };
        if (list.length >= 2) {
          // Bybit is newest first and has no USD value: a percentage only, and no price change (unknown, never flat).
          const change = oiHistChange(list.slice().reverse().map(x => ({ sumOpenInterest: x.openInterest, timestamp: x.timestamp })), { ms: w.ms, toleranceMs: tol });
          result = { ...result, oiUsd: null, pct: change?.oiPct ?? null, pricePct: null, reason: change?.oiPct == null ? 'short-window' : 'ok' };
        }
      }
    } catch { /* stays 'failed' */ }
  }
  return result;
}

export function useOIWindow(coin: CoinId, tf: string): OIWindowData {
  const w = oiWindowFor(tf);
  const blank = (): OIWindowData => ({ coin, tf, window: w.label, oiUsd: null, pct: null, pricePct: null, loading: true, reason: 'failed' });
  const [data, setData] = useState<OIWindowData>(blank);
  const failsRef = useRef(0);

  useEffect(() => {
    /* A coin or timeframe switch never shows the old number under the new label: the loading state (or this pair's memory) at once, and an answer of an
       earlier pair is dropped (`cancelled` covers the timeframe as well as the coin). */
    let cancelled = false;
    const key = `${coin}|${tf}`;
    const kept = memory.get(key);
    failsRef.current = 0;
    setData(kept && Date.now() - kept.at < MEMORY_MS ? { ...kept.result, loading: false } : { coin, tf, window: oiWindowFor(tf).label, oiUsd: null, pct: null, pricePct: null, loading: true, reason: 'failed' });
    const load = async () => {
      const result = await readOIWindow(coin, tf).catch((): Result => ({ coin, tf, window: oiWindowFor(tf).label, oiUsd: null, pct: null, pricePct: null, reason: 'failed' }));
      if (cancelled) return;
      if (result.reason === 'failed') {
        failsRef.current += 1;
        const good = memory.get(key);
        // A failed read never replaces a last good value; the failure shows only on the second failed read in a row (as lib/useOI1h.ts).
        if (good) { setData({ ...good.result, loading: false }); return; }
        setData(prev => ({ ...prev, loading: failsRef.current < 2 }));
        return;
      }
      failsRef.current = 0;
      if (result.reason === 'ok') memory.set(key, { at: Date.now(), result });
      setData({ ...result, loading: false });
    };
    void load();
    const iv = setInterval(load, 60_000);
    const onVis = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { cancelled = true; clearInterval(iv); document.removeEventListener('visibilitychange', onVis); };
  }, [coin, tf]);

  // The render right after a switch, before the effect: never the previous pair's figure.
  return data.coin === coin && data.tf === tf ? data : blank();
}
