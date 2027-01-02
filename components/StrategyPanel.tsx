'use client';
/* The Arena strategy panel (#930, redesigned to the owner-approved artboards #1263).
 *
 * WHAT THIS OWNS. The indicator selection and nothing else. The consumers the selection feeds -
 * chart markers, QUICK, DEEP, ASK AI - live outside this component and read `selected` as a prop.
 * `onRun` is the seam.
 *
 * TWO SECTIONS, DELIBERATELY SEPARATE (the redesign). INDICATORS are the things a read weighs and a
 * trader picks: SMA, PSAR, MACD, Bollinger. CHART LAYERS are drawn on the chart and do NOT use an
 * indicator slot: the EMA ribbon, the RSI pane and GEX are always on, and S/R and Liquidation
 * clusters are real switches synced to the chart toolbar. RSI is a LAYER here, not a selectable
 * indicator - it is advisory and always drawn, so it is not in the selectable set (if a saved
 * selection still carries `RSI`, the page filters it out before it reaches this panel).
 *
 * PRO AND TRIAL ARE UNLIMITED (owner): every indicator can be on at once, with no counter. FREE is
 * one at a time - tapping another SWAPS it, and a persistent callout invites the upgrade. The limit
 * lives in lib/strategyRegistry.ts (`indicatorLimit`), Infinity for Pro, 1 for Free.
 *
 * STYLING LIVES IN globals.css, not here (rule 1 of #663 - a constant has no second design to serve).
 *
 * COPY IS HARDCODED ENGLISH, matching the rest of this file and the file it replaced; the plain-words
 * labels pass is a separate DB-driven change. The one exception is the params verdict note, which
 * carries the owner's exact wording through a real label key. */

import { useEffect, useRef, useState, startTransition, type ReactNode } from 'react';
import { Lock } from '@/components/icons';
import { useAuth } from './AuthProvider';
import { SkeletonBar } from './Skeleton';
import StrategyCallBox from './StrategyCallBox';
import { STRATEGIES, STRATEGY_GROUPS, findStrategy, strategyForTf, strategyTipKey } from '@/lib/strategies';
import { strategyUnavailable } from '@/lib/strategies/availability';
import { TF_MS } from '@/lib/candles';
import type { StrategySignalState } from '@/lib/useStrategySignal';
import { EntitlementUnknownCard } from './UpgradeGateModal';
import type { SettingsLoadStatus } from '@/lib/settings';
import { useLabels } from '@/lib/labels';
import {
  INDICATORS, STRATEGY_SETS, AUTO_SET_ID, CUSTOM_SET_ID,
  findIndicator, indicatorLimit, defaultParams, canRender, slottedIds, strategyPlanLabel,
  SELECTABLE_INDICATORS, SELECTABLE_INDICATOR_IDS, LAYER_SETTINGS,
  type IndicatorEntry, type ParamSpec, type OverlayState,
  PARAM_LABEL_KEYS, PARAM_OPTION_KEYS,
} from '@/lib/strategyRegistry';
import { isParamValueInRange } from '@/lib/strategyParamRange';
import { RIBBON_MARK_LENGTHS } from '@/lib/strategyCore';
import { RSI_DIVERGENCE_LENGTH } from '@/lib/divergence';

/* The parameter box is COLLAPSED by default (the panel had to be shorter); once the visitor opens it, it stays open for the rest of the session (module memory, not stored). */
let paramsOpenForSession = false;

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export type RunKind = 'quick' | 'deep' | 'ask';

interface Props {
  /** The timeframe of the AI read on screen, if any (row 365): with "Let the read choose" and a read of another timeframe, the note says which. */
  lastReadTf?: string | null;
  /** The higher-timeframe trend line, drawn under the call from 981 px (approved Arena layout, round 3). */
  trendNode?: ReactNode;
  /** The coin and timeframe the chart shows: a strategy that cannot run here is greyed in the menu with the reason as its tooltip (lib/strategies/availability.ts). Absent = nothing is greyed. */
  coin?: string;
  tf?: string;
  /** The signed-in visitor's plan is still being read: chips and the strategy menu are disabled, and nothing is applied or saved from a click (a Pro account would otherwise be treated as Free and have its saved selection cut). */
  planChecking?: boolean;
  /** What each chart overlay is doing right now, from strategyRegistry's overlayStates() - the same values the chart draws from.
   *  Absent = every layer reads as always on. */
  /** The picked strategy's name when it needs the RSI pane (RSI divergence) and the trader's own RSI switch is off: the pane is on screen, so the chip says it is on and why, and cannot be switched off while the strategy needs it. */
  rsiByStrategy?: string | null;
  /** A saved indicator number was outside its range and went back to its default when the page loaded: said once, under Edit settings. */
  paramsReset?: boolean;
  overlays?: Record<'EMA_RIBBON' | 'RSI' | 'SR' | 'LIQ_CLUSTERS' | 'GEX', OverlayState>;
  /** Flip the chart's S/R or Liq layer: the same switch as the chart toolbar. */
  /* S/R and Liq clusters are Pro on coins outside BTC/ETH/SOL (owner, 2026-11-17): their chips show the lock and a tap opens the page's upgrade prompt. */
  layersLocked?: boolean;
  onOverlayToggle?: (id: 'EMA_RIBBON' | 'RSI' | 'SR' | 'LIQ_CLUSTERS') => void;
  /** Whether the caller's saved selection has been read (or confirmed absent). Until 'ready',
   *  `selected` is not the user's real answer, so no click may persist over it (#1246/#1347). */
  status: SettingsLoadStatus;
  /** Retry for the 'error' state - SettingsProvider's refresh(). */
  onRetry: () => Promise<unknown>;
  /** The current selection, CONTROLLED (the chart, QUICK, DEEP, ASK all read it). Ordered, not a Set. */
  selected: readonly string[];
  onSelectedChange: (next: readonly string[]) => void;
  /** Per-indicator edited parameters, CONTROLLED (#1008). */
  params: Record<string, Record<string, string | number | boolean>>;
  onParamsChange: (next: Record<string, Record<string, string | number | boolean>>) => void;
  /** Fired when a run button is pressed. Required (#996). */
  onRun: (kind: RunKind, selection: readonly string[]) => void;
  /* The run row's gating, from the SAME object the page's top Quick / Deep / Ask buttons read - one source of truth, so a locked coin or a used-up allowance looks the same in both places. */
  runGate?: Record<RunKind, { locked: boolean; disabled: boolean; title?: string; onLocked?: () => void }>;
  /** Whether a read is already in flight - disables the run buttons (#1309 item 24). */
  /** The saved Arena strategy id (lib/strategies), or null. An unknown id is treated as none by the caller. The menu's value is DERIVED from this and `selected`: a known id shows that strategy, no id with chips on shows Custom, nothing shows Let the read choose. */
  strategy: string | null;
  /** The menu was changed: 'auto', 'custom' or a strategy id. The caller writes arena_strategy and strategy_selection together, in one save. */
  onStrategyPick: (id: string) => void;
  /** "Custom" picked with no chip on, kept by the page for the row, this panel and the top row alike. */
  customPicked?: boolean;
  /** The picked strategy's live call (closed candles), shown in the call box under the menu. */
  strategyState: StrategySignalState;
  /** Row 370: opens the plan's lock (the upgrade sheet, or sign-in when signed out), as the page's other locked controls do. */
  onCoinLockOpen?: () => void;
}

function ParamRow({ spec, value, readOnly, onChange }: {
  spec: ParamSpec;
  value: string | number | boolean;
  readOnly: boolean;
  onChange: (v: string | number) => void;
}) {
  const { t } = useLabels();
  const lk = PARAM_LABEL_KEYS[spec.label];
  const label = lk ? t(lk) : spec.label;
  if (spec.kind === 'enum') {
    return (
      <div className="strat-prow">
        <span>{label}</span>
        <select className="strat-pv" value={String(value)} disabled={readOnly} aria-label={label} onChange={e => onChange(e.target.value)}>
          {spec.options.map(o => <option key={o} value={o}>{PARAM_OPTION_KEYS[o] ? t(PARAM_OPTION_KEYS[o]) : o}</option>)}
        </select>
      </div>
    );
  }
  if (spec.kind === 'bool') {
    return (
      <div className="strat-prow">
        <span>{label}</span>
        <input className="strat-pv" type="checkbox" checked={Boolean(value)} disabled={readOnly} aria-label={label} onChange={e => onChange(e.target.checked ? 1 : 0)} />
      </div>
    );
  }
  return <NumberParam spec={spec} label={label} value={value} readOnly={readOnly} onChange={onChange} />;
}

/* A number setting. What the user types is kept as typed and is applied (so the chart and the save) only while it is a real value inside the range;
   outside it the chart and the save keep the last good value and a line under the box says the range. The browser's min/max alone stop nothing: they
   only mark the box :invalid, and the typed value was saved. */
function NumberParam({ spec, label, value, readOnly, onChange }: {
  spec: Extract<ParamSpec, { kind: 'int' | 'float' }>;
  label: string;
  value: string | number | boolean;
  readOnly: boolean;
  onChange: (v: string | number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const { t } = useLabels();
  const typed = draft !== null && draft.trim() !== '' ? Number(draft) : NaN;
  const outOfRange = draft !== null && !isParamValueInRange(spec, typed);
  const hintId = `strat-hint-${spec.key}`;
  return (
    <>
      <div className="strat-prow">
        <span>{label}</span>
        <input
          className="strat-pv" type="number" inputMode="numeric" value={draft ?? String(value)}
          min={spec.min} max={spec.max} step={spec.kind === 'float' ? spec.step : (spec.step ?? 1)}
          disabled={readOnly} aria-label={label} aria-invalid={outOfRange || undefined} aria-describedby={outOfRange ? hintId : undefined}
          onChange={e => {
            const text = e.target.value;
            setDraft(text);
            const n = text.trim() !== '' ? Number(text) : NaN;
            if (isParamValueInRange(spec, n)) onChange(n);
          }}
          onBlur={() => { if (draft !== null && isParamValueInRange(spec, typed)) setDraft(null); }}
        />
      </div>
      {outOfRange && <div id={hintId} className="strat-perr" role="alert">{t('STRATEGY_PARAM_RANGE_HINT', { min: spec.min, max: spec.max })}</div>}
    </>
  );
}

/* A CHART LAYERS chip (EMA ribbon, RSI, S/R, Liq clusters): a real role="switch" button synced to the chart. Display only (owner, 2026-11-17).
   `unavailable` (a coin with no such layer) shows an off, disabled chip rather than hiding it. */
function LayerChip({ name, on, unavailable, locked = false, forced = false, onToggle }: { name: string; on: boolean; unavailable: boolean; locked?: boolean; forced?: boolean; onToggle: () => void }) {
  const { t } = useLabels();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={unavailable || forced}
      className={`strat-layer-chip${on && !locked ? ' on' : ''}${locked ? ' arena-deep-locked' : ''}`}
      title={unavailable ? t('STRATEGY_PANEL_LAYER_UNAVAILABLE') : undefined}
      onClick={onToggle}
    >
      {locked && <Lock size={10} aria-hidden="true" style={{ marginRight: 3, verticalAlign: '-1px' }} />}
      {name}
    </button>
  );
}

export default function StrategyPanel({ lastReadTf = null, trendNode = null, planChecking = false, layersLocked = false, rsiByStrategy = null, paramsReset = false, overlays, onOverlayToggle, status, selected, onSelectedChange, params, onParamsChange, onRun, runGate, strategy, onStrategyPick, strategyState, onCoinLockOpen, coin, tf, customPicked = false }: Props) {
  const loaded = status === 'ready';
  const { user, loading: authLoading, entitlementStatus, retryEntitlements } = useAuth();
  const planLabel = strategyPlanLabel({ signedIn: !!user, authLoading, entitlementStatus });
  const entitled = entitlementStatus === 'entitled';
  const entitlementUnknown = entitlementStatus === 'unknown';
  const { t } = useLabels();

  const limit = indicatorLimit(entitled);
  const pickedStrategy = strategyForTf(findStrategy(strategy), tf);   // row 296: the name and description of the timeframe open (the call box reads both)
  /* THE CALL BOX'S FIRST-PAINT RESERVE ENDS WITH THE ANSWER. `<html data-strat="1">` (components/RootDocument.tsx) reserves the box's height from a cached saved strategy; once the settings have loaded and no strategy is
     picked (none was saved, or the visitor chose "Let the read choose" / Custom), the reserve is removed so it never leaves an empty band. A visitor's own pick is not a layout shift. */
  useEffect(() => {
    if (!loaded) return;
    const h = document.documentElement;
    if (pickedStrategy) { h.removeAttribute('data-strat-none'); return; }
    /* data-strat-none ends the signed-in reserve in globals.css (the data-sess rule); it was documented but never set, so a visitor on "Let the read choose" kept an empty ~90 px band under the menu. */
    h.removeAttribute('data-strat');
    h.setAttribute('data-strat-none', '1');
  }, [loaded, pickedStrategy]);
  /* 'Custom' picked with no chip on has nothing else to derive it from, so it is remembered: without it the menu fell back to 'Let the read choose' the moment it was picked.
     The page keeps it (`customPicked`), so the strategy row, this panel and the top row give one answer. */
  const setId = pickedStrategy ? pickedStrategy.id : (selected.length > 0 || customPicked) ? CUSTOM_SET_ID : AUTO_SET_ID;
  /* Which indicator's parameters the box shows. One box, not one per selection; with several ON, a small segmented row in the box picks whose. */
  const [focused, setFocused] = useState<string | null>(null);
  /* OPTIMISTIC CHIP STATE. A tap flips the chip on THIS render; the parent (chart markers, EMA filter, AI context, the settings save) catches up in a transition. `pending` is dropped as soon as
     the parent's `selected` matches it, or after 1.2 s if the parent refused the change (plan still loading), so a refused tap cannot leave a chip lying about its state. */
  const [pending, setPending] = useState<readonly string[] | null>(null);
  useEffect(() => { if (pending && sameList(pending, selected)) setPending(null); }, [pending, selected]);
  useEffect(() => {
    if (!pending) return;
    const id = setTimeout(() => setPending(null), 1200);
    return () => clearTimeout(id);
  }, [pending]);
  const shown = pending ?? selected;

  const paramsFor = (entry: IndicatorEntry) => params[entry.id] ?? defaultParams(entry);
  /* The two layers with settings (EMA ribbon, RSI) are always in the box, so "Edit settings" works with no indicator ticked; the ticked indicators that have parameters follow. */
  const paramEntries = [...LAYER_SETTINGS, ...SELECTABLE_INDICATORS.filter(e => shown.includes(e.id) && e.paramSchema.length > 0)];
  const focusedEntry = paramEntries.find(e => e.id === focused) ?? paramEntries[paramEntries.length - 1];
  const used = slottedIds(shown).length;
  /* The box OPENS and CLOSES with a height transition (grid rows 0fr to 1fr), so it keeps showing the last indicator while it closes instead of snapping empty. */
  const lastParamEntry = useRef<IndicatorEntry | undefined>(undefined);
  if (focusedEntry) lastParamEntry.current = focusedEntry;
  const boxEntry = focusedEntry ?? lastParamEntry.current;
  const [paramsOpen, setParamsOpenState] = useState(paramsOpenForSession);
  const setParamsOpen = (v: boolean) => { paramsOpenForSession = v; setParamsOpenState(v); };
  const boxOpen = !!focusedEntry && paramsOpen;

  /* THE ONE STRATEGY MENU (owner, 2026-11-14, option A). The caller writes the saved strategy AND the chips in one save; here only the params focus follows. */
  const applySet = (id: string) => {
    if (!loaded) return;
    onStrategyPick(id);
    const chip = findStrategy(id)?.chips.find(c => SELECTABLE_INDICATOR_IDS.has(c));
    if (chip) setFocused(chip);   // a strategy that reads a chip shows its parameters; otherwise the chips and the focus stay exactly as they were
  };

  /* A TAP ALWAYS TOGGLES. (#1027 used to make a tap on a not-focused ON chip only re-focus its params, so with two on a tap looked dead; params are now picked in the params box.) */
  const toggle = (entry: IndicatorEntry) => {
    if (!loaded || !canRender(entry)) return;
    let next: readonly string[];
    if (shown.includes(entry.id)) {
      next = shown.filter(id => id !== entry.id);
    } else if (entitled || used < limit) {
      next = [...shown, entry.id];
      setFocused(entry.id);
    } else {
      /* FREE, AT THE CAP: tap-to-SWAP, not refuse (the redesign). The new pick replaces the old one,
         which is the obvious gesture for a one-at-a-time control - refusing it made the chip look
         dead. `limit` is 1 on Free, so the new selection is exactly this one indicator. */
      next = [entry.id];
      setFocused(entry.id);
    }
    setPending(next);
    startTransition(() => onSelectedChange(next));
  };

  const layer = (id: 'EMA_RIBBON' | 'RSI' | 'SR' | 'LIQ_CLUSTERS' | 'GEX'): OverlayState => overlays?.[id] ?? 'always';
  const isAuto = loaded && setId === AUTO_SET_ID && shown.length === 0;

  return (
    <div className="strat-panel">
      <div className="strat-head">
        <span>{t('STRAT_CARD_TITLE')}</span>
        {/* #1119: 'unknown' must not read as a confident plan tier. */}
        <span className="strat-aux" title={entitlementStatus === 'unknown' ? t('STRATEGY_PANEL_PLAN_UNVERIFIED') : undefined}>
          {planLabel.plan === 'signed_out' ? t('STRATEGY_PANEL_PLAN_SIGNED_OUT') : planLabel.head}
        </span>
      </div>

      {entitlementUnknown ? (
        <EntitlementUnknownCard title={t('STRATEGY_PANEL_INDICATORS_TITLE')} onRetry={retryEntitlements} />
      ) : (
      <>
      <div className="strat-sect strat-sect-pick">
        {/* FROM 981 PX THE PANEL OPENS WITH THE STRATEGY'S NAME (the dropdown is gone there, the row is the picker): the name, then its call below; for "Let the read choose" and "Custom" one line saying what that means (approved Arena layout, 2026-12-22). */}
        {/* THE EDIT LINK'S ROOM IS HELD BY ITS OWN WORDS (bug 257): from 981 px the link sits at the top right over this row, and the row used to keep a fixed
            110 px for it, which Russian ("Изменить настройки") outgrew, so the link covered the name. An invisible copy of the link's text floats right inside
            the row: the room is always the link's own width in every language, and a long name wraps beside it. Shown only in that layout (globals.css). */}
        <div className="strat-title-row">{loaded && focusedEntry && <span className="strat-edit-ghost" aria-hidden="true">{t('STRATEGY_PANEL_EDIT_SETTINGS')}<span className="strat-edit-ghost-chev" /></span>}<span className="strat-title">{pickedStrategy ? t(pickedStrategy.nameKey) : setId === CUSTOM_SET_ID ? t('STRATEGY_PANEL_SET_CUSTOM') : t('STRATEGY_PANEL_SET_AUTO')}</span></div>
        {/* THE NOTE HOLDS ITS ROOM FROM THE FIRST PAINT (QA, dev d8161a99a: it arrived with the settings, about 1.2 to 1.6 s after load, and moved the Indicators section 30 px at 981 x 900, 48 px at 1440 x 900). It is in the layout before the settings load, hidden with `visibility` like the .strat-auto note below, and shown in place once they have. globals.css drops it for a visitor whose cached settings hold a strategy (html[data-strat="1"]): no note follows there, so no band is kept. */}
        {!pickedStrategy && <p className="strat-auto-note" data-testid="strategy-no-pick-note" style={loaded ? undefined : { visibility: 'hidden' }} aria-hidden={loaded ? undefined : true}>{setId === CUSTOM_SET_ID ? t('ARENA_STRATEGY_NOTE_CUSTOM') : lastReadTf && lastReadTf !== tf ? t('ARENA_STRATEGY_NOTE_AUTO_OTHER_TF', { tf: lastReadTf.toUpperCase() }) : t('ARENA_STRATEGY_NOTE_AUTO')}</p>}
        <select className="strat-sel" data-testid="strategy-set-select" value={setId} disabled={!loaded || planChecking} aria-label={t('STRATEGY_PANEL_SECTION_SET')} onChange={e => applySet(e.target.value)}>
          {STRATEGY_SETS.filter(s => s.id === AUTO_SET_ID).map(s => <option key={s.id} value={s.id}>{t('STRATEGY_PANEL_SET_AUTO')}</option>)}
          {/* GROUPED (owner decision 2026-11-17): Beginner / Trend, Price action / SMC, Sessions. Each option's title is a one-line note on the data it uses. A strategy not placed in a group is still offered, after them. */}
          {STRATEGY_GROUPS.map(g => (
            <optgroup key={g.id} label={t(g.labelKey)}>
              {g.ids.map(id => findStrategy(id)).filter((s): s is NonNullable<typeof s> => !!s).map(s => {
                /* A strategy that cannot run on this coin or timeframe is greyed with the reason as its tooltip (lib/strategies/availability.ts); the one already picked stays selectable so the menu never loses the saved value. */
                const na = coin && tf ? strategyUnavailable(s.id, coin, TF_MS[tf]) : null;
                return <option key={s.id} value={s.id} disabled={!!na && s.id !== strategy} title={na ? t(na.reasonKey, na.vars) : strategyTipKey(s.id, tf) ? t(strategyTipKey(s.id, tf)!) : undefined}>{t(strategyForTf(s, tf).nameKey)}</option>;
              })}
            </optgroup>
          ))}
          {STRATEGIES.filter(s => !STRATEGY_GROUPS.some(g => g.ids.includes(s.id))).map(s => <option key={s.id} value={s.id}>{t(strategyForTf(s, tf).nameKey)}</option>)}
          {STRATEGY_SETS.filter(s => s.id === CUSTOM_SET_ID).map(s => <option key={s.id} value={s.id}>{t('STRATEGY_PANEL_SET_CUSTOM')}</option>)}
        </select>
        {/* THE CALL BOX'S HOST. A visitor whose saved strategy is stored on this browser has this box's whole height reserved from the FIRST paint (`html[data-strat="1"]`, set before paint by
            components/RootDocument.tsx, sized in globals.css), because the saved strategy arrives from settings 1-2 s later and the box mounted then, pushing the Indicators section 256 px (QA gate, IN+SAVED 1280). */}
        <div className="strat-call-host">
          {pickedStrategy && <StrategyCallBox def={pickedStrategy} state={strategyState} coin={coin} tf={tf} onCoinLockOpen={onCoinLockOpen} />}
        </div>
        {/* THE HIGHER-TIMEFRAME TREND, in the panel from 981 px (the card in the right column that repeated the strategy's verdict is not drawn there). */}
        {trendNode && <div className="strat-trend">{trendNode}</div>}
      </div>

      <div className="strat-sect">
        <div className="strat-lbl" title={!planChecking && entitled ? t('STRATEGY_PANEL_NOTE_PRO') : undefined}>
          <span>{t('STRATEGY_PANEL_SECTION_INDICATORS')}</span>
          {/* Pro/trial: how many are on, no "of N" - there is no cap. Free: the one-at-a-time rule. */}
          {loaded && (
            entitled
              ? <span className="strat-count">{t('STRATEGY_PANEL_ON_COUNT', { n: used })}</span>
              : !planChecking && <span className="strat-count">{t('STRATEGY_PANEL_FREE_LIMIT')}</span>
          )}
        </div>

        {/* Pro note vs Free note, from the artboard. The Pro line is now TRUE (the read receives the
            selected indicators' values, #1631/#2161). */}
        {loaded && planChecking && (
          <p className="strat-ind-note">{t('ARENA_PLAN_CHECKING')}</p>
        )}

        {/* THE PLACEHOLDER IS AS TALL AS WHAT REPLACES IT (QA's run, 2026-12-25: three 40 px bars, 136 px, gave way to the chip grid and moved the next block 10 to 12 px). The real grid is laid out
            unseen and inert under the bars, so the room is the grid's own at every width and in every language. */}
        {status === 'loading' && (
          <div className="strat-ind-wrap" style={{ position: 'relative' }} role="status" aria-live="polite">
            <span className="sr-only">{t('STRATEGY_PANEL_LOADING_SAVED')}</span>
            <div className="strat-ind-grid" aria-hidden="true" style={{ visibility: 'hidden' }}>
              {SELECTABLE_INDICATORS.map(entry => (
                <button key={entry.id} type="button" className="strat-ind-chip" tabIndex={-1} disabled>
                  <span className="strat-ind-box" />
                  <span className="strat-ind-text"><span className="strat-ind-name">{entry.label}</span></span>
                </button>
              ))}
            </div>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', gap: 8, overflow: 'hidden' }}>
              {[0, 1, 2].map(i => <SkeletonBar key={i} height={40} radius={8} style={{ opacity: 1 - i * 0.18 }} />)}
            </div>
          </div>
        )}

        {/* THE FAILED-READ MESSAGE AND ITS RETRY ARE AT THE STRATEGY ROW NOW (ArenaSettingsError), once on the page, whichever tab is open. */}

        {loaded && (
          <div className="strat-ind-wrap">
          <div className="strat-ind-grid">
            {SELECTABLE_INDICATORS.map(entry => {
              const on = shown.includes(entry.id);
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={`strat-ind-chip${on ? ' on' : ''}`}
                  aria-pressed={on}
                  disabled={planChecking}
                  data-testid={`strategy-indicator-${entry.id}`}
                  title={entry.blurbKey ? t(entry.blurbKey) : undefined}
                  aria-describedby={entry.blurbKey ? `strat-desc-${entry.id}` : undefined}
                  onClick={() => toggle(entry)}
                >
                  <span className="strat-ind-box" aria-hidden="true">
                    {on && (
                      <svg className="strat-ind-check" width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.2l2.3 2.3 4.7-5" /></svg>
                    )}
                  </span>
                  <span className="strat-ind-text">
                    <span className="strat-ind-name">{entry.label}</span>
                    {/* The one-line blurb is NOT drawn (the panel had to be shorter): it is the chip's title (hover) and its accessible description, same label key. */}
                    {entry.blurbKey && <span id={`strat-desc-${entry.id}`} className="sr-only">{t(entry.blurbKey)}</span>}
                  </span>
                </button>
              );
            })}
          </div>
          </div>
        )}

        {/* The Free "Want more at once? See Pro" line is gone (owner, 2026-11-17: fewer upsell texts); the Free cap is already stated by the "1 at a time" count above. */}

        {/* THE NOTE KEEPS ITS HEIGHT WHETHER OR NOT IT SHOWS (QA c7007078021, #1263 L86: tapping a chip from 0 to 1 ON, or back, showed/hid "The read picks the indicators." and moved Chart layers, Run the read and Edit settings by
            23-24 px, CLS 0.02 over six taps). It is always in the layout and hidden with `visibility`, not removed, so a tap moves nothing. */}
        <div className="strat-auto" style={isAuto ? undefined : { visibility: 'hidden' }} aria-hidden={isAuto ? undefined : true}>{t('STRATEGY_PANEL_AUTO_NOTE')}</div>

        {loaded && focusedEntry && (
          <button type="button" className="strat-edit-link" aria-expanded={paramsOpen} onClick={() => setParamsOpen(!paramsOpen)}
            title={planChecking ? undefined : entitled ? t('STRATEGY_PANEL_PARAMS_VERDICT_NOTE') : t('STRATEGY_PANEL_FREE_DEFAULTS')}>
            {t('STRATEGY_PANEL_EDIT_SETTINGS')}
            <svg className="strat-edit-chevron" data-open={paramsOpen ? 'true' : 'false'} width="10" height="10" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 5l4 4 4-4" /></svg>
          </button>
        )}

        {loaded && paramsReset && <div className="strat-perr" role="status" data-testid="strategy-params-reset">{t('STRATEGY_PARAM_RESET_NOTICE')}</div>}

        {/* THE PARAMS BOX opens and closes smoothly and only when an indicator with parameters is on; the chips above never move. Closed, it is inert and hidden from assistive tech. */}
        <div className={`strat-params-slot${boxOpen ? ' open' : ''}`} aria-hidden={boxOpen ? undefined : true} inert={!boxOpen}>
          <div className="strat-params-clip">
            {boxEntry && (
              <div className="strat-params">
                <div className="strat-params-h">
                  {paramEntries.length > 1 ? (
                    <div className="strat-seg" role="group" aria-label={t('A11Y_EDIT_PARAMS_FOR')}>
                      {paramEntries.map(e => (
                        <button key={e.id} type="button" className={`strat-seg-b${e.id === boxEntry.id ? ' on' : ''}`} aria-pressed={e.id === boxEntry.id} onClick={() => setFocused(e.id)}>{e.label}</button>
                      ))}
                    </div>
                  ) : boxEntry.label}
                </div>
                {/* KEYED BY INDICATOR AND SETTING (row 167): keyed by the setting alone, two indicators that both have e.g. `period` shared one row, so a
                    number the first refused (still shown as typed, with its range line) appeared in the second when the trader switched. */}
                {boxEntry.paramSchema.map(spec => (
                  <ParamRow
                    key={`${boxEntry.id}:${spec.key}`}
                    spec={spec}
                    value={paramsFor(boxEntry)[spec.key]}
                    readOnly={!entitled}
                    onChange={v => onParamsChange({ ...params, [boxEntry.id]: { ...paramsFor(boxEntry), [spec.key]: v } })}
                  />
                ))}
                {/* THE SIGNALS KEEP THEIR TESTED LENGTHS (row 236, PM 2026-12-28): these settings move the chart's lines only, so where a saved length differs
                    from the one the signals read, one line says which the signals use. */}
                {boxEntry.id === 'EMA_RIBBON' && ['e1', 'e2', 'e3'].some((k, i) => Number(paramsFor(boxEntry)[k]) !== RIBBON_MARK_LENGTHS[i]) && (
                  <div className="strat-perr" data-testid="strat-marks-lengths">{t('STRATEGY_PARAM_MARKS_FIXED_LENGTHS')}</div>
                )}
                {boxEntry.id === 'RSI' && Number(paramsFor(boxEntry).length) !== RSI_DIVERGENCE_LENGTH && (
                  <div className="strat-perr" data-testid="strat-rsi-div-length">{t('STRATEGY_PARAM_RSI_DIV_FIXED_LENGTH', { n: RSI_DIVERGENCE_LENGTH })}</div>
                )}
                {/* The plan footnote ("Defaults on free" / "Chart line only...") is the "Edit settings" link's tooltip now, and is never set while the plan is still being read. */}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* CHART LAYERS: drawn on the chart on every plan, never using an indicator slot. */}
      {loaded && (
        <div className="strat-sect strat-sect-layers">
          {/* "Drawn on the chart. They don't count as indicators." moved to the section label's title (the panel had to be shorter). */}
          {/* The always-on layers line is the section label's tooltip now (the panel had to be shorter). */}
          <div className="strat-lbl" title={t('STRATEGY_PANEL_LAYERS_ALWAYS_LINE')}><span>{t('STRATEGY_PANEL_SECTION_LAYERS')}</span></div>
          <div className="strat-layers">
            <LayerChip name={t('STRATEGY_PANEL_LAYER_EMA_SHORT')} on={layer('EMA_RIBBON') !== 'off'} unavailable={false} onToggle={() => onOverlayToggle?.('EMA_RIBBON')} />
            <LayerChip name={rsiByStrategy && layer('RSI') === 'off' ? t('STRATEGY_PANEL_LAYER_RSI_BY_STRATEGY', { strategy: rsiByStrategy }) : t('STRATEGY_PANEL_LAYER_RSI_SHORT')} on={layer('RSI') !== 'off' || !!rsiByStrategy} forced={!!rsiByStrategy && layer('RSI') === 'off'} unavailable={false} onToggle={() => onOverlayToggle?.('RSI')} />
            <LayerChip name={t('STRATEGY_PANEL_LAYER_SR_SHORT')} on={layer('SR') === 'on' || layer('SR') === 'always'} locked={layersLocked} unavailable={layer('SR') === 'none'} onToggle={() => onOverlayToggle?.('SR')} />
            <LayerChip name={t('STRATEGY_PANEL_LAYER_LIQ_SHORT')} on={layer('LIQ_CLUSTERS') === 'on' || layer('LIQ_CLUSTERS') === 'always'} locked={layersLocked} unavailable={layer('LIQ_CLUSTERS') === 'none' && !layersLocked} onToggle={() => onOverlayToggle?.('LIQ_CLUSTERS')} />
          </div>
        </div>
      )}
      </>
      )}

      <div className="strat-sect strat-sect-run">
        <div className="strat-lbl"><span>{t('STRATEGY_PANEL_SECTION_RUN')}</span></div>
        <div className="strat-actions">
          {([['quick', t('STRATEGY_PANEL_RUN_QUICK'), 'pri'], ['deep', t('STRATEGY_PANEL_RUN_DEEP'), ''], ['ask', t('STRATEGY_PANEL_RUN_ASK'), '']] as const).map(([kind, text, cls]) => {
            const g = runGate?.[kind];
            const locked = !!g?.locked;
            return (
              <button
                key={kind}
                type="button"
                className={`strat-btn${cls && !locked ? ' ' + cls : ''}${locked ? ' arena-deep-locked' : ''}`}
                disabled={g?.disabled ?? false}
                aria-disabled={locked || undefined}
                title={g?.title}
                onClick={() => (locked && g?.onLocked ? g.onLocked() : onRun(kind, selected))}
              >
                {locked && <Lock size={10} aria-hidden="true" style={{ marginRight: 4, verticalAlign: '-1px' }} />}
                {text}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Exported for the unit test: the registry and the limit together decide what a tier may hold,
 *  checkable without rendering React. On Free (limit 1) a second pick swaps rather than stacks;
 *  Pro is unlimited. */
export function nextSelection(prev: readonly string[], id: string, limit: number): readonly string[] {
  if (prev.includes(id)) return prev.filter(x => x !== id);
  if (slottedIds([id]).length > 0 && slottedIds(prev).length >= limit) {
    /* At the cap with a one-slot limit (Free): swap to the new pick rather than refuse. For limit > 1
       this keeps the old refuse-at-cap behaviour. */
    return limit === 1 ? [id] : prev;
  }
  return [...prev, id];
}

export { INDICATORS };
