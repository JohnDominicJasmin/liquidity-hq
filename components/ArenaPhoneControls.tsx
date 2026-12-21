'use client';
import { useRef } from 'react';
import { useLabels } from '@/lib/labels';
import { STRATEGIES, STRATEGY_GROUPS, findStrategy, type StrategyDef } from '@/lib/strategies';
import { strategyUnavailable } from '@/lib/strategies/availability';
import { TF_MS } from '@/lib/candles';
import type { StrategySignalState } from '@/lib/useStrategySignal';
import type { StrategyVerdict } from '@/lib/useEMAStrategy';

/* THE ARENA'S PHONE CONTROLS (owner picked phone option A, 2026-12-21; mockup "Phone A"). Three small pieces that sit between the chart and the content below it, and that the desktop layout is meant to
 * share: the strategy ROW (the strategy menu's choices as one scrolling line of plain text buttons), the strategy LINE (the picked strategy's side, the market's side and whether they agree), and the TABS.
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

export function ArenaStrategyRow({ coin, tf, strategy, disabled, layersOpen, onPick, onLayers }: {
  coin: string; tf: string; strategy: string | null; disabled: boolean; layersOpen: boolean;
  onPick: (id: string) => void; onLayers: () => void;
}) {
  const { t } = useLabels();
  return (
    <div className="arena-strat-row" data-testid="arena-strategy-row" role="group" aria-label={t('ARENA_STRATEGY_ROW_LABEL')}>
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
            onClick={() => onPick(s.id)}
          >{t(s.nameKey)}</button>
        );
      })}
      <button type="button" className="arena-strat-layers" data-arena-part="chart-layers" data-testid="arena-strategy-layers" aria-expanded={layersOpen} onClick={onLayers}>{t('ARENA_STRATEGY_LAYERS')}</button>
    </div>
  );
}

type Side = 'long' | 'short' | 'wait' | null;

/** The page's EMA ribbon read as a side (the same mapping the Confluence score uses): null while it is loading or failed. */
export function sideOfEma(verdict: StrategyVerdict | string, loading: boolean, error: boolean): Side {
  if (loading || error || verdict === 'LOADING') return null;
  if (verdict === 'LONG_SETUP' || verdict === 'TRENDING_LONG') return 'long';
  if (verdict === 'SHORT_SETUP' || verdict === 'TRENDING_SHORT') return 'short';
  return 'wait';
}

function sideOfStrategy(state: StrategySignalState): Side {
  if (state.loading || state.error || state.unavailable || state.unsupportedTf || state.linesOnly || !state.result) return null;
  return state.result.verdict === 'buy' ? 'long' : state.result.verdict === 'sell' ? 'short' : 'wait';
}

export function ArenaStrategyLine({ def, state, market }: { def: StrategyDef | undefined; state: StrategySignalState; market: Side }) {
  const { t } = useLabels();
  const word = (s: Side) => (s === 'long' ? t('ARENA_LINE_LONG') : s === 'short' ? t('ARENA_LINE_SHORT') : s === 'wait' ? t('ARENA_LINE_WAIT') : t('ARENA_LINE_UNKNOWN'));
  const colour = (s: Side) => (s === 'long' ? 'var(--green)' : s === 'short' ? 'var(--red)' : 'var(--txt2)');
  const mine = def ? sideOfStrategy(state) : null;
  /* "In line" only when both sides are known and both are a direction that is the same; two waits are not "in line", they are nothing to compare. */
  const known = mine !== null && market !== null && mine !== 'wait' && market !== 'wait';
  const agree = known && mine === market;
  return (
    <div className="arena-strat-line" data-testid="arena-strategy-line" aria-live="polite">
      {def ? (
        <>
          <span><span className="arena-strat-line-dim">{t('ARENA_LINE_STRATEGY', { name: t(def.nameKey) })}</span> <b style={{ color: colour(mine) }}>{word(mine)}</b></span>
          <span><span className="arena-strat-line-dim">{t('ARENA_LINE_MARKET')}</span> <b style={{ color: colour(market) }}>{word(market)}</b></span>
          {known && <b data-testid="arena-strategy-match" data-match={agree ? 'in' : 'out'} style={{ color: agree ? 'var(--green)' : 'var(--amber)' }}>{agree ? t('ARENA_LINE_IN_LINE') : t('ARENA_LINE_NOT_IN_LINE')}</b>}
        </>
      ) : null}
    </div>
  );
}

export type ArenaTabId = 'ai-read' | 'signals' | 'market' | 'history';
export const ARENA_TABS: readonly { id: ArenaTabId; labelKey: 'ARENA_TAB_AI' | 'ARENA_TAB_SIGNALS' | 'ARENA_TAB_MARKET' | 'ARENA_TAB_HISTORY' }[] = [
  { id: 'ai-read', labelKey: 'ARENA_TAB_AI' },
  { id: 'signals', labelKey: 'ARENA_TAB_SIGNALS' },
  { id: 'market', labelKey: 'ARENA_TAB_MARKET' },
  { id: 'history', labelKey: 'ARENA_TAB_HISTORY' },
];

export function ArenaTabs({ tab, onTab }: { tab: ArenaTabId; onTab: (id: ArenaTabId) => void }) {
  const { t } = useLabels();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  /* Arrow keys move between the tabs, Home and End go to the first and last (the tabs pattern). */
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = ARENA_TABS.length;
    const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    onTab(ARENA_TABS[to].id);
    refs.current[ARENA_TABS[to].id]?.focus();
  };
  return (
    <div className="arena-tabs" role="tablist" aria-label={t('ARENA_TABS_LABEL')} data-testid="arena-tabs">
      {ARENA_TABS.map((x, i) => (
        <button
          key={x.id}
          ref={el => { refs.current[x.id] = el; }}
          type="button"
          role="tab"
          id={`arena-tab-${x.id}`}
          data-arena-tab={x.id}
          aria-selected={tab === x.id}
          tabIndex={tab === x.id ? 0 : -1}
          className={`arena-tab${tab === x.id ? ' on' : ''}`}
          onClick={() => onTab(x.id)}
          onKeyDown={e => onKey(e, i)}
        >{t(x.labelKey)}</button>
      ))}
    </div>
  );
}
