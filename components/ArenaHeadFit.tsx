'use client';
import { useLayoutEffect, useRef } from 'react';
import type { LabelKey } from '@/lib/labelKeys';
import { useLabels } from '@/lib/labels';
import { sentenceCase } from '@/lib/sentenceCase';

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
/* THE PHONE ROW (up to 980 px) says the SHORT words where the panels publish one (Lean long, Strong bull, Mixed ...) and the phone tab names as labels. Its cells wrap their words, so what must fit in the row is the longest single WORD of each cell:
 * the phone ghost cell is as wide as that word (min-content), and when the five do not fit side by side in this language and width the cells go on two rows (data-vfit="wrap", the height of two rows reserved from the start). */
const PHONE_KEYS: Record<CellId, LabelKey[]> = {
  ai: ['ARENA_VSHORT_LEAN_LONG', 'ARENA_VSHORT_LEAN_SHORT', 'ARENA_VERDICT_LONG', 'ARENA_VERDICT_SHORT', 'ARENA_VERDICT_WAIT', 'ARENA_VERDICT_SIGN_IN', 'ARENA_VERDICT_NOT_RUN'],
  confluence: ['ARENA_VSHORT_STRONG_BULL', 'ARENA_VSHORT_STRONG_BEAR', 'ARENA_VSHORT_MIXED', 'CONFLUENCE_SCORE_VERDICT_LEANING_BULL', 'CONFLUENCE_SCORE_VERDICT_LEANING_BEAR', 'ARENA_VERDICT_PRO'],
  ema: KEYS.ema.filter(k => !SHARED.includes(k)), timeframes: KEYS.timeframes.filter(k => !SHARED.includes(k)), strategy: KEYS.strategy.filter(k => !SHARED.includes(k)),
};
/* "Loading" and "Unavailable" are left out of the phone worst case from 360 px up: a cell says them while its source loads or fails, all five at once only in an outage or at the first second, and "Unavailable" cannot wrap.
 * BELOW 360 PX (a 320 px phone) they are counted: five of those words side by side run past the edge, so there the five cells go on two rows (3 + 2, the height of both reserved) whatever they say. */
const PHONE_NARROW_BELOW = 360;
const PHONE_LABEL: Record<CellId, LabelKey> = { ai: 'ARENA_TAB_AI', confluence: 'ARENA_TAB_SIGNALS', ema: 'ARENA_TAB_RIBBON', timeframes: 'ARENA_TAB_TIMES', strategy: 'ARENA_TAB_STRATEGY' };
const PHONE_GAP = 6;
function phoneWords(t: (k: LabelKey) => string, id: CellId, withStates = false): string {
  return [...PHONE_KEYS[id], ...(withStates ? SHARED : [])].map(k => {
    let w = t(k);
    if (id === 'ai' && (WITH_CONFIDENCE.has(k) || k === 'ARENA_VSHORT_LEAN_LONG' || k === 'ARENA_VSHORT_LEAN_SHORT')) w += ' 100%';
    if (id === 'ema') w = w.replace(/^[^\p{L}\p{N}]+/u, '').trim();
    if (id === 'ema' || id === 'confluence') w = sentenceCase(w);
    return w;
  }).join(' ');
}
const LABEL: Record<CellId, LabelKey> = { ai: 'ARENA_VERDICT_AI', confluence: 'ARENA_VERDICT_CONFLUENCE', ema: 'ARENA_VERDICT_EMA', timeframes: 'ARENA_VERDICT_TIMEFRAMES', strategy: 'ARENA_VERDICT_STRATEGY' };
const WITH_CONFIDENCE = new Set<LabelKey>(['ARENA_VERDICT_LONG', 'ARENA_VERDICT_LEAN_LONG', 'ARENA_VERDICT_SHORT', 'ARENA_VERDICT_LEAN_SHORT', 'ARENA_VERDICT_WAIT']);

export function ghostWords(t: (k: LabelKey) => string, id: CellId): string[] {
  return KEYS[id].map(k => {
    let w = t(k);
    if (id === 'ai' && WITH_CONFIDENCE.has(k)) w += ' 100%';
    if (id === 'ema') w = w.replace(/^[^\p{L}\p{N}]+/u, '').trim();
    if (id === 'ema' || id === 'confluence') w = sentenceCase(w);
    return w;
  });
}

/* COIN_BLOCK_MAX: the coin block for the longest coin name (RENDER) with the price block at its 140 px minimum (measured: the widest real price and change, 0.00000190 and -12.34%, is 140 px). ICON_LINK: the "?" button, 24 px minimum target. */
const MIN_GAP = 12, ONE_LINE_GAP = 28, OWN_LINE_GAP = 26, COIN_BLOCK_MAX = 379, ICON_LINK = 28;
function fitPhone(row: HTMLElement | null, ghostNormal: HTMLElement | null, ghostNarrow: HTMLElement | null) {
  const ghostP = window.innerWidth < PHONE_NARROW_BELOW ? ghostNarrow : ghostNormal;
  if (!row || !ghostP) return;
  const rowW = row.clientWidth;
  const cells = Array.from(ghostP.children);
  const sum = cells.reduce((a, c) => a + c.getBoundingClientRect().width, 0);
  if (!(rowW > 0) || !(sum > 0)) return;
  const need = sum + PHONE_GAP * Math.max(0, cells.length - 1) + 2;
  const want = need > rowW ? 'wrap' : null;
  if (want) { if (row.getAttribute('data-vfit') !== want) row.setAttribute('data-vfit', want); } else row.removeAttribute('data-vfit');
}
function fitHead(ghost: HTMLElement, ghostP: HTMLElement | null, ghostP2: HTMLElement | null) {
  const head = ghost.closest<HTMLElement>('.arena-head');
  if (!head) return;
  const cs = getComputedStyle(head);
  const row = head.querySelector<HTMLElement>('.arena-verdicts');
  if (cs.display === 'contents') { head.removeAttribute('data-hfit'); head.style.removeProperty('--vgap'); fitPhone(row, ghostP, ghostP2); return; }
  row?.removeAttribute('data-vfit');
  const inner = head.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const colGap = parseFloat(cs.columnGap) || 16;
  const w = (el: Element | null) => (el ? el.getBoundingClientRect().width : 0);
  const cells = Array.from(ghost.children);
  const sum = cells.reduce((a, c) => a + w(c), 0);
  const gaps = Math.max(1, cells.length - 1);
  const link = head.querySelector<HTMLElement>('[data-arena-part="title-howto"] > div > span');
  /* the link's full width is its own, measured with its words showing (the icon mode hides them, so it is read from the attribute-free state) */
  const full = head.getAttribute('data-hfit') === 'one-icon' ? Number(link?.getAttribute('data-full-w')) || 130 : w(link);
  if (link && head.getAttribute('data-hfit') !== 'one-icon' && full > ICON_LINK) link.setAttribute('data-full-w', String(Math.round(full)));
  const rest = w(head.querySelector('[data-arena-part="title-howto"] > div > div:first-child')) + Math.max(w(head.querySelector('[data-testid="scanner-trigger"]')), COIN_BLOCK_MAX) + 3 * colGap + 18;
  if (!(inner > 0) || !(sum > 0)) return;
  const oneFull = Math.floor((inner - rest - full - sum - 2) / gaps), oneIcon = Math.floor((inner - rest - ICON_LINK - sum - 2) / gaps), own = Math.floor((inner - sum - 2) / gaps);
  const mode = oneFull >= MIN_GAP ? 'one' : oneIcon >= MIN_GAP ? 'one-icon' : own >= MIN_GAP ? 'two' : 'wrap';
  const gap = mode === 'one' ? Math.min(ONE_LINE_GAP, oneFull) : mode === 'one-icon' ? Math.min(ONE_LINE_GAP, oneIcon) : mode === 'two' ? Math.min(OWN_LINE_GAP, own) : MIN_GAP;
  /* the link's tooltip when only its "?" shows */
  const btn = head.querySelector<HTMLElement>('[data-page-hint]');
  if (btn) { if (mode === 'one-icon') btn.setAttribute('title', (btn.lastElementChild?.textContent ?? '').trim()); else btn.removeAttribute('title'); }
  if (head.getAttribute('data-hfit') !== mode) head.setAttribute('data-hfit', mode);
  const g = `${gap}px`;
  if (head.style.getPropertyValue('--vgap') !== g) head.style.setProperty('--vgap', g);
}

export default function ArenaHeadFit() {
  const { t } = useLabels();
  const ghostRef = useRef<HTMLDivElement>(null);
  const ghostPRef = useRef<HTMLDivElement>(null);
  const ghostP2Ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const ghost = ghostRef.current; if (!ghost) return;
    const head = ghost.closest<HTMLElement>('.arena-head'); if (!head) return;
    const run = () => fitHead(ghost, ghostPRef.current, ghostP2Ref.current);
    run();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(run) : null;
    ro?.observe(head); ro?.observe(ghost); if (ghostPRef.current) ro?.observe(ghostPRef.current); if (ghostP2Ref.current) ro?.observe(ghostP2Ref.current);
    const row = head.querySelector<HTMLElement>('.arena-verdicts'); if (row) ro?.observe(row);
    window.addEventListener('resize', run);
    return () => { ro?.disconnect(); window.removeEventListener('resize', run); head.removeAttribute('data-hfit'); head.style.removeProperty('--vgap'); row?.removeAttribute('data-vfit'); };
  }, []);
  /* the words are in data attributes (drawn by CSS), not in the DOM text: nothing that looks for a word on the page can find the ghost */
  return (
    <>
      <div className="arena-vghost" aria-hidden="true" ref={ghostRef}>
        {ORDER.map(id => <span key={id} className="arena-vghost-cell" data-l={t(LABEL[id])} data-w={ghostWords(t, id).join('\n')} />)}
      </div>
      <div className="arena-vghost-p" aria-hidden="true" ref={ghostPRef}>
        {ORDER.map(id => <span key={id} className="arena-vghost-pc" data-l={t(PHONE_LABEL[id])} data-m={phoneWords(t, id)} />)}
      </div>
      {/* the same row with the state words counted too: used below 360 px */}
      <div className="arena-vghost-p" aria-hidden="true" ref={ghostP2Ref}>
        {ORDER.map(id => <span key={id} className="arena-vghost-pc" data-l={t(PHONE_LABEL[id])} data-m={phoneWords(t, id, true)} />)}
      </div>
    </>
  );
}
