'use client';
import { useEffect, useState } from 'react';
import Tip from './Tip';
import { withAlpha } from '@/lib/color';
import { SkeletonBar } from '@/components/Skeleton';
import { useLabels } from '@/lib/labels';
import type { LabelKey } from '@/lib/labelKeys';
import { lastGoodAge, readLastGood, writeLastGood } from '@/lib/lastGoodAge';

interface HVData {
  hv30:       number;   // current 30-day annualized HV %
  percentile: number;   // 0–100, where current HV sits vs past ~120 days
  regime:     'low' | 'neutral' | 'high';
}

const REGIME_META: Record<'low' | 'neutral' | 'high', { labelKey: LabelKey; col: string; bg: string; bdr: string; hintKey: LabelKey }> = {
  low:     { labelKey: 'VOLATILITY_REGIME_LABEL_LOW',     col: 'var(--green-2)', bg: 'rgba(52,211,153,0.10)',  bdr: 'rgba(52,211,153,0.3)',  hintKey: 'VOLATILITY_REGIME_HINT_LOW' },
  neutral: { labelKey: 'VOLATILITY_REGIME_LABEL_NEUTRAL', col: 'var(--amber)', bg: 'rgba(251,191,36,0.10)',  bdr: 'rgba(251,191,36,0.3)',  hintKey: 'VOLATILITY_REGIME_HINT_NEUTRAL' },
  high:    { labelKey: 'VOLATILITY_REGIME_LABEL_HIGH',    col: 'var(--red)', bg: 'rgba(248,113,113,0.10)', bdr: 'rgba(248,113,113,0.3)', hintKey: 'VOLATILITY_REGIME_HINT_HIGH' },
};

/* One entry per coin, written ONLY from a successful read. The old single key stored a failed read (null) for 4 h and replayed it, so one blip showed
 * "Unavailable" for hours after the feed recovered; it is ignored and removed. */
const OLD_CACHE_KEY = 'lhq_vol_regime';
const CACHE_KEY_BTC = 'lhq_vol_regime_btc';
const CACHE_KEY_ETH = 'lhq_vol_regime_eth';
const CACHE_TTL = 4 * 60 * 60 * 1000; // 4 hours - daily data barely changes
const RETRY_MS = 60_000;
const MAX_RETRIES = 2;

function calcHV(symbol: string): Promise<HVData | null> {
  return fetch(`/api/market/klines?source=binance&symbol=${symbol}&interval=1d&limit=152`)
    .then(r => r.ok ? r.json() : null)
    .then((data: [number, string, string, string, string][] | null) => {
      if (!data) return null;
      /* CLOSED DAILY CANDLES ONLY (#1651 scanners hunt): the newest row is today's, still forming, and its part-day return moved the figure and the regime across the UTC day. Row index 6 is the candle's close time. */
      const nowMs = Date.now();
      const closed = data.filter(k => { const closeTime = Number((k as unknown as string[])[6]); return !Number.isFinite(closeTime) || closeTime < nowMs; });
      if (closed.length < 32) return null;

      const closes = closed.map(c => parseFloat(c[4]));

      // Log returns
      const logRets: number[] = [];
      for (let i = 1; i < closes.length; i++) {
        logRets.push(Math.log(closes[i] / closes[i - 1]));
      }

      // Rolling 30-day annualized HV
      function hv30(rets: number[]): number {
        const n    = rets.length;
        const mean = rets.reduce((s, r) => s + r, 0) / n;
        const vari = rets.reduce((s, r) => s + (r - mean) ** 2, 0) / (n - 1);
        return Math.sqrt(vari * 365) * 100;   // 365, not 252: crypto trades every day, so 252 understated the figure by about 17%
      }

      const hvSeries: number[] = [];
      for (let i = 0; i <= logRets.length - 30; i++) {
        hvSeries.push(hv30(logRets.slice(i, i + 30)));
      }

      if (hvSeries.length < 2) return null;

      const current = hvSeries[hvSeries.length - 1];
      const history = hvSeries.slice(0, -1);
      const pct     = Math.round((history.filter(h => h <= current).length / history.length) * 100);
      const regime: HVData['regime'] = pct < 20 ? 'low' : pct > 80 ? 'high' : 'neutral';

      return {
        hv30:       Math.round(current * 10) / 10,
        percentile: pct,
        regime,
      };
    })
    .catch(() => null);
}

/* `null` = nothing good to show (the row is hidden); `ts` is when the value was read, so a value kept past a failed refresh says how old it is. */
type LoadState = { data: HVData; ts: number } | null | 'loading';

function HVRow({ label, state }: { label: string; state: LoadState }) {
  const { t } = useLabels();

  if (state === 'loading') return (
    <div style={{ padding: '9px 0', borderTop: '0.5px solid var(--bdr)', display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--txt3)', minWidth: 28 }}>{label}</span>
      <SkeletonBar width={90} height={11} radius={4} />
    </div>
  );

  /* No good reading at all: hide the row instead of printing a failure word. */
  if (!state) return null;

  const { data, ts } = state;
  const stale = Date.now() - ts >= CACHE_TTL;
  const m = REGIME_META[data.regime];

  return (
    <div style={{ padding: '9px 0', borderTop: '0.5px solid var(--bdr)' }}>
      {/* Top row: coin + regime badge + HV% + percentile */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 7 }}>
        <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--txt2)', minWidth: 28, flexShrink: 0 }}>{label}</span>
        <span style={{
          fontSize: 'var(--fs-caption)', fontWeight: 700, padding: '2px 7px', borderRadius: 20,
          background: m.bg, color: m.col, border: `0.5px solid ${m.bdr}`,
        }}>
          {t(m.labelKey)}
        </span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 'var(--fs-label)', fontWeight: 800, color: m.col, fontFamily: 'var(--font-mono), monospace' }}>
          {data.hv30}%
        </span>
        <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', fontFamily: 'var(--font-mono), monospace' }}>
          p{data.percentile}
        </span>
        {stale && (
          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{lastGoodAge(ts, t)}</span>
        )}
      </div>

      {/* Percentile track */}
      {/* dir="ltr": a QUANTITATIVE AXIS DOES NOT MIRROR (#353).
           Arabic text reads right-to-left; a 0-100 percentile track does not. Flipping
           this puts every marker at a position meaning a different value -
           rendering perfectly and lying. Explicit rather than inherited, so
           it stays true when the document direction changes. */}
      <div dir="ltr" className="vr-hv-track" style={{ position: 'relative', height: 5, background: 'rgba(255,255,255,0.06)', overflow: 'visible' }}>
        {/* Low zone (0–20%) */}
        <div className="vr-hv-zone-low" style={{ position: 'absolute', left: 0, width: '20%', height: '100%', background: 'rgba(52,211,153,0.2)' }} />
        {/* High zone (80–100%) */}
        <div className="vr-hv-zone-high" style={{ position: 'absolute', left: '80%', width: '20%', height: '100%', background: 'rgba(248,113,113,0.2)' }} />
        {/* Marker dot */}
        <div style={{
          position: 'absolute', top: '50%', transform: 'translate(-50%, -50%)',
          width: 9, height: 9, borderRadius: '50%',
          background: m.col, border: '1.5px solid var(--bg2)',
          left: `${data.percentile}%`,
          boxShadow: `0 0 6px ${withAlpha(m.col, '66')}`,
        }} />
      </div>

      {/* Hint */}
      <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 5 }}>{t(m.hintKey)}</div>
    </div>
  );
}

export default function VolatilityRegime() {
  const { t } = useLabels();
  const [btc, setBtc] = useState<LoadState>('loading');
  const [eth, setEth] = useState<LoadState>('loading');

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { localStorage.removeItem(OLD_CACHE_KEY); } catch { /* ignore */ }

    const cachedBtc = readLastGood<HVData>(CACHE_KEY_BTC);
    const cachedEth = readLastGood<HVData>(CACHE_KEY_ETH);
    if (cachedBtc) setBtc({ data: cachedBtc.v, ts: cachedBtc.ts });
    if (cachedEth) setEth({ data: cachedEth.v, ts: cachedEth.ts });
    const isFresh = (c: { ts: number } | null) => c != null && Date.now() - c.ts < CACHE_TTL;
    if (isFresh(cachedBtc) && isFresh(cachedEth)) return;

    let attempt = 0;
    const load = (needBtc: boolean, needEth: boolean) => {
      Promise.all([
        needBtc ? calcHV('BTCUSDT') : Promise.resolve(null),
        needEth ? calcHV('ETHUSDT') : Promise.resolve(null),
      ]).then(([btcData, ethData]) => {
        if (cancelled) return;
        const now = Date.now();
        /* A good read replaces the value. A failed read keeps whatever was already shown (aged), and only a coin that never had one is hidden. */
        if (btcData) { writeLastGood(CACHE_KEY_BTC, btcData); setBtc({ data: btcData, ts: now }); }
        else if (needBtc) setBtc(prev => (prev === 'loading' ? null : prev));
        if (ethData) { writeLastGood(CACHE_KEY_ETH, ethData); setEth({ data: ethData, ts: now }); }
        else if (needEth) setEth(prev => (prev === 'loading' ? null : prev));

        const retryBtc = needBtc && !btcData;
        const retryEth = needEth && !ethData;
        if ((retryBtc || retryEth) && attempt < MAX_RETRIES) {
          attempt += 1;
          timer = setTimeout(() => load(retryBtc, retryEth), RETRY_MS);
        }
      });
    };
    /* Refresh only a coin whose cached value is missing or past the TTL. */
    load(!isFresh(cachedBtc), !isFresh(cachedEth));

    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, []);

  /* Neither coin has a reading and the reads are done: hide the card (it returns on the next visit). */
  if (btc === null && eth === null) return null;

  return (
    <div style={{ padding: '12px 14px' }}>
      {/* Header */}
      <div style={{
        fontSize: 'var(--fs-micro)', fontWeight: 700,
        color: 'var(--txt3)', marginBottom: 2,
      }}>
        <Tip width={300} text={t('VOLATILITY_REGIME_TOOLTIP')}>
          {t('VOLATILITY_REGIME_TITLE')}
        </Tip>
      </div>

      {/* Zone legend */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 2 }}>
        {(['low', 'neutral', 'high'] as const).map(r => {
          const m = REGIME_META[r];
          return (
            <span key={r} style={{ fontSize: 'var(--fs-caption)', color: m.col, display: 'flex', alignItems: 'center', gap: 3 }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: m.col, flexShrink: 0 }} />
              {r === 'low' ? t('VOLATILITY_REGIME_ZONE_LOW') : r === 'high' ? t('VOLATILITY_REGIME_ZONE_HIGH') : t('VOLATILITY_REGIME_ZONE_NEUTRAL')}
            </span>
          );
        })}
      </div>

      <HVRow label={t('VOLATILITY_REGIME_BTC')} state={btc} />
      <HVRow label={t('VOLATILITY_REGIME_ETH')} state={eth} />
    </div>
  );
}
