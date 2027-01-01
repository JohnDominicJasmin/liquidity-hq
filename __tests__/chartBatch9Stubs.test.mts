import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { arenaPriceUnit } from '../lib/coins.ts';

/* BATCH 9, THE MAIN CHART: the stub tests (no browser). The REAL expressions and handlers are cut out of components/KLineProChart.tsx and app/(main)/arena/page.tsx and run against a fake chart that records what it is asked to do
 * (createOverlay, removeOverlay with its filter), so each cell prints what the code DOES. The browser cells for the same bugs are in qa/e2e/chart-batch9.spec.ts.
 *   T1  picking the H-Line (or the trend line) again after one is drawn keeps the first and starts a second
 *   T6  a price typed at the chart's price (PEPE: the 1000x series) is stored per token (the coin's alerts are per token everywhere else)
 *   T8  Clear all removes the trader's drawings and the analysis, and leaves the ribbon, the support and resistance lines and the alert lines
 * Each is written from the stated behaviour of the bug list, not from the output; a cell that cannot see its target says so (CONTROL). */
const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const src = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const chart = src('components/KLineProChart.tsx'), page = src('app/(main)/arena/page.tsx');
const cut = (s: string, from: string, to: string, what: string): string => { const a = s.indexOf(from); assert.ok(a >= 0, `CONTROL: ${what}: start not found`); const z = s.indexOf(to, a + from.length); assert.ok(z > a, `CONTROL: ${what}: end not found`); return s.slice(a, z + to.length); };

/** a chart that records, with klinecharts' filter semantics: removeOverlay() removes everything, ({ name }) every overlay of that name, ({ id }) one, ({ groupId }) a group */
function fakeChart(initial: Array<{ name: string; groupId: string }> = []) {
  let n = 0; const overlays: Array<{ id: string; name: string; groupId: string; opts?: Record<string, unknown> }> = initial.map((o) => ({ ...o, id: `o${n++}` }));
  const calls: string[] = [];
  return {
    overlays, calls,
    createOverlay(o: { name: string; groupId?: string }) { const id = `o${n++}`; overlays.push({ id, name: o.name, groupId: o.groupId ?? '', opts: o as never }); calls.push(`create ${o.name}`); return id; },
    removeOverlay(f?: { name?: string; id?: string; groupId?: string }) {
      calls.push(`remove ${f ? JSON.stringify(f) : '(no filter: everything)'}`);
      for (let i = overlays.length - 1; i >= 0; i--) { const o = overlays[i]; if (!f || (f.id && o.id === f.id) || (f.name && o.name === f.name) || (f.groupId && o.groupId === f.groupId)) overlays.splice(i, 1); }
    },
    getOverlays(f?: { groupId?: string }) { return overlays.filter((o) => !f?.groupId || o.groupId === f.groupId); },
  };
}

test('T1. picking the H-Line again after one is drawn keeps the first and starts a second; the same for the trend line', () => {
  const body = cut(chart, 'const handleTool = (toolId: string) => {', '\n  };\n', 'handleTool');
  const code = stripTypeScriptTypes(`const handleTool = (toolId: string) => {${body.slice('const handleTool = (toolId: string) => {'.length).replace(/\n  \};\n$/, '')}};`);
  for (const tool of ['horizontalStraightLine', 'straightLine']) {
    const c = fakeChart(); let active: string | null = null; const saved: string[] = [];
    const make = new Function('chartRef', 'activeTool', 'setActiveTool', 'coinRef', 'DRAWING_GROUP', 'drawingsSwapRef', 'saveDrawings', 'userDrawOverlayIds', `${code}\nreturn handleTool;`);
    const pick = () => { const h = make({ current: c }, active, (v: string | null) => { active = v; }, { current: 'btc' }, 'user_drawing', { current: false }, () => saved.push('save'), { current: [] as string[] }) as (t: string) => void; h(tool); };
    const finishDraw = () => { const last = c.overlays[c.overlays.length - 1]; assert.ok(last && last.name === tool, `CONTROL: a ${tool} overlay is being drawn`); const cb = (last.opts as { onDrawEnd?: () => void }).onDrawEnd; cb?.(); };
    pick(); finishDraw();
    const drawn = () => c.overlays.filter((o) => o.name === tool && o.groupId === 'user_drawing').length;
    assert.equal(drawn(), 1, 'CONTROL: the first one is drawn');
    pick();                                    // the trader picks the same tool again to draw a second one
    console.log(`[B9-T1] ${tool}: after picking it again the chart holds ${drawn()} drawn line(s); calls: ${c.calls.join(' | ')}`);
    assert.equal(c.calls.filter((x) => x.startsWith('create')).length, 2, `${tool}: picking the tool again did not start a second line (chart calls: ${c.calls.join(' | ')})`);
    assert.ok(c.overlays.filter((o) => o.name === tool).length >= 2, `${tool}: the line already drawn is gone after picking the tool again (the chart holds ${c.overlays.filter((o) => o.name === tool).length})`);
  }
});

test('T6. a price typed at the chart\'s price is stored per token', () => {
  const m = /body:\s*JSON\.stringify\((\{ coin: selectedCoin, target_price: [^}]*\})\),/.exec(page);
  assert.ok(m, 'CONTROL: the price alert POST body in the Arena page was not found');
  const run = (coin: string, typed: string) => new Function('selectedCoin', 'alertPrice', 'alertDir', 'alertLabel', 'arenaPriceUnit', `const sentPrice = parseFloat(alertPrice) / arenaPriceUnit(selectedCoin); return (${m![1]});`)(coin, typed, 'above', '', arenaPriceUnit) as { target_price: number };
  assert.equal(arenaPriceUnit('pepe'), 1000, 'CONTROL: PEPE is charted on the 1000x series');
  assert.equal(run('btc', '71000').target_price, 71000, 'an ordinary coin is unchanged');
  const pepe = run('pepe', '0.0038').target_price;
  console.log(`[B9-T6] PEPE typed 0.0038 (the chart's price) -> the alert is stored as ${pepe}`);
  assert.ok(Math.abs(pepe - 0.0000038) < 1e-15, `a PEPE price typed at the chart's 1000x price (0.0038) must be stored per token (0.0000038), it is stored as ${pepe}`);
});

test('T8. Clear all removes the drawings and the analysis, and leaves the ribbon, the support and resistance lines and the alert lines', () => {
  const body = cut(chart, 'const handleClear = () => {', '\n  };\n', 'handleClear');
  const code = stripTypeScriptTypes(`const handleClear = () => {${body.slice('const handleClear = () => {'.length).replace(/\n  \};\n$/, '')}};`);
  const c = fakeChart([
    { name: 'horizontalStraightLine', groupId: 'user_drawing' }, { name: 'straightLine', groupId: 'user_drawing' },
    { name: 'emaRibbonLine', groupId: '' }, { name: 'emaRibbonLine', groupId: '' }, { name: 'srLevelLine', groupId: 'sr_levels' }, { name: 'horizontalStraightLine', groupId: 'price_alerts' },
    { name: 'structureBreak', groupId: 'structure_breaks' },
  ]);
  const analysisIds = { current: [] as string[] }; const userIds = { current: [c.overlays[0].id, c.overlays[1].id] };
  const make = new Function('coin', 'loadDrawings', 'chartRef', 'analysisIds', 'userDrawOverlayIds', 'setActiveTool', 'drawingsKey', 'undo', 'localStorage', 'DRAWING_GROUP', `${code}\nreturn handleClear;`);
  const handleClear = make('btc', () => [{ name: 'horizontalStraightLine' }], { current: c }, analysisIds, userIds, () => undefined, (k: string) => `lhq_chart_drawings_${k}`, { start: () => undefined }, { removeItem: () => undefined }, 'user_drawing') as () => void;
  handleClear();
  const left = c.overlays.map((o) => `${o.name}${o.groupId ? '@' + o.groupId : ''}`);
  console.log(`[B9-T8] after Clear all: ${left.join(', ') || 'nothing'}; calls: ${c.calls.join(' | ')}`);
  assert.equal(c.overlays.filter((o) => o.groupId === 'user_drawing').length, 0, 'CONTROL: the trader\'s drawings are removed');
  assert.equal(c.overlays.filter((o) => o.name === 'emaRibbonLine').length, 2, 'Clear all removed the EMA ribbon');
  assert.equal(c.overlays.filter((o) => o.groupId === 'sr_levels').length, 1, 'Clear all removed the support and resistance lines');
  assert.equal(c.overlays.filter((o) => o.groupId === 'price_alerts').length, 1, 'Clear all removed the alert lines');
});
