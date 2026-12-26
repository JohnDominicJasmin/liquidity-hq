'use client';
import { fundingBandOf, type FundingBandId } from '@/lib/fundingBands';
import { fundingWord } from '@/lib/shortWords';
import { useState, useEffect, useRef } from 'react';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { COINS, BINANCE_SYMS, BYBIT_SYMS, COIN_LABELS, type CoinId, useMarket } from '@/lib/marketStore';
import { perEightHours, lastDays, timeAverage, coversDays } from '@/lib/fundingHistory';
import { useTheme } from '@/lib/theme';
import { coinBadgeColor } from '@/lib/coinBadge';
import { withAlpha } from '@/lib/color';
import { Warn } from '@/components/icons';
import { SkeletonBar } from '@/components/Skeleton';
import { useHoldSpace } from '@/lib/useHoldSpace';
import Tip from '@/components/Tip';
import CoinIcon from '@/components/CoinIcon';
import { useLabels } from '@/lib/labels';
import { coinMatches } from '@/lib/coinSearch';
import type { LabelKey } from '@/lib/labelKeys';
import { useRefetchOnResume } from '@/lib/useRefetchOnResume';
import { wakeWhenOverdue } from '@/lib/candleWake';
import { dateLocale } from '@/lib/dateLocale';
import { useKeptChoice, useKeptText } from '@/lib/useKeptChoice';

/** The Regime Overview's title line, the same in the panel and in the placeholder that holds its space. */
function OverviewTitle({ children }: { children: React.ReactNode }) {
  /* 24 PX LINE IN BOTH (QA #2998, 7 px at 5.5 s on a phone): the panel's title carries the info icon, a 24 px touch target, so its line is 24 px tall; the placeholder's plain text was 17 px, and the range row and the table moved down 7 px when the panel replaced it. */
  return <div style={{ display: 'flex', alignItems: 'center', minHeight: 24, fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 8 }}>{children}</div>;
}

/* ── types ── */
/* `rate` is per 8 hours and `hours` is the interval the row covered (lib/fundingHistory.ts). */
interface FRPoint { rate: number; ts: number; hours?: number; }
type FRHistory = Partial<Record<CoinId, FRPoint[]>>;


const RANGES = [
  { key: '24h', label: '24h', days: 1 },
  { key: '3d',  label: '3d',  days: 3 },
  { key: '7d',  label: '7d',  days: 7 },
  { key: '14d', label: '14d', days: 14 },
] as const;
type RangeKey = typeof RANGES[number]['key'];
const RANGE_LABEL_KEYS: Record<RangeKey, LabelKey> = {
  '24h': 'FUNDING_RANGE_24H',
  '3d':  'FUNDING_RANGE_3D',
  '7d':  'FUNDING_RANGE_7D',
  '14d': 'FUNDING_RANGE_14D',
};

/* ── data fetching ── */
/* The batch is Bybit's history, the same venue as the "Current" column. `via` = the symbols Bybit could not give and Binance did (the route's viaFallback),
   so the page can say whose numbers it is showing. 200 rows (Bybit's most per call) cover 7 days even for an hourly contract. */
async function fetchAllBinanceFR(): Promise<{ out: Record<string, FRPoint[]>; via: string[] }> {
  try {
    /* LONGER THAN THE SERVER'S OWN LIMIT (#1651): on a cold cache the route may take up to 20 s (lib/bybitFanout.ts). Giving up at 10 s
       threw that work away and asked once per coin, which made a slow load slower. The table paints from the snapshot meanwhile. */
    const res = await fetch('/api/market/funding-rate?limit=200', { signal: deadlineSignal(22_000) });
    if (!res.ok) return { out: {}, via: [] };
    const { data, viaFallback } = await res.json() as {
      data: Record<string, Array<{ fundingRate: string; fundingTime: number }>>;
      viaFallback?: string[];
    };
    const out: Record<string, FRPoint[]> = {};
    for (const [sym, rows] of Object.entries(data ?? {})) {
      out[sym] = perEightHours(rows
        .map(d => ({ rate: parseFloat(d.fundingRate), ts: d.fundingTime }))
        .sort((a, b) => a.ts - b.ts));
    }
    return { out, via: viaFallback ?? [] };
  } catch { return { out: {}, via: [] }; }
}

async function fetchBybitFR(sym: string): Promise<FRPoint[]> {
  try {
    const res  = await fetch(
      `/api/proxy?type=funding-history&symbol=${sym}&limit=200`,
    );
    const data = await res.json();
    return perEightHours(((data?.result?.list ?? []) as Array<{ fundingRate: string; fundingRateTimestamp: string }>)
      .map(d => ({ rate: parseFloat(d.fundingRate), ts: parseInt(d.fundingRateTimestamp) }))
      .sort((a, b) => a.ts - b.ts));
  } catch { return []; }
}

/* Both maps are built from the venues' FUTURES instrument lists (lib/coins.ts), so a
   coin in either one has a perpetual market. An empty history for such a coin is a
   failed or empty fetch - "Unavailable", never "No perp". */
function hasPerp(id: CoinId): boolean {
  return Boolean(BINANCE_SYMS[id] || BYBIT_SYMS[id]);
}

/* ── formatting ── */
/* THE NUMBER'S COLOUR IS THE COLOUR OF ITS BAND (path 17): it was grey from -0.03% to +0.05%, while the word beside it said "Longs paying" from +0.02%. One band set, so the number and its word agree. */
function frColor(r: number): string {
  return frSignal(r).color;
}
function frFmt(r: number): string {
  return (r >= 0 ? '+' : '') + (r * 100).toFixed(4) + '%';
}

type FRSignalId = 'longs_overcrowded' | 'longs_heavy' | 'balanced' | 'shorts_crowded' | 'shorts_overcrowded';
interface FRSignal {
  id: FRSignalId;
  /** THE BAND (lib/fundingBands.ts): the word shown is fundingWord(t, band), the same word every other page uses for it. */
  band: FundingBandId;
  crowdKey: LabelKey; hintKey: LabelKey; labelKey: LabelKey; actionKey: LabelKey; descKey: LabelKey;
  color: string; bg: string;
}
/* FIVE BANDS, THE SAME FIVE AS EVERYWHERE (#1651 scanners hunt, PM 2026-12-10). The finer rungs this page had (+0.01%, +0.003%, -0.003%, -0.01%) are gone: +0.01% is the exchanges' default rate, so they split
   the neutral band into words the other pages did not use. */
function frSignal(r: number): FRSignal {
  const band = fundingBandOf(r);
  if (band === 'heavyPos') return {
    id: 'longs_overcrowded', band,
    crowdKey: 'FUNDING_SIG_LONGS_OVERCROWDED_CROWD', hintKey: 'FUNDING_SIG_LONGS_OVERCROWDED_HINT',
    labelKey: 'FUNDING_SIG_LONGS_OVERCROWDED_LABEL',
    color: 'var(--red)', bg: 'rgba(248,113,113,0.09)',
    actionKey: 'FUNDING_SIG_LONGS_OVERCROWDED_ACTION',
    descKey: 'FUNDING_SIG_LONGS_OVERCROWDED_DESC',
  };
  if (band === 'mildPos') return {
    id: 'longs_heavy', band,
    crowdKey: 'FUNDING_SIG_LONGS_HEAVY_CROWD', hintKey: 'FUNDING_SIG_LONGS_HEAVY_HINT',
    labelKey: 'FUNDING_SIG_LONGS_HEAVY_LABEL',
    color: 'var(--orange)', bg: 'rgba(251,146,60,0.08)',
    actionKey: 'FUNDING_SIG_LONGS_HEAVY_ACTION',
    descKey: 'FUNDING_SIG_LONGS_HEAVY_DESC',
  };
  if (band === 'neutral') return {
    id: 'balanced', band,
    crowdKey: 'FUNDING_SIG_BALANCED_CROWD', hintKey: 'FUNDING_SIG_BALANCED_HINT',
    labelKey: 'FUNDING_SIG_BALANCED_LABEL',
    color: 'var(--txt-dim)', bg: 'rgba(255,255,255,0.04)',
    actionKey: 'FUNDING_SIG_BALANCED_ACTION',
    descKey: 'FUNDING_SIG_BALANCED_DESC',
  };
  if (band === 'mildNeg') return {
    id: 'shorts_crowded', band,
    crowdKey: 'FUNDING_SIG_SHORTS_CROWDED_CROWD', hintKey: 'FUNDING_SIG_SHORTS_CROWDED_HINT',
    labelKey: 'FUNDING_SIG_SHORTS_CROWDED_LABEL',
    color: 'var(--green-2)', bg: 'rgba(52,211,153,0.09)',
    actionKey: 'FUNDING_SIG_SHORTS_CROWDED_ACTION',
    descKey: 'FUNDING_SIG_SHORTS_CROWDED_DESC',
  };
  return {
    id: 'shorts_overcrowded', band,
    crowdKey: 'FUNDING_SIG_SHORTS_OVERCROWDED_CROWD', hintKey: 'FUNDING_SIG_SHORTS_OVERCROWDED_HINT',
    labelKey: 'FUNDING_SIG_SHORTS_OVERCROWDED_LABEL',
    color: 'var(--green-2)', bg: 'rgba(52,211,153,0.13)',
    actionKey: 'FUNDING_SIG_SHORTS_OVERCROWDED_ACTION',
    descKey: 'FUNDING_SIG_SHORTS_OVERCROWDED_DESC',
  };
}

/* ── canvas: sparkline ── */
function drawSparkline(canvas: HTMLCanvasElement, pts: FRPoint[], isLight: boolean) {
  const W   = canvas.offsetWidth > 10 ? canvas.offsetWidth : 130;
  const H   = 36;
  const dpr = window.devicePixelRatio || 1;
  canvas.width  = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);
  if (pts.length < 2) return;

  const rates  = pts.map(p => p.rate);
  const maxAbs = Math.max(Math.max(...rates.map(Math.abs)), 0.00005);
  const yMid   = H / 2;
  const yScale = (yMid - 3) / maxAbs;
  const xs = (i: number) => (i / (rates.length - 1)) * W;
  const ys = (r: number) => yMid - r * yScale;

  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, yMid); ctx.clip();
  ctx.beginPath();
  ctx.moveTo(xs(0), ys(rates[0]));
  rates.forEach((r, i) => ctx.lineTo(xs(i), ys(r)));
  ctx.lineTo(xs(rates.length - 1), yMid);
  ctx.lineTo(xs(0), yMid);
  ctx.closePath();
  ctx.fillStyle = 'rgba(248,113,113,0.28)';
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath(); ctx.rect(0, yMid, W, H); ctx.clip();
  ctx.beginPath();
  ctx.moveTo(xs(0), ys(rates[0]));
  rates.forEach((r, i) => ctx.lineTo(xs(i), ys(r)));
  ctx.lineTo(xs(rates.length - 1), yMid);
  ctx.lineTo(xs(0), yMid);
  ctx.closePath();
  ctx.fillStyle = 'rgba(52,211,153,0.28)';
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(0, yMid); ctx.lineTo(W, yMid);
  ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  ctx.beginPath();
  rates.forEach((r, i) => i === 0 ? ctx.moveTo(xs(i), ys(r)) : ctx.lineTo(xs(i), ys(r)));
  ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.6)';
  ctx.lineWidth   = 1.5;
  ctx.lineJoin    = 'round';
  ctx.stroke();

  const last = rates[rates.length - 1];
  ctx.beginPath();
  ctx.arc(xs(rates.length - 1), ys(last), 2.5, 0, Math.PI * 2);
  ctx.fillStyle = last >= 0 ? '#f87171' : '#34d399';
  ctx.fill();
}

/* ── canvas: full chart ── */
function drawFullChart(canvas: HTMLCanvasElement, pts: FRPoint[], isLight: boolean, loc: string | undefined) {
  const PL = 52, PR = 14, PT = 14, PB = 28;
  const W   = canvas.offsetWidth > 50 ? canvas.offsetWidth : 320;
  const H   = W < 480 ? 150 : 190;   /* shorter on a phone: the plot no longer leaves a tall empty band (owner, page 14) */
  const dpr = window.devicePixelRatio || 1;
  canvas.width  = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  const CW    = W - PL - PR;
  const CH    = H - PT - PB;
  const rates = pts.map(p => p.rate);
  /* THE VERTICAL RANGE IS THE DATA'S OWN (owner, page 14, twice: the plot left a big empty band above the line): the top is the highest rate plus 10% of the data's span, the bottom the lowest minus 10%.
     Nothing forces zero into the range or makes it symmetric around zero: a line that sits wholly below zero must not carry an empty upper half. Zero is a reference line only when it falls inside. A span under
     0.004% is widened evenly around the data's middle so a flat line does not look like noise. */
  const MIN_SPAN = 0.00004;
  let lo = Math.min(...rates), hi = Math.max(...rates);
  if (hi - lo < MIN_SPAN) { const mid = (hi + lo) / 2; lo = mid - MIN_SPAN / 2; hi = mid + MIN_SPAN / 2; }
  const pad = (hi - lo) * 0.10;
  lo -= pad; hi += pad;
  const yScale = CH / (hi - lo);
  const ys0 = (r: number) => PT + (hi - r) * yScale;
  /* Where the fills start: zero when it is inside the range, else the plot edge nearest to zero. */
  const yMid = ys0(Math.min(Math.max(0, lo), hi));
  const xs = (i: number) => PL + (i / Math.max(rates.length - 1, 1)) * CW;
  const ys = (r: number) => ys0(r);

  ctx.font = '10px Inter, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign    = 'right';
  /* A few round gridlines inside the range, zero always one of them. */
  const STEPS = [0.00001, 0.00002, 0.00005, 0.0001, 0.0002, 0.0005, 0.001];
  const step = STEPS.find(sv => (hi - lo) / sv <= 5) ?? STEPS[STEPS.length - 1];
  const gridVals: number[] = [];
  for (let g = Math.ceil(lo / step) * step; g <= hi + 1e-12; g += step) gridVals.push(Math.abs(g) < step / 1000 ? 0 : g);
  gridVals.forEach(g => {
    const y = ys(g);
    if (y < PT - 4 || y > PT + CH + 4) return;
    ctx.beginPath();
    ctx.moveTo(PL, y); ctx.lineTo(W - PR, y);
    ctx.strokeStyle = g === 0
      ? (isLight ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.22)')
      : (isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)');
    ctx.lineWidth   = g === 0 ? 1 : 0.5;
    ctx.stroke();
    ctx.fillStyle = g === 0
      ? (isLight ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.5)')
      : (isLight ? 'rgba(0,0,0,0.62)' : 'rgba(255,255,255,0.55)');   // axis words are read, so 4.5:1 or better on either ground (design review)
    ctx.fillText((g * 100).toFixed(3) + '%', PL - 5, y);
  });

  ctx.save();
  ctx.beginPath(); ctx.rect(PL, PT, CW, yMid - PT); ctx.clip();
  ctx.beginPath();
  ctx.moveTo(xs(0), ys(rates[0]));
  rates.forEach((r, i) => ctx.lineTo(xs(i), ys(r)));
  ctx.lineTo(xs(rates.length - 1), yMid);
  ctx.lineTo(xs(0), yMid);
  ctx.closePath();
  ctx.fillStyle = 'rgba(248,113,113,0.18)';
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath(); ctx.rect(PL, yMid, CW, PT + CH - yMid); ctx.clip();
  ctx.beginPath();
  ctx.moveTo(xs(0), ys(rates[0]));
  rates.forEach((r, i) => ctx.lineTo(xs(i), ys(r)));
  ctx.lineTo(xs(rates.length - 1), yMid);
  ctx.lineTo(xs(0), yMid);
  ctx.closePath();
  ctx.fillStyle = 'rgba(52,211,153,0.18)';
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  rates.forEach((r, i) => i === 0 ? ctx.moveTo(xs(i), ys(r)) : ctx.lineTo(xs(i), ys(r)));
  ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.65)' : 'rgba(255,255,255,0.75)';
  ctx.lineWidth   = 1.5;
  ctx.lineJoin    = 'round';
  ctx.stroke();

  rates.forEach((r, i) => {
    ctx.beginPath();
    ctx.arc(xs(i), ys(r), i === rates.length - 1 ? 4 : 2, 0, Math.PI * 2);
    ctx.fillStyle = r >= 0 ? 'rgba(248,113,113,0.9)' : 'rgba(52,211,153,0.9)';
    ctx.fill();
    if (i === rates.length - 1) {
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  });

  ctx.textAlign    = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle    = isLight ? 'rgba(0,0,0,0.62)' : 'rgba(255,255,255,0.55)';
  /* A date is written only where it fits (owner, page 9: "Dec 13" printed into "Dec 14"): clear of the one before it and of the last, which is always shown. */
  const labelAt = (ts: number) => {
    const d = new Date(ts);
    /* The date is written in the page's language, on the reader's own clock (path 17: the month names were English in every language). */
    return pts.length <= 4 ? `${String(d.getHours()).padStart(2,'0')}:00` : d.toLocaleDateString(loc, { month: 'short', day: 'numeric' });
  };
  const end = pts.length - 1;
  const lastLabel = end >= 0 ? labelAt(pts[end].ts) : '';
  const lastHalf = ctx.measureText(lastLabel).width / 2;
  const lastLeft = end >= 0 ? Math.min(xs(end), W - lastHalf - 1) - lastHalf : 0;
  let right = -Infinity, before = '';
  pts.forEach((p, i) => {
    const label = i === end ? lastLabel : labelAt(p.ts);
    const half = ctx.measureText(label).width / 2;
    if (i !== end && (label === before || label === lastLabel || xs(i) - half < right + 10 || xs(i) + half + 10 > lastLeft)) return;
    /* Held inside the drawing: the last date was cut at its right edge. */
    const at = Math.min(xs(i), W - half - 1);
    ctx.fillText(label, at, PT + CH + 7);
    right = at + half; before = label;
  });
}

/* ── TPanel ── */
function TPanel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{
      background: 'var(--bg1)',
      border: '1px solid var(--bdr)',
      borderRadius: 0,
      marginBottom: 10,
      padding: 16,
      ...style,
    }}>
      {children}
    </div>
  );
}

/* Waits before each retry of the funding history while nothing has loaded, in ms. */
const FR_RETRY_MS = [5_000, 15_000, 45_000, 120_000];

/* ── component ── */
export default function FundingTerminal() {
  const { t, locale }         = useLabels();
  const { store }             = useMarket();
  const { theme }             = useTheme();
  const isLight = theme === 'light';
  const [history, setHistory] = useState<FRHistory>({});
  // V13 (navigation plan, 2026-12-25): the picked coin, range and search are kept for this browser tab; signing out clears them.
  const [selected, setSelected] = useKeptChoice<CoinId>('funding_coin', 'btc', COINS as readonly CoinId[]);
  const [rangeKey, setRangeKey] = useKeptChoice<RangeKey>('funding_range', '7d', RANGES.map(r => r.key));
  const [loading, setLoading]   = useState(true);
  /* The regime overview below is left out until the first live rates land and would push the whole table down when it does: its space is held for the first 10 s (lib/useHoldSpace.ts). */
  const holdOverview = useHoldSpace(10_000);
  /* Coins whose funding history is Bybit's, the venue of the Current column. A row with history from Binance instead says so. */
  const [bybitCoins, setBybitCoins] = useState<CoinId[]>([]);
  const [frSearch, setFrSearch] = useKeptText('funding_search');

  const fullChartRef = useRef<HTMLCanvasElement>(null);
  const sparkRefs    = useRef<Partial<Record<CoinId, HTMLCanvasElement>>>({});

  const rangeDays = RANGES.find(r => r.key === rangeKey)!.days;

  /* THE FUNDING HISTORY IS READ AGAIN (bounty hunt, PM 2026-12-10): it was read once per visit, so the averages, sparklines and the detail chart kept their old window for as long as the page stayed
     open or the device slept. A new funding point lands every 8 hours; it is re-read every 30 minutes while the tab is visible and on coming back after 5 minutes away. */
  const [histTick, setHistTick] = useState(0);
  /* A FROZEN 30-MINUTE TIMER IS WOKEN (the row 216 helper, lib/candleWake.ts): the next history read is due 30 minutes after the last one; once that is
     15 s past (a laptop that woke with the tab in front fires no resume event), it is read again (visible tab only, like the interval). ONE READ PER
     RETURN: the interval, the resume re-read and the wake check all go through readHistAgain, which moves the due time forward BEFORE the tick, so
     whichever comes first silences the others. */
  const histDueRef = useRef<number>(Date.now() + 30 * 60_000);
  const readHistAgain = () => { histDueRef.current = Date.now() + 30 * 60_000; setHistTick(n => n + 1); };
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden && Date.now() >= histDueRef.current - 60_000) readHistAgain(); }, 30 * 60_000);
    return () => clearInterval(id);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- readHistAgain only touches a ref and a state setter
  useRefetchOnResume(() => { if (Date.now() >= histDueRef.current - 25 * 60_000) readHistAgain(); }, 5 * 60_000);   // not when a read began within the last 5 minutes
  useEffect(() => wakeWhenOverdue(() => histDueRef.current, () => { if (!document.hidden) readHistAgain(); }), []);   // eslint-disable-line react-hooks/exhaustive-deps -- as above

  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    /* Loads the history once; resolves with how many coins ended up with any. Zero means every source failed, which the retry below handles. */
    const load = async (): Promise<number> => {
      /* THE TABLE PAINTS FROM THE MARKET SNAPSHOT, NOT FROM THIS FETCH. The rows' current rates come from the shared store; this history only feeds the sparklines and the averages. It used to hold the whole page
         (the table was gated on it) until every coin's history, including one-by-one Bybit fallbacks, had come back: a 3.5 s first paint on a cold desktop load. Now the Binance batch lands first and is shown
         at once, then each fallback coin is added as it arrives. */
      /* A coin Binance does not list at all can only come from Bybit, so its request is SENT NOW, beside the Binance batch, not after it (speed
         sweep: the three requests waited 3-6 s behind the batch and its render on a 4G phone). Its answer is still applied below, after the
         batch, exactly as before; only the waiting overlaps. */
      const early = new Map(COINS
        .filter(id => !(BINANCE_SYMS as Record<string, string>)[id] && (BYBIT_SYMS as Record<string, string>)[id])
        .map(id => [id, fetchBybitFR((BYBIT_SYMS as Record<string, string>)[id])] as const));
      const { out: binanceAll, via } = await fetchAllBinanceFR();
      if (cancelled) return 0;
      const first: FRHistory = {};
      const needBybit: CoinId[] = [];
      const fromBybit = new Set<CoinId>();
      for (const id of COINS) {
        const binSym = (BINANCE_SYMS as Record<string, string>)[id];
        const pts = binSym ? binanceAll[binSym] ?? [] : [];
        if (pts.length) { first[id] = pts; if (binSym && !via.includes(binSym)) fromBybit.add(id); }
        else if ((BYBIT_SYMS as Record<string, string>)[id]) needBybit.push(id);
      }
      /* Merged over what an earlier attempt already delivered, so a retry never blanks a coin that had history. */
      setHistory(prev => ({ ...prev, ...first }));
      setBybitCoins(prev => [...prev, ...[...fromBybit].filter(id => !prev.includes(id))]);
      setLoading(false);
      const fallbackCounts = await Promise.all(needBybit.map(async id => {
        const pts = await (early.get(id) ?? fetchBybitFR((BYBIT_SYMS as Record<string, string>)[id]));
        if (!cancelled && pts.length) { setHistory(prev => ({ ...prev, [id]: pts })); setBybitCoins(prev => (prev.includes(id) ? prev : [...prev, id])); return 1; }
        return 0;
      }));
      return Object.keys(first).length + fallbackCounts.reduce<number>((a, b) => a + b, 0);
    };
    /* ONE FAILED READ IS NOT THE END (failure-text audit A19, A20): the history was fetched once per visit, so a single failure left the detail chart and every Avg cell empty until a reload. It now retries with a growing wait while no coin has any history. */
    const run = async (attempt: number) => {
      const got = await load();
      if (cancelled || got > 0 || attempt >= FR_RETRY_MS.length) return;
      retryTimer = setTimeout(() => { void run(attempt + 1); }, FR_RETRY_MS[attempt]);
    };
    void run(0);
    return () => { cancelled = true; if (retryTimer) clearTimeout(retryTimer); };
  }, [histTick]);

  useEffect(() => {
    if (!Object.keys(history).length) return;
    requestAnimationFrame(() => {
      COINS.forEach(id => {
        const canvas = sparkRefs.current[id];
        if (!canvas) return;
        drawSparkline(canvas, lastDays(history[id] ?? [], rangeDays), isLight);
      });
    });
  }, [history, rangeDays, isLight]);

  useEffect(() => {
    const canvas = fullChartRef.current;
    if (!canvas) return;
    const pts = lastDays(history[selected] ?? [], rangeDays);
    if (pts.length < 2) return;
    requestAnimationFrame(() => drawFullChart(canvas, pts, isLight, dateLocale(locale)));
  }, [history, selected, rangeDays, isLight, locale]);

  function getStats(id: CoinId) {
    /* A HISTORY SHORTER THAN THE RANGE HAS NO FIGURE FOR IT (#1651, PM): an "Avg 14d" over eight days is not one. Unknown, not shorter. */
    if (!coversDays(history[id] ?? [], rangeDays)) return null;
    const pts = lastDays(history[id] ?? [], rangeDays);
    if (!pts.length) return null;
    const rates = pts.map(p => p.rate);
    const avg   = timeAverage(pts) as number;
    /* `trend` used to be computed here - an ↑/↓/→ glyph from first vs last rate -
       and returned, and never rendered by either file. Removed with the two
       locals that existed only to feed it (#945).

       Worth the comment because it looked exactly like the sign-stripping
       defect swept in #944: a direction glyph with no text carrying the same
       information. It was not one. Nothing read it, so nothing announced it
       badly - and checking that before "fixing" it is the difference between a
       finding and a change to code nobody runs. */
    const extremes = rates.filter(r => Math.abs(r) > 0.001).length;
    return { avg, extremes };
  }

  const currentCoin = store.coins[selected];

  return (
    <div>

      {/* Header */}
      <div className="mb-header">
        <h1 className="mb-title">{t('FUNDING_PAGE_TITLE')}</h1>
        <div className="mb-subtitle">{t('FUNDING_PAGE_SUBTITLE')}</div>
      </div>

      {/* FR Regime Overview */}
      {(() => {
        const liveCoins = COINS.map(id => {
          const fr = store.coins[id]?.fundingRate;
          if (fr == null) return null;
          const sig        = frSignal(fr);
          /* EXTREME IS THE HEAVY BAND (path 17): +0.05% or more, or -0.03% or less per 8 hours, the same cut-off every other page uses. It was a separate 0.03% line that also caught coins in the mild band. */
          const carryArb   = sig.band === 'heavyPos' || sig.band === 'heavyNeg';
          const contraShort = sig.id === 'longs_overcrowded' || sig.id === 'longs_heavy';
          const contraLong  = sig.id === 'shorts_overcrowded' || sig.id === 'shorts_crowded';
          return { id, fr, sig, carryArb, contraShort, contraLong };
        }).filter((x): x is NonNullable<typeof x> => x !== null);

        const shortSignals = liveCoins.filter(c => c.contraShort);
        const longSignals  = liveCoins.filter(c => c.contraLong);
        const arbs         = liveCoins.filter(c => c.carryArb);

        if (!liveCoins.length) {
          /* PLACEHOLDER OF THE SAME SIZE: the same panel and title, a chip line, and the 220 px list box with rows of the height a real row has (about nine fit). When the first 10 s pass with no rates, the panel KEEPS its height and says "No data right now" in the list box (PM, 2026-12-12): nothing is removed, so nothing below jumps. */
          return (
            <TPanel style={{ padding: '12px 14px', marginBottom: 12 }}>
              <OverviewTitle>{t('FUNDING_REGIME_OVERVIEW_LABEL')}</OverviewTitle>
              <div aria-hidden="true" style={{ height: 22, marginBottom: 10, visibility: holdOverview ? 'visible' : 'hidden' }}><SkeletonBar width="40%" height={22} /></div>
              {!holdOverview && <div role="status" className="hold-nodata" style={{ height: 220 }}>{t('HOLD_NO_DATA_NOW')}</div>}
              <div aria-hidden="true" style={{ height: holdOverview ? 220 : 0, overflow: 'hidden' }}>
                {Array.from({ length: 9 }, (_, i) => (
                  <div key={i} style={{ padding: '3px 0', borderTop: '0.5px solid var(--bdr)' }}><SkeletonBar width="70%" height={16} /></div>
                ))}
              </div>
            </TPanel>
          );
        }

        return (
          <TPanel style={{ padding: '12px 14px', marginBottom: 12 }}>
            <OverviewTitle>
              <Tip width={250} text={t('FUNDING_REGIME_OVERVIEW_TIP')}>{t('FUNDING_REGIME_OVERVIEW_LABEL')}</Tip>
            </OverviewTitle>

            {/* Summary chips: a regime with a count of zero is not drawn (an empty '0 / 0 / 0' block read as a dead panel, #1185) */}
            <div style={{ display: 'flex', justifyContent: 'center', columnGap: 16, rowGap: 4, flexWrap: 'wrap', textAlign: 'center', minHeight: 22, marginBottom: 10 }}>{/* THE SAME 22 + 10 PX AS THE HELD PLACEHOLDER'S CHIP LINE, with or without chips (QA #2998: with no signal the line was 0 and the table below moved up 25 px when the placeholder was replaced) */}
              {shortSignals.length > 0 && (
              <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', fontWeight: 700 }}>
                <Tip iconColor="var(--red)" text={t('FUNDING_CONTRARIAN_SHORT_TIP')}>
                  {t('FUNDING_CONTRARIAN_SHORT_COUNT2', { count: shortSignals.length, plural: shortSignals.length !== 1 ? 's' : '' })}
                </Tip>
              </span>
              )}
              {longSignals.length > 0 && (
              <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--green-2)', fontWeight: 700 }}>
                <Tip iconColor="var(--green-2)" text={t('FUNDING_CONTRARIAN_LONG_TIP')}>
                  {t('FUNDING_CONTRARIAN_LONG_COUNT3', { count: longSignals.length, plural: longSignals.length !== 1 ? 's' : '' })}
                </Tip>
              </span>
              )}
              {arbs.length > 0 && (
              <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--accent)', fontWeight: 700 }}>
                <Tip iconColor="var(--accent)" text={t('FUNDING_CARRY_ARB_TIP3')}>
                  {t('FUNDING_CARRY_ARB_COUNT3', { count: arbs.length })}
                </Tip>
              </span>
              )}
            </div>

            {/* Coin regime rows */}
            {/* A scroll box with no focusable child cannot be scrolled from the keyboard (axe scrollable-region-focusable, #1185). tabIndex 0 puts it in the tab order; the page-wide :focus-visible ring shows it. The name is the card's own heading, already translated. Same pattern as the history list below. */}
            <div role="region" tabIndex={0} aria-label={t('FUNDING_REGIME_OVERVIEW_LABEL')} style={{ maxHeight: 220, minHeight: 220, overflowY: 'auto' }}>   {/* THE SAME 220 PX AS THE HELD PLACEHOLDER (QA #2998: on a load with one live coin the list was 29 px and the table below jumped up 216 px when it replaced the held box; the box now keeps its size whatever the count) */}
              {/* ONE BLOCK, CENTRED IN THE PANEL, its columns aligned (owner, page 9). */}
              {/* A centred block, and each row spread across it: coin at the left, rate in the middle, state at the right edge (PM, page 9). */}
              <div style={{ width: 'min(100%, 420px)', margin: '0 auto' }}>
              {liveCoins.map(({ id, fr, sig, carryArb, contraShort, contraLong }) => (
                <div key={id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)', columnGap: 10, alignItems: 'center', padding: '4px 0', borderTop: '0.5px solid var(--bdr)' }}>
                  {/* PLAIN TEXT, NOT THE BADGE COLOUR (#734, owner ruling).
                      Same change as app/funding/page.tsx and for the same
                      reason - the badge hue is written for a dot at the 3:1
                      graphics bar, and reached 1.38:1 as 12px text. The dot
                      itself, the CoinIcon below, keeps its colour. */}
                  <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 800, color: 'var(--txt)', fontFamily: 'var(--font-mono), monospace' }}>
                    {id.toUpperCase()}
                  </span>
                  <span style={{ fontSize: 'var(--fs-caption)', color: frColor(fr), fontFamily: 'var(--font-mono), monospace', textAlign: 'center' }}>
                    {frFmt(fr)}
                  </span>
                  <span style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', textAlign: 'end', columnGap: 8, fontSize: 'var(--fs-caption)', color: sig.color, fontWeight: 600 }}>
                    {fundingWord(t, sig.band)}
                  

                  {contraShort && (
                    <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', fontWeight: 700, flexShrink: 0 }}>
                      {t('FUNDING_BADGE_SHORT_LABEL2')}
                    </span>
                  )}
                  {contraLong && (
                    <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--green-2)', fontWeight: 700, flexShrink: 0 }}>
                      {t('FUNDING_BADGE_LONG_LABEL2')}
                    </span>
                  )}
                  {carryArb && (
                    <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--accent)', fontWeight: 600, flexShrink: 0 }}>
                      {t('FUNDING_BADGE_ARB_LABEL2')}
                    </span>
                  )}
                  </span>
                </div>
              ))}
              </div>
            </div>

            {arbs.length > 0 && (
              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 8, paddingTop: 6, borderTop: '0.5px solid var(--bdr)' }}>
                {t('FUNDING_CARRY_ARB_FOOTNOTE3')}
              </div>
            )}
          </TPanel>
        );
      })()}

      {/* Range selector */}
      <div className="frh-range-row">
        {RANGES.map(r => (
          <button
            key={r.key}
            className={`frh-range-btn${rangeKey === r.key ? ' on' : ''}`}
            onClick={() => setRangeKey(r.key)}
          >
            {t(RANGE_LABEL_KEYS[r.key])}
          </button>
        ))}

      </div>
      {/* The hint is one line under the control, full strength (no opacity: #836). */}
      <p style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', margin: '0 0 10px', textAlign: 'center' }}>{t('FUNDING_RANGE_ROW_HINT2')}</p>

      {/* The loading card that sat here took its own height and then left, moving the summary bar and the table up. The table below is already on screen, so the status is now spoken only (screen readers), and nothing moves. */}
      {loading && <div className="sr-only" role="status">{t('FUNDING_LOADING_MESSAGE')}</div>}

      {(() => {
        let longCnt = 0, shortCnt = 0, neutralCnt = 0, seenRates = 0;
        COINS.forEach(id => {
          const fr = store.coins[id]?.fundingRate;
          if (fr == null) return;
          seenRates++;
          const fb = fundingBandOf(fr);   // the one band set (lib/fundingBands.ts): the lean counts follow the same bands as the rows
          if (fb === 'heavyPos' || fb === 'mildPos') longCnt++;
          else if (fb === 'heavyNeg' || fb === 'mildNeg') shortCnt++;
          else neutralCnt++;
        });
        /* A COUNT IS SHOWN ONLY ONCE A RATE IS IN (data integrity): "0 long heavy, 0 short heavy, 0 neutral" before any rate landed read as a measured market. Same gap mark as Live Liquidations. */
        const leanGap = seenRates > 0 ? null : (loading ? '…' : t('ARENA_SCANNER_UNAVAILABLE_NARROW'));
        return (
        <>

          {/* Market lean summary */}
          <div className="frh-summary-bar">
            <span className="frh-summary-heading">{t('FUNDING_MARKET_LEAN_HEADING')}</span>
            <span className="frh-summary-item" style={{ color: leanGap ? 'var(--txt3)' : 'var(--red)' }}>   {/* A MISSING VALUE IS GREY: colour only on real numbers (owner, page 14) */}
              <span className="frh-summary-count">{leanGap ?? longCnt}</span> {t('FUNDING_LONG_HEAVY_LABEL')}
            </span>
            <span className="frh-summary-item" style={{ color: leanGap ? 'var(--txt3)' : 'var(--green-2)' }}>
              <span className="frh-summary-count">{leanGap ?? shortCnt}</span> {t('FUNDING_SHORT_HEAVY_LABEL')}
            </span>
            <span className="frh-summary-item" style={{ color: 'var(--txt3)' }}>
              <span className="frh-summary-count" style={{ color: leanGap ? 'var(--txt3)' : 'var(--txt2)' }}>{leanGap ?? neutralCnt}</span> {t('FUNDING_NEUTRAL_LABEL')}
            </span>
          </div>

          {/* Split: scrollable list left · sticky detail right */}
          <div className="frh-split">

            {/* ── LIST PANEL ── */}
            <TPanel style={{ padding: 0, overflow: 'hidden', marginBottom: 0 }}>
              {/* Search bar */}
              <div style={{ borderBottom: '0.5px solid var(--bdr)', padding: '0 14px', display: 'flex', alignItems: 'center', gap: 6 }}>
                <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0, opacity: 0.4 }}>
                  <circle cx="5" cy="5" r="3.5" stroke="currentColor" strokeWidth="1.3"/>
                  <line x1="8" y1="8" x2="11" y2="11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                </svg>
                <input
                  type="text"
                  className="clipped-row-search"
                  placeholder={t('FUNDING_SEARCH_PLACEHOLDER')}
                  value={frSearch}
                  onChange={e => setFrSearch(e.target.value)}
                  style={{ flex: 1, background: 'transparent', border: 'none', padding: '8px 0', fontSize: 'var(--fs-caption)', color: 'var(--txt)' }}
                />
                {frSearch && (
                  <button onClick={() => setFrSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--txt3)', fontSize: '0.8125rem', lineHeight: 1 }} aria-label={t('FUNDING_CLEAR_SEARCH_ARIA')}>×</button>
                )}
              </div>
              {/* Scrollable table */}
              <div className="frh-list-scroll" role="region" tabIndex={0} aria-label={t('FUNDING_PAGE_TITLE')}>
                <table className="frh-table">
                  <thead>
                    <tr>
                      <th>{t('FUNDING_TABLE_COIN_COL')}</th>
                      <th>{t('FUNDING_TABLE_CURRENT_COL')}<span className="frh-under">{t('FUNDING_TABLE_AVG_COL', { range: t(RANGE_LABEL_KEYS[rangeKey]) })}</span></th>
                      <th>{t('FUNDING_TABLE_AVG_COL', { range: t(RANGE_LABEL_KEYS[rangeKey]) })}</th>
                      <th>{t('FUNDING_TABLE_SIGNAL_COL')}</th>
                      <th className="frh-spark-th">{t('FUNDING_TABLE_LAST_COL', { range: t(RANGE_LABEL_KEYS[rangeKey]) })}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {COINS.filter(id => coinMatches(id, frSearch)).map(id => {
                      const stats   = getStats(id);
                      const current = store.coins[id]?.fundingRate ?? null;
                      const pts     = lastDays(history[id] ?? [], rangeDays);
                      const noData  = pts.length < 2;
                      /* NOTHING TO SHOW, NO ROW (owner sweep 2026-11-18): a coin with no funding market, or one with neither a current rate
                         nor any history once loading is done, used to fill its row with "No data" / "Unavailable". It is left out instead. */
                      if (!loading && (!hasPerp(id) || (current == null && noData))) return null;
                      /* A MISSING FIGURE SAYS WHICH KIND OF MISSING (#1651, PM): still coming (an ellipsis) or not available (the plain words, cause on hover), never a bare dash. ONE WORD PER ROW:
                         the word is said once, in the cell of the figure that is missing first (the current rate); the signal, which is derived from the current rate, stays empty then. */
                      const gap = store.scannerFeed.universe === 'pending'
                        ? <span role="img" aria-label={t('ARENA_SCANNER_LOADING_TITLE')} title={t('ARENA_SCANNER_LOADING_TITLE')}>{'…'}</span>
                        : <span title={t('ARENA_SCANNER_UNAVAILABLE_NONE_TITLE')}>{t('ARENA_SCANNER_UNAVAILABLE_NARROW')}</span>;
                      return (
                        <tr
                          key={id}
                          className={`frh-row${selected === id ? ' on' : ''}`}
                          onClick={() => { if (!noData) setSelected(id); }}
                        >
                          <td className="frh-coin">
                            {/* #1309 item 6: the row's onClick was the ONLY way to choose a coin, and a <tr>
                                is not focusable, so a keyboard user could never leave BTC. A real button
                                in the coin cell is: focusable, Enter/Space, announced with its pressed
                                state. The row click stays for the mouse (the button's own click bubbles to
                                it, so it is not handled twice). Disabled for a coin with too little history
                                to chart - the same rule the row's click already had. */}
                            <button
                              type="button"
                              className="frh-coin-btn"
                              aria-pressed={selected === id}
                              disabled={noData}
                            >
                              <CoinIcon coin={id} size={16} color={coinBadgeColor(id)} bg={withAlpha(coinBadgeColor(id), '24')} decorative />
                              {COIN_LABELS[id]}
                              {/* The history is normally Bybit's, like the Current column. A row whose history came from Binance says so, one word. */}
                              {(history[id]?.length ?? 0) > 0 && !bybitCoins.includes(id) && <span data-testid="funding-venue-binance" className="frh-venue" style={{ marginLeft: 6, fontSize: 'var(--fs-caption)', color: 'var(--txt-dim)' }}>Binance</span>}
                            </button>
                          </td>
                          <td style={{ color: current != null ? frColor(current) : 'var(--txt3)', fontWeight: 700 }}>
                            {/* No live rate: the LAST SETTLED rate from the history, muted, with its time on hover (owner sweep 2026-11-18), never "No data". */}
                            {current != null ? frFmt(current)
                              : pts.length ? <span title={new Date(pts[pts.length - 1].ts).toLocaleString()}>{frFmt(pts[pts.length - 1].rate)}</span>
                              : gap}
                            {stats ? <span className="frh-under" style={{ color: frColor(stats.avg) }}>{frFmt(stats.avg)}</span> : null}
                          </td>
                          <td style={{ color: stats ? frColor(stats.avg) : 'var(--txt3)' }}>
                            {/* No history yet: the cell stays empty, not "No data" (failure-text audit A20). */}
                            {stats ? frFmt(stats.avg) : null}
                          </td>
                          <td>
                            {current != null
                              ? (() => {
                                  const sig = frSignal(current);
                                  return (
                                    <span className="frh-sig-chip">
                                      <span className="frh-sig-crowd" style={{ color: sig.color }}>{fundingWord(t, sig.band)}</span>
                                      <span className="frh-sig-hint">{t(sig.hintKey)}</span>
                                    </span>
                                  );
                                })()
                              : null
                            }
                          </td>
                          <td className="frh-spark-cell">
                            {!noData && coversDays(history[id] ?? [], rangeDays)
                              ? <canvas
                                  style={{ display: 'block', width: '100%', height: '36px' }}
                                  ref={el => { sparkRefs.current[id] = el ?? undefined; }}
                                />
                              : null
                            }
                          </td>
                        </tr>
                      );
                    })}
                    {/* A search that leaves no row says so, instead of an empty table (#2875, QA audit 116). */}
                    {frSearch && !COINS.some(id => coinMatches(id, frSearch)
                      && (loading || (hasPerp(id) && (store.coins[id]?.fundingRate != null || lastDays(history[id] ?? [], rangeDays).length >= 2)))) && (
                      <tr><td colSpan={5} role="status" style={{ padding: '18px 8px', textAlign: 'center', color: 'var(--txt3)' }}>
                        {t('FUNDING_NO_MATCH', { search: frSearch })}
                      </td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </TPanel>

            {/* ── DETAIL PANEL ── */}
            <div className="frh-detail-sticky">
              <TPanel style={{ marginBottom: 0, padding: 0 }}>
                <div className="frh-chart-card">
                <div className="frh-chart-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 'var(--fs-label)', fontWeight: 800, color: 'var(--accent)', fontFamily: "'JetBrains Mono', monospace" }}>{COIN_LABELS[selected]}</span>
                    <span style={{ color: 'var(--txt3)', fontSize: 'var(--fs-caption)' }}>{rangeKey.toUpperCase()} {t('FUNDING_CHART_SUFFIX')}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {currentCoin?.fundingRate != null && (
                      <span className="frh-current-badge" style={{ color: frColor(currentCoin.fundingRate) }}>
                        {frFmt(currentCoin.fundingRate)} {t('FUNDING_NOW_SUFFIX')}
                      </span>
                    )}
                    {(() => {
                      const s = getStats(selected);
                      return s?.extremes ? (
                        <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--amber)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Warn size={12} /> {t('FUNDING_EXTREME_COUNT2', { count: s.extremes })}
                        </span>
                      ) : null;
                    })()}
                  </div>
                </div>

                {/* Signal banner. Its space is held (81 px + the 12 px gap, the banner's height with a two-line description on a phone) while there is no rate yet, so the chart below and the legend do not move when it arrives (QA #2998: 0.033 at 6 s). */}
                {currentCoin?.fundingRate == null && <div aria-hidden="true" style={{ height: 81, marginBottom: 12 }} />}
                {currentCoin?.fundingRate != null && (() => {
                  const sig = frSignal(currentCoin.fundingRate);
                  return (
                    <div className="frh-signal" style={{ background: sig.bg, borderColor: withAlpha(sig.color, '55'), borderRadius: 0 }}>
                      <div style={{ flex: 1 }}>
                        <div className="frh-signal-top">
                          <span className="frh-signal-label" style={{ color: sig.color }}>{fundingWord(t, sig.band)}</span>
                          <span className="frh-signal-action" style={{ color: sig.color }}>{t(sig.actionKey)}</span>
                        </div>
                        <div className="frh-signal-desc">{t(sig.descKey)}</div>
                      </div>
                    </div>
                  );
                })()}

                {(history[selected] ?? []).length >= 2 && coversDays(history[selected] ?? [], rangeDays)
                  ? <canvas role="img" aria-label={`${selected.toUpperCase()} ${rangeKey.toUpperCase()} ${t('FUNDING_CHART_SUFFIX')}`} ref={fullChartRef} style={{ display: 'block', width: '100%', height: '190px' }} />
                  : !hasPerp(selected)
                    ? <div style={{ height: 190, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--txt3)', fontSize: 'var(--fs-caption)' }}>
                        {t('FUNDING_NO_PERP_DATA', { coin: COIN_LABELS[selected] })}
                      </div>
                    /* A coin with a perp whose history has not arrived: the space is held while it loads and the chart block is left out once it has not come (failure-text audit A19), never the word "Unavailable". */
                    : loading ? <div style={{ height: 190 }} /> : null
                }
                <div className="frh-legend">
                  <span style={{ color: 'var(--red)' }}>{t('FUNDING_LEGEND_POSITIVE_LABEL')}</span> = {t('FUNDING_LEGEND_POSITIVE_DESC')} &nbsp;·&nbsp;
                  <span style={{ color: 'var(--green-2)' }}>{t('FUNDING_LEGEND_NEGATIVE_LABEL')}</span> = {t('FUNDING_LEGEND_NEGATIVE_DESC')}
                </div>
                </div>
              </TPanel>
            </div>

          </div>

        </>
        );
      })()}

    </div>
  );
}
