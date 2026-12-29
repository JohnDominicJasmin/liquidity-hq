/* THE CORRELATION PAGE'S CANDLES FOR EVERY COIN, IN ONE ANSWER (PM 2026-12-29). The page used to read 50 coins one by one on every change of range
 * (lib/useCorrelationReturns.ts); this reads them on the server, from the SAME source per coin the page used (Binance spot or futures per
 * coin, lib/coins.ts binanceKlineSource, else Bybit linear), and keeps only what the page uses: each candle's open time and close.
 *
 * ONE SLOW COIN DOES NOT HOLD THE OTHERS: the whole read stops at CLOSE_SET_DEADLINE_MS and answers with what it has; a coin that did not
 * arrive is named in `missing`, and the page reads that coin on its own, as before. Pure apart from the injected fetch, so it can be tested. */
import { COINS, BINANCE_SYMS, BYBIT_SYMS, binanceKlineSource } from './coins.ts';

/** The ranges the page asks for: 1h × 169 serves both 7d and 24h (24h is its last 25 candles); 4h × 181 serves 30d. A closed set. */
export const CLOSE_SET_SHAPES: ReadonlyArray<{ interval: '1h' | '4h'; limit: number }> = [
  { interval: '1h', limit: 169 },
  { interval: '4h', limit: 181 },
];
export const CLOSE_SET_DEADLINE_MS = 4_000;
/** How long a COMPLETE answer is served: as long as the per-coin route keeps the same candles (app/api/market/klines ttlFor: 1h 5 min, 4h 15 min). */
export const CLOSE_SET_FULL_TTL_MS: Record<'1h' | '4h', number> = { '1h': 300_000, '4h': 900_000 };
/** How long an INCOMPLETE answer (a coin missing) is served: 30 seconds at most (PM 2026-12-29). */
export const CLOSE_SET_INCOMPLETE_TTL_MS = 30_000;

const CANDLE_MS: Record<'1h' | '4h', number> = { '1h': 3_600_000, '4h': 14_400_000 };

/** When a stored answer stops being served, from the start of its read (`ts`): the full window when every coin is in it, 30 seconds when one is missing,
 *  and never past the close of the candle it was read in (a set read at 12:58 would otherwise serve the 12:00 candle's 12:58 price as its close after 13:00). */
export function closeSetExpiresAt(set: { missing: readonly string[]; ts: number }, interval: '1h' | '4h'): number {
  const base = set.missing.length > 0 ? CLOSE_SET_INCOMPLETE_TTL_MS : CLOSE_SET_FULL_TTL_MS[interval];
  const step = CANDLE_MS[interval];
  const closesAt = (Math.floor(set.ts / step) + 1) * step;   // the end of the candle that was forming when the read started
  return Math.min(set.ts + base, closesAt);
}

/** How much longer the answer may be served at `nowMs`: its expiry minus now, never below 0 (the Cache-Control of a 4-minute-old set says 1 minute, not 5). */
export function closeSetRemainingMs(set: { missing: readonly string[]; ts: number }, interval: '1h' | '4h', nowMs: number = Date.now()): number {
  return Math.max(0, closeSetExpiresAt(set, interval) - nowMs);
}

/** One candle as the page uses it: [open time in ms, close]. */
export type CloseRow = [number, number];
export interface CloseSet { interval: string; limit: number; coins: Record<string, CloseRow[]>; missing: string[]; ts: number }

type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/** One coin's candles, oldest first, as the page read them: Binance (its own source) first, Bybit linear when Binance refused or had none. */
async function readCoin(id: string, interval: '1h' | '4h', limit: number, fetchFn: Fetch): Promise<CloseRow[] | null> {
  const bn = (BINANCE_SYMS as Record<string, string>)[id];
  const by = (BYBIT_SYMS as Record<string, string>)[id];
  if (bn && by) {
    try { const r0 = await fetchFn(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${by}&interval=${interval === '1h' ? '60' : '240'}&limit=${limit}`); if (r0.ok) { const d0 = await r0.json() as { result?: { list?: string[][] } }; const rows0 = (d0.result?.list ?? []).map(k => [Number(k[0]), parseFloat(k[4])] as CloseRow).sort((a, b) => a[0] - b[0]); if (rows0.length) return rows0; } } catch { /* Binance next */ }
  }
  if (bn) {
    try {
      const base = binanceKlineSource(id) === 'binance' ? 'https://api.binance.com/api/v3/klines' : 'https://fapi.binance.com/fapi/v1/klines';
      const r = await fetchFn(`${base}?symbol=${bn}&interval=${interval}&limit=${limit}`);
      if (r.ok) {
        const raw = await r.json() as unknown[][];
        const rows = raw.map(k => [Number(k[0]), parseFloat(String(k[4]))] as CloseRow).filter(([t, c]) => Number.isFinite(t) && Number.isFinite(c));
        if (rows.length > 0) return rows;
      }
    } catch { /* Bybit is asked next, as the page did */ }
  }
  if (by) {
    try {
      const r = await fetchFn(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${by}&interval=${interval === '1h' ? '60' : '240'}&limit=${limit}`);
      if (r.ok) {
        const d = await r.json() as { result?: { list?: string[][] } };
        /* Bybit sends newest first; the page sorted nothing and paired by time, so the order only has to be by time. */
        const rows = (d.result?.list ?? []).map(k => [Number(k[0]), parseFloat(k[4])] as CloseRow).filter(([t, c]) => Number.isFinite(t) && Number.isFinite(c)).sort((a, b) => a[0] - b[0]);
        if (rows.length > 0) return rows;
      }
    } catch { /* missing */ }
  }
  return null;
}

/** Every coin's candles for one shape, answered after at most `deadlineMs`; the coins not in by then are listed in `missing`. */
export async function loadCloseSet(interval: '1h' | '4h', limit: number, fetchFn: Fetch, deadlineMs: number = CLOSE_SET_DEADLINE_MS, nowMs: () => number = Date.now): Promise<CloseSet> {
  /* THE READ'S TIME IS ITS START (PM 2026-12-29): a read that starts at 12:59:58 and ends at 13:00:01 holds candles of the 12:00 hour with an unfinished close,
     so it belongs to that candle, and closeSetTtl keeps it no later than 13:00. */
  const ts = nowMs();
  const coins: Record<string, CloseRow[]> = {};
  const reads = COINS.map(id => readCoin(id, interval, limit, fetchFn).then(rows => { if (rows) coins[id] = rows; }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.allSettled(reads), new Promise<void>(res => { timer = setTimeout(res, deadlineMs); })]);
  if (timer) clearTimeout(timer);
  /* THE LATE ONES ARE NOT WAITED FOR AND NOT KEPT, AND NOT ABORTED: an abort of ours lands in exchangeFetch as a failed call (lib/exchangeGuard.ts failStreak,
     which the status page reads). Left to finish, a late read is an ordinary answer under its own timeout; this copy is taken now and nothing later enters it. */
  const done = { ...coins };
  return { interval, limit, coins: done, missing: COINS.filter(id => !done[id]), ts };
}
