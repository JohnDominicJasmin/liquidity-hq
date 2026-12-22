import type { Chart } from 'klinecharts';

/* THE QA CHART SEAM (PM, 2026-12-21; for QA's Arena matrix: "check the numbers"). On a non-production build the chart publishes `window.__LHQ_QA_CHART__.get()`: a fresh, plain-JSON copy of what the chart
 * HOLDS, so a test can compare it with figures it computes itself on fixed candles instead of reading pixels. READ-ONLY: nothing returned is a live object (every call deep-copies through JSON, so a test cannot
 * change the chart by editing it), and nothing here calls a method that draws or changes the chart.
 *
 * NEVER ON PRODUCTION. `QA_CHART_SEAM_ON` is true ONLY when NEXT_PUBLIC_APP_ENV is exactly 'dev' (dev, qa and staging all build with it; lib/envCheck.ts refuses any other value). NEXT_PUBLIC_* is inlined at build
 * time, so a production build reads 'prod' !== 'dev' and the branch below is removed from the bundle; an unset or misspelt value ALSO leaves the seam off (stricter than "not prod").
 *
 * WHAT IT RETURNS (see QaChartSnapshot): the symbol and period the chart holds, the whole loaded candle list, every indicator the chart has created with its per-candle result (index-aligned with the candles)
 * and its parameters (so the custom SAR/SMA overrides are in it), every overlay with its points, extendData, label and the pixel position of each point, and the layer switches the page owns.
 * NOT RETURNED: pixel BOXES of the canvas-drawn labels. klinecharts paints them straight onto its canvas and keeps no box; `overlays[].pixels` gives each overlay point's position and `labelBoxes` stays
 * empty (QA measures pixels where it needs a box). */
export const QA_CHART_SEAM_ON = process.env.NEXT_PUBLIC_APP_ENV === 'dev';

export interface QaChartInfo {
  coin: string;
  tf: string;
  layers: { sr: boolean; structure: boolean; liq: boolean; ema: boolean; rsi: boolean; gex: boolean };
}

export interface QaChartSnapshot {
  coin: string;
  tf: string;
  /** The strategy the Arena has picked, when the page exposes it (`data-strategy` on the chart part); otherwise null. */
  strategy: string | null;
  symbol: unknown;
  period: unknown;
  candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number; volume: number | null }>;
  indicators: Array<{ id: string; name: string; shortName: string | null; paneId: string; calcParams: unknown; figures: Array<{ key: string; title: string | null; type: string | null }>; visible: boolean | null; result: unknown[] }>;
  overlays: Array<{ id: string; name: string; groupId: string | null; paneId: string; points: unknown[]; extendData: unknown; label: string | null; visible: boolean; lock: boolean; zLevel: number | null; pixels: Array<{ x: number | null; y: number | null }> }>;
  layers: QaChartInfo['layers'];
  labelBoxes: Array<{ text: string; x: number; y: number; w: number; h: number }>;
}

type Obj = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
/** The text an overlay's label would show: the first string among the usual extendData keys. */
function labelOf(extend: unknown): string | null {
  if (typeof extend === 'string') return extend;
  if (extend && typeof extend === 'object') {
    const e = extend as Obj;
    for (const k of ['label', 'text', 'title', 'name']) { const s = str(e[k]); if (s) return s; }
  }
  return null;
}
/** A plain-JSON copy: functions and live objects drop out, NaN and Infinity become null. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null)) as T;

export function snapshotChart(chart: Chart, info: QaChartInfo, strategy: string | null): QaChartSnapshot {
  const candles = chart.getDataList().map(d => ({ timestamp: d.timestamp, open: d.open, high: d.high, low: d.low, close: d.close, volume: typeof d.volume === 'number' ? d.volume : null }));
  const indicators = chart.getIndicators().map(i => {
    const x = i as unknown as Obj;
    const figures = Array.isArray(x.figures) ? (x.figures as Obj[]).map(f => ({ key: String(f.key ?? ''), title: str(f.title), type: str(f.type) })) : [];
    return { id: String(x.id ?? ''), name: String(x.name ?? ''), shortName: str(x.shortName), paneId: String(x.paneId ?? ''), calcParams: x.calcParams ?? null, figures, visible: typeof x.visible === 'boolean' ? x.visible : null, result: Array.isArray(x.result) ? (x.result as unknown[]) : [] };
  });
  const overlays = chart.getOverlays().map(o => {
    const x = o as unknown as Obj;
    const points = Array.isArray(x.points) ? (x.points as unknown[]) : [];
    let pixels: Array<{ x: number | null; y: number | null }> = [];
    try {
      const px = chart.convertToPixel(points as never, { paneId: String(x.paneId ?? '') });
      pixels = (Array.isArray(px) ? px : [px]).map(p => ({ x: typeof p?.x === 'number' ? p.x : null, y: typeof p?.y === 'number' ? p.y : null }));
    } catch { /* the pane is not laid out yet: no pixels */ }
    return { id: String(x.id ?? ''), name: String(x.name ?? ''), groupId: str(x.groupId), paneId: String(x.paneId ?? ''), points, extendData: x.extendData ?? null, label: labelOf(x.extendData), visible: x.visible !== false, lock: x.lock === true, zLevel: typeof x.zLevel === 'number' ? x.zLevel : null, pixels };
  });
  return plain<QaChartSnapshot>({ coin: info.coin, tf: info.tf, strategy, symbol: chart.getSymbol(), period: chart.getPeriod(), candles, indicators, overlays, layers: info.layers, labelBoxes: [] });
}

/** Publishes `window.__LHQ_QA_CHART__` for as long as the chart lives; returns the function that removes it. A no-op unless QA_CHART_SEAM_ON. */
export function installQaChartSeam(getChart: () => Chart | null, getInfo: () => QaChartInfo): () => void {
  if (!QA_CHART_SEAM_ON || typeof window === 'undefined') return () => {};
  const w = window as unknown as { __LHQ_QA_CHART__?: unknown };
  const get = (): QaChartSnapshot | null => {
    const chart = getChart();
    if (!chart) return null;
    const strategy = document.querySelector('[data-arena-part="chart"]')?.getAttribute('data-strategy') || null;
    return snapshotChart(chart, getInfo(), strategy);
  };
  w.__LHQ_QA_CHART__ = Object.freeze({ get });
  return () => { delete w.__LHQ_QA_CHART__; };
}
