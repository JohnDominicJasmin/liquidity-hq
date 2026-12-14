/* THE TRADES FLAGGED FOR EACH BIAS, AND THEIR LOGGED P&L, ADDED UP BY THE SERVER (path 10 hunt, PM 2026-12-11). The report used to ask the model for "what each bias cost": a sum of whichever trades it chose to cite, added up by the model and never
 * checked, under a page that promised an "estimated P&L drag". Now the server decides which trades each bias flags by a fixed rule, adds up their logged P&L, and hands those figures in as given. They are the P&L of the flagged trades,
 * NOT what the trader would have made without the bias, and the sets overlap (one trade can sit in several), so they are never added together. A trade with no P&L recorded is left out of the sum and counted apart, never $0. Pure. */
import { isRoundPrice, stopLossNumber } from './roundPrice.ts';

export type FlagKey = 'disposition' | 'overtrading' | 'momentum' | 'anchoring';
export interface FlagTrade { created_at?: unknown; closed_at?: unknown; result?: unknown; coin?: unknown; stop_loss?: unknown; pnl_usd?: unknown; pnl_r?: unknown; notes?: unknown }
export interface FlagSet { count: number; sumUsd: number | null; noPnl: number; examples: string[] }

/** Notes in which the trader names chasing or FOMO in their own words. */
export const MOMENTUM_NOTE = /\b(fomo|chas(?:e|ed|ing)|late entry|already (?:moved|moving|pumped|ran)|buy(?:ing)? the (?:top|pump))\b/i;

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function summarise(trades: FlagTrade[], dayOf: (t: FlagTrade) => string): FlagSet {
  const known = trades.map(t => num(t.pnl_usd)).filter((v): v is number => v !== null);
  return {
    count: trades.length,
    sumUsd: known.length ? known.reduce((s, v) => s + v, 0) : null,
    noPnl: trades.length - known.length,
    examples: trades.slice(0, 8).map(t => `${dayOf(t) || '-'} ${String(t.coin ?? '').toUpperCase()}`.trim()),
  };
}

/** The four flagged sets over the CLOSED trades (oldest first not required). `dayOf` is the customer's own calendar day of a trade. */
export function flaggedBiasSets(closed: FlagTrade[], dayOf: (t: FlagTrade) => string): Record<FlagKey, FlagSet> {
  const byTime = [...closed].sort((a, b) => Date.parse(String(a.created_at)) - Date.parse(String(b.created_at)));
  const disposition = closed.filter(t => t.result === 'LOSS' && (num(t.pnl_r) ?? 0) < -1);
  const anchoring = closed.filter(t => { const sl = stopLossNumber(t.stop_loss); return sl !== null && isRoundPrice(sl); });
  const momentum = closed.filter(t => typeof t.notes === 'string' && MOMENTUM_NOTE.test(t.notes));
  const overtrading: FlagTrade[] = [];
  byTime.forEach((t, i) => {
    if (i === 0) return;
    const prev = byTime[i - 1];
    if (prev.result !== 'LOSS' || dayOf(t) !== dayOf(prev)) return;
    const closedAt = Date.parse(String(prev.closed_at ?? ''));
    if (Number.isFinite(closedAt) && closedAt > Date.parse(String(t.created_at))) return;   // the loss had not closed when this trade was placed
    overtrading.push(t);
  });
  return {
    disposition: summarise(disposition, dayOf),
    overtrading: summarise(overtrading, dayOf),
    momentum: summarise(momentum, dayOf),
    anchoring: summarise(anchoring, dayOf),
  };
}

/** The prompt block that hands the figures in. */
export function flaggedBlock(sets: Record<FlagKey, FlagSet>): string {
  const usd = (v: number | null) => (v === null ? 'no P&L recorded' : `${v < 0 ? '-' : ''}$${Math.abs(v).toFixed(2)}`);
  const name: Record<FlagKey, string> = { disposition: 'Disposition effect (losses beyond 1R)', overtrading: 'Overtrading (same-day trades after a loss)', momentum: 'Momentum chasing (notes naming FOMO or chasing)', anchoring: 'Anchoring (round-number stops)' };
  const row = (k: FlagKey) => {
    const s = sets[k];
    return `- ${name[k]}: ${s.count} trades | logged P&L of those trades: ${usd(s.sumUsd)}${s.noPnl > 0 && s.sumUsd !== null ? ` (${s.noPnl} with no P&L recorded, left out)` : ''}${s.examples.length ? ` | e.g. ${s.examples.join(', ')}` : ''}`;
  };
  return ['FLAGGED TRADES AND THEIR LOGGED P&L (added up by the server; use these figures exactly as given, never recompute or estimate them):', row('disposition'), row('overtrading'), row('momentum'), row('anchoring'),
    'These are the logged P&L of the flagged trades, not what the trader would have made without the bias. A trade can be flagged for more than one bias, so never add these figures together.'].join('\n');
}
