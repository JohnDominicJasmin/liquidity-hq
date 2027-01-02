'use client';
/* A LIVE COIN PRICE THAT SHOWS ITS CHANGE (row 392, the owner, 2 Jan 2027: "add animation on the price changes by each coin"). The approved look: only the
 * digits that changed roll, up in the rise colour from below, down in the fall colour from above, about 250 ms with ease-out, then the normal ink.
 *
 * THE NUMBER IS ALWAYS RIGHT. The new price is in the page at once; the motion is only on top of it, on the digits that already read the new value, and it never
 * counts through prices that were not traded. It reads the price the page already has: no request, no timer per row (one shared IntersectionObserver
 * for every price on the page says which are on screen).
 *
 * NO MOTION on the first price, on a change of coin or timeframe (`resetKey`), after the tab was hidden or the browser was offline, for a price outside the
 * screen, or while the page says the price is old (`stale`, or the store's last-good flag for the Binance-only coins). At most one motion every
 * MIN_GAP_MS: a newer price in between is shown at once without its own motion, and ends a running one (no queue).
 *
 * NO SHIFT: tabular digits, and a moving digit is its own inline box of the same width, so the price's box is the width it would be without the motion.
 * Screen readers hear one plain number (a hidden copy), not single digits; the copy is not selectable, so copying the price gives the price once.
 * prefers-reduced-motion: no movement, only the short colour change (globals.css, .live-price-digit). */
import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { MarketContext } from '@/lib/marketStore';
import { UNIVERSE_BINANCE_ONLY } from '@/lib/coins';

export const LIVE_PRICE_MIN_GAP_MS = 500;
const BINANCE_ONLY_IDS = new Set<string>(Object.values(UNIVERSE_BINANCE_ONLY));

/* one observer for every live price on the page: which are on screen */
let observer: IntersectionObserver | null = null;
const onScreen = new WeakMap<Element, boolean>();
function watch(el: Element): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  observer ??= new IntersectionObserver(entries => { for (const e of entries) onScreen.set(e.target, e.isIntersecting); });
  observer.observe(el);
  return () => { observer?.unobserve(el); onScreen.delete(el); };
}

/** The positions in `next` of the digits that differ from `prev`, the two texts aligned on their right end (a price gains or loses digits on the left). */
export function changedDigits(prev: string, next: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < next.length; i++) {
    const j = prev.length - (next.length - i);
    if (/\d/.test(next[i]) && (j < 0 || prev[j] !== next[i])) out.push(i);
  }
  return out;
}

export default function LivePrice({ value, text, resetKey = '', coin, stale, plain = false, className, style }: {
  /** The price as a number (what it is, for the direction and for data-price). */
  value: number | null | undefined;
  /** The price as the page prints it. */
  text: string;
  /** A change of it (a new coin, a new timeframe) starts over: the next price does not move. */
  resetKey?: string;
  /** The coin, for the store's stale flag (a Binance-only coin served from the last good read). */
  coin?: string;
  /** The page says this price is old: nothing moves. */
  stale?: boolean;
  /** On a coloured ground (the heatmap's green and red tiles) the digits move in their normal ink, without the rise and fall colour, so the contrast holds. */
  plain?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const market = useContext(MarketContext);
  const isStale = stale === true || (!!coin && market?.store.binanceOnlyStaleAt != null && BINANCE_ONLY_IDS.has(coin));
  const last = useRef<{ key: string; value: number | null; text: string; motionAt: number } | null>(null);
  const away = useRef(false);   // the tab was hidden or the browser offline since the last price: the next change does not move
  const [motion, setMotion] = useState<{ id: number; dir: 'up' | 'down'; at: number[]; text: string } | null>(null);

  useEffect(() => (ref.current ? watch(ref.current) : undefined), []);
  useEffect(() => {
    const mark = () => { if (document.hidden || !navigator.onLine) away.current = true; };
    document.addEventListener('visibilitychange', mark);
    window.addEventListener('offline', mark);
    return () => { document.removeEventListener('visibilitychange', mark); window.removeEventListener('offline', mark); };
  }, []);

  useLayoutEffect(() => {
    const p = last.current;
    const v = value ?? null;
    last.current = { key: resetKey, value: v, text, motionAt: p?.motionAt ?? 0 };
    if (!p || p.text === text) return;
    const wasAway = away.current;
    away.current = false;
    const now = Date.now();
    const el = ref.current;
    const still = p.key !== resetKey || p.value == null || v == null || v === p.value || wasAway || isStale
      || document.hidden || (el != null && onScreen.get(el) === false) || now - p.motionAt < LIVE_PRICE_MIN_GAP_MS;
    const at = still ? [] : changedDigits(p.text, text);
    if (!at.length) { setMotion(null); return; }   // a newer price ends a running motion; nothing queues
    last.current.motionAt = now;
    setMotion({ id: now, dir: v! > p.value! ? 'up' : 'down', at, text });
  }, [value, text, resetKey, isStale]);

  const live = motion && motion.text === text ? motion : null;
  return (
    <span ref={ref} className={`live-price${className ? ` ${className}` : ''}`} style={style} data-testid="live-price" data-price={value ?? undefined} data-plain={plain ? '' : undefined}>
      <span className="sr-only" style={{ userSelect: 'none' }}>{text}</span>
      <span aria-hidden="true">
        {live
          ? Array.from(text, (ch, i) => (live.at.includes(i)
            ? <span key={`${live.id}-${i}`} className="live-price-digit" data-testid="live-price-digit" data-dir={live.dir}
                onAnimationEnd={i === live.at[live.at.length - 1] ? () => setMotion(m => (m && m.id === live.id ? null : m)) : undefined}>{ch}</span>
            : ch))
          : text}
      </span>
    </span>
  );
}
