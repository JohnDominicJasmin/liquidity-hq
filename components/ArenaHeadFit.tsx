'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import type { LabelKey } from '@/lib/labelKeys';
import { loadLocalLocale, useLabels } from '@/lib/labels';
import { sentenceCase } from '@/lib/sentenceCase';
import { fitHeadPure, HEAD_FIT } from '@/lib/arenaHeadFit';
import { dateLocale } from '@/lib/dateLocale';
import { longestVerdictTime } from '@/components/ArenaVerdictRow';

/* THE ARENA HEADER'S FIT (desktop, from 981 px; #1263: "Timeframes: Mixed Signals" pushed "How this page works" past a 1280 window).
 *
 * The header is the title, the coin block, the verdict row and "How this page works". The verdict row's words are on one line, so what the header needs depends on the words in the cells; decided from the LIVE words it would change
 * height whenever a verdict changed. So the decision is made from the LONGEST word every cell can say (the hidden ghost row below, measured and never shown), the longest coin block (390 px: RENDER) and the real width of the header.
 * It is therefore the same whatever the cells say now, and changes only with the width and the language. What gives up space, in this order (PM, 2026-12-24):
 *   1. the gaps between the cells (28 px down to 12 px), and the empty width the price block used to reserve (150 px, the longest real price and change need 140);
 *   2. "How this page works" shows only its "?" (the same button: the full name stays for screen readers and as its tooltip);
 *   3. only then the verdict row takes its own line (the layout 981 to 1199 px always had), the link at the right end of the FIRST line. Never a third line.
 *   4. a language or system font so wide that even that does not fit: the words of a cell may take two lines (the height of two lines reserved), still on that one verdict line.
 * It re-fits when the header is resized, the language changes or a font arrives.
 *
 * EVERY WORD A CELL CAN SAY, mirroring buildVerdictCells (components/ArenaVerdictRow.tsx) and the panels that publish into it: the AI read words with a 100% confidence, the Confluence and EMA ribbon verdicts (sentence-cased like the panels
 * do), the Timeframes verdicts, the strategy words and the shared states. A NEW WORD in a cell goes in this list too. */
const SHARED: LabelKey[] = ['ARENA_VERDICT_LOADING', 'ARENA_VERDICT_UNAVAILABLE'];
type CellId = 'ai' | 'confluence' | 'ema' | 'timeframes' | 'strategy';
const KEYS: Record<CellId, LabelKey[]> = {
  ai: ['ARENA_VERDICT_LONG', 'ARENA_VERDICT_LEAN_LONG', 'ARENA_VERDICT_SHORT', 'ARENA_VERDICT_LEAN_SHORT', 'ARENA_VERDICT_WAIT', 'ARENA_VERDICT_SIGN_IN', 'ARENA_VERDICT_NOT_RUN', ...SHARED],
  confluence: ['CONFLUENCE_SCORE_VERDICT_STRONG_BULL', 'CONFLUENCE_SCORE_VERDICT_LEANING_BULL', 'CONFLUENCE_SCORE_VERDICT_MIXED', 'CONFLUENCE_SCORE_VERDICT_LEANING_BEAR', 'CONFLUENCE_SCORE_VERDICT_STRONG_BEAR', 'ARENA_VERDICT_PRO', ...SHARED],
  ema: ['EMA_SIGNAL_V_FREEZE', 'EMA_SIGNAL_V_LONG_SETUP', 'EMA_SIGNAL_V_SHORT_SETUP', 'EMA_SIGNAL_V_TRENDING_LONG', 'EMA_SIGNAL_V_TRENDING_SHORT', 'ARENA_VERDICT_PRO', ...SHARED],
  timeframes: ['MULTI_TF_ALIGNMENT_VERDICT_BULLISH', 'MULTI_TF_ALIGNMENT_VERDICT_BEARISH', 'MULTI_TF_ALIGNMENT_VERDICT_CONFLICTING', 'MULTI_TF_ALIGNMENT_VERDICT_MIXED', 'MULTI_TF_ALIGNMENT_VERDICT_NO_DATA', ...SHARED],
  strategy: ['ARENA_LINE_LONG', 'ARENA_LINE_SHORT', 'ARENA_LINE_WAIT', 'ARENA_VERDICT_AUTO', 'STRATEGY_PANEL_SET_CUSTOM', ...SHARED],
};
const ORDER: CellId[] = ['ai', 'confluence', 'ema', 'timeframes', 'strategy'];
/* THE WAIT WITH ITS LAST SIGNAL (#1263, 2026-12-29): while a strategy is picked the Strategy cell can say "Wait, last Buy <time>", the longest thing it says, so the desktop fit counts both phrases with the longest time this
 * reader's clock can write (longestVerdictTime). The phone row's height for them comes from a hidden copy of the row with the words the cells say now (components/ArenaVerdictRow.tsx), not from this ghost: with no strategy
 * picked the phrase cannot come up and both rows are as they were. */
const WAIT_LAST: LabelKey[] = ['ARENA_LINE_WAIT_LAST_BUY', 'ARENA_LINE_WAIT_LAST_SELL'];
type TV = (k: LabelKey, v?: Record<string, string | number>) => string;
const waitLast = (t: TV, time: string | undefined) => (time ? WAIT_LAST.map(k => t(k, { time })) : []);
/* THE PHONE ROW (up to 980 px) says the SHORT words where the panels publish one (Lean long, Strong bull, Mixed ...) and the phone tab names as labels. Its cells wrap their words, so what must fit in the row is the longest single WORD of each cell:
 * the phone ghost cell is as wide as that word (min-content), and when the five do not fit side by side in this language and width the cells go on two rows of three columns (data-vfit="wrap").
 * THE GHOST CELL HOLDS EVERY PHRASE OF ITS CELL STACKED IN ONE PLACE (PM, 2026-12-25: Russian at 360 px reserved 120 px for a row that used 53, a 70 px empty strip above the market line). Stacked, the cell is as wide as its longest word and as tall
 * as its tallest phrase, so the ghost laid out like the row's two rows is the height the row needs with the longest words of this language, and that height is what the row keeps (lib/arenaHeadFit.ts). */
const PHONE_KEYS: Record<CellId, LabelKey[]> = {
  ai: ['ARENA_VSHORT_LEAN_LONG', 'ARENA_VSHORT_LEAN_SHORT', 'ARENA_VERDICT_LONG', 'ARENA_VERDICT_SHORT', 'ARENA_VERDICT_WAIT', 'ARENA_VERDICT_SIGN_IN', 'ARENA_VERDICT_NOT_RUN'],
  confluence: ['ARENA_VSHORT_STRONG_BULL', 'ARENA_VSHORT_STRONG_BEAR', 'ARENA_VSHORT_MIXED', 'CONFLUENCE_SCORE_VERDICT_LEANING_BULL', 'CONFLUENCE_SCORE_VERDICT_LEANING_BEAR', 'ARENA_VERDICT_PRO'],
  ema: KEYS.ema.filter(k => !SHARED.includes(k)), timeframes: KEYS.timeframes.filter(k => !SHARED.includes(k)), strategy: KEYS.strategy.filter(k => !SHARED.includes(k)),
};
/* "Loading" and "Unavailable" are left out of the phone worst case: a cell says them while its source loads or fails, all five at once only in an outage or at the first second, and "Unavailable" cannot wrap. */
const PHONE_LABEL: Record<CellId, LabelKey> = { ai: 'ARENA_TAB_AI', confluence: 'ARENA_TAB_SIGNALS', ema: 'ARENA_TAB_RIBBON', timeframes: 'ARENA_TAB_TIMES', strategy: 'ARENA_TAB_STRATEGY' };
export function phoneWords(t: TV, id: CellId): string[] {
  return PHONE_KEYS[id].map(k => {
    let w = t(k);
    if (id === 'ai' && (WITH_CONFIDENCE.has(k) || k === 'ARENA_VSHORT_LEAN_LONG' || k === 'ARENA_VSHORT_LEAN_SHORT')) w += ' 100%';
    if (id === 'ema') w = w.replace(/^[^\p{L}\p{N}]+/u, '').trim();
    if (id === 'ema' || id === 'confluence') w = sentenceCase(w);
    /* a leading mark ("▼ Bearish") stays on the line of its word, as it does in the row (components/ArenaVerdictRow.tsx) */
    return w.replace(/^([^\p{L}\p{N}\s]+)\s+/u, '$1 ');
  });
}
const LABEL: Record<CellId, LabelKey> = { ai: 'ARENA_VERDICT_AI', confluence: 'ARENA_VERDICT_CONFLUENCE', ema: 'ARENA_VERDICT_EMA', timeframes: 'ARENA_VERDICT_TIMEFRAMES', strategy: 'ARENA_VERDICT_STRATEGY' };
const WITH_CONFIDENCE = new Set<LabelKey>(['ARENA_VERDICT_LONG', 'ARENA_VERDICT_LEAN_LONG', 'ARENA_VERDICT_SHORT', 'ARENA_VERDICT_LEAN_SHORT', 'ARENA_VERDICT_WAIT']);

export function ghostWords(t: TV, id: CellId, time?: string): string[] {
  return [...KEYS[id].map(k => {
    let w = t(k);
    if (id === 'ai' && WITH_CONFIDENCE.has(k)) w += ' 100%';
    if (id === 'ema') w = w.replace(/^[^\p{L}\p{N}]+/u, '').trim();
    if (id === 'ema' || id === 'confluence') w = sentenceCase(w);
    return w;
  }), ...(id === 'strategy' ? waitLast(t, time) : [])];
}

function fitHead(ghost: HTMLElement, ghostP: HTMLElement | null): boolean { return fitHeadPure(ghost, ghostP, HEAD_FIT); }

/* `pickKnown`: whether the saved strategy is known yet (the account's settings answered, or nobody is signed in). Until then a browser whose cached settings hold a
 * saved strategy (html[data-strat="1"], the pre-paint hint in components/RootDocument.tsx) counts the Strategy cell's "Wait, last Buy <time>" from the first paint
 * (data-wp, drawn by globals.css), so the header does not change shape when the pick arrives with the settings (PM, 2 Jan 2027). */
export default function ArenaHeadFit({ strategyPicked = false, pickKnown = true }: { strategyPicked?: boolean; pickKnown?: boolean }) {
  const { t, loading, locale } = useLabels();
  /* ONCE COUNTED, THE WAIT WORDS STAY COUNTED FOR THE VISIT (PM, 2 Jan 2027, QA run 53278654328). A signed-in visitor whose cached settings do not say "no
     strategy" (html[data-sess="1"]:not([data-strat-none]), warm or cold) counts "Wait, last Buy <time>" from the first paint (globals.css); read once when the
     header mounts, before the strategy panel edits those hints, and kept for the visit, so the header never goes back to one line when the pick becomes known,
     also when there turns out to be none. The next visit then has data-strat-none and gets one line from the start. Signed out: as before. */
  const [waitHeld, setWaitHeld] = useState(false);
  useLayoutEffect(() => { const h = document.documentElement; if (h.getAttribute('data-sess') === '1' && !h.hasAttribute('data-strat-none')) setWaitHeld(true); }, []);
  const ghostRef = useRef<HTMLDivElement>(null);
  const ghostPRef = useRef<HTMLDivElement>(null);
  /* THE FIT WAITS FOR THE VISITOR'S WORDS (PM, 2026-12-24). The page is first drawn in English when the language is stored only in the browser; a fit made from the English words then needs the Russian ones a second later and changes the header twice (80, 52, 80 px in QA's run). While the label table is still on its way the header keeps the shape it was drawn with (the first-paint shape in globals.css), and the fit runs once the words are there.
   * NOT LOADING IS NOT ENOUGH (2026-12-25): the English table is loaded before the stored language is read, so the fit also waits while the language stored in this browser is not yet the one on screen (it put the Russian phone row on one
   * line for 70 ms between the first paint's two rows and the Russian words' two rows). */
  const loadingRef = useRef(loading);
  loadingRef.current = loading || (typeof window !== 'undefined' && (() => { const s = loadLocalLocale(); return s !== 'en' && s !== locale; })());
  useLayoutEffect(() => {
    const ghost = ghostRef.current; if (!ghost) return;
    const head = ghost.closest<HTMLElement>('.arena-head'); if (!head) return;
    /* the first-paint script stops once data-hfit-live is set, so it is set only after a fit that measured (lib/arenaHeadFit.ts fitHeadPure returns false when nothing had a size) */
    const run = () => { if (loadingRef.current) return; if (fitHead(ghost, ghostPRef.current)) head.setAttribute('data-hfit-live', '1'); };
    run();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(run) : null;
    ro?.observe(head); ro?.observe(ghost); if (ghostPRef.current) ro?.observe(ghostPRef.current);
    const row = head.querySelector<HTMLElement>('.arena-verdicts'); if (row) ro?.observe(row);
    window.addEventListener('resize', run); window.addEventListener('arena-headfit', run);
    return () => { ro?.disconnect(); window.removeEventListener('resize', run); window.removeEventListener('arena-headfit', run); };
  }, [loading, locale, strategyPicked, pickKnown]);
  useLayoutEffect(() => {
    const head = ghostRef.current?.closest<HTMLElement>('.arena-head'); const row = head?.querySelector<HTMLElement>('.arena-verdicts');
    return () => { head?.removeAttribute('data-hfit'); head?.style.removeProperty('--vgap'); row?.removeAttribute('data-vfit'); };
  }, []);
  const longest = longestVerdictTime(dateLocale(locale));
  const time = strategyPicked ? longest : undefined;
  /* the words are in data attributes (drawn by CSS), not in the DOM text: nothing that looks for a word on the page can find the ghost */
  return (
    <>
      <div className="arena-vghost" aria-hidden="true" ref={ghostRef}>
        {ORDER.map(id => <span key={id} className="arena-vghost-cell" data-l={t(LABEL[id])} data-w={ghostWords(t, id, time).join('\n')} data-wp={id === 'strategy' ? ghostWords(t, id, longest).join('\n') : undefined} data-wp-held={id === 'strategy' && waitHeld ? '' : undefined} />)}
      </div>
      <div className="arena-vghost-p" aria-hidden="true" ref={ghostPRef}>
        {ORDER.map(id => <span key={id} className="arena-vghost-pc" data-l={t(PHONE_LABEL[id])}><span className="arena-vghost-ps">{phoneWords(t, id).map((w, i) => <span key={i} className="arena-vghost-pw" data-m={w} />)}</span></span>)}
      </div>
    </>
  );
}
