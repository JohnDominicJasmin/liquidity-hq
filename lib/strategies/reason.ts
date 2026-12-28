import type { LabelKey } from '../labelKeys.ts';
import { priceText, UNKNOWN_NUMBER } from '../numberFormat.ts';
import type { StrategyDef, StrategyResult } from './types.ts';

/* THE ONE-LINE REASON A STRATEGY GIVES FOR ITS CALL, in one place. The Arena's call box (components/StrategyCallBox.tsx) and the AI read's
 * strategy line (lib/arenaStrategyRead.ts) both word the call through this, so the read is handed the same sentence the trader sees. `t` is the
 * caller's label lookup: the page's t() in the browser, the shipped English labels on the server. */

type T = (key: LabelKey, vars?: Record<string, string | number>) => string;

/** Numbers in a reason that are NOT prices of the coin: a candle count (`n`) and two percentages (`fr` funding, `oi` open-interest change). They print as plain numbers, never with a currency sign:
 *  `n` a whole number, `fr` four decimals (the same four the Arena's Funding figure shows: 0.0123), `oi` up to two decimals without trailing zeros (4.2, 4.25). */
function plainNumber(k: string, v: number): string | null {
  if (k !== 'n' && k !== 'fr' && k !== 'oi') return null;
  if (!Number.isFinite(v)) return UNKNOWN_NUMBER;
  if (k === 'n') return String(Math.round(v));
  return k === 'fr' ? v.toFixed(4) : String(Number(v.toFixed(2)));
}

/** The result's numbers as the reason sentence prints them: prices through priceText, counts and the EMA tag as plain integers.
 *  `sign` is the coin's currency sign (currencyPrefix(coin)): a Hong Kong listing is quoted in HK$, so its prices say HK$ and not "$"; the default is the dollar sign and then every string is exactly what it was. */
export function strategyPriceParams(r: StrategyResult | null, sign = '$'): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(r?.params ?? {})) {
    if (typeof v !== 'number') continue;
    if (k === 'tag' || k.startsWith('count')) { out[k] = String(v); continue; }
    const plain = plainNumber(k, v);
    if (plain !== null) { out[k] = plain; continue; }
    const p = priceText(v);
    out[k] = sign === '$' ? p : p.replace('$', sign);
  }
  return out;
}

/** A time in a reason (the EMA stack's "in bearish order since {time}"): UTC by default, as the AI read gets it; the call box passes the reader's own clock. */
export const utcReasonTime = (ms: number): string => `${new Date(ms).toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })} UTC`;

/** `lastDir`: the direction of the last signal shown, when known (the call box); the AI read and the server pass none. */
export function strategyReasonText(def: StrategyDef, r: StrategyResult, t: T, sign = '$', timeText: (ms: number) => string = utcReasonTime, lastDir: 'long' | 'short' | null = null): string {
  const priceParams = strategyPriceParams(r, sign);
  const alt = def.reasonKeyFor?.(r, lastDir) ?? null;
  if (alt) return t(alt, { ...priceParams, tag: String(r.params.tag ?? ''), ...(typeof r.params.orderSince === 'number' ? { time: timeText(r.params.orderSince) } : {}) });
  if (r.verdict === 'buy') return t(def.reasonBuyKey, priceParams);
  if (r.verdict === 'sell') return t(def.reasonSellKey, priceParams);
  return t(def.reasonWaitKey);
}
