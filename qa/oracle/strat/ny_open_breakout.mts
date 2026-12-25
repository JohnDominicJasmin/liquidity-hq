/* ny_open_breakout, from lib/strategies/nyOpenBreakout.ts header. The NEW YORK OPEN is 09:30 New York time on a weekday (13:30 UTC on daylight time, 14:30 UTC on standard time), computed from the date here with Intl, not imported. The OPENING RANGE is the high and low of the first 30 minutes from that open (every candle of the half hour must exist and be closed). BUY: after the range, the FIRST candle that closes ABOVE the range high; SELL: the first that closes BELOW the range low. Only the first close outside counts that session and it is current only while it is one of the last 2 closed candles; the session is the one that holds the last candle (today's, or the previous UTC day's if the last candle is before today's open) and the last candle must be less than 6 hours after the open. Candles of 30 minutes or finer that divide 30 minutes evenly (5m, 15m, 30m; 1m too); coarser: wait. Needs 10 candles. No call box. Compared: the candle, the side, the range high and low, the break level and the invalidation level. On a tokenized stock the framework's cash-session gate applies. */
import type { Oracle } from './types.mts';
export const compare = ['hi', 'lo', 'breakAt', 'inv'];
const DAY = 86_400_000;
const nyParts = (ms: number) => { const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)); const g = (t: string) => p.find((x) => x.type === t)!.value; return { wd: g('weekday'), h: Number(g('hour')), m: Number(g('minute')) }; };
const nyOpen = (ms: number): number | null => { const d0 = Math.floor(ms / DAY) * DAY; for (const hh of [13, 14]) { const c = d0 + hh * 3_600_000 + 30 * 60_000; const q = nyParts(c); if (q.h === 9 && q.m === 30) return ['Sat', 'Sun'].includes(q.wd) ? null : c; } return null; };
export const oracle: Oracle = (h, _win, env) => {
  const n = h.length; const tfMs = env.tfMs; const rangeMs = 30 * 60_000; if (n < 10 || !(tfMs > 0) || tfMs > rangeMs || rangeMs % tfMs !== 0) return { verdict: 'wait' };
  const last = h[n - 1]; let open: number | null = null;
  for (const back of [0, 1]) { const o = nyOpen(last.time - back * DAY); if (o != null && o <= last.time) { open = o; break; } }
  if (open == null || last.time >= open + 6 * 3_600_000) return { verdict: 'wait' };
  const rangeEnd = open + rangeMs; const inRange = h.filter((c) => c.time >= open! && c.time < rangeEnd);
  if (inRange.length !== rangeMs / tfMs || last.time < rangeEnd) return { verdict: 'wait' };
  const hi = Math.max(...inRange.map((c) => c.high)), lo = Math.min(...inRange.map((c) => c.low));
  for (let i = 0; i < n; i++) { const c = h[i]; if (c.time < rangeEnd) continue; if (c.close > hi || c.close < lo) { if (i < n - 2) return { verdict: 'wait' }; const up = c.close > hi; return { verdict: up ? 'buy' : 'sell', ts: c.time, hi, lo, breakAt: up ? hi : lo, inv: up ? lo : hi }; } }
  return { verdict: 'wait' };
};
