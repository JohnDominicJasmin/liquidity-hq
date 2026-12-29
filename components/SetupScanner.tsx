'use client';
import { useMemo, useRef, useState } from 'react';
import { scoredAccountRatio } from '@/lib/accountRatioVenue';
import { useMarket, COINS, CoinId, CoinData, computeSqueezeScore, classifyFunding } from '@/lib/marketStore';
import { SkeletonBar } from './Skeleton';
import { Warn } from '@/components/icons';
import { withAlpha } from '@/lib/color';
import { useLabels } from '@/lib/labels';
import { cvdSourceExists } from '@/lib/cvdRule';
import { coinMatches } from '@/lib/coinSearch';
import { setupWord } from '@/lib/shortWords';
import { formatRsi } from '@/lib/rsi';
import { useKeptChoice, useKeptText } from '@/lib/useKeptChoice';

type FilterDir = 'all' | 'LONG_LIQ' | 'SHORT_SQ' | 'NEUTRAL';

function fmtFR(r: number | null): string {
  if (r == null) return '-';
  return (r * 100).toFixed(4) + '%';
}
function fmtRatio(r: number | null): string {
  if (r == null) return '-';
  return (r * 100).toFixed(0) + '%';
}
function fmtVR(r: number | null): string {
  if (r == null) return '-';
  return r.toFixed(2) + 'x';
}
function fmtRSI(r: number | null): string {
  return formatRsi(r);
}

interface ScanRow {
  id: CoinId;
  coin: CoinData;
  score: number;
  dir: 'LONG_LIQ' | 'SHORT_SQ' | 'NEUTRAL';
  label: string;
  color: string;
  /** At least two inputs arrived; false = UNKNOWN, kept out of the Neutral filter and count (S2). */
  enough: boolean;
}

function OiTrendBadge({ trend }: { trend: CoinData['oiTrend'] }) {
  const { t } = useLabels();
  if (!trend) return <span className="scan-badge scan-badge-neu">{t('SETUP_SCANNER_OI_NONE')}</span>;
  const map: Record<string, { label: string; cls: string }> = {
    strong_up:   { label: t('SETUP_SCANNER_OI_STRONG_UP'), cls: 'scan-badge-bull' },
    weak_up:     { label: t('SETUP_SCANNER_OI_WEAK_UP'),   cls: 'scan-badge-neu'  },
    weak_down:   { label: t('SETUP_SCANNER_OI_WEAK_DOWN'), cls: 'scan-badge-neu'  },
    strong_down: { label: t('SETUP_SCANNER_OI_STRONG_DOWN'), cls: 'scan-badge-bear' },
  };
  const m = map[trend];
  return <span className={`scan-badge ${m.cls}`}>{m.label}</span>;
}

function CvdBadge({ cvd, possible = true }: { cvd: CoinData['cvdDivergence']; possible?: boolean }) {
  const { t } = useLabels();
  if (!possible) return <span className="scan-badge scan-badge-neu">{t('SETUP_SCANNER_CVD_UNAVAILABLE')}</span>;   // no Binance candles, no CVD (lib/cvdRule.ts)
  if (!cvd) return <span className="scan-badge scan-badge-neu">{t('SETUP_SCANNER_CVD_NONE')}</span>;
  if (cvd === 'bullish') return <span className="scan-badge scan-badge-bull">{t('SETUP_SCANNER_CVD_BULL')}</span>;
  return <span className="scan-badge scan-badge-bear">{t('SETUP_SCANNER_CVD_BEAR')}</span>;
}

/* The badge colours at the same cut-offs the score uses (58% buys / 42%); a coin whose taker share is a short trade sample (`scored` false) is never coloured, because the score ignores it (#1651 scanners hunt). */
function TakerBadge({ ratio, scored = true }: { ratio: number | null; scored?: boolean }) {
  const { t } = useLabels();
  if (ratio == null) return <span className="scan-badge scan-badge-neu">{t('SETUP_SCANNER_TAKER_NONE')}</span>;
  const pct = (ratio * 100).toFixed(0);
  if (!scored) return <span className="scan-badge scan-badge-neu">{t('SETUP_SCANNER_TAKER_VAL', { pct })}</span>;
  if (ratio >= 0.58) return <span className="scan-badge scan-badge-bull">{t('SETUP_SCANNER_TAKER_VAL', { pct })}</span>;
  if (ratio <= 0.42) return <span className="scan-badge scan-badge-bear">{t('SETUP_SCANNER_TAKER_VAL', { pct })}</span>;
  return <span className="scan-badge scan-badge-neu">{t('SETUP_SCANNER_TAKER_VAL', { pct })}</span>;
}

function RsiBadge({ rsi }: { rsi: number | null }) {
  const { t } = useLabels();
  if (rsi == null) return null;
  // #1626 C: compare the real value, show one decimal - rounding first made 29.6 read "30" and lose its oversold badge.
  const v = formatRsi(rsi);
  if (rsi >= 70) return <span className="scan-badge scan-badge-bear">{t('SETUP_SCANNER_RSI_VAL', { v })}</span>;
  if (rsi <= 30) return <span className="scan-badge scan-badge-bull">{t('SETUP_SCANNER_RSI_VAL', { v })}</span>;
  return <span className="scan-badge scan-badge-neu">{t('SETUP_SCANNER_RSI_VAL', { v })}</span>;
}

function ScoreBar({ score, color }: { score: number; color: string }) {
  return (
    <div className="scan-score-track">
      <div
        className="scan-score-fill"
        style={{ width: `${score}%`, background: color, boxShadow: score > 50 ? `0 0 8px ${withAlpha(color, '66')}` : 'none' }}
      />
    </div>
  );
}

/* `rsiAnswered`: the RSI read has landed (some coin has a value), so a coin still without one says so instead of showing nothing (#1651). */
function CoinCard({ row, rank, rsiAnswered }: { row: ScanRow; rank: number; rsiAnswered: boolean }) {
  const { t } = useLabels();
  const cd = row.coin;
  const fr = classifyFunding(cd.fundingRate ?? 0);
  const frColor = fr.rpm === 'pos' ? 'var(--red)' : fr.rpm === 'neg' ? 'var(--green-2)' : 'var(--txt-dim)';
  const dirBg = row.dir === 'LONG_LIQ'
    ? 'rgba(248,113,113,0.06)' : row.dir === 'SHORT_SQ'
    ? 'rgba(52,211,153,0.06)' : 'transparent';
  const dirBdr = row.dir === 'LONG_LIQ'
    ? 'rgba(248,113,113,0.18)' : row.dir === 'SHORT_SQ'
    ? 'rgba(52,211,153,0.18)' : 'var(--bdr)';

  return (
    <div className="scan-card" style={{ background: dirBg, borderColor: dirBdr }}>
      {/* Top row */}
      <div className="scan-card-top">
        <span className="scan-rank">#{rank}</span>
        <span className="scan-coin-name">{row.id.toUpperCase()}</span>
        <span className="scan-dir-label" style={{ color: row.color }}>{setupWord(t, row.label)}</span>
        <span className="scan-score-num" style={{ color: row.color }}>{row.score}</span>
      </div>

      {/* Score bar */}
      <ScoreBar score={row.score} color={row.color} />

      {/* Signal chips row */}
      <div className="scan-chips">
        <OiTrendBadge  trend={cd.oiTrend} />
        <CvdBadge      cvd={cd.cvdDivergence} possible={cvdSourceExists(row.id)} />
        <TakerBadge    ratio={cd.takerBuyRatio} scored={cd.takerBasis !== 'trades'} />
        <RsiBadge      rsi={cd.rsi14} />
      </div>

      {/* Stats row: a stat with no reading is left out, never a dash (owner sweep 2026-11-18) */}
      <div className="scan-stats">
        {cd.fundingRate != null && <div className="scan-stat">
          <span className="scan-stat-lbl">{t('SETUP_SCANNER_STAT_FUNDING')}</span>
          <span className="scan-stat-val" style={{ color: frColor }}>{fmtFR(cd.fundingRate)}</span>
        </div>}
        {scoredAccountRatio(cd)?.long != null && <div className="scan-stat">
          <span className="scan-stat-lbl">{t('SETUP_SCANNER_STAT_LONG_PCT')}</span>
          <span className="scan-stat-val" title={scoredAccountRatio(cd) ? t('SETUP_SCANNER_ACCOUNT_RATIO_TITLE', { venue: scoredAccountRatio(cd)!.venue }) : undefined} style={{ color: (scoredAccountRatio(cd)?.long ?? 0) >= 0.58 ? 'var(--red)' : 'var(--txt-dim)' }}>
            {fmtRatio(scoredAccountRatio(cd)?.long ?? null)}
          </span>
        </div>}
        {scoredAccountRatio(cd)?.short != null && <div className="scan-stat">
          <span className="scan-stat-lbl">{t('SETUP_SCANNER_STAT_SHORT_PCT')}</span>
          <span className="scan-stat-val" title={scoredAccountRatio(cd) ? t('SETUP_SCANNER_ACCOUNT_RATIO_TITLE', { venue: scoredAccountRatio(cd)!.venue }) : undefined} style={{ color: (scoredAccountRatio(cd)?.short ?? 0) >= 0.58 ? 'var(--green-2)' : 'var(--txt-dim)' }}>
            {fmtRatio(scoredAccountRatio(cd)?.short ?? null)}
          </span>
        </div>}
        {cd.volRatio != null && <div className="scan-stat">
          <span className="scan-stat-lbl">{t('SETUP_SCANNER_STAT_VOL_RATIO')}</span>
          <span className="scan-stat-val" style={{ color: (cd.volRatio ?? 0) >= 1.5 ? 'var(--accent)' : 'var(--txt3)' }}>
            {fmtVR(cd.volRatio)}
          </span>
        </div>}
        {(cd.rsi1h != null || rsiAnswered) && <div className="scan-stat">
          <span className="scan-stat-lbl">{t('SETUP_SCANNER_STAT_RSI_1H')}</span>
          <span className="scan-stat-val">{cd.rsi1h != null ? fmtRSI(cd.rsi1h) : t('ARENA_SCANNER_UNAVAILABLE_NARROW')}</span>
        </div>}
        {(cd.rsi4h != null || rsiAnswered) && <div className="scan-stat">
          <span className="scan-stat-lbl">{t('SETUP_SCANNER_STAT_RSI_4H')}</span>
          <span className="scan-stat-val">{cd.rsi4h != null ? fmtRSI(cd.rsi4h) : t('ARENA_SCANNER_UNAVAILABLE_NARROW')}</span>
        </div>}
      </div>
    </div>
  );
}

export default function SetupScanner({ coin: coinProp }: { coin?: CoinId }) {
  const { t } = useLabels();
  const { store } = useMarket();
  // V13 (navigation plan, 2026-12-25): the filters and search are kept for this browser tab; signing out clears them.
  const [filter, setFilter] = useKeptChoice<FilterDir>('scanner_filter', 'all', ['all', 'LONG_LIQ', 'SHORT_SQ', 'NEUTRAL']);
  const [strongKept, setStrongKept] = useKeptChoice<'no' | 'yes'>('scanner_strong', 'no', ['no', 'yes']);
  const strongOnly = strongKept === 'yes';
  const setStrongOnly = (v: boolean | ((p: boolean) => boolean)) => setStrongKept((typeof v === 'function' ? v(strongOnly) : v) ? 'yes' : 'no');
  const [search, setSearch] = useKeptText('scanner_search');
  const searchRef = useRef<HTMLInputElement>(null);

  const rows = useMemo<ScanRow[]>(() => {
    return COINS
      .map(id => {
        const coin = store.coins[id];
        if (!coin) return null;
        const sq = computeSqueezeScore(coin);
        return { id, coin, ...sq } as ScanRow;
      })
      .filter(Boolean) as ScanRow[];
  }, [store.coins]);

  const sorted = useMemo(() => {
    /* REAL SETUPS FIRST, THEN BALANCED, THEN NOT ENOUGH DATA (#1651 scanners hunt, PM 2026-12-10). Score alone ranked a "Balanced" coin (two equal and opposite readings plus a volume bonus) above a real Long- or Short-heavy setup. */
    const group = (r: ScanRow) => (r.dir !== 'NEUTRAL' ? 0 : r.enough ? 1 : 2);
    return [...rows].sort((a, b) => group(a) - group(b) || b.score - a.score);
  }, [rows]);

  const filtered = useMemo(() => {
    if (filter === 'all') return sorted;
    return sorted.filter(r => r.dir === filter && (filter !== 'NEUTRAL' || r.enough));
  }, [sorted, filter]);

  /* THE COUNT IS THE LIST'S OWN (#1185, 2026-12-29): it counted strong setups over every coin, while the list under it also keeps only the chosen direction
     and the searched coins, so "Strong only (5)" could stand over a list of 2 (filter Short) or of 1 (a search). Counted now from the same rows the list shows. */
  const strongCount = useMemo(
    () => filtered.filter(r => r.score >= 65 && r.dir !== 'NEUTRAL' && (!search.trim() || coinMatches(r.id, search))).length,
    [filtered, search],
  );

  const displayed = useMemo(() => {
    if (!strongOnly) return filtered;
    return filtered.filter(r => r.score >= 65 && r.dir !== 'NEUTRAL');
  }, [filtered, strongOnly]);

  const searchDisplayed = useMemo(() => {
    if (!search.trim()) return displayed;
    return displayed.filter(r => coinMatches(r.id, search));
  }, [displayed, search]);

  // Count by direction
  const counts = useMemo(() => {
    const c = { LONG_LIQ: 0, SHORT_SQ: 0, NEUTRAL: 0 };
    sorted.forEach(r => { if (r.dir === 'NEUTRAL' && !r.enough) return; c[r.dir]++; });
    return c;
  }, [sorted]);

  /* A COUNT IS A READING, AND NO READING IS NOT ZERO (QA, #1185): while no coin has a price - a read still coming, or every read failing - each chip shows the loading mark where its count goes, never "(0)". The counts return with the first price. */
  const readLanded = COINS.some(id => store.coins[id]?.price != null);
  /* THE DIRECTION COUNTS NEED INPUTS, NOT ONLY PRICES (data integrity): with prices in but no coin holding two of funding, long/short and taker flow, every count is 0 because nothing could be scored, not because nothing is heavy. */
  const countsKnown = readLanded && sorted.some(r => !(r.dir === 'NEUTRAL' && !r.enough));
  const rsiAnswered = COINS.some(id => store.coins[id]?.rsi1h != null);
  const highestLongLiq = sorted.find(r => r.dir === 'LONG_LIQ');
  const highestShortSq = sorted.find(r => r.dir === 'SHORT_SQ');

  // ── Single-coin mode (used by Arena) ──────────────────────────────────────
  if (coinProp) {
    const row = rows.find(r => r.id === coinProp);
    if (!row) return <div style={{ padding: '1rem 0', fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('SETUP_SCANNER_NO_DATA', { coin: coinProp.toUpperCase() })}</div>;
    return (
      <div style={{ paddingTop: 8 }}>
        <CoinCard row={row} rank={sorted.indexOf(row) + 1} rsiAnswered={rsiAnswered} />
      </div>
    );
  }

  return (
    <div>
      {/* Page header */}
      <div style={{ padding: '1rem 0 0.75rem' }}>
        <div style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)', marginBottom: 2 }}>
          {t('SETUP_SCANNER_TITLE')}
        </div>
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
          {t('SETUP_SCANNER_SUBTITLE', { count: COINS.length })}
        </div>
      </div>

      {/* Alert bar */}
      {(highestLongLiq || highestShortSq) && (
        <div className="scan-alert-row">
          {highestLongLiq && highestLongLiq.score >= 40 && (
            <div className="scan-alert scan-alert-bear">
              <span className="scan-alert-icon" style={{ lineHeight: 0 }}><Warn size={14} /></span>
              <span>
                <strong style={{ color: 'var(--red)' }}>{highestLongLiq.id.toUpperCase()}</strong>
                {' '}{t('SETUP_SCANNER_ALERT_LONG_LIQ', { score: highestLongLiq.score })}
              </span>
            </div>
          )}
          {highestShortSq && highestShortSq.score >= 40 && (
            <div className="scan-alert scan-alert-bull">
              
              <span>
                <strong style={{ color: 'var(--green-2)' }}>{highestShortSq.id.toUpperCase()}</strong>
                {' '}{t('SETUP_SCANNER_ALERT_SHORT_SQ', { score: highestShortSq.score })}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Filter tabs */}
      <div className="scan-filter-row">
        <div className="scan-filter-dirs">
          {([
            { key: 'all',      label: t('SETUP_SCANNER_FILTER_ALL', { count: readLanded ? rows.length : '…' }) },
            { key: 'LONG_LIQ', label: t('SETUP_SCANNER_FILTER_LONG_HEAVY', { count: countsKnown ? counts.LONG_LIQ : '…' }) },
            { key: 'SHORT_SQ', label: t('SETUP_SCANNER_FILTER_SHORT_HEAVY', { count: countsKnown ? counts.SHORT_SQ : '…' }) },
            { key: 'NEUTRAL',  label: t('SETUP_SCANNER_FILTER_NEUTRAL', { count: countsKnown ? counts.NEUTRAL : '…' }) },
          ] as { key: FilterDir; label: string }[]).map(f => (
            <button
              key={f.key}
              className={`scan-filter-btn${filter === f.key ? ' on' : ''}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button
          className="scan-filter-btn scan-filter-toggle"
          style={strongOnly ? {
            background: 'rgba(251,191,36,0.10)',
            borderColor: 'rgba(251,191,36,0.35)',
            color: 'var(--amber)',
          } : {}}
          aria-pressed={strongOnly}
          onClick={() => setStrongOnly(v => !v)}
        >
          {strongOnly ? t('SETUP_SCANNER_STRONG_ONLY_ACTIVE', { count: strongCount }) : t('SETUP_SCANNER_STRONG_ONLY')}
        </button>
      </div>

      {/* Search */}
      <div style={{ margin: '10px 0 6px' }}>
        <input
          ref={searchRef}
          type="search"
          placeholder={t('SETUP_SCANNER_SEARCH_PLACEHOLDER')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          aria-label={t('SETUP_SCANNER_SEARCH_ARIA')}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '8px 12px',
            borderRadius: 8,
            border: '0.5px solid var(--bdr)',
            background: 'var(--bg1)',
            color: 'var(--txt)',
            fontSize: 'var(--fs-label)',
          }}
        />
      </div>

      {/* Cards */}
      {/* Only once data has arrived (#1185): an empty scan on a cold store used to read as
          "no setups match". The failed-vs-cold half reads `store.pricesFailed` (#1263). */}
      {searchDisplayed.length === 0 && !COINS.some(id => store.coins[id]?.price != null) && (
        store.pricesFailed ? (
          /* FAILED, not slow: nothing is drawn. The "couldn't load prices" sentence is gone (failure-text audit A7); the cards reappear when a price lands. */
          null
        ) : (
          <div className="empty-state"><SkeletonBar width={180} height={13} style={{ margin: '0 auto' }} /></div>
        )
      )}
      {searchDisplayed.length === 0 && COINS.some(id => store.coins[id]?.price != null) && (
        <div style={{ textAlign: 'center', color: 'var(--txt3)', padding: '3rem 0', fontSize: 'var(--fs-label)' }}>
          {search.trim()
            ? t('SETUP_SCANNER_NO_MATCH_SEARCH', { search: search.trim() })
            : strongOnly
              ? t('SETUP_SCANNER_NO_MATCH_STRONG')
              : t('SETUP_SCANNER_NO_MATCH_FILTER')}
          {/* 142ax: the way out is in the message, not a thing to go and find. */}
          {!search.trim() && strongOnly && (
            <div style={{ marginTop: 10 }}>
              <button type="button" data-testid="scanner-show-all" onClick={() => setStrongOnly(false)}
                style={{ minHeight: 44, padding: '0 14px', background: 'none', border: '1px solid var(--bdr)', color: 'var(--accent-2)', fontSize: 'var(--fs-caption)', cursor: 'pointer' }}>
                {t('SETUP_SCANNER_SHOW_ALL')}
              </button>
            </div>
          )}
        </div>
      )}

      <div className="scan-list">
        {searchDisplayed.map((row) => (
          <CoinCard key={row.id} row={row} rank={sorted.indexOf(row) + 1} rsiAnswered={rsiAnswered} />
        ))}
      </div>

      {/* Legend */}
      <div className="scan-legend">
        <div className="scan-legend-title">{t('SETUP_SCANNER_LEGEND_TITLE')}</div>
        <div className="scan-legend-row">
          <span className="scan-legend-dot" style={{ background: '#f87171' }} />
          <span><strong style={{ color: 'var(--red)' }}>{t('SETUP_SCANNER_LEGEND_LONG_LABEL')}</strong> - {t('SETUP_SCANNER_LEGEND_LONG_DESC2')}</span>
        </div>
        <div className="scan-legend-row">
          <span className="scan-legend-dot" style={{ background: '#34d399' }} />
          <span><strong style={{ color: 'var(--green-2)' }}>{t('SETUP_SCANNER_LEGEND_SHORT_LABEL')}</strong> - {t('SETUP_SCANNER_LEGEND_SHORT_DESC2')}</span>
        </div>
        <div className="scan-legend-row">
          <span className="scan-legend-dot" style={{ background: '#606060' }} />
          <span><strong>{t('SETUP_SCANNER_LEGEND_BALANCED_LABEL')}</strong> - {t('SETUP_SCANNER_LEGEND_BALANCED_DESC')}</span>
        </div>
        <div style={{ marginTop: 8, fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
          {t('SETUP_SCANNER_LEGEND_FOOTER')}
        </div>
      </div>
    </div>
  );
}
