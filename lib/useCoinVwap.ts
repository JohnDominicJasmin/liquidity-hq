'use client';
/* THE VWAP OF A COIN OUTSIDE THE 50 (row 245, PM 2026-12-28: on TSLA, and on every coin outside the main list, the Arena read VWAP "Unavailable"
 * although the exchange has the candles). The market snapshot works VWAP out on the server for the 50 only; for any other coin the Arena card asks
 * for that coin's 15-minute candles and runs the SAME maths on them (lib/klineMetrics.ts computeKlineMetrics: the volume-weighted average of the
 * newest 100 candles, about 25 hours). Bybit-listed coins are read from Bybit, Binance-only ones from Binance futures, both through our own klines
 * route. Read again every 5 minutes while the coin is shown; a failed read keeps the last value, for at most 30 minutes after the last good one
 * (then it reads Unavailable again, PM 2026-12-28). */
import { useEffect, useState } from 'react';
import { useNow } from '@/lib/useNow';
import { coinRow, bybitPriceFactor } from '@/lib/coins';
import { computeKlineMetrics, bybitKlineToBinanceShape } from '@/lib/klineMetrics';
import { fetchBybitKlinesRetry } from '@/lib/bybitKlines';
import { deadlineSignal } from '@/lib/deadlineSignal';

const REFRESH_MS = 5 * 60_000;
/** How long a kept value may stand after the last good read. */
const KEEP_MS = 30 * 60_000;
const LIMIT = 121;   // as the snapshot asks: 100 for the metrics, the rest for its RSI

async function readVwap(coin: string): Promise<number | null> {
  const row = coinRow(coin);
  if (!row) return null;
  if (row.bybit) {
    const body = await fetchBybitKlinesRetry(row.bybit, '15', LIMIT, { attemptTimeoutMs: 8_000 });
    const rows = bybitKlineToBinanceShape(body, bybitPriceFactor(coin));
    return rows ? computeKlineMetrics(rows)?.vwap ?? null : null;
  }
  if (row.binance) {
    const res = await fetch(`/api/market/klines?source=binance-futures&symbol=${row.binance}&interval=15m&limit=${LIMIT}`, { signal: deadlineSignal(8_000) });
    if (!res.ok) return null;
    const rows = await res.json() as unknown;
    return Array.isArray(rows) ? computeKlineMetrics(rows as string[][])?.vwap ?? null : null;
  }
  return null;
}

/** `enabled`: only for a coin the snapshot has no VWAP for. `loading` is true until the first answer for this coin. */
export function useCoinVwap(coin: string, enabled: boolean): { vwap: number | null; loading: boolean } {
  const [state, setState] = useState<{ coin: string; vwap: number | null; at: number; settled: boolean }>({ coin: '', vwap: null, at: 0, settled: false });
  const now = useNow(60_000);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const run = async () => {
      let v: number | null = null;
      try { v = await readVwap(coin); } catch { v = null; }
      if (cancelled) return;
      const at = Date.now();
      setState(prev => (v != null ? { coin, vwap: v, at, settled: true } : prev.coin === coin ? { ...prev, settled: true } : { coin, vwap: null, at: 0, settled: true }));
    };
    void run();
    const id = setInterval(() => { if (!document.hidden) void run(); }, REFRESH_MS);
    return () => { cancelled = true; clearInterval(id); };
  }, [coin, enabled]);
  if (!enabled) return { vwap: null, loading: false };
  const mine = state.coin === coin;
  const fresh = mine && state.vwap != null && now - state.at <= KEEP_MS;
  return { vwap: fresh ? state.vwap : null, loading: !mine || !state.settled };
}
