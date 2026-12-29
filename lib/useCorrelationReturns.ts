'use client';
/* THE CORRELATION PAGE'S PRICE READS, as one hook (the coin view, feature/correlation-coin-view). The reading rules are the ones the matrix page has
 * carried (components/CorrelationTerminal.tsx): every coin is read on its own with its own deadline and lands when it arrives; every coin failing is
 * read again every 30 seconds; some coins missing are read again in 2 minutes; the whole set is read again every 10 minutes while the tab is visible,
 * on coming back after a minute away, and when a frozen timer wakes; a re-read never blanks the page, and a coin whose re-read fails keeps its last
 * returns.
 * RETURNS CARRY THEIR CANDLE TIME (PM 2026-12-28, row 250): each return is kept with the open time of the candle it ends on, the forming candle is
 * dropped by its time, pairs are compared only on the times both coins have (lib/correlationMath.ts pearsonByTime), and a coin whose newest closed
 * candle is more than one candle behind counts as missing, not as old. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { COINS, BINANCE_SYMS, BYBIT_SYMS, type CoinId } from '@/lib/marketStore';
import { binanceKlineSource } from '@/lib/coins';
import { fetchBybitKlinesRetry } from '@/lib/bybitKlines';
import { useRefetchOnResume } from '@/lib/useRefetchOnResume';
import { wakeWhenOverdue } from '@/lib/candleWake';
import { useServerNow } from '@/lib/useNow';
import { noteServerDateHeader, serverNow } from '@/lib/serverClock';
import { closedByTime, timedReturns, type TimedReturns } from '@/lib/correlationMath';

export const CORRELATION_RANGES = [
  { key: '24h', interval: '1h', ms: 3_600_000, limit: 25 },
  { key: '7d', interval: '1h', ms: 3_600_000, limit: 169 },
  { key: '30d', interval: '4h', ms: 14_400_000, limit: 181 },
] as const;
export type CorrelationRangeKey = typeof CORRELATION_RANGES[number]['key'];

const FETCH_DEADLINE_MS = 8_000;
const COIN_DEADLINE_MS = 10_000;
const withDeadline = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([p.catch(() => fallback), new Promise<T>(res => setTimeout(() => res(fallback), ms))]);

type Candle = { t: number; c: number };
async function fetchCandles(id: CoinId, interval: string, limit: number): Promise<Candle[]> {
  const binSym = (BINANCE_SYMS as Record<string, string>)[id];
  const bbSym = (BYBIT_SYMS as Record<string, string>)[id];
  if (binSym) {
    try {
      /* a coin listed on Binance futures only has no spot market: its klines come from the futures source (lib/coins.ts) */
      const res = await fetch(`/api/market/klines?source=${binanceKlineSource(id)}&symbol=${binSym}&interval=${interval}&limit=${limit}`, { signal: deadlineSignal(FETCH_DEADLINE_MS) });
      noteServerDateHeader(res.headers.get('date'));   // our own route's clock: the forming candle and the missing-coin edge use it, not the visitor's clock
      if (!res.ok) throw new Error(`binance klines ${res.status}`);   // a refused read falls through to Bybit, never parsed as data
      const data = await res.json() as Array<unknown[]>;
      return data.map(k => ({ t: Number(k[0]), c: parseFloat(k[4] as string) }));   // k[0] = the candle's open time
    } catch { /* fall through */ }
  }
  if (bbSym) {
    const d = await fetchBybitKlinesRetry(bbSym, interval === '1h' ? '60' : '240', limit, { attemptTimeoutMs: FETCH_DEADLINE_MS });
    if (d === null) return [];
    return ((d.result?.list ?? []) as string[][]).map(k => ({ t: Number(k[0]), c: parseFloat(k[4]) }));   // Bybit: [start, open, high, low, close, ...], newest first
  }
  return [];
}

export interface CorrelationReturns {
  /** per coin, its returns with their candle times; a coin without usable or current data is absent */
  rets: Partial<Record<CoinId, TimedReturns>>;
  /** coins whose read has settled (with or without data) in the first round */
  done: ReadonlySet<CoinId>;
  /** true while any coin of the first round is still being read */
  loading: boolean;
  /** true while a round (the first or a re-read) still has coins being read */
  reading: boolean;
  /** coins settled in the current round */
  settled: number;
  /** every coin settled and none has data */
  allFailed: boolean;
  /** when the newest returns arrived */
  readAt: number | null;
  /** read every coin again now, without blanking the page */
  retry: () => void;
}

export function useCorrelationReturns(rangeKey: CorrelationRangeKey): CorrelationReturns {
  const { interval, ms, limit } = CORRELATION_RANGES.find(r => r.key === rangeKey)!;
  const [all, setAll] = useState<Partial<Record<CoinId, TimedReturns>>>({});
  const [done, setDone] = useState<ReadonlySet<CoinId>>(() => new Set());
  const [pending, setPending] = useState(0);
  const [readAt, setReadAt] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const again = useRef(false);   // the next round is a re-read of the same range: keep what is on screen
  /* THE SERVER'S CLOCK, NOT THE VISITOR'S (PM 2026-12-28): a computer clock hours fast put `due` ahead and every coin counted as missing; hours slow
     kept the forming candle. lib/serverClock.ts corrects by the skew learned from our own responses. */
  const now = useServerNow(60_000);

  /* a coin more than one candle behind the newest closed candle (by the clock, or by the newest any coin has) is missing, not old */
  const newest = Math.max(-Infinity, ...Object.values(all).map(x => (x && x.ts.length ? x.ts[x.ts.length - 1] : -Infinity)));
  const due = Math.floor(now / ms) * ms - ms;   // open time of the newest candle closed by now
  /* ONE OBJECT WHILE THE READS AND THE CANDLE HAVE NOT CHANGED (PM 2026-12-28): a new object on every render made the page work out all 1,225 pairs
     again on every pointer move over the grid. `due` moves once a candle, `all` when a read lands. */
  const rets = useMemo(() => {
    const edge = Math.max(newest, due);
    const out: Partial<Record<CoinId, TimedReturns>> = {};
    for (const id of COINS) { const x = all[id]; if (x && x.ts.length && x.ts[x.ts.length - 1] >= edge - ms) out[id] = x; }
    return out;
  }, [all, newest, due, ms]);

  const loading = done.size < COINS.length;
  const allFailed = !loading && Object.keys(rets).length === 0;

  useEffect(() => {
    let cancelled = false;
    if (!again.current) { setDone(new Set()); setAll({}); }
    again.current = false;
    setPending(COINS.length);
    COINS.forEach(async id => {
      const rows = await withDeadline(fetchCandles(id, interval, limit), COIN_DEADLINE_MS, [] as Candle[]);
      if (cancelled) return;
      const r = timedReturns(closedByTime(rows, ms, serverNow()), ms);
      if (r.r.length > 0) { setAll(prev => ({ ...prev, [id]: r })); setReadAt(Date.now()); }
      setDone(prev => new Set(prev).add(id));
      setPending(n => Math.max(0, n - 1));
    });
    return () => { cancelled = true; };
  }, [interval, ms, limit, tick]);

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
  const have = Object.keys(rets).length;
  useEffect(() => {
    if (loading || have === 0 || have >= COINS.length) return;
    const id = setTimeout(() => { again.current = true; setTick(n => n + 1); }, 120_000);
    return () => clearTimeout(id);
  }, [loading, have, tick]);
  /* every 10 minutes while visible, on coming back after a minute away, and when a frozen timer wakes: one read per return (readAgain moves the due time first) */
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden && Date.now() >= dueRef.current - 30_000) readAgain(); }, 10 * 60_000);
    return () => clearInterval(id);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- readAgain only touches refs and a state setter
  useRefetchOnResume(() => { if (Date.now() >= dueRef.current - 9 * 60_000) readAgain(); }, 60_000);
  useEffect(() => wakeWhenOverdue(() => dueRef.current, () => { if (!document.hidden) readAgain(); }), []);   // eslint-disable-line react-hooks/exhaustive-deps -- as above

  return { rets, done, loading, reading: pending > 0, settled: COINS.length - pending, allFailed, readAt, retry: () => { again.current = true; setTick(n => n + 1); } };
}
