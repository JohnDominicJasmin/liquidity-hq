'use client';
import { useLayoutEffect } from 'react';
import type { LabelKey } from '@/lib/labelKeys';
import { useVerdict, type VerdictEntry, type VerdictTone } from '@/lib/arenaVerdicts';

/* THE VERDICT ROW IN THE ARENA HEADER (approved layout, 2026-12-22): AI read, Confluence, EMA ribbon, Timeframes, Strategy, each with its CURRENT verdict in words; a click takes the visitor to that panel.
 *
 * `buildVerdictCells` is pure so a test can run it: every state is spelled out and none shows a guess. Loading, not run yet, unavailable, signed out and Pro-only each say so in plain words. The Confluence
 * cell shows its verdict WORDS only (owner, 2026-12-22: a bare "-38" was confusing); the number and its scale stay in the Confluence score panel. */
type T = (k: LabelKey, v?: Record<string, string | number>) => string;
/** How the Strategy cell writes the time of its last signal ("Wait, last Buy <time>"): the Arena page and the header's fit (components/ArenaHeadFit.tsx) both use it, so the fit measures the words the cell really says. */
export const VERDICT_TIME_OPTS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
/** The longest time this reader's clock can write in that format (day 28, 22:55, the longest month name): the header's fit measures "Wait, last Buy <time>" with it. */
export function longestVerdictTime(loc: string | undefined): string {
  let best = '';
  for (let m = 0; m < 12; m++) { const s = new Date(2026, m, 28, 22, 55).toLocaleString(loc, VERDICT_TIME_OPTS); if (s.length > best.length) best = s; }
  return best;
}
export type VerdictCell = { id: 'ai' | 'confluence' | 'ema' | 'timeframes' | 'strategy'; label: string; text: string; tone: VerdictTone | 'muted'; target: string; tab?: 'signals'; /** The phone's shorter words (the row's text on a phone). Absent: the text is short already. */ short?: string };

export interface VerdictInputs {
  t: T;
  signedIn: boolean;
  authLoading: boolean;
  /** The plan is still being read (signed in, auth done). */
  planLoading: boolean;
  entitled: boolean;
  /** The plan read failed: neither Pro nor Free is claimed. */
  planUnknown: boolean;
  /** The AI read for THIS coin: still running, failed, or its words (e.g. "Lean bearish 45%") with a tone; null words = none run yet. */
  ai: { loading: boolean; error: boolean; text: string | null; tone: VerdictTone; short?: string | null };
  /** The EMA ribbon for this coin and timeframe. `text` is the verdict in plain words; `locked` is the signal coin gate. */
  ema: { loading: boolean; error: boolean; locked: boolean; aboveCeiling: boolean; text: string | null; tone: VerdictTone };
  /** The selected strategy's call. `picked` false = "Let the read choose" or Custom. */
  strategy: { picked: boolean; custom: boolean; loading: boolean; /** Row 370: the coin rule locks this coin's signals on the viewer's plan. */ locked?: boolean; unavailable: boolean; /** The read FAILED (not by design). Kept for the callers; the phone row says N/A for both now. */ failed?: boolean; side: 'long' | 'short' | 'wait' | null; /** on a wait, the signal that still stands (the call box's "Last signal"); its time is null when unknown */ last?: { dir: 'long' | 'short'; ts: number | null } | null; /** the reader's clock for that time */ timeText?: (ms: number) => string };
  confluence: VerdictEntry | null;
  timeframes: VerdictEntry | null;
}

export function buildVerdictCells(i: VerdictInputs): VerdictCell[] {
  const { t } = i;
  const loading = t('ARENA_VERDICT_LOADING'), unavailable = t('ARENA_VERDICT_UNAVAILABLE');
  /* "UNAVAILABLE" IS THE NAME OF THE CELL, "N/A" IS WHAT THE PHONE ROW SHOWS (PM 2026-12-24, the owner: "just put N/A", then "Unavailable is too long"): five of the long word do not fit in 288 px at 320 (the row ran past the edge), five of "N/A" do, at every width from 320 to 430. EVERY cell that says Unavailable says N/A on the phone row, a failed read and a cell that is unavailable by design alike (the EMA ribbon above its timeframe ceiling, a strategy that cannot run on this coin or timeframe); the panel below explains which. The full word stays the cell's text (what a screen reader says) and the desktop's word. Its own key: the scanner and the other pages keep ARENA_SCANNER_UNAVAILABLE_NARROW ("No data"). Loading, Pro, signed out, not run yet and real verdicts never carry it. */
  const na = t('ARENA_VERDICT_UNAVAILABLE_SHORT');
  const unavail = (c: VerdictCell) => { c.text = unavailable; c.short = na; };
  /* AI read */
  const ai: VerdictCell = { id: 'ai', label: t('ARENA_VERDICT_AI'), text: '', tone: 'muted', target: 'arena-panel-ai-read' };
  if (i.authLoading) ai.text = loading;
  else if (!i.signedIn) ai.text = t('ARENA_VERDICT_SIGN_IN');
  else if (i.ai.loading) ai.text = loading;
  else if (i.ai.error) unavail(ai);
  else if (i.ai.text) { ai.text = i.ai.text; ai.tone = i.ai.tone; if (i.ai.short) ai.short = i.ai.short; }
  else ai.text = t('ARENA_VERDICT_NOT_RUN');
  /* Confluence: Pro. Locked, loading and unknown are said, never a score. */
  const conf: VerdictCell = { id: 'confluence', label: t('ARENA_VERDICT_CONFLUENCE'), text: '', tone: 'muted', target: 'arena-panel-confluence' };
  if (i.authLoading || (i.signedIn && i.planLoading)) conf.text = loading;
  else if (i.planUnknown) unavail(conf);
  else if (!i.entitled) conf.text = t('ARENA_VERDICT_PRO');
  else if (i.confluence && i.confluence.state === 'ready') { conf.text = i.confluence.text; conf.tone = i.confluence.tone ?? 'neutral'; if (i.confluence.short) conf.short = i.confluence.short; }
  else if (i.confluence && i.confluence.state === 'unavailable') unavail(conf);
  else conf.text = loading;
  /* EMA ribbon */
  const ema: VerdictCell = { id: 'ema', label: t('ARENA_VERDICT_EMA'), text: '', tone: 'muted', target: 'arena-panel-ema', tab: 'signals' };
  if (i.ema.aboveCeiling) unavail(ema);
  else if (i.ema.locked) ema.text = t('ARENA_VERDICT_PRO');
  else if (i.ema.error) unavail(ema);
  else if (i.ema.loading || !i.ema.text) ema.text = loading;
  else { ema.text = i.ema.text; ema.tone = i.ema.tone; }
  /* Timeframes */
  const tf: VerdictCell = { id: 'timeframes', label: t('ARENA_VERDICT_TIMEFRAMES'), text: '', tone: 'muted', target: 'arena-panel-timeframes' };
  if (i.timeframes && i.timeframes.state === 'ready') { tf.text = i.timeframes.text; tf.tone = i.timeframes.tone ?? 'neutral'; }
  else if (i.timeframes && i.timeframes.state === 'unavailable') unavail(tf);
  else tf.text = loading;
  /* Strategy */
  const st: VerdictCell = { id: 'strategy', label: t('ARENA_VERDICT_STRATEGY'), text: '', tone: 'muted', target: 'arena-panel-strategy', tab: 'signals' };
  if (!i.strategy.picked) st.text = i.strategy.custom ? t('STRATEGY_PANEL_SET_CUSTOM') : t('ARENA_VERDICT_AUTO');
  else if (i.strategy.locked) st.text = t('ARENA_VERDICT_PRO');   // row 370: the coin rule, as the EMA ribbon's cell
  else if (i.strategy.unavailable) unavail(st);
  else if (i.strategy.loading || i.strategy.side === null) st.text = loading;
  else if (i.strategy.side === 'long') { st.text = t('ARENA_LINE_LONG'); st.tone = 'bull'; }
  else if (i.strategy.side === 'short') { st.text = t('ARENA_LINE_SHORT'); st.tone = 'bear'; }
  /* THE WAIT CARRIES ITS LAST SIGNAL (PM 2026-12-28): "Wait" beside "Trending short" read as a contradiction; with a signal that still stands the cell says
     which and since when, in the reader's clock, so the two agree. With no time known it stays "Wait". */
  else if (i.strategy.last && i.strategy.last.ts != null && i.strategy.timeText) { st.text = t(i.strategy.last.dir === 'long' ? 'ARENA_LINE_WAIT_LAST_BUY' : 'ARENA_LINE_WAIT_LAST_SELL', { time: i.strategy.timeText(i.strategy.last.ts) }); st.tone = 'neutral'; }
  else { st.text = t('ARENA_LINE_WAIT'); st.tone = 'neutral'; }
  return [ai, conf, ema, tf, st];
}

/** The phone's shorter row names are the phone tabs' own names (approved Arena phone layout, 2026-12-22): Signals, Ribbon, Times, Strategy. */
const PHONE_LABEL: Record<VerdictCell['id'], LabelKey> = { ai: 'ARENA_TAB_AI', confluence: 'ARENA_TAB_SIGNALS', ema: 'ARENA_TAB_RIBBON', timeframes: 'ARENA_TAB_TIMES', strategy: 'ARENA_TAB_STRATEGY' };

/* A LEADING MARK STAYS WITH ITS WORD (PM, 2026-12-25: in Russian at 360 px the red triangle of "▼ Медвежий" stood alone on the line above its word). The mark, the space and the first word are one unbreakable piece; the text a
 * screen reader or a test reads is unchanged. */
function keepMark(text: string) {
  const m = /^([^\p{L}\p{N}\s]+\s+)(\S+)([\s\S]*)$/u.exec(text);
  if (!m) return text;
  return <><span className="arena-verdict-keep">{m[1] + m[2]}</span>{m[3]}</>;
}

/* THE PHONE ROW'S HEIGHT WHILE A STRATEGY IS PICKED (#1263, PM 2026-12-29). The Strategy cell can then say "Wait, last Buy <time>" or "Wait, last Sell <time>", its longest words, and the row grew the moment it did (English at 320 px: 54 to 86 px). So
 * while a strategy is picked, a hidden copy of the row holds what the other four cells say NOW and, for Strategy, both wait phrases at the longest time; the header's fit (lib/arenaHeadFit.ts) keeps the height that copy needs,
 * and for the same coin, time frame and strategy that height only goes up (a cell that gets a longer word may raise it once; it never goes back and forth). With no strategy picked ("Let the read choose", Custom) there is no copy:
 * the wait phrase cannot come up, and the row is as it was. `fit.key` names the coin, time frame, strategy and language; `fit.time` is longestVerdictTime of the reader's clock. */
const phoneWord = (c: VerdictCell) => (c.short ?? c.text).replace(/^([^\p{L}\p{N}\s]+)\s+/u, '$1\u00a0');
export default function ArenaVerdictRow({ coin, inputs, label, onOpenTab, onOpenCell, fit }: { coin: string; inputs: Omit<VerdictInputs, 'confluence' | 'timeframes'>; label: string; onOpenTab: (tab: 'signals') => void; onOpenCell?: (id: VerdictCell['id']) => void; fit?: { key: string; time: string } }) {
  const confluence = useVerdict('confluence', coin);
  const timeframes = useVerdict('timeframes', coin);
  const cells = buildVerdictCells({ ...inputs, confluence, timeframes });
  const live = fit ? cells.map(c => c.id === 'strategy' ? [phoneWord(c), inputs.t('ARENA_LINE_WAIT_LAST_BUY', { time: fit.time }), inputs.t('ARENA_LINE_WAIT_LAST_SELL', { time: fit.time })] : [phoneWord(c)]) : null;
  const liveSig = live && fit ? fit.key + '\n' + live.map(w => w.join('\t')).join('\n') : '';
  /* the copy's words changed: the header refits (components/ArenaHeadFit.tsx listens) */
  useLayoutEffect(() => { if (typeof window !== 'undefined') window.dispatchEvent(new Event('arena-headfit')); }, [liveSig]);
  const go = (c: VerdictCell) => {
    if (c.tab) onOpenTab(c.tab);
    onOpenCell?.(c.id);
    /* One frame later, so a tab that was just opened has put its panel on the screen. */
    requestAnimationFrame(() => {
      const el = document.getElementById(c.target);
      if (!el) return;
      /* Up to 980 px the page brings the tab into view itself (setPtab in the Arena page): a second scroll from here fought it. Focus only. */
      if (typeof window !== 'undefined' && window.matchMedia('(max-width: 980px)').matches) { if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); return; }
      const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    });
  };
  return (<>
    <div className="arena-verdicts" role="group" aria-label={label} data-arena-part="verdict-row">
      {cells.map(c => (
        <button key={c.id} type="button" className="arena-verdict" data-verdict={c.id} data-tone={c.tone} onClick={() => go(c)}>
          <span className="arena-verdict-label"><span className="arena-verdict-label-full">{c.label}</span><span className="arena-verdict-label-short">{inputs.t(PHONE_LABEL[c.id])}</span></span>
          <span className="arena-verdict-text" data-short={c.short}>{keepMark(c.text)}</span>
        </button>
      ))}
    </div>
    {live && fit && (/* the words are in data attributes (drawn by CSS), not in the DOM text: nothing that looks for a word on the page can find the copy */
      <div className="arena-vghost-l" aria-hidden="true" data-k={fit.key}>
        {cells.map((c, i) => <span key={c.id} className="arena-vghost-pc" data-l={inputs.t(PHONE_LABEL[c.id])}><span className="arena-vghost-ps">{live[i].map((w, j) => <span key={j} className="arena-vghost-pw" data-m={w} />)}</span></span>)}
      </div>)}
  </>);
}
