'use client';
import { memo, useState } from 'react';
import type { CoinId } from '@/lib/marketStore';
import { withAlpha } from '@/lib/color';
import { COIN_ICON_IDS } from '@/lib/coinIconSet';

/** Crypto coin icon - locally bundled real logo for every supported coin (public/coin-icons/{coin}.png). */
/* `square` exists because the radius is set INLINE below, and an inline style
 * beats a stylesheet rule without !important - so a terminal-scoped CSS
 * override would have silently done nothing. That is exactly how #629's first
 * attempt at hiding the price ticker failed, and the lesson is the same one:
 * when the component sets the value, the component owns the decision.
 *
 * Opt-in rather than derived from `size`, so the current design's own 26px
 * marks are untouched - the project's radius ruling (50% only on inherently
 * circular glyphs, <=24px) is what makes the terminal's 26px one wrong, and
 * only that call site is being corrected here. The frames keep their 16px
 * rail marks round, so this is not "squares everywhere". */
/* decorative: the icon sits next to the coin's own name (e.g. inside a button
   labelled "BTC"), so alt="" keeps the accessible name from reading "btc BTC". */
export default function CoinIcon({ coin, size = 22, color, bg, square = false, decorative = false }: { coin: CoinId; size?: number; color?: string; bg?: string; square?: boolean; decorative?: boolean }) {
  /* #703: a CLASS, not just the inline radius. The inline value cannot win -
     terminal's shells carry blanket `.<page>-root * { border-radius: 0
     !important }` rules, and no inline declaration beats !important. Removing
     .coin-icon from the 50%-exemption list in #630/#631 was done on the
     reasoning that "CoinIcon sets border-radius inline on every render path, so
     its default already keeps the rail's 16px marks round without a rule". That
     reasoning is wrong in exactly the way #633 was: it holds against ordinary
     rules and not against !important, so the 16px marks went square everywhere a
     blanket rule applies. Nobody saw it because the icons are small and the
     inline declaration still reads `50%` in source.

     The size test lives here because the ruling is about size and a selector
     cannot measure one - which is what that same comment correctly said. The
     class carries the component's decision to a place that can outrank the
     blanket. */
  const radius = square ? 0 : '50%';
  const round = !square && size <= 24;   // radius-ruling.md: 50% only at 24px or under
  const cls = round ? 'coin-icon coin-icon-round' : 'coin-icon';
  const [failed, setFailed] = useState(false);
  const hasIcon = COIN_ICON_IDS.has(coin);   // a coin with no bundled file never requests one
  const src = `/coin-icons/${coin}.png`;
  // A coin with no bundled file (COIN_ICON_IDS) lands here without any request; a listed file that still fails to load lands here too.
  // The fallback is a plain neutral shape in the same silhouette as
  // the icon it replaces - never a letter/text abbreviation.
  if (failed || !hasIcon) {
    return (
      <span className={cls} style={{
        width: size, height: size, borderRadius: radius, flexShrink: 0,
        background: bg ?? 'rgba(255,255,255,0.07)',
        border: `0.5px solid ${color ? withAlpha(color, '44') : 'rgba(255,255,255,0.1)'}`,
        display: 'inline-block',
      }} />
    );
  }
  return (
    // Deliberately a plain <img>, not next/image. These are 22px PNGs already
    // bundled in public/coin-icons and dozens render at once in coin lists and
    // tables. next/image would put each one through the image optimizer for no
    // gain at that size, and none of them is ever the LCP element - the rule is
    // arguing about a cost this particular image does not have.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={cls}
      src={src}
      alt={decorative ? '' : coin}
      width={size}
      height={size}
      style={{ borderRadius: radius, flexShrink: 0, display: 'block' }}
      onError={() => setFailed(true)}
    />
  );
}

/* For the Dashboard and Markets lists, which redraw on every price tick (#2902 item 10): this one redraws only when its own props, all plain
   values, change. The default export is unchanged for every other page. */
export const MemoCoinIcon = memo(CoinIcon);
