'use client';
/* THE CORRELATION PAGE'S PRICE READS, as one hook (the coin view, feature/correlation-coin-view). The rules are the ones the matrix page has carried
 * (components/CorrelationTerminal.tsx): every coin is read on its own with its own deadline and lands when it arrives; the newest, still-forming candle
 * is dropped before returns are taken; every coin failing is read again every 30 seconds; some coins missing are read again in 2 minutes; the whole set
 * is read again every 10 minutes while the tab is visible, on coming back after a minute away, and when a frozen timer wakes; a re-read never blanks
 * the page, and a coin whose re-read fails keeps its last returns. */
import { useEffect, useRef, useState } from 'react';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { COINS, BINANCE_SYMS, BYBIT_SYMS, type CoinId } from '@/lib/marketStore';
import { binanceKlineSource } from '@/lib/coins';
import { fetchBybitKlinesRetry } from '@/lib/bybitKlines';
import { useRefetchOnResume } from '@/lib/useRefetchOnResume';
import { wakeWhenOverdue } from '@/lib/candleWake';
import { closedCloses, pctReturns } from '@/lib/correlationMath';

export const CORRELATION_RANGES = [
  { key: '24h', interval: '1h', limit: 25 },
  { key: '7d', interval: '1h', limit: 169 },
  { key: '30d', interval: '4h', limit: 181 },
] as const;
export type CorrelationRangeKey = typeof CORRELATION_RANGES[number]['key'];

const FETCH_DEADLINE_MS = 8_000;
const COIN_DEADLINE_MS = 10_000;
const withDeadline = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([p.catch(() => fallback), new Promise<T>(res => setTimeout(() => res(fallback), ms))]);

async function fetchCloses(id: CoinId, interval: string, limit: number): Promise<number[]> {
  const binSym = (BINANCE_SYMS as Record<string, string>)[id];
  const bbSym = (BYBIT_SYMS as Record<string, string>)[id];
  if (binSym) {
    try {
      /* a coin listed on Binance futures only has no spot market: its klines come from the futures source (lib/coins.ts) */
      const res = await fetch(`/api/market/klines?source=${binanceKlineSource(id)}&symbol=${binSym}&interval=${interval}&limit=${limit}`, { signal: deadlineSignal(FETCH_DEADLINE_MS) });
      if (!res.ok) throw new Error(`binance klines ${res.status}`);   // a refused read falls through to Bybit, never parsed as data
      const data = await res.json() as Array<unknown[]>;
      return data.map(c => parseFloat(c[4] as string));
    } catch { /* fall through */ }
  }
  if (bbSym) {
    const d = await fetchBybitKlinesRetry(bbSym, interval === '1h' ? '60' : '240', limit, { attemptTimeoutMs: FETCH_DEADLINE_MS });
    if (d === null) return [];
    return ((d.result?.list ?? []) as string[][]).map(c => parseFloat(c[4])).reverse();
  }
  return [];
}

export interface CorrelationReturns {
  /** per coin, the percentage returns of its closed candles; a coin without usable data is absent */
  rets: Partial<Record<CoinId, number[]>>;
  /** coins whose read has settled (with or without data) in the current round */
  done: ReadonlySet<CoinId>;
  /** true while any coin of the first round is still being read */
  loading: boolean;
  /** every coin settled and none has data */
  allFailed: boolean;
  /** when the newest returns arrived */
  readAt: number | null;
  /** read every coin again now, without blanking the page */
  retry: () => void;
}

export function useCorrelationReturns(rangeKey: CorrelationRangeKey): CorrelationReturns {
  const { interval, limit } = CORRELATION_RANGES.find(r => r.key === rangeKey)!;
  const [rets, setRets] = useState<Partial<Record<CoinId, number[]>>>({});
  const [done, setDone] = useState<ReadonlySet<CoinId>>(() => new Set());
  const [readAt, setReadAt] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const again = useRef(false);   // the next round is a re-read of the same range: keep what is on screen

  const loading = done.size < COINS.length;
  const allFailed = !loading && Object.keys(rets).length === 0;

  useEffect(() => {
    let cancelled = false;
    if (!again.current) { setDone(new Set()); setRets({}); }
    again.current = false;
    COINS.forEach(async id => {
      const closes = await withDeadline(fetchCloses(id, interval, limit), COIN_DEADLINE_MS, [] as number[]);
      if (cancelled) return;
      const r = pctReturns(closedCloses(closes));
      if (r.length > 0) { setRets(prev => ({ ...prev, [id]: r })); setReadAt(Date.now()); }
      setDone(prev => new Set(prev).add(id));
    });
    return () => { cancelled = true; };
  }, [interval, limit, tick]);

  const dueRef = useRef<number>(Infinity);   // set on mount (an impure Date.now() is not called during render)
  useEffect(() => { dueRef.current = Date.now() + 10 * 60_000; }, []);
  const readAgain = () => { dueRef.current = Date.now() + 10 * 60_000; again.current = true; setTick(n => n + 1); };

  /* every coin failed: again in 30 seconds, for as long as the page is open */
  useEffect(() => {
    if (!allFailed) return;
    const id = setTimeout(() => { again.current = true; setTick(n => n + 1); }, 30_000);
    return () => clearTimeout(id);
  }, [allFailed, tick]);
  /* some coins missing: again in 2 minutes */
  useEffect(() => {
    const have = Object.keys(rets).length;
    if (loading || have === 0 || have >= COINS.length) return;
    const id = setTimeout(() => { again.current = true; setTick(n => n + 1); }, 120_000);
    return () => clearTimeout(id);
  }, [loading, rets, tick]);
  /* every 10 minutes while visible, on coming back after a minute away, and when a frozen timer wakes: one read per return (readAgain moves the due time first) */
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden && Date.now() >= dueRef.current - 30_000) readAgain(); }, 10 * 60_000);
    return () => clearInterval(id);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- readAgain only touches refs and a state setter
  useRefetchOnResume(() => { if (Date.now() >= dueRef.current - 9 * 60_000) readAgain(); }, 60_000);
  useEffect(() => wakeWhenOverdue(() => dueRef.current, () => { if (!document.hidden) readAgain(); }), []);   // eslint-disable-line react-hooks/exhaustive-deps -- as above

  return { rets, done, loading, allFailed, readAt, retry: () => { again.current = true; setTick(n => n + 1); } };
}
