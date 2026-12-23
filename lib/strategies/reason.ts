import type { LabelKey } from '../labelKeys.ts';
import { priceText } from '../numberFormat.ts';
import type { StrategyDef, StrategyResult } from './types.ts';

/* THE ONE-LINE REASON A STRATEGY GIVES FOR ITS CALL, in one place. The Arena's call box (components/StrategyCallBox.tsx) and the AI read's
 * strategy line (lib/arenaStrategyRead.ts) both word the call through this, so the read is handed the same sentence the trader sees. `t` is the
 * caller's label lookup: the page's t() in the browser, the shipped English labels on the server. */

type T = (key: LabelKey, vars?: Record<string, string | number>) => string;

/** Numbers in a reason that are NOT prices of the coin: a candle count (`n`) and two percentages (`fr`, `oi`). They go through priceText as they always did (a separate, older wording defect: "$8 candles", "funding $0.01%"), so they are never given the coin's currency sign. */
const NOT_A_COIN_PRICE = new Set(['n', 'fr', 'oi']);

/** The result's numbers as the reason sentence prints them: prices through priceText, counts and the EMA tag as plain integers.
 *  `sign` is the coin's currency sign (currencyPrefix(coin)): a Hong Kong listing is quoted in HK$, so its prices say HK$ and not "$"; the default is the dollar sign and then every string is exactly what it was. */
export function strategyPriceParams(r: StrategyResult | null, sign = '$'): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(r?.params ?? {})) {
    if (typeof v !== 'number') continue;
    if (k === 'tag' || k.startsWith('count')) { out[k] = String(v); continue; }
    const p = priceText(v);
    out[k] = sign === '$' || NOT_A_COIN_PRICE.has(k) ? p : p.replace('$', sign);
  }
  return out;
}

export function strategyReasonText(def: StrategyDef, r: StrategyResult, t: T, sign = '$'): string {
  const priceParams = strategyPriceParams(r, sign);
  const alt = def.reasonKeyFor?.(r) ?? null;
  if (alt) return t(alt, { ...priceParams, tag: String(r.params.tag ?? '') });
  if (r.verdict === 'buy') return t(def.reasonBuyKey, priceParams);
  if (r.verdict === 'sell') return t(def.reasonSellKey, priceParams);
  return t(def.reasonWaitKey);
}
