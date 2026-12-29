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
  /* `limit` is how many of the newest candles a range uses (the forming one included, as the exchanges count); `read` is the set it is cut from.
     24h IS THE LAST 25 OF THE 7d SET (PM 2026-12-29): both are 1-hour candles, so one read serves both and 24h after 7d needs no request. */
  { key: '24h', interval: '1h', ms: 3_600_000, limit: 25, read: 169 },
  { key: '7d', interval: '1h', ms: 3_600_000, limit: 169, read: 169 },
  { key: '30d', interval: '4h', ms: 14_400_000, limit: 181, read: 181 },
] as const;
export type CorrelationRangeKey = typeof CORRELATION_RANGES[number]['key'];

const FETCH_DEADLINE_MS = 8_000;
const COIN_DEADLINE_MS = 10_000;
const withDeadline = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([p.catch(() => fallback), new Promise<T>(res => setTimeout(() => res(fallback), ms))]);

type Candle = { t: number; c: number };

/* THE SETS ALREADY READ IN THIS VISIT (PM 2026-12-29), per interval and read size: a range read once comes back at once on the next change of range and is
   read again behind it, without blanking. `at` is when its candles were read, which is what "Prices read" shows, never the time of the click. Each coin
   keeps its own read time too, because the forming candle is dropped by the time the rows were READ, not by now (PM 2026-12-29): a set read at 12:58 and
   shown again at 13:05 must not count the 12:00 candle as closed at its 12:58 price. */
interface HeldSet { rows: Partial<Record<CoinId, { rows: Candle[]; at: number }>>; at: number }
const HELD = new Map<string, HeldSet>();

/* EVERY COIN IN ONE REQUEST (app/api/market/close-set): the server reads each coin from the same source this page used to and answers within about
   4 seconds with what it has; a coin it names as missing is read here on its own, as before. Null when the request itself failed: every coin is then
   read on its own. */
async function fetchCloseSet(interval: string, limit: number): Promise<{ rows: Partial<Record<CoinId, Candle[]>>; missing: CoinId[]; at: number } | null> {
  const askedAt = serverNow();   // only if the answer carries no read time: the start of the request, never its end
  try {
    const res = await fetch(`/api/market/close-set?interval=${interval}&limit=${limit}`, { signal: deadlineSignal(FETCH_DEADLINE_MS) });
    noteServerDateHeader(res.headers.get('date'));
    if (!res.ok) return null;
    const d = await res.json() as { coins?: Record<string, [number, number][]>; missing?: string[]; ts?: number };
    const rows: Partial<Record<CoinId, Candle[]>> = {};
    for (const id of COINS) { const k = d.coins?.[id]; if (Array.isArray(k) && k.length) rows[id] = k.map(([t, c]) => ({ t: Number(t), c: Number(c) })); }
    return { rows, missing: COINS.filter(id => !rows[id]), at: typeof d.ts === 'number' ? d.ts : askedAt };
  } catch {
    return null;
  }
}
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
    /* Bybit sends newest first: sorted by time, so a range cut from the end of the set (24h from 169) takes the NEWEST candles (PM 2026-12-29) */
    return ((d.result?.list ?? []) as string[][]).map(k => ({ t: Number(k[0]), c: parseFloat(k[4]) })).sort((a, b) => a.t - b.t);   // Bybit: [start, open, high, low, close, ...]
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
  const { interval, ms, limit, read } = CORRELATION_RANGES.find(r => r.key === rangeKey)!;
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
    const key = `${interval}:${read}`;
    const held = HELD.get(key);
    /* the range's own candles from a read set: its newest `limit` candles, so 24h cut from the 7d set is exactly a direct 24h read. The candle that was
       forming when the rows were read (`at`, the server's clock) is dropped, whenever they are shown. */
    const toReturns = (rows: Candle[], at: number) => timedReturns(closedByTime(rows.slice(-limit), ms, serverNow()), ms);
    const show = (set: HeldSet['rows']) => {
      const out: Partial<Record<CoinId, TimedReturns>> = {};
      for (const id of COINS) { const h = set[id]; if (h) { const r = toReturns(h.rows, h.at); if (r.r.length > 0) out[id] = r; } }
      return out;
    };
    if (!again.current) {
      /* read before in this visit: on screen at once and read again behind it, but only the coins still current (no more than one candle behind the newest
         closed candle, the rule `rets` applies). A held set with no current coin (30d opened two hours ago) is as good as none: the reading line shows. */
      const shown = held ? show(held.rows) : {};
      const dueNow = Math.floor(serverNow() / ms) * ms - ms;
      const current = Object.values(shown).some(x => x && x.ts.length && x.ts[x.ts.length - 1] >= dueNow - ms);
      if (held && current) { setAll(shown); setDone(new Set(COINS)); setReadAt(held.at); }
      else { setDone(new Set()); setAll({}); }
    }
    again.current = false;
    setPending(COINS.length);
    const keep = (id: CoinId, rows: Candle[], at: number) => { const h = HELD.get(key) ?? { rows: {}, at: 0 }; h.rows[id] = { rows, at }; HELD.set(key, h); };
    const land = (id: CoinId, rows: Candle[], at: number) => {
      if (cancelled) return;
      const r = toReturns(rows, at);
      if (r.r.length > 0) { keep(id, rows, at); setAll(prev => ({ ...prev, [id]: r })); setReadAt(at); }
      setDone(prev => new Set(prev).add(id));
      setPending(n => Math.max(0, n - 1));
    };
    /* a coin read on its own: `at` is the START of its read on the server's clock, so a read crossing a candle close drops the candle it began in */
    const one = async (id: CoinId) => { const at = serverNow(); land(id, await withDeadline(fetchCandles(id, interval, read), COIN_DEADLINE_MS, [] as Candle[]), at); };
    void (async () => {
      const set = await fetchCloseSet(interval, read);
      if (cancelled) return;
      if (!set) { COINS.forEach(id => { void one(id); }); return; }
      for (const id of COINS) { const rows = set.rows[id]; if (rows) land(id, rows, set.at); }
      const h = HELD.get(key); if (h && Object.keys(set.rows).length) h.at = set.at;
      set.missing.forEach(id => { void one(id); });
    })();
    return () => { cancelled = true; };
  }, [interval, ms, limit, read, tick]);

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
