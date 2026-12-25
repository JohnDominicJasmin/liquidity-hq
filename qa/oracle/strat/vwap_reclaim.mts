/* vwap_reclaim, from lib/strategies/vwapReclaim.ts header. VWAP = the SESSION VWAP: volume-weighted average of the typical price ((high+low+close)/3) from 00:00 UTC of the candle's day (the whole day's candles from the recorded history), reset each day. BUY: a candle closes above VWAP after at least 3 consecutive closes below it; SELL the reverse (closes below after at least 3 above). Current only while that candle is one of the last 2 closed candles and the session has at least 6 closed candles. A call ENDS (and is not shown) when a later closed candle of the day closes back through the VWAP of the signal candle (a BUY ends on a close below it, a SELL on a close above it). Timeframes up to 1h only; needs 10 candles. No call box. Compared: the candle, the side, the VWAP and the run length. */
import type { Oracle } from './types.mts';
const DAY = 86_400_000;
export const compare = ['vwap', 'countBars'];
export const oracle: Oracle = (h, win, env) => {
  if (win.length < 10 || !(env.tfMs > 0) || env.tfMs > 3_600_000) return { verdict: 'wait' };
  const day = Math.floor(h[h.length - 1].time / DAY); let start = h.length - 1; while (start - 1 >= 0 && Math.floor(h[start - 1].time / DAY) === day) start--;
  const sess = h.slice(start); if (sess.length < 6) return { verdict: 'wait' };
  const vw: number[] = []; let pv = 0, vol = 0; for (const c of sess) { const v = c.volume > 0 ? c.volume : 0; pv += ((c.high + c.low + c.close) / 3) * v; vol += v; vw.push(vol > 0 ? pv / vol : NaN); }
  if (!Number.isFinite(vw[vw.length - 1])) return { verdict: 'wait' };
  const m = sess.length; const side = (i: number): 1 | -1 | 0 => (!Number.isFinite(vw[i]) ? 0 : sess[i].close > vw[i] ? 1 : sess[i].close < vw[i] ? -1 : 0);
  for (let k = m - 1; k >= Math.max(1, m - 2); k--) {
    const s = side(k); if (s === 0) continue; let run = 0; for (let i = k - 1; i >= 0 && side(i) === -s; i--) run++; if (run < 3) continue;
    let ended = false; for (let i = k + 1; i < m && !ended; i++) ended = s === 1 ? sess[i].close < vw[k] : sess[i].close > vw[k]; if (ended) continue;
    return { verdict: s === 1 ? 'buy' : 'sell', ts: sess[k].time, vwap: vw[k], countBars: run };
  }
  return { verdict: 'wait' };
};
