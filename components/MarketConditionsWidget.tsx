'use client';
import { useEffect, useState } from 'react';
import { useMarket, BINANCE_SYMS } from '@/lib/marketStore';
import Sparkline from './Sparkline';
import { SkeletonBar } from '@/components/Skeleton';
import { useLabels } from '@/lib/labels';
import { fngWord } from '@/lib/shortWords';
import { parseRatioPair } from '@/lib/ratioPair';

/* ── Fear & Greed label → CSS class (existing .score-* tokens, previously
   unused - this widget is the first to actually wire them up). Derived from
   the API's own classification label rather than re-guessed numeric
   thresholds, so the color always agrees with the text ("Extreme Fear"
   showing in the Fear-tier orange instead of red was exactly this bug). ── */
function fngScoreClass(label: string): string {
  const l = label.toLowerCase();
  if (l.includes('extreme fear'))  return 'score-extreme-fear';
  if (l.includes('extreme greed')) return 'score-extreme-greed';
  if (l.includes('fear'))  return 'score-fear';
  if (l.includes('greed')) return 'score-greed';
  return 'score-neutral';
}

/* ── Semicircle dial - value 0-100, needle sweeps left (Fear) to right
   (Greed) across a red->orange->yellow->green arc. */
function FngGauge({ value }: { value: number | null }) {
  const cx = 100, cy = 100, r = 82;
  const v = value ?? 50;
  const angleDeg = 180 - (v / 100) * 180; // 0 -> 180deg (left), 100 -> 0deg (right)
  const rad = (angleDeg * Math.PI) / 180;
  const needleLen = r - 14;
  const tipX = cx + needleLen * Math.cos(rad);
  const tipY = cy - needleLen * Math.sin(rad);
  const arcStart = { x: cx - r, y: cy };
  const arcEnd   = { x: cx + r, y: cy };

  return (
    <svg role={value != null ? 'img' : undefined} aria-label={value != null ? String(value) : undefined} aria-hidden={value == null ? true : undefined} width={168} height={92} viewBox="0 0 200 108" style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id="fngGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%"   stopColor="var(--red)" />
          <stop offset="25%"  stopColor="#f97316" />
          <stop offset="50%"  stopColor="#facc15" />
          <stop offset="75%"  stopColor="#a3e635" />
          <stop offset="100%" stopColor="#22c55e" />
        </linearGradient>
      </defs>
      <path
        d={`M ${arcStart.x} ${arcStart.y} A ${r} ${r} 0 0 1 ${arcEnd.x} ${arcEnd.y}`}
        fill="none" stroke="url(#fngGaugeGrad)" strokeWidth={14} strokeLinecap="round"
      />
      {value != null && (
        <>
          <line x1={cx} y1={cy} x2={tipX} y2={tipY} stroke="var(--txt)" strokeWidth={2.5} strokeLinecap="round" />
          <circle cx={cx} cy={cy} r={6} fill="var(--txt)" />
        </>
      )}
    </svg>
  );
}

const HISTORY_CACHE_KEY = 'lhq_fng_history';
const HISTORY_CACHE_TTL = 6 * 60 * 60_000; // 6h - daily data, no need to refetch often

function useFngHistory(): number[] {
  const [points, setPoints] = useState<number[]>([]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(HISTORY_CACHE_KEY);
      if (raw) {
        const { ts, data } = JSON.parse(raw) as { ts: number; data: number[] };
        /* `> 1`, NOT `data.length` (#1309 item 25 follow-up). The render below needs
           `history.length > 1` - a Sparkline of one point is an empty <div>, no <svg>. So a cached
           ONE-element array is a value this widget can never draw, and accepting it here used to
           `return` before the fetch that would replace it: no sparkline for the whole 6h TTL.
           Measured on deployed qa, signed out, by seeding the cache: 30 points renders a polyline,
           one point renders none and suppresses the `limit=30` request entirely.
           A one-element response is exactly what the pre-fix `&?limit=30` typo produced, since
           alternative.me then returned today's reading only - so every browser that loaded the
           dashboard during that window cached an undrawable history. The acceptance test now
           matches what the renderer actually requires, rather than "not empty". */
        if (Date.now() - ts < HISTORY_CACHE_TTL && data.length > 1) { setPoints(data); return; }
      }
    } catch {}
    let cancelled = false;
    // #1309 item 25: was '&?limit=30' - the stray '?' made 'limit' part of a
    // literal "?limit" key that the proxy's URLSearchParams-based param
    // forwarding never matches, so this always fell back to alternative.me's
    // own default (limit=0, meaning "no limit" - not the same as never
    // resolving, but the 30-day window this widget wants was never applied).
    fetch('/api/proxy?type=fng&limit=30&format=json')
      .then(r => r.json())
      .then((d: { data?: { value: string }[] }) => {
        if (cancelled || !d.data) return;
        const vals = d.data.map(x => parseInt(x.value)).reverse(); // oldest -> newest
        setPoints(vals);
        try { localStorage.setItem(HISTORY_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: vals })); } catch {}
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return points;
}

/* #1651 (QA's sweep, finding A): 'loading' and 'unavailable' were the same value - null - and both rendered the skeleton, while a row
   whose FIELDS were missing rendered 50/50. The guard below rejects the pair; this type is what stops the rejection from silently
   becoming an eternal "loading". */
type LongShort = { long: number; short: number } | 'unavailable' | null;

function useBtcLongShort(): LongShort {
  const [ratio, setRatio] = useState<LongShort>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/proxy?type=lsr-global&symbol=${BINANCE_SYMS.btc}&period=1h&limit=1`)
      .then(r => r.json())
      .then((data: Array<{ longAccount: string; shortAccount: string }>) => {
        if (cancelled) return;
        /* Line 100 used to guard data[0] but not its FIELDS, so a missing longAccount became NaN, total became NaN, and the
           percentage fell through to a hardcoded 50 - the same 50/50 as the ladder, as a literal rather than a `?? 0.5`. */
        const pair = Array.isArray(data) && data[0] ? parseRatioPair(data[0].longAccount, data[0].shortAccount) : null;
        setRatio(pair ? { long: pair.longRatio, short: pair.shortRatio } : 'unavailable');
      })
      .catch(() => { if (!cancelled) setRatio('unavailable'); });
    return () => { cancelled = true; };
  }, []);
  return ratio;
}

/* ── Market Conditions - Fear & Greed gauge (existing .fng-* CSS, built but
   never wired to a component until now) + 30-day trend + Crypto RSI +
   BTC Long/Short positioning. All real data: alternative.me F&G, BTC RSI14
   from the market store, Binance global long/short account ratio (same
   endpoint already used on /liq). ── */
export default function MarketConditionsWidget() {
  const { t } = useLabels();
  const { store } = useMarket();
  const history = useFngHistory();
  const longShort = useBtcLongShort();

  const fng     = store.fng;
  const fngPrev = store.fngPrev;
  const rsi     = store.coins.btc?.rsi14 ?? null;

  const delta = fng != null && fngPrev != null ? fng - fngPrev : null;

  const rsiCol   = rsi == null ? 'var(--txt3)' : rsi >= 70 ? 'var(--red)' : rsi <= 30 ? 'var(--green-2)' : 'var(--amber)';
  const rsiLabel = rsi == null ? '-' : rsi >= 70 ? t('MARKET_CONDITIONS_WIDGET_RSI_OVERBOUGHT') : rsi <= 30 ? t('MARKET_CONDITIONS_WIDGET_RSI_OVERSOLD') : t('MARKET_CONDITIONS_WIDGET_RSI_NEUTRAL');

  return (
    <div className="av-rail-panel">
      <div style={{ marginBottom: 10 }}>
        <div className="av-rail-panel-h" style={{ marginBottom: 1 }}>{t('MARKET_CONDITIONS_WIDGET_TITLE')}</div>
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('MARKET_CONDITIONS_WIDGET_SUBTITLE')}</div>
      </div>

      {/* Fear & Greed */}
      <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--txt3)', marginBottom: 4 }}>
        {t('MARKET_CONDITIONS_WIDGET_FNG_LABEL')}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <FngGauge value={fng} />
        <div>
          <div className={`fng-score ${fng != null && store.fngLabel ? fngScoreClass(store.fngLabel) : ''}`}>{fng ?? '-'}</div>
          <div className="fng-label" style={{ color: fng != null ? `var(--txt)` : 'var(--txt3)', marginBottom: 6 }}>{fngWord(t, store.fngLabel) || '-'}</div>
          {delta != null && delta !== 0 && (
            <span className={`fng-delta-pill ${delta > 0 ? 'fng-delta-up' : 'fng-delta-down'}`}>
              <span aria-hidden="true">{delta > 0 ? '▲' : '▼'}</span> {(delta > 0 ? '+' : '') + delta}
            </span>
          )}
        </div>
      </div>

      {/* 30-day trend */}
      {history.length > 1 && (
        <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('MARKET_CONDITIONS_WIDGET_TREND_LABEL')}</span>
          <Sparkline points={history} width={90} height={20} />
        </div>
      )}

      {/* Crypto RSI */}
      <div style={{ marginTop: 12, paddingTop: 10, borderTop: '0.5px solid var(--bdr)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
          <span style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--txt3)' }}>
            {t('MARKET_CONDITIONS_WIDGET_RSI_LABEL')}
          </span>
          <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: rsiCol }}>
            {rsi != null ? rsi.toFixed(1) : '-'} {rsi != null && `· ${rsiLabel}`}
          </span>
        </div>
        <div className="mcw-rsi-track" style={{ height: 5, background: 'var(--bg3)', position: 'relative', overflow: 'hidden' }}>
          {rsi != null && (
            <div className="mcw-rsi-fill" style={{ position: 'absolute', inset: 0, width: `${Math.min(100, rsi)}%`, background: rsiCol }} />
          )}
        </div>
      </div>

      {/* BTC Long/Short. When the split cannot be had, the block stays and says so: hiding it tells the user nothing, and the string
          is the owner-approved STATE_UNAVAILABLE rather than copy invented here. */}
      {/* THE WHOLE BLOCK IS LEFT OUT WHEN THE SPLIT CANNOT BE HAD (QA signed-out matrix, owner's zero-failure-text rule: it printed its label over "Unavailable"). */}
      <div style={longShort === 'unavailable' ? { display: 'none' } : { marginTop: 12, paddingTop: 10, borderTop: '0.5px solid var(--bdr)' }}>
        <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--txt3)', marginBottom: 5 }}>
          {t('MARKET_CONDITIONS_WIDGET_LONG_SHORT_LABEL')}
        </div>
        {longShort === 'unavailable' ? null : longShort ? (() => {
          /* The `: 50` that used to sit on this line answered three different unknowns - a missing field, a non-numeric one, and a
             genuine 0/0 - with the same number a real even market produces. The pair is validated before it gets here, so a total
             that is not positive can no longer occur; it is asserted rather than defaulted. */
          const total = longShort.long + longShort.short;
          const longPct  = (longShort.long / total) * 100;
          const shortPct = 100 - longPct;
          return (
            <>
              <div className="mcw-ls-bar" style={{ display: 'flex', height: 5, overflow: 'hidden', marginBottom: 5 }}>
                {/* Was hardcoded Tailwind emerald-400/red-400 (#546 C9) - off
                    the terminal palette, and mismatched the labels below,
                    which already used the real tokens. */}
                <div style={{ width: `${longPct}%`, background: 'var(--green-2)' }} />
                <div style={{ width: `${shortPct}%`, background: 'var(--red)' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-caption)' }}>
                <span style={{ color: 'var(--green-2)', fontWeight: 600 }}>{t('MARKET_CONDITIONS_WIDGET_LONG_PCT', { pct: longPct.toFixed(1) })}</span>
                <span style={{ color: 'var(--red)', fontWeight: 600 }}>{t('MARKET_CONDITIONS_WIDGET_SHORT_PCT', { pct: shortPct.toFixed(1) })}</span>
              </div>
            </>
          );
        })() : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }} role="status" aria-live="polite">
            <span className="sr-only">{t('MARKET_CONDITIONS_WIDGET_LOADING_SR')}</span>
            <SkeletonBar height={5} radius={3} />
            <SkeletonBar width="60%" height={11} radius={4} />
          </div>
        )}
      </div>
    </div>
  );
}
