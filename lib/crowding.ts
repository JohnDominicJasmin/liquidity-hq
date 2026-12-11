import { SHARE_EDGES } from './fundingBands.ts';

/* ONE RULE AND ONE UNIT FOR "CROWDED LONGS / SHORTS" IN WHAT THE AI IS TOLD (#1651).
 *
 * The unit is the long/short account ratio, x:1, shown as is. One side is crowded from a 65% share (about 1.86:1 for longs, 0.54:1 for shorts). The prompts used 0.8, 0.6 and 0.5 for crowded shorts and 60% (1.5:1) for the label beside the figure. */

/* THE EDGES ARE THE APP'S OWN (lib/fundingBands.ts SHARE_EDGES, path 19): a side is crowded from a 65% share of the accounts, the same line the page and the prompt use.
 * They were the ratios 1.8:1 and 0.55:1 (64.3% and 35.5%), so between 64.3% and 65% the figure was "overleveraged" here and not heavy anywhere else. */
export const CROWDED_LONGS_ABOVE = SHARE_EDGES.heavy / (1 - SHARE_EDGES.heavy);
export const CROWDED_SHORTS_BELOW = (1 - SHARE_EDGES.heavy) / SHARE_EDGES.heavy;

export type Crowd = 'longs' | 'shorts' | null;

/** Which side is crowded, from the two shares (0..1). Null when neither is, or the ratio cannot be formed. */
export function crowdedSide(long: number, short: number): Crowd {
  if (!(long >= 0) || !(short > 0)) return null;
  const share = long / (long + short);
  return share >= SHARE_EDGES.heavy ? 'longs' : share <= 1 - SHARE_EDGES.heavy ? 'shorts' : null;
}

/** "(L/S 1.22:1) (balanced)", the same words wherever the figure is given to the AI. Empty when the ratio cannot be formed. */
export function ratioNote(long: number, short: number): string {
  if (!(long >= 0) || !(short > 0)) return '';
  const side = crowdedSide(long, short);
  return ` (L/S ${(long / short).toFixed(2)}:1)` + (side === 'longs' ? ' (overleveraged longs)' : side === 'shorts' ? ' (overleveraged shorts)' : ' (balanced)');
}
