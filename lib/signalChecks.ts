/* THE ARENA SIGNAL AS A COMBINATION (#1413 part 2a, owner 25 Dec 2026: "from the first place, it should be working at that way").
 *
 * One pure function for both cases, a strategy picked or not: the signal's direction goes in with every reading the page has, each reading
 * says whether it agrees, is against, says careful, or has nothing to say, and one result comes out.
 *
 * PM's decision after the first measurement (#3598, 25 Dec 2026):
 *   - The checks give a COUNT and a WORD only: most agree (two thirds or more of the checks with a reading), split, most disagree (one third or
 *     fewer); with no reading at all it says so. They never claim the signal is valid: no text may say the checks help until a measurement on
 *     unseen candles says so.
 *   - VALIDITY comes from facts, not from the share of checks: a Buy or Sell is valid until price touches its stop or its target, or the
 *     strategy fires the other way (signalValidity below).
 *   - Every check counts for every strategy, reversals too (a ticked indicator must change the result); a reversal strategy is flagged so the
 *     panel can say it trades against the trend.
 *   - Macro and news never vote: they only say careful. No reading never counts as agreeing.
 *   - The last AI read counts only when it was made for the same coin, timeframe, strategy, indicators and settings (its context key).
 *
 * Nothing here reads the network or the clock: the readings are worked out by the caller (the page, or the measuring script on past candles)
 * with the helpers below, so the same candles always give the same answer. */
import { emaArr, smaArr, bollingerBandsArr, psarArr, macdArr, type OHLCV } from './strategyCore.ts';

export type Dir = 'long' | 'short';
export type CheckVerdict = 'agrees' | 'against' | 'careful' | 'none';
export type CheckId = 'trend' | 'SMA' | 'BOLL' | 'SAR' | 'MACD' | 'vwap' | 'funding' | 'liquidity' | 'aiRead' | 'macro' | 'news';

/** A reading's own lean, before it is compared with the signal. null = no reading (warm-up, missing data, a feed that did not answer). */
export type Lean = Dir | 'neutral' | null;

export interface SignalChecksInput {
  dir: Dir;
  /** The EMA ribbon at the trader's own lengths: stacked up (long), stacked down (short), mixed (neutral). */
  trend?: Lean;
  /** Each ticked indicator's lean at the trader's own settings. Only ticked ones are passed. */
  indicators?: Array<{ id: 'SMA' | 'BOLL' | 'SAR' | 'MACD'; lean: Lean }>;
  /** Price against the day's VWAP: above (long), below (short). */
  vwap?: Lean;
  /** Funding against its own last 90 days (fundingLean below): crowded longs lean short, crowded shorts lean long. */
  funding?: Lean;
  /** Where the bigger liquidation pool sits (liquidityLean below): above price leans long (shorts to squeeze), below leans short. */
  liquidity?: Lean;
  /** The last finished Quick or Deep read, and the context it was made for. */
  aiRead?: { lean: Lean; contextKey: string } | null;
  /** The context of THIS signal (aiReadContextKey below). A read made for another context is not counted. */
  contextKey?: string;
  /** Macro and news never vote: true = say careful. */
  macroCareful?: boolean | null;
  newsCareful?: boolean | null;
  /** The picked strategy, if any: a reversal strategy is flagged in the output (REVERSAL_STRATEGIES). */
  strategyId?: string | null;
}

export type Agreement = 'most_agree' | 'split' | 'most_disagree' | 'no_reading';

export interface SignalChecksOutput {
  checks: Array<{ id: CheckId; verdict: CheckVerdict }>;
  /** A count and a word, never a claim of validity. */
  agreement: Agreement;
  agree: number;
  against: number;
  /** The number of checks that had a reading and voted (agree + against). */
  counted: number;
  /** True when macro or news said careful; never changes `agreement`. */
  careful: boolean;
  /** True when the picked strategy trades against the trend by design (a reversal); the panel says so beside the trend check. */
  againstTrendByDesign: boolean;
}

export const MOST_AGREE_SHARE = 2 / 3;
export const MOST_DISAGREE_SHARE = 1 / 3;
/** Strategies that trade AGAINST the trend by design (a reversal or a fade); every check still counts for them. */
/* Only the two the first measurement supports (PM, 25 Dec 2026): range_bounce had the trend checks with it in 0 of 161 signals, session_sweep in 13 of
   279. liq_sweep_mss agreed in 342 of 353, and rsi_divergence and supply_demand were mixed, so a line saying they trade against the trend would be false. */
export const REVERSAL_STRATEGIES: ReadonlySet<string> = new Set(['range_bounce', 'session_sweep']);

function vote(dir: Dir, lean: Lean | undefined): CheckVerdict {
  if (lean == null || lean === 'neutral') return 'none';
  return lean === dir ? 'agrees' : 'against';
}

/** THE ONE FUNCTION: the signal's direction and the readings in, each check's verdict and one result out. */
export function combineSignalChecks(i: SignalChecksInput): SignalChecksOutput {
  const checks: Array<{ id: CheckId; verdict: CheckVerdict }> = [];
  checks.push({ id: 'trend', verdict: vote(i.dir, i.trend) });
  for (const ind of i.indicators ?? []) checks.push({ id: ind.id, verdict: vote(i.dir, ind.lean) });
  checks.push({ id: 'vwap', verdict: vote(i.dir, i.vwap) });
  checks.push({ id: 'funding', verdict: vote(i.dir, i.funding) });
  checks.push({ id: 'liquidity', verdict: vote(i.dir, i.liquidity) });
  const aiSameContext = !!i.aiRead && !!i.contextKey && i.aiRead.contextKey === i.contextKey;
  checks.push({ id: 'aiRead', verdict: aiSameContext ? vote(i.dir, i.aiRead!.lean) : 'none' });
  checks.push({ id: 'macro', verdict: i.macroCareful ? 'careful' : 'none' });
  checks.push({ id: 'news', verdict: i.newsCareful ? 'careful' : 'none' });

  const agree = checks.filter(c => c.verdict === 'agrees').length;
  const against = checks.filter(c => c.verdict === 'against').length;
  const counted = agree + against;
  const careful = checks.some(c => c.verdict === 'careful');
  let agreement: Agreement;
  if (counted === 0) agreement = 'no_reading';
  else if (agree / counted >= MOST_AGREE_SHARE - 1e-9) agreement = 'most_agree';
  else if (agree / counted <= MOST_DISAGREE_SHARE + 1e-9) agreement = 'most_disagree';
  else agreement = 'split';
  return { checks, agreement, agree, against, counted, careful, againstTrendByDesign: !!i.strategyId && REVERSAL_STRATEGIES.has(i.strategyId) };
}

/** The context an AI read belongs to: the same coin, timeframe, strategy, ticked indicators and settings. */
export function aiReadContextKey(c: { coin: string; tf: string; strategyId: string | null; indicators: readonly string[]; params?: unknown }): string {
  const inds = [...c.indicators].sort().join(',');
  let params = '';
  try { params = JSON.stringify(c.params ?? null); } catch { params = ''; }
  return `${c.coin}|${c.tf}|${c.strategyId ?? ''}|${inds}|${params}`;
}

/* ── READINGS FROM CANDLES, at bar `at` (default: the last), with the trader's own numbers. Used by the page and by the measuring script. ── */

type Params = Readonly<Record<string, Readonly<Record<string, string | number | boolean>>>> | undefined;
function num(ip: Params, id: string, key: string, def: number, lo: number, hi: number): number {
  const v = ip?.[id]?.[key]; const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
}
const int = (ip: Params, id: string, key: string, def: number, lo: number, hi: number) => Math.round(num(ip, id, key, def, lo, hi));

/** The EMA ribbon at the trader's four lengths: all four stacked up is long, all down is short, otherwise neutral. */
export function trendLean(candles: readonly OHLCV[], ip?: Params, at = candles.length - 1): Lean {
  const cl = candles.slice(0, at + 1).map(c => c.close);
  const lens = [int(ip, 'EMA_RIBBON', 'e1', 9, 2, 400), int(ip, 'EMA_RIBBON', 'e2', 20, 2, 400), int(ip, 'EMA_RIBBON', 'e3', 50, 2, 400), int(ip, 'EMA_RIBBON', 'e4', 200, 2, 400)];
  if (cl.length < lens[3]) return null;
  const v = lens.map(n => emaArr(cl, n).at(-1));
  if (v.some(x => x == null || !isFinite(x))) return null;
  const [a, b, c, d] = v as number[];
  if (a > b && b > c && c > d) return 'long';
  if (a < b && b < c && c < d) return 'short';
  return 'neutral';
}

/** Each ticked indicator's lean at the trader's settings (the same defaults and limits as lib/indicatorReadings.ts). */
export function indicatorLeans(candles: readonly OHLCV[], selection: readonly string[], ip?: Params, at = candles.length - 1): Array<{ id: 'SMA' | 'BOLL' | 'SAR' | 'MACD'; lean: Lean }> {
  const cs = candles.slice(0, at + 1) as OHLCV[];
  const cl = cs.map(c => c.close);
  const price = cl[cl.length - 1];
  const out: Array<{ id: 'SMA' | 'BOLL' | 'SAR' | 'MACD'; lean: Lean }> = [];
  if (price == null || !isFinite(price)) return out;
  if (selection.includes('SMA')) {
    const v = smaArr(cl, int(ip, 'SMA', 'length', 12, 2, 400)).at(-1);
    out.push({ id: 'SMA', lean: v != null && isFinite(v) ? (price > v ? 'long' : price < v ? 'short' : 'neutral') : null });
  }
  if (selection.includes('BOLL')) {
    const b = bollingerBandsArr(cl, int(ip, 'BOLL', 'length', 20, 2, 400), num(ip, 'BOLL', 'mult', 2, 0.5, 5)).at(-1);
    out.push({ id: 'BOLL', lean: b && isFinite(b.mid) ? (price > b.mid ? 'long' : price < b.mid ? 'short' : 'neutral') : null });
  }
  if (selection.includes('SAR')) {
    const v = psarArr(cs, num(ip, 'SAR', 'start', 0.02, 0.001, 1), num(ip, 'SAR', 'step', 0.02, 0.001, 1), num(ip, 'SAR', 'max', 0.2, 0.01, 1)).at(-1);
    out.push({ id: 'SAR', lean: v != null && isFinite(v) ? (v < price ? 'long' : v > price ? 'short' : 'neutral') : null });
  }
  if (selection.includes('MACD')) {
    const m = macdArr(cl, int(ip, 'MACD', 'fast', 12, 2, 400), int(ip, 'MACD', 'slow', 26, 2, 400), int(ip, 'MACD', 'signal', 9, 2, 400)).at(-1);
    out.push({ id: 'MACD', lean: m && isFinite(m.dif) && isFinite(m.dea) ? (m.dif > m.dea ? 'long' : m.dif < m.dea ? 'short' : 'neutral') : null });
  }
  return out;
}

/** Price against the VWAP of its own UTC day (volume-weighted typical price since 00:00 UTC). No reading on 1d and longer, and none while the
 *  day holds fewer than two candles of the timeframe: one candle against itself says nothing (PM, #3598 item 4). */
export function vwapLean(candles: readonly OHLCV[], at = candles.length - 1, tfMs?: number): Lean {
  const bar = candles[at];
  if (!bar) return null;
  const step = tfMs ?? (at > 0 ? bar.time - candles[at - 1].time : 0);
  if (!(step > 0) || step >= 86_400_000) return null;
  const dayStart = Math.floor(bar.time / 86_400_000) * 86_400_000;
  let pv = 0, v = 0, n = 0;
  for (let k = at; k >= 0 && candles[k].time >= dayStart; k--) {
    n++;
    const c = candles[k];
    const tp = (c.high + c.low + c.close) / 3;
    pv += tp * c.volume; v += c.volume;
  }
  if (n < 2 || !(v > 0)) return null;
  const vwap = pv / v;
  return bar.close > vwap ? 'long' : bar.close < vwap ? 'short' : 'neutral';
}

/** Funding against its own last 90 days: in the top tenth, longs are crowded (leans short); in the bottom tenth, shorts are (leans long);
 *  in between it says nothing. Fewer than 30 past readings: no reading. */
export function fundingLean(current: number | null | undefined, history: readonly number[]): Lean {
  if (current == null || !isFinite(current)) return null;
  const h = history.filter(x => isFinite(x));
  if (h.length < 30) return null;
  const below = h.filter(x => x < current).length / h.length;
  if (below >= 0.9) return 'short';
  if (below <= 0.1) return 'long';
  return 'neutral';
}

/** Where the bigger liquidation pool sits near price: clearly bigger above (by 1.5x) leans long, clearly bigger below leans short. */
export function liquidityLean(above: number | null | undefined, below: number | null | undefined): Lean {
  if (above == null || below == null || !isFinite(above) || !isFinite(below) || above + below <= 0) return null;
  if (above >= below * 1.5) return 'long';
  if (below >= above * 1.5) return 'short';
  return 'neutral';
}

/* ── VALIDITY FROM FACTS (#3598 item 1, ships with stops for every strategy, row 189) ── */
export type Validity = { state: 'valid' } | { state: 'ended'; reason: 'stop' | 'target' | 'opposite'; at: number };

/** A signal stays valid until price touches its stop or its target, or the strategy fires the other way. Candles are those AFTER the signal
 *  candle, oldest first. A candle that touches both stop and target is read as the stop (the cautious reading: the order inside a candle is
 *  not known). A missing stop or target simply cannot end it. */
export function signalValidity(i: { dir: Dir; stop: number | null; target: number | null; after: readonly OHLCV[]; oppositeAt?: number | null }): Validity {
  for (const c of i.after) {
    if (i.oppositeAt != null && c.time >= i.oppositeAt) return { state: 'ended', reason: 'opposite', at: i.oppositeAt };
    const hitStop = i.stop != null && (i.dir === 'long' ? c.low <= i.stop : c.high >= i.stop);
    if (hitStop) return { state: 'ended', reason: 'stop', at: c.time };
    const hitTarget = i.target != null && (i.dir === 'long' ? c.high >= i.target : c.low <= i.target);
    if (hitTarget) return { state: 'ended', reason: 'target', at: c.time };
  }
  return { state: 'valid' };
}
