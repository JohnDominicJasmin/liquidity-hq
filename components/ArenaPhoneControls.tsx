'use client';
import { useEffect, useRef, useState } from 'react';
import { useLabels } from '@/lib/labels';
import { STRATEGIES, STRATEGY_GROUPS, findStrategy, strategyForTf, type StrategyDef } from '@/lib/strategies';
import { strategyUnavailable } from '@/lib/strategies/availability';
import { TF_MS } from '@/lib/candles';
import type { StrategySignalState } from '@/lib/useStrategySignal';

/* THE ARENA'S PHONE CONTROLS (owner picked phone option A, 2026-12-21; mockup "Phone A"). Three small pieces that sit between the chart and the content below it, and that the desktop layout is meant to
 * share: the strategy ROW (the strategy menu's choices as one scrolling line of plain text buttons), the strategy LINE (the picked strategy's side, the higher timeframe's trend and whether they agree), and the TABS.
 *
 * NOTHING NEW IS DECIDED HERE. The row calls the same `onPick` as the Strategy panel's menu (so the saved strategy, the chart lines, the read and the alerts follow it exactly as before); the line reads the
 * strategy's own live call and the page's EMA ribbon; the tabs only say which already-existing block the page shows. UNKNOWN IS SAID, NEVER GUESSED: a call that is loading, failed or cannot run on this
 * coin and timeframe shows "not known yet" and no verdict on whether the two agree. */

/** The strategy menu's choices in the order the menu shows them (its groups first, then any strategy placed in no group). */
export function orderedStrategies(): StrategyDef[] {
  const grouped = STRATEGY_GROUPS.flatMap(g => g.ids).map(id => findStrategy(id)).filter((s): s is StrategyDef => !!s);
  const rest = STRATEGIES.filter(s => !grouped.includes(s));
  return [...grouped, ...rest];
}

export function ArenaStrategyRow({ coin, tf, strategy, selectedCount = 0, disabled, layersOpen, onPick, onLayers }: {
  coin: string; tf: string; strategy: string | null; selectedCount?: number; disabled: boolean; layersOpen: boolean;
  onPick: (id: string) => void; onLayers: () => void;
}) {
  const { t } = useLabels();
  const rowRef = useRef<HTMLDivElement>(null);
  /* A LEFT ARROW AND FADE WHEN THE ROW IS SCROLLED (approved Arena layout, round 3): "Let the read choose" and "Custom" must not sit unseen behind a cut word. */
  const [scrolled, setScrolled] = useState(false);
  /* From 981 px the row is the ONE strategy picker (approved Arena layout, 2026-12-22; the Strategy panel's dropdown is gone there): "Let the read choose" first, the 16 strategies, "Custom" last, the same plan locks, and an arrow that scrolls the row. On a phone the same two buttons are in the row too (the row scrolls under the finger; only the arrow is not drawn). */
  /* "CUSTOM" STAYS PRESSED AFTER A TAP EVEN WITH NO CHIP ON YET (the strategy menu's own rule, hotfix-three H3: with zero chips, Custom stays on Custom): a flag set by the tap, cleared by Let the read choose or a strategy. */
  const [customPicked, setCustomPicked] = useState(false);
  const customOn = strategy === null && (selectedCount > 0 || customPicked);
  const autoOn = strategy === null && !customOn;
  /* The picked one is brought into view inside the row (never the page), so a strategy far along the row is not hidden on arrival or after a pick. */
  useEffect(() => {
    const row = rowRef.current;
    const on = row?.querySelector<HTMLElement>('.arena-strat-pick.on');
    if (!row || !on) return;
    const left = on.offsetLeft - Math.max(0, (row.clientWidth - on.offsetWidth) / 2);
    row.scrollTo({ left: Math.max(0, left), behavior: 'auto' });
    setScrolled(row.scrollLeft > 4);
  }, [strategy, selectedCount]);
  /* LAYERS IS PINNED OUTSIDE THE SCROLLING STRIP (PM, 2026-12-22; QA #3454 line 9). It used to be the last of the strip's buttons, about 2,500 px off a 390 px screen, and nothing hinted that
   * there was more to the right. Now the strip (the strategies) scrolls inside the bar and Layers sits at the bar's right end, always visible, with a soft fade on the strip's right edge so it reads as scrollable. */
  return (
    <div className="arena-strat-bar" data-testid="arena-strategy-bar">
    <button type="button" className="arena-strat-less" data-shown={scrolled ? '1' : '0'} tabIndex={scrolled ? 0 : -1} aria-hidden={scrolled ? undefined : true} aria-label={t('ARENA_STRATEGY_LESS')} onClick={() => rowRef.current?.scrollBy({ left: -Math.max(240, Math.round((rowRef.current?.clientWidth ?? 600) * 0.8)), behavior: 'smooth' })}><span aria-hidden="true" /></button>
    <div className="arena-strat-row" data-testid="arena-strategy-row" data-left={scrolled ? '1' : '0'} role="group" aria-label={t('ARENA_STRATEGY_ROW_LABEL')} ref={rowRef} onScroll={e => setScrolled(e.currentTarget.scrollLeft > 4)}>
      <button type="button" className={`arena-strat-pick arena-strat-extra${autoOn ? ' on' : ''}`} data-arena-strategy="auto" aria-pressed={autoOn} disabled={disabled} onClick={() => { setCustomPicked(false); onPick('auto'); }}>{t('STRATEGY_PANEL_SET_AUTO')}</button>
      <button type="button" className={`arena-strat-pick arena-strat-extra${customOn ? ' on' : ''}`} data-arena-strategy="custom" aria-pressed={customOn} disabled={disabled} onClick={() => { setCustomPicked(true); onPick('custom'); }}>{t('STRATEGY_PANEL_SET_CUSTOM')}</button>
      {orderedStrategies().map(s => {
        const na = strategyUnavailable(s.id, coin, TF_MS[tf]);
        const on = s.id === strategy;
        return (
          <button
            key={s.id}
            type="button"
            className={`arena-strat-pick${on ? ' on' : ''}`}
            data-arena-strategy={s.id}
            aria-pressed={on}
            disabled={disabled || (!!na && !on)}
            title={na ? t(na.reasonKey, na.vars) : undefined}
            onClick={() => { setCustomPicked(false); onPick(s.id); }}
          >{t(strategyForTf(s, tf).nameKey)}</button>
        );
      })}
    </div>
    <button type="button" className="arena-strat-more" aria-label={t('ARENA_STRATEGY_MORE')} onClick={() => rowRef.current?.scrollBy({ left: Math.max(240, Math.round((rowRef.current?.clientWidth ?? 600) * 0.8)), behavior: 'smooth' })}><span aria-hidden="true" /></button>
    <button type="button" className="arena-strat-layers" data-arena-part="chart-layers" data-testid="arena-strategy-layers" aria-expanded={layersOpen} onClick={onLayers}>{t('ARENA_STRATEGY_LAYERS')}</button>
    </div>
  );
}

type Side = 'long' | 'short' | 'wait' | null;

/** THE HIGHER-TIMEFRAME TREND the strategy is compared with (PM, 2026-12-21): the free multi-timeframe alignment's next frame up from the one being read (4h when reading 30m, 1h or 2h; 1D when reading 4h; 1W when reading 1D),
 *  read with the alignment card's own RSI rule (above 57 long, below 43 short, between wait; no number = null, which the line says is still being checked, never a guess). The same-timeframe EMA ribbon is NOT used: a strategy
 *  that reads the ribbon would always agree with it and the line would say nothing. */
export interface TrendCoin { rsi4h?: number | null; rsiDaily?: number | null; rsiWeekly?: number | null }
export function higherTrend(coin: TrendCoin | undefined, tf: string): { frame: '4h' | '1D' | '1W' | null; side: Side } {
  const ms = TF_MS[tf];
  if (!ms) return { frame: null, side: null };
  const [frame, rsi] = ms < 4 * 3_600_000 ? (['4h', coin?.rsi4h] as const) : ms < 24 * 3_600_000 ? (['1D', coin?.rsiDaily] as const) : (['1W', coin?.rsiWeekly] as const);
  if (rsi == null || !Number.isFinite(rsi)) return { frame, side: null };
  return { frame, side: rsi > 57 ? 'long' : rsi < 43 ? 'short' : 'wait' };
}

export function sideOfStrategy(state: StrategySignalState): Side {
  /* ROW 338: on 1w and 1M a lines-only strategy gives no call, and the call box says Wait; the top row and the phone line say the same, not Loading */
  if (state.linesOnly && !state.loading && !state.error) return 'wait';
  if (state.loading || state.error || state.unavailable || state.unsupportedTf || state.linesOnly || !state.result) return null;
  return state.result.verdict === 'buy' ? 'long' : state.result.verdict === 'sell' ? 'short' : 'wait';
}

export function ArenaStrategyLine({ def, state, trend, part = 'all' }: { def: StrategyDef | undefined; state: StrategySignalState; trend: { frame: '4h' | '1D' | '1W' | null; side: Side }; part?: 'all' | 'trend' }) {
  const { t } = useLabels();
  const word = (s: Side) => (s === 'long' ? t('ARENA_LINE_LONG') : s === 'short' ? t('ARENA_LINE_SHORT') : s === 'wait' ? t('ARENA_LINE_WAIT') : t('ARENA_LINE_UNKNOWN'));
  const colour = (s: Side) => (s === 'long' ? 'var(--green)' : s === 'short' ? 'var(--red)' : 'var(--txt2)');
  const mine = def ? sideOfStrategy(state) : null;
  const market = trend.side;
  /* "In line" only when both sides are known and both are a direction that is the same; two waits are not "in line", they are nothing to compare. */
  const known = mine !== null && market !== null && mine !== 'wait' && market !== 'wait';
  const agree = known && mine === market;
  return (
    <div className={part === 'trend' ? 'arena-strat-line arena-strat-line-in-panel' : 'arena-strat-line'} data-testid={part === 'trend' ? 'arena-strategy-line-panel' : 'arena-strategy-line'} aria-live="polite">
      {def ? (
        <>
          {part === 'all' && <span><span className="arena-strat-line-dim">{t('ARENA_LINE_STRATEGY', { name: t(def.nameKey) })}</span> <b style={{ color: colour(mine) }}>{word(mine)}</b></span>}
          {trend.frame && (market === null
            ? <span data-testid={part === 'trend' ? 'arena-strategy-trend-panel' : 'arena-strategy-trend'}><span className="arena-strat-line-dim">{t('ARENA_LINE_TREND', { frame: trend.frame })}:</span> <span className="arena-strat-line-dim">{t('ARENA_LINE_CHECKING')}</span></span>
            : <span data-testid={part === 'trend' ? 'arena-strategy-trend-panel' : 'arena-strategy-trend'}><span className="arena-strat-line-dim">{t('ARENA_LINE_TREND', { frame: trend.frame })}</span> <b style={{ color: colour(market) }}>{word(market)}</b></span>)}
          {known && <b data-testid={part === 'trend' ? 'arena-strategy-match-panel' : 'arena-strategy-match'} data-match={agree ? 'in' : 'out'} style={{ color: agree ? 'var(--green)' : 'var(--amber)' }}>{agree ? t('ARENA_LINE_IN_LINE') : t('ARENA_LINE_NOT_IN_LINE')}</b>}
        </>
      ) : null}
    </div>
  );
}

export type ArenaTabId = 'ai-read' | 'strategy' | 'ribbon' | 'signals' | 'times' | 'market' | 'history';
export type ArenaWideTabId = 'signals' | 'market' | 'history';
type TabLabelKey = 'ARENA_TAB_READ' | 'ARENA_TAB_STRATEGY' | 'ARENA_TAB_RIBBON' | 'ARENA_TAB_TIMES' | 'ARENA_TAB_SIGNALS' | 'ARENA_TAB_MARKET' | 'ARENA_TAB_HISTORY';
export const ARENA_TABS: readonly { id: ArenaTabId; labelKey: TabLabelKey }[] = [
  { id: 'ai-read', labelKey: 'ARENA_TAB_READ' },
  { id: 'strategy', labelKey: 'ARENA_TAB_STRATEGY' },
  { id: 'ribbon', labelKey: 'ARENA_TAB_RIBBON' },
  { id: 'signals', labelKey: 'ARENA_TAB_SIGNALS' },
  { id: 'times', labelKey: 'ARENA_TAB_TIMES' },
  { id: 'market', labelKey: 'ARENA_TAB_MARKET' },
  { id: 'history', labelKey: 'ARENA_TAB_HISTORY' },
];
/** Desktop (981 px and up): AI read is the right column, so it is not a tab there. The same labels and the same component. */
export const ARENA_WIDE_TABS: readonly { id: ArenaWideTabId; labelKey: TabLabelKey }[] = [
  { id: 'signals', labelKey: 'ARENA_TAB_SIGNALS' },
  { id: 'market', labelKey: 'ARENA_TAB_MARKET' },
  { id: 'history', labelKey: 'ARENA_TAB_HISTORY' },
];

/** `variant` narrow = the phone and tablet tabs (Read, Strategy, Ribbon, Signals, Times, Market, History); wide = the desktop tabs (Signals, Market, History). Both are in the page; CSS shows the one that fits. The wide ids carry `-w-` so no id repeats. */
export function ArenaTabs({ tab, onTab, variant = 'narrow' }: { tab: string; onTab: (id: never) => void; variant?: 'narrow' | 'wide' }) {
  const { t } = useLabels();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const stripRef = useRef<HTMLDivElement>(null);
  /* SHOWS THAT THE STRIP SCROLLS: a fade at the right edge while more tabs are past it. */
  const [moreRight, setMoreRight] = useState(false);
  useEffect(() => {
    const el = stripRef.current; if (!el) return;
    const upd = () => setMoreRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    upd(); el.addEventListener('scroll', upd, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(upd) : null; ro?.observe(el);
    return () => { el.removeEventListener('scroll', upd); ro?.disconnect(); };
  }, []);
  const list: readonly { id: string; labelKey: TabLabelKey }[] = variant === 'wide' ? ARENA_WIDE_TABS : ARENA_TABS;
  /* SEVEN TABS ON A 360 PX PHONE: the strip scrolls inside itself, and the open tab is brought into view (never the page). */
  useEffect(() => {
    const strip = stripRef.current; const el = refs.current[tab];
    if (!strip || !el || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollTo({ left: Math.max(0, el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2), behavior: 'auto' });
  }, [tab]);
  const pick = onTab as (id: string) => void;
  /* Arrow keys move between the tabs, Home and End go to the first and last (the tabs pattern). */
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = list.length;
    const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    pick(list[to].id);
    refs.current[list[to].id]?.focus();
  };
  return (
    <div ref={stripRef} data-more-right={moreRight ? '1' : undefined} className={`arena-tabs arena-tabs-${variant}`} role="tablist" aria-label={t('ARENA_TABS_LABEL')} data-testid={variant === 'wide' ? 'arena-tabs-wide' : 'arena-tabs'}>
      {list.map((x, i) => (
        <button
          key={x.id}
          ref={el => { refs.current[x.id] = el; }}
          type="button"
          role="tab"
          id={variant === 'wide' ? `arena-tab-w-${x.id}` : `arena-tab-${x.id}`}
          {...(variant === 'wide' ? { 'data-arena-tab-wide': x.id } : { 'data-arena-tab': x.id })}
          aria-selected={tab === x.id}
          tabIndex={tab === x.id ? 0 : -1}
          className={`arena-tab${tab === x.id ? ' on' : ''}`}
          onClick={() => pick(x.id)}
          onKeyDown={e => onKey(e, i)}
        >{t(x.labelKey)}</button>
      ))}
    </div>
  );
}
