/* The Strategy chips and the chart share ONE source of truth for the overlay layers (#1543, fixed by #1544).
 *
 * THE BUG. On qa 6e47589 (Free, BTC 1h) the panel read "FREE · 0 of 1 used" with no chip pressed while the chart held the EMA
 * ribbon x4, S/R x4, GEX x2 and the VOL and RSI panes. Chip state came from the saved selection, the chart drew those layers from
 * their own props and its own toolbar state, so the two could never agree. PM's rule for the fix: the chart's actual overlay state
 * is the truth and the chips mirror it; the EMA ribbon and GEX are "always on" and take no slot; the S/R and Liq chips and the
 * chart toolbar buttons are one switch; the RSI chip says "pane always on"; the counter counts only slotted chips.
 *
 * WHAT THIS PINS, and how. Two parts, kept apart on purpose:
 *   BEHAVIOUR (OS1-OS4): lib/strategyRegistry.ts is pure, so overlayStates() and slottedIds() are called directly.
 *   STRUCTURE (OS5-OS9): the wiring between the Arena page, the chart and the panel is JSX inside components with no DOM test
 *   library here, so it is pinned by source anchors. The rendered proof is QA's matrix on #1544 (chip x plan x action, reading
 *   the chart instance). A structural pin shows the wiring is still one source; it does not show the chart draws.
 *
 * Mutations run when this was written (each turned the named test red): a second local showSR state back in the chart -> OS5;
 * the panel handed a hand-built overlays object -> OS6; the counter counting every selected id -> OS8; a fifth overlay entry
 * without a state -> OS1; EMA ribbon made toggleable -> OS2. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INDICATORS, LIMITS, isOverlayId, overlayStates, slottedIds, indicatorLimit, selectableIds, SELECTABLE_INDICATOR_IDS } from '../lib/strategyRegistry.ts';
import { appPath } from './_appPath.mts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').split(/\r?\n/).join('\n');
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const PAGE = code(read(appPath('app/arena/page.tsx')));
const CHART = code(read('components/KLineProChart.tsx'));
const PANEL = code(read('components/StrategyPanel.tsx'));
const anchorOnce = (src: string, needle: string, label: string) => {
  const n = src.split(needle).length - 1;
  assert.equal(n, 1, `${label}: anchor occurs ${n} time(s), expected exactly 1 - re-read the current source`);
  return src.indexOf(needle);
};

/* ── behaviour ─────────────────────────────────────────────────────────────────────────────────────────── */

test('OS1. every overlay-backed registry entry has a state, so no layer can be drawn without a chip state to mirror it', () => {
  const overlays = INDICATORS.filter((i) => i.source === 'overlay').map((i) => i.id).sort();
  assert.equal(overlays.length >= 4, true, `CONTROL: expected at least the four known overlays, found ${overlays.join(',')}`);
  const keys = Object.keys(overlayStates({ showSR: true, showLiq: true, hasLiq: true, hasGex: true })).sort();
  /* RSI is a chart LAYER with a switch (owner 2026-11-17) but not an overlay-sourced registry entry (OS4b: not a selectable chip), so overlayStates() carries it in addition to the registry's overlays. */
  assert.deepEqual(keys, [...overlays, 'RSI'].sort(), 'overlayStates() and the registry disagree about which entries are layers (the overlays plus RSI)');
  for (const id of overlays) assert.equal(isOverlayId(id), true, `${id} is an overlay in the registry but isOverlayId() says no`);
});

test('OS2. overlayStates: the ribbon is always on; S/R and Liq follow their switch; GEX and Liq say "none" when there is nothing to draw', () => {
  const s = (o: Partial<Parameters<typeof overlayStates>[0]>) => overlayStates({ showSR: true, showLiq: true, hasLiq: true, hasGex: true, ...o });
  assert.equal(s({}).EMA_RIBBON, 'always');
  assert.equal(s({ showSR: false, showLiq: false }).EMA_RIBBON, 'always', 'the ribbon must not depend on any switch');
  assert.equal(s({}).SR, 'on'); assert.equal(s({ showSR: false }).SR, 'off');
  assert.equal(s({}).LIQ_CLUSTERS, 'on'); assert.equal(s({ showLiq: false }).LIQ_CLUSTERS, 'off');
  assert.equal(s({ hasLiq: false }).LIQ_CLUSTERS, 'none', 'a layer with no clusters must read "none", not "on"');
  assert.equal(s({ hasLiq: false, showLiq: false }).LIQ_CLUSTERS, 'none');
  assert.equal(s({}).GEX, 'always'); assert.equal(s({ hasGex: false }).GEX, 'none');
  assert.equal(s({ showSR: false, showLiq: false }).GEX, 'always', 'GEX has no switch');
});

test('OS3. slottedIds drops exactly the overlays, so the counter and the cap never count a layer', () => {
  const all = INDICATORS.map((i) => i.id);
  const slotted = slottedIds(all);
  const overlays = INDICATORS.filter((i) => i.source === 'overlay').map((i) => i.id);
  assert.equal(slotted.length, all.length - overlays.length);
  for (const id of overlays) assert.equal(slotted.includes(id), false, `${id} takes a slot`);
  assert.deepEqual(slottedIds(['EMA_RIBBON', 'SR', 'RSI', 'GEX', 'SMA']), ['RSI', 'SMA']);
  assert.deepEqual(slottedIds([]), []);
});

test('OS4. the plan caps are Free 1 and Pro unlimited, and a chip selection of overlays alone can never fill them', () => {
  assert.equal(LIMITS.free, 1); assert.equal(LIMITS.pro, Infinity);
  assert.equal(indicatorLimit(false), 1); assert.equal(indicatorLimit(true), Infinity);
  assert.equal(slottedIds(['EMA_RIBBON', 'SR', 'LIQ_CLUSTERS', 'GEX']).length, 0, 'four overlays used a slot');
});

test('OS4b. RSI is a chart layer, not a selectable chip, so a stale saved RSI neither counts, labels, nor reaches the weighting branch', () => {
  /* The Strategy-panel redesign made RSI an always-on chart layer and removed it from the selectable
     set. The hazard is an OLD saved selection that still contains 'RSI' (and the general case, a
     since-removed id): it must not use a slot, must not appear as a chip, and must not make an
     otherwise-empty selection look non-empty to the read's weighting branch. `selectableIds` is the
     filter the page applies, so this pins its behaviour from the registry side. */
  assert.equal(SELECTABLE_INDICATOR_IDS.has('RSI'), false, 'RSI must not be offered as a selectable indicator');

  // A stale RSI is dropped; the real selectable survives, order preserved.
  assert.deepEqual(selectableIds(['RSI', 'SMA']), ['SMA'], 'a saved RSI must be filtered out, SMA kept');
  // A selection of ONLY RSI collapses to empty - so the read sees no indicators, not one.
  assert.deepEqual(selectableIds(['RSI']), [], 'a selection of only RSI is empty after filtering, so it never reaches the non-empty weighting branch');
  // The general case the comment names: a since-removed / unknown id is dropped the same way.
  assert.deepEqual(selectableIds(['RSI', 'NOT_A_REAL_ID', 'MACD']), ['MACD'], 'both a stale RSI and an unknown id are dropped');
  // And it does not invent entries or reorder the survivors.
  assert.deepEqual(selectableIds(['SMA', 'MACD']), ['SMA', 'MACD'], 'two real selectables pass through unchanged and in order');
});

/* ── structure ─────────────────────────────────────────────────────────────────────────────────────────── */

test('OS5. the S/R and Liq switches live in ONE place (the Arena page); the chart takes them as props and keeps no state of its own', () => {
  anchorOnce(PAGE, 'const [showSR, setShowSRState]   = useState(true);', 'the Arena page owns showSR');
  anchorOnce(PAGE, 'const [showLiq, setShowLiqState] = useState(true);', 'the Arena page owns showLiq');
  assert.equal(/const \[\s*show(?:SR|Liq)\w*\s*,\s*set\w+\s*\]\s*=\s*useState/.test(CHART), false, 'the chart has its own S/R or Liq on/off state again (any name starting showSR or showLiq)');
  anchorOnce(CHART, 'showSR:        boolean;', 'the chart takes showSR as a prop');
  anchorOnce(CHART, 'onShowSRChange:  (next: boolean) => void;', 'the chart reports a S/R change upward');
  anchorOnce(CHART, 'showLiq:       boolean;', 'the chart takes showLiq as a prop');
  anchorOnce(CHART, 'onShowLiqChange: (next: boolean) => void;', 'the chart reports a Liq change upward');
});

test('OS6. the panel is given overlays derived by overlayStates() from the same showSR and showLiq the chart receives, never a hand-built object', () => {
  const at = anchorOnce(PAGE, '<StrategyPanel lastReadTf={result?.tf ?? null} customPicked={customPicked} overlays={overlayStates({ showSR: showSRDrawn, showLiq: showLiqDrawn, showEma, showRsi,', 'the panel is fed overlayStates(the DRAWN S/R and Liq states, showEma, showRsi, ...)');
  assert.ok(at > 0);
  /* RE-ANCHORED 1 Jan 2027 (#3793): the panel also gets lastReadTf (the timeframe of the read on screen, for the strategy note), before overlays. RE-ANCHORED 2 Jan 2027 (#3820): and customPicked (the page's one answer for the Custom pick), between the two. */
  /* The chart and the panel get the SAME drawn states: the switch AND not locked (Free / signed-out on a coin other than BTC, ETH, SOL: layersLocked); the EMA ribbon and RSI switches too. */
  assert.match(PAGE, /const showSRDrawn = showSR && !layersLocked;/); assert.match(PAGE, /const showLiqDrawn = showLiq && !layersLocked;/);
  assert.match(PAGE, /<KLineProChart [^>]*\bshowSR=\{showSRDrawn\}/, 'the chart is not handed the drawn S/R state');
  const chartTag = PAGE.slice(PAGE.indexOf('<KLineProChart'), PAGE.indexOf('<KLineProChart') + 4000);   // the props contain arrow functions, so a [^>]* match would stop early
  assert.ok(chartTag.includes('showLiq={showLiqDrawn}'), 'the chart is not handed the drawn Liq state');
  assert.ok(chartTag.includes('showEma={showEma}'), 'the chart is not handed the EMA ribbon switch');
  /* RE-ANCHORED for #3096: picking RSI divergence shows the RSI pane without changing the saved switch. Any other widening of the switch is still red. */
  assert.ok(chartTag.includes('showRsi={showRsi || pickedStrategyId === \x27rsi_divergence\x27}'), 'the chart is not handed the RSI switch (forced on only for RSI divergence)');
  assert.equal(/overlays=\{\{/.test(PAGE), false, 'a hand-built overlays object is passed to the panel');
});

test('OS7. the chart draws S/R and Liq from the switch it was given, and its toolbar buttons flip that same switch', () => {
  anchorOnce(CHART, 'if (!showSR || !srLevels.length) return;', 'S/R is drawn only when showSR is on');
  /* #3105: the layer draws from the levels the page builds (realized + estimated, liqLevels), not the raw clusters; the switch gate is unchanged */
  anchorOnce(CHART, 'if (!showLiq || !liqLevels?.length) return;', 'Liq is drawn only when showLiq is on');
  anchorOnce(CHART, 'onClick={() => onShowSRChange(!showSR)}', 'the S/R toolbar button flips showSR');
  anchorOnce(CHART, 'onClick={() => onShowLiqChange(!showLiq)}', 'the Liq toolbar button flips showLiq');
});

test('OS8. the panel counts only slotted chips and enforces the cap in one place', () => {
  anchorOnce(PANEL, 'const used = slottedIds(shown).length;', 'the counter counts slotted chips only, of the SHOWN (optimistic) selection (#2465)');
  /* The redesign made Pro unlimited, so nextSelection's cap branch now SWAPS on Free (limit 1)
     instead of the old one-line `return prev` - the condition is the single place the cap is read.
     Anchor on the condition rather than the now tier-dependent body. (Behaviour would be the better
     test, but nextSelection lives in a .tsx component and node --test cannot import JSX, so a source
     anchor is the available tool here.) */
  anchorOnce(PANEL, 'if (slottedIds([id]).length > 0 && slottedIds(prev).length >= limit) {', 'the cap condition lives in nextSelection');
});

test('OS9. the indicator grid is plain on/off selectable chips; the three always-on layers are ONE caption and the S/R and Liq switches live in the chart-layers section, not as chips', () => {
  /* RE-ANCHORED for the compact panel (#2500). The grid renders SELECTABLE_INDICATORS (no overlays, no RSI) as plain on/off chips. The chart layers section is one caption for the three always-on layers
     (STRATEGY_PANEL_LAYERS_ALWAYS_LINE, a plain sentence since pass 2) plus real role="switch" toggles for S/R and Liq, synced to the chart toolbar. The per-layer "Always on" rows are gone. */
  anchorOnce(PANEL, 'const on = shown.includes(entry.id);', 'a chip is on exactly when its id is in the SHOWN (optimistic) selection (#2465)');
  anchorOnce(PANEL, "t('STRATEGY_PANEL_LAYERS_ALWAYS_LINE')", 'the EMA ribbon, the RSI pane and GEX are named in ONE always-on caption, not chips');
  const EN = JSON.parse(readFileSync(new URL('../lib/labelDefaults.en.json', import.meta.url), 'utf8')) as Record<string, string>;
  const line = EN.STRATEGY_PANEL_LAYERS_ALWAYS_LINE;
  assert.ok(/^Always on/.test(line) && /EMA/.test(line) && /RSI/.test(line) && /GEX/.test(line) && /BTC/.test(line), `the caption no longer says that the EMA ribbon, RSI and GEX are always on, and that GEX is BTC only: ${JSON.stringify(line)}`);
  assert.equal(/\{\w+\}/.test(line), false, 'the caption still carries a placeholder the component no longer passes');
  assert.equal([...SELECTABLE_INDICATOR_IDS].some((id) => String(id).toUpperCase().includes('RSI')), false, 'RSI is a selectable chip again: it is an always-on layer');
  anchorOnce(PANEL, "onToggle={() => onOverlayToggle?.('SR')}", 'S/R is a switch synced to the chart toolbar');
  anchorOnce(PANEL, "onToggle={() => onOverlayToggle?.('LIQ_CLUSTERS')}", 'Liq is a switch synced to the chart toolbar');
  assert.ok(PANEL.includes('role="switch"'), 'the chart layers use a real switch role');
  assert.equal(PANEL.includes('pane always on'), false, 'the old RSI "pane always on" chip tag must be gone');
  assert.equal(PANEL.includes('strat-chip-tag'), false, 'the old always-on chip tag class must be gone');
  assert.equal(PANEL.includes('<LayerRow'), false, 'the per-layer status rows are back: the compact panel names the always-on layers in one caption');
});

/* #2465: smoother chips. Source anchors: the panel is JSX with no DOM test library here; the rendered proof (tap toggles every time, no numbers, INP) is QA's browser run on a deployed build. */
test('OS10. the optimistic state is the only thing a chip reads, it is dropped when the parent catches up, and after 1.2 s if the parent refused the change (a refused tap cannot leave a lying chip)', () => {
  anchorOnce(PANEL, 'const shown = pending ?? selected;', 'chips read the optimistic selection first');
  anchorOnce(PANEL, 'if (pending && sameList(pending, selected)) setPending(null);', 'pending is dropped when the parent matches it');
  anchorOnce(PANEL, 'setTimeout(() => setPending(null), 1200)', 'a refused change is dropped after 1.2 s');
  anchorOnce(PANEL, 'setPending(next);', 'a tap flips the chip on its own render');
  assert.ok(PANEL.indexOf('setPending(next);') < PANEL.indexOf('startTransition(() => onSelectedChange(next))'), 'the parent is notified before the chip flips: the tap waits on the round trip again');
});
test('OS11. a tap ALWAYS toggles: no branch where a tap on an ON chip only moves the params focus (#1027 is gone), and the Free tap at the cap SWAPS to the tapped chip', () => {
  const t = PANEL.slice(PANEL.indexOf('const toggle = (entry: IndicatorEntry)'), PANEL.indexOf('const layer = ('));
  assert.ok(t.length > 100, 'the toggle handler was not found');
  anchorOnce(t, 'if (shown.includes(entry.id)) {\n      next = shown.filter(id => id !== entry.id);', 'an ON chip is removed on tap');
  assert.equal(/setFocused\(entry\.id\);\s*return;/.test(t), false, 'a tap on an ON chip returns after re-focusing (the #1027 rule): the chip looks dead');
  anchorOnce(t, 'next = [entry.id];', 'Free at the cap swaps to the tapped chip');
  assert.ok(/startTransition\(\(\) => onSelectedChange\(next\)\)/.test(t), 'the parent update is not in a transition');
});
test('OS12. the order numbers are gone (markup and .strat-n), and the Arena reads a deferred selection for the heavy chart work', () => {
  const CSS = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.equal(/strat-n(?![a-z-])/.test(PANEL), false, 'the order number markup is back in the panel');
  assert.equal(/[.]strat-n(?![a-z-])/.test(CSS), false, 'the .strat-n rule is back');
  anchorOnce(PAGE, 'const deferredStrategySelection = useDeferredValue(strategySelection);', 'the Arena defers the selection for chart work');
});
