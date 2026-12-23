'use client';
import { useLayoutEffect, useRef } from 'react';
import type { LabelKey } from '@/lib/labelKeys';
import { useLabels } from '@/lib/labels';
import { sentenceCase } from '@/lib/sentenceCase';

/* THE ARENA HEADER'S FIT (desktop, from 981 px; #1263: "Timeframes: Mixed Signals" pushed "How this page works" past a 1280 window).
 *
 * The header is the title, the coin block, the verdict row and "How this page works". The verdict row's words are on one line, so what the header needs depends on the words in the cells; decided from the LIVE words it would change
 * height whenever a verdict changed. So the decision is made from the LONGEST word every cell can say (the hidden ghost row below, measured and never shown), the longest coin block (390 px: RENDER) and the real width of the header.
 * It is therefore the same whatever the cells say now, and changes only with the width and the language:
 *   room for all of it on one line = one line, the gaps between the cells giving up space first (28 px down to 12 px);
 *   no room = the verdict row takes its own line, the layout 981 to 1199 px always had (and "How this page works" goes below it when it does not fit beside it).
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

const MIN_GAP = 12, ONE_LINE_GAP = 28, OWN_LINE_GAP = 26, COIN_BLOCK_MAX = 390;
function fitHead(ghost: HTMLElement) {
  const head = ghost.closest<HTMLElement>('.arena-head');
  if (!head) return;
  const cs = getComputedStyle(head);
  if (cs.display === 'contents') { head.removeAttribute('data-hfit'); head.style.removeProperty('--vgap'); return; }
  const inner = head.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const colGap = parseFloat(cs.columnGap) || 16;
  const w = (el: Element | null) => (el ? el.getBoundingClientRect().width : 0);
  const cells = Array.from(ghost.children);
  const sum = cells.reduce((a, c) => a + w(c), 0);
  const gaps = Math.max(1, cells.length - 1);
  const fixed = w(head.querySelector('[data-arena-part="title-howto"] > div > div:first-child')) + Math.max(w(head.querySelector('[data-testid="scanner-trigger"]')), COIN_BLOCK_MAX) + w(head.querySelector('[data-arena-part="title-howto"] > div > span')) + 3 * colGap + 18;
  if (!(inner > 0) || !(sum > 0)) return;
  const one = Math.floor((inner - fixed - sum - 2) / gaps), own = Math.floor((inner - sum - 2) / gaps);
  const mode = one >= MIN_GAP ? 'one' : own >= MIN_GAP ? 'two' : 'wrap';
  const gap = mode === 'one' ? Math.min(ONE_LINE_GAP, one) : mode === 'two' ? Math.min(OWN_LINE_GAP, own) : MIN_GAP;
  if (head.getAttribute('data-hfit') !== mode) head.setAttribute('data-hfit', mode);
  const g = `${gap}px`;
  if (head.style.getPropertyValue('--vgap') !== g) head.style.setProperty('--vgap', g);
}

export default function ArenaHeadFit() {
  const { t } = useLabels();
  const ghostRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const ghost = ghostRef.current; if (!ghost) return;
    const head = ghost.closest<HTMLElement>('.arena-head'); if (!head) return;
    const run = () => fitHead(ghost);
    run();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(run) : null;
    ro?.observe(head); ro?.observe(ghost);
    window.addEventListener('resize', run);
    return () => { ro?.disconnect(); window.removeEventListener('resize', run); head.removeAttribute('data-hfit'); head.style.removeProperty('--vgap'); };
  }, []);
  /* the words are in data attributes (drawn by CSS), not in the DOM text: nothing that looks for a word on the page can find the ghost */
  return (
    <div className="arena-vghost" aria-hidden="true" ref={ghostRef}>
      {ORDER.map(id => <span key={id} className="arena-vghost-cell" data-l={t(LABEL[id])} data-w={ghostWords(t, id).join('\n')} />)}
    </div>
  );
}
