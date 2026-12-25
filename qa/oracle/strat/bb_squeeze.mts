/* bb_squeeze, from lib/strategies/bollingerSqueeze.ts header. Bands: the 20-candle average of closes +/- 2 standard deviations (population), computed on the WHOLE history. BANDWIDTH = (upper - lower) / middle. A SQUEEZE candle: its bandwidth is at or below the 20th percentile of the bandwidth of the 100 candles before it (the share of those that are strictly below it, in percent, is at most 20; at least 90 of the 100 must exist). BUY: a candle closes above the upper band, the previous candle did not, and at least 5 of the 8 candles before it were squeeze candles. SELL: the mirror below the lower band. Current while it is one of the last 2 closed candles. A call ENDS when a later closed candle closes back through the middle band of the signal candle (a BUY ends on a close below it, a SELL on a close above it). Needs 130 candles. No call box. Compared: the candle, the side, the band, the middle and the squeeze count. */
import type { Oracle } from './types.mts';
export const compare = ['band', 'mid', 'countSqueeze'];
const bands = (cl: number[]) => { const mid: number[] = [], up: number[] = [], dn: number[] = []; for (let i = 0; i < cl.length; i++) { if (i < 19) { mid.push(NaN); up.push(NaN); dn.push(NaN); continue; } let s = 0; for (let j = i - 19; j <= i; j++) s += cl[j]; const m = s / 20; let v = 0; for (let j = i - 19; j <= i; j++) v += (cl[j] - m) ** 2; const sd = Math.sqrt(v / 20); mid.push(m); up.push(m + 2 * sd); dn.push(m - 2 * sd); } return { mid, up, dn }; };
const memo = new WeakMap<object, ReturnType<typeof bands>>();
export const oracle: Oracle = (h, win) => {
  if (win.length < 130) return { verdict: 'wait' };
  const cl = h.map((c) => c.close); const n = h.length; const b = bands(cl); void memo;
  const bw = cl.map((_, i) => (b.mid[i] > 0 ? (b.up[i] - b.dn[i]) / b.mid[i] : NaN));
  const squeezed = (i: number): boolean => { if (!Number.isFinite(bw[i])) return false; const hist = bw.slice(i - 100, i).filter(Number.isFinite); if (hist.length < 90) return false; return (hist.filter((v) => v < bw[i]).length / hist.length) * 100 <= 20; };
  for (let k = n - 1; k >= n - 2; k--) {
    if (!Number.isFinite(b.up[k]) || !Number.isFinite(b.up[k - 1])) continue;
    const up = cl[k] > b.up[k] && !(cl[k - 1] > b.up[k - 1]), dn = cl[k] < b.dn[k] && !(cl[k - 1] < b.dn[k - 1]); if (!up && !dn) continue;
    let sq = 0; for (let i = k - 8; i < k; i++) if (squeezed(i)) sq++; if (sq < 5) continue;
    let ended = false; for (let i = k + 1; i < n && !ended; i++) ended = up ? cl[i] < b.mid[k] : cl[i] > b.mid[k]; if (ended) continue;
    return { verdict: up ? 'buy' : 'sell', ts: h[k].time, band: up ? b.up[k] : b.dn[k], mid: b.mid[k], countSqueeze: sq };
  }
  return { verdict: 'wait' };
};
