'use client';
/* A LIVE COIN PRICE THAT SHOWS ITS CHANGE (row 392, the owner, 2 Jan 2027: "add animation on the price changes by each coin"). The approved look: only the
 * digits that changed roll, up from below in the rise colour, down from above in the fall colour. The roll (transform and opacity) takes about 250 ms;
 * the colour stays and fades to the normal ink until about 700 ms.
 *
 * THE NUMBER IS ALWAYS RIGHT. The new price is in the page at once, and the text read from the page is always exactly the price: at rest it is one plain
 * text, and the digit boxes exist only while they move. It never counts through prices that were not traded. It reads the price the page already has:
 * no request; one shared IntersectionObserver for every price on the page says which are on screen; a timer exists only while a motion runs.
 *
 * FAST MARKETS (PM, 2 Jan 2027). The chart can publish several prices a second. A running motion always plays to its end: a newer price of the same length
 * changes the characters at once, the digits in motion keep moving (the same boxes, no restart), the others simply change. It ends early only on another
 * length, another coin, a hidden tab or an old price. A new motion starts at the earliest MOTION_MS after the last one started (when it has ended).
 *
 * NO MOTION on the first price, on a change of coin (`resetKey`), after the tab was hidden or the browser offline, for a price outside the screen, or while
 * the page says the price is old (`stale`, or the store's last-good flag for the Binance-only coins). THE FEED (PM, 2 Jan 2027): no motion while the prices
 * failed or the socket is neither 'Live' nor 'Live · backup feed' (the backup feed's prices are real reads, so they move); a running motion ends then, and
 * the first change after the feed comes back does not move (the same flag as a hidden tab), which also covers a page's first seconds (connecting, then
 * the first live price). A socket that says Live but sent nothing for 10 s is not caught: its next price is a real change, and a clock in every price is
 * not worth it. Only what the market context already gives; with no context, as before. NO SHIFT: tabular digits, and a moving digit is its own
 * inline box of the same width. prefers-reduced-motion: no movement, only the colour (globals.css); on a coloured ground (`plain`), nothing at all. */
import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { MarketContext } from '@/lib/marketStore';
import { UNIVERSE_BINANCE_ONLY } from '@/lib/coins';

/** A motion's whole length: the roll (250 ms) inside it, the colour fading until here. The next motion starts at the earliest this long after the last one started. */
export const LIVE_PRICE_MOTION_MS = 700;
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
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The positions in `next` of the digits that differ from `prev`, the two texts aligned on their right end (a price gains or loses digits on the left). */
export function changedDigits(prev: string, next: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < next.length; i++) {
    const j = prev.length - (next.length - i);
    if (/\d/.test(next[i]) && (j < 0 || prev[j] !== next[i])) out.push(i);
  }
  return out;
}

type Motion = { id: number; dir: 'up' | 'down'; at: number[]; len: number; key: string };

export default function LivePrice({ value, text, resetKey = '', coin, stale, plain = false, className, style }: {
  /** The price as a number (what it is, for the direction and for data-price). */
  value: number | null | undefined;
  /** The price as the page prints it. */
  text: string;
  /** A change of it (a new coin) starts over: the next price does not move. */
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
  const feedOk = !market || (!market.store.pricesFailed && (market.store.wsStatus === 'Live' || market.store.wsStatus === 'Live · backup feed'));
  const last = useRef<{ key: string; value: number | null; text: string } | null>(null);
  const startedAt = useRef(0);
  const away = useRef(false);   // the tab was hidden or the browser offline since the last price: the next change does not move
  const [motion, setMotion] = useState<Motion | null>(null);

  useEffect(() => (ref.current ? watch(ref.current) : undefined), []);
  useEffect(() => {
    const mark = () => { if (document.hidden || !navigator.onLine) { away.current = true; setMotion(null); } };
    document.addEventListener('visibilitychange', mark);
    window.addEventListener('offline', mark);
    return () => { document.removeEventListener('visibilitychange', mark); window.removeEventListener('offline', mark); };
  }, []);
  /* the feed is not live: a running motion ends, and the first change after it comes back does not move (the hidden tab's flag) */
  useEffect(() => { if (!feedOk) { away.current = true; setMotion(null); } }, [feedOk]);
  /* the one timer, only while a motion runs: it ends the motion after its whole length (no animationend is waited for, so a digit that left can never keep it) */
  useEffect(() => {
    if (!motion) return;
    const id = setTimeout(() => setMotion(m => (m && m.id === motion.id ? null : m)), LIVE_PRICE_MOTION_MS);
    return () => clearTimeout(id);
  }, [motion]);

  useLayoutEffect(() => {
    const p = last.current;
    const v = value ?? null;
    last.current = { key: resetKey, value: v, text };
    if (!p || p.text === text) return;
    const wasAway = away.current;
    /* still away (feed down, tab hidden, offline): the flag stays on, so the first change AFTER the return never moves, however many came meanwhile */
    away.current = !feedOk || document.hidden || !navigator.onLine;
    const now = Date.now();
    const el = ref.current;
    const broken = p.key !== resetKey || wasAway || isStale || !feedOk || document.hidden;
    if (motion) {
      /* a running motion plays to its end; another length, coin, a hidden tab or an old price ends it now */
      if (broken || motion.key !== resetKey || motion.len !== text.length) setMotion(null);
      return;
    }
    if (broken || p.value == null || v == null || v === p.value || (el != null && onScreen.get(el) === false)
      || now - startedAt.current < LIVE_PRICE_MOTION_MS || (plain && reducedMotion())) return;
    const at = changedDigits(p.text, text);
    if (!at.length) return;
    startedAt.current = now;
    setMotion({ id: now, dir: v > p.value ? 'up' : 'down', at, len: text.length, key: resetKey });
  }, [value, text, resetKey, isStale, feedOk]);   // eslint-disable-line react-hooks/exhaustive-deps -- `motion` and `plain` are read at a price change, not a reason for one

  const live = motion && motion.len === text.length && motion.key === resetKey ? motion : null;
  return (
    <span ref={ref} className={`live-price${className ? ` ${className}` : ''}`} style={style} data-testid="live-price" data-price={value ?? undefined} data-plain={plain ? '' : undefined}>
      {live
        ? Array.from(text, (ch, i) => (live.at.includes(i)
          ? <span key={`${live.id}-${i}`} className="live-price-digit" data-testid="live-price-digit" data-dir={live.dir}>{ch}</span>
          : ch))
        : text}
    </span>
  );
}
