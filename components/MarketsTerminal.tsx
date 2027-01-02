'use client';
import LivePrice from '@/components/LivePrice';
import FeedDownNotice from '@/components/FeedDownNotice';
import { useState, useMemo, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { fundingBandOf } from '@/lib/fundingBands';
import { useMarket, COINS, COIN_DEC, fmtPrice, computeCoinHealth } from '@/lib/marketStore';
import type { CoinId } from '@/lib/marketStore';
import { coinBadgeColor } from '@/lib/coinBadge';
import { withAlpha } from '@/lib/color';
import Sparkline24h from '@/components/Sparkline24h';
import Tip from '@/components/Tip';
import { MemoCoinIcon as CoinIcon } from '@/components/CoinIcon';
import { SkeletonBar } from '@/components/Skeleton';
import { useLabels } from '@/lib/labels';
import { coinMatches } from '@/lib/coinSearch';
import { healthGradeA11y } from '@/lib/healthGradeA11y';
import type { LabelKey } from '@/lib/labelKeys';
import DataAge from './DataAge';
import PageHintLine from './PageHintLine';

type SortKey = 'volume' | 'change' | 'grade' | 'signal' | 'name';

/* The phone form of a signal (PM audit 2026-11-17: "New buy… opening" was cut at 390 px). Same facts in fewer words; the full text stays in the tooltip and on wider screens. */
const SIGNAL_SHORT: Partial<Record<LabelKey, LabelKey>> = {
  MARKETS_SIGNAL_LONGS_OVERCROWDED: 'MARKETS_SIGNAL_LONGS_OVERCROWDED_SHORT',
  MARKETS_SIGNAL_SHORTS_SQUEEZED: 'MARKETS_SIGNAL_SHORTS_SQUEEZED_SHORT',
  MARKETS_SIGNAL_SMART_BUYERS: 'MARKETS_SIGNAL_SMART_BUYERS_SHORT',
  MARKETS_SIGNAL_SMART_SELLERS: 'MARKETS_SIGNAL_SMART_SELLERS_SHORT',
  MARKETS_SIGNAL_NEW_BUYERS: 'MARKETS_SIGNAL_NEW_BUYERS_SHORT',
  MARKETS_SIGNAL_NEW_SELLERS: 'MARKETS_SIGNAL_NEW_SELLERS_SHORT',
};

function topSignal(d: ReturnType<typeof useMarket>['store']['coins'][CoinId]): { key: LabelKey | null; col: string; pct?: string } {
  if (!d) return { key: null, col: 'var(--txt-dim)' };
  if (d.fundingRate != null) {
    const fr = d.fundingRate * 100;
    // The one funding band set (lib/fundingBands.ts): only the heavy bands, +0.05% / -0.03%, are a signal here.
    const pct = (fr >= 0 ? '+' : '−') + Math.abs(fr).toFixed(2) + '%';
    const fb = fundingBandOf(d.fundingRate);
    if (fb === 'heavyPos') return { key: 'MARKETS_SIGNAL_LONGS_OVERCROWDED', col: 'var(--red)', pct };
    if (fb === 'heavyNeg') return { key: 'MARKETS_SIGNAL_SHORTS_SQUEEZED', col: 'var(--green-2)', pct };
  }
  if (d.cvdDivergence === 'bullish') return { key: 'MARKETS_SIGNAL_SMART_BUYERS', col: 'var(--green-2)' };
  if (d.cvdDivergence === 'bearish') return { key: 'MARKETS_SIGNAL_SMART_SELLERS', col: 'var(--red)' };
  if (d.oiTrend === 'strong_up')   return { key: 'MARKETS_SIGNAL_NEW_BUYERS', col: 'var(--green-2)' };
  if (d.oiTrend === 'strong_down') return { key: 'MARKETS_SIGNAL_NEW_SELLERS', col: 'var(--red)' };
  if (d.oiTrend === 'weak_up')     return { key: 'MARKETS_SIGNAL_SHORT_COVERING', col: 'var(--amber)' };
  if (d.oiTrend === 'weak_down')   return { key: 'MARKETS_SIGNAL_LONGS_EXITING', col: 'var(--txt-dim)' };
  /* NO DERIVATIVES READ AT ALL FOR THIS COIN is not "no signal": the cell stays empty (failure-text audit A3/A4). "No signal" is only said for a coin whose inputs arrived and are quiet. */
  if (d.fundingRate == null && d.oi == null && d.oiTrend == null && d.cvdDivergence == null) return { key: null, col: 'var(--txt-dim)' };
  return { key: 'MARKETS_SIGNAL_NONE', col: 'var(--txt-dim)' };
}

const SORT_LABEL_KEYS: Record<SortKey, LabelKey> = {
  volume: 'MARKETS_SORT_VOLUME', change: 'MARKETS_SORT_CHANGE', grade: 'MARKETS_SORT_GRADE',
  signal: 'MARKETS_SORT_SIGNAL', name: 'MARKETS_SORT_NAME',
};

const SIGNAL_RANK = (key: LabelKey | null): number | null => {
  if (key === null) return null;
  if (key === 'MARKETS_SIGNAL_SMART_BUYERS' || key === 'MARKETS_SIGNAL_NEW_BUYERS' || key === 'MARKETS_SIGNAL_SHORTS_SQUEEZED') return 0;
  if (key === 'MARKETS_SIGNAL_SHORT_COVERING') return 1;
  if (key === 'MARKETS_SIGNAL_LONGS_EXITING') return 2;
  if (key === 'MARKETS_SIGNAL_NONE') return 3;
  return 4;   // smart sellers, new sellers, longs overcrowded
};
const GRADE_ORDER: Record<string, number> = { A: 0, B: 1, C: 2, D: 3, F: 4, '-': 5 };
const PAGE_SIZE = 20;
/* The grade column is 66 px, not 48 (#1185, QA/PM at 1280): its head is the word GRADE plus the 24 px info icon, and at 48 px the icon touched COIN. The two 1fr columns give the 18 px back. */
const ROW_COLS = '66px 1fr 40px 96px 58px 92px 1fr';

const VIEW_KEY = 'lhq_markets_view';

export default function MarketsTerminal() {
  const { t } = useLabels();
  const { store, selectCoin } = useMarket();
  const router = useRouter();
  /* The skeleton ends when ANY of three things is true, not only when the socket status changes: a price has arrived from any source (REST also fills the store), or every price source
     has failed (`pricesFailed`, set by the REST backup). Keyed on the socket status alone it stayed up for as long as the socket stayed 'Connecting...', which is for ever when the socket is
     blocked and the backup also cannot answer (QA page-load run, /markets stuck at 15 s). OWNER-RULES 21. */
  const anyPrice = COINS.some(id => Number.isFinite(store.coins[id]?.price));
  const wsReady = store.wsStatus !== 'Connecting...' || anyPrice || store.pricesFailed;
  const [query, setQuery]   = useState('');
  const [sort, setSort]     = useState<SortKey>('volume');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(0);

  const rows = useMemo(() => {
    const filtered = COINS.filter(id => coinMatches(id, query));
    return filtered.sort((a, b) => {
      const da = store.coins[a];
      const db = store.coins[b];
      let cmp = 0;
      /* UNKNOWN SORTS LAST IN BOTH DIRECTIONS (S6). A coin with no volume or change read was sorted as 0, so by change (descending) it landed between the gainers and the losers and by volume (ascending) it came first. */
      if (sort === 'volume' || sort === 'change') {
        const num = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
        const x = num(sort === 'volume' ? da?.vol24 : da?.change);
        const y = num(sort === 'volume' ? db?.vol24 : db?.change);
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        cmp = x - y;
      }
      if (sort === 'name')   cmp = a.localeCompare(b);
      if (sort === 'grade') {
        /* NO DATA SORTS LAST IN BOTH DIRECTIONS (S5). A coin with no price is graded F (label 'No data'), so reversed it came FIRST among the F's, ahead of coins that were actually graded. Unknown is decided before the direction is applied, like volume and change above. */
        const ha = computeCoinHealth(da, a), hb = computeCoinHealth(db, b);
        /* A PARTIAL READ HAS NO LETTER TO SORT BY (path 12 hunt): it sorts with the unknown, last in both directions. */
        const unknownA = !ha.hasData || ha.partial, unknownB = !hb.hasData || hb.partial;
        if (unknownA || unknownB) return unknownA === unknownB ? 0 : unknownA ? 1 : -1;
        const ga = ha.grade;
        const gb = hb.grade;
        cmp = (GRADE_ORDER[ga] ?? 5) - (GRADE_ORDER[gb] ?? 5);
      }
      if (sort === 'signal') {
        /* BY WHAT THE SIGNAL SAYS (#1651 scanners hunt): bullish, then short covering, then longs exiting, then no signal, then bearish; a coin with no derivatives read at all sorts last in both directions. Colour alone tied "Short covering", "Longs exiting" and "No signal". */
        const ra = SIGNAL_RANK(topSignal(da).key), rb = SIGNAL_RANK(topSignal(db).key);
        if (ra === null || rb === null) return ra === rb ? 0 : ra === null ? 1 : -1;
        cmp = ra - rb;
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [store.coins, query, sort, sortAsc]);

  /* 142cl: the search, sort and page are where they were left after opening a coin and coming back (this tab only). A new search or sort still starts at page one. */
  const viewKept = useRef(false);
  useEffect(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? 'null') as { query?: string; sort?: SortKey; sortAsc?: boolean; page?: number } | null;
      if (!v) return;
      setQuery(v.query ?? ''); setSort(v.sort ?? 'volume'); setSortAsc(v.sortAsc === true); setPage(v.page ?? 0);
    } catch { /* storage blocked or unreadable: the default view */ }
  }, []);
  useEffect(() => {
    // The first pass holds the defaults, before the kept view has been applied.
    if (!viewKept.current) { viewKept.current = true; return; }
    try { sessionStorage.setItem(VIEW_KEY, JSON.stringify({ query, sort, sortAsc, page })); } catch { /* storage blocked */ }
  }, [query, sort, sortAsc, page]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pageSafe  = Math.min(page, pageCount - 1);
  const pageRows  = rows.slice(pageSafe * PAGE_SIZE, pageSafe * PAGE_SIZE + PAGE_SIZE);
  const rangeStart = rows.length === 0 ? 0 : pageSafe * PAGE_SIZE + 1;
  const rangeEnd   = Math.min(rows.length, pageSafe * PAGE_SIZE + PAGE_SIZE);

  const liveCount = COINS.filter(id => Number.isFinite(store.coins[id]?.price)).length;
  /* THE COUNTS IN THE HEADER ARE NOT ZERO BEFORE ANY PRICE HAS ARRIVED (bounty PM-B15, unknown is not zero): until the first price they read "…", the same mark the 1h figures use while a read runs. */
  const countText = (n: number): string | number => (anyPrice ? n : '…');
  const bullCount = COINS.filter(id => topSignal(store.coins[id]).col === 'var(--green-2)').length;
  const bearCount = COINS.filter(id => topSignal(store.coins[id]).col === 'var(--red)').length;
  /* NOTHING QUALIFIES (#1185, PM 2026-11-17): when prices are in but no coin has a derivatives signal, the Signal column is a wall of "No signal". Say it once in a banner, and on a phone drop the column (and its second row) instead of repeating it forty times. */
  /* EVERY PRICE SOURCE FAILED AND NOTHING EVER ARRIVED: the table, its legend and the counts are left out instead of printing a failure sentence (failure-text audit A1, owner order 2026-11-19). It comes back by itself the moment any price lands. */
  const feedDown = wsReady && !anyPrice && store.pricesFailed;
  const noSignals = liveCount > 0 && COINS.every(id => topSignal(store.coins[id]).key === 'MARKETS_SIGNAL_NONE');

  function handleSort(key: SortKey) {
    setPage(0);
    if (sort === key) setSortAsc(v => !v);
    /* THE FIRST CLICK ON A NEW COLUMN SORTS THE USEFUL WAY (S5). Every column started descending, which put grade F (and every no-data coin, graded F) first, bearish rows first, and Name from Z to A. Name, Grade (best first) and Signal
       (bullish first) start ascending in their own order; Volume and Change start with the largest. */
    else { setSort(key); setSortAsc(key === 'name' || key === 'grade' || key === 'signal'); }
  }

  function goToArena(id: CoinId) {
    selectCoin(id);
    router.push(`/arena?coin=${id}`);
  }

  /* GRADE_STYLE DELETED (#926). It was a SECOND grade-to-colour mapping,
     local to this file, and it disagreed with the canonical one in
     computeCoinHealth on every single grade:

                 canonical            this table
       A         --amber   gold       --green-2  green
       B         --green-2 green      --accent-2 blue
       C         --txt2    gray       --amber    gold
       D         --orange  orange     --red      red
       F         --txt2    gray       --red      red     <- same as D

     Two defects, not one. D and F rendered IDENTICALLY here, so the two
     worst grades were indistinguishable. And the ladder was shifted by one
     against /dashboard, so gold meant "A" on one screen and "C" on the
     other - a user comparing coins across two screens read contradictory
     signals from the same colour.

     Now reads health.color, the value /dashboard and /arena already use.
     C and F sharing --txt2 there is deliberate and documented at
     lib/marketStore.ts:395 - the letter separates them, not the ink. */

  return (
    <>
      <style>{`
        .mkt-mono { font-family: var(--font-mono), monospace; }
        .mkt-row { transition: background 0.1s; }
        .mkt-row:hover { background: rgba(255,255,255,0.03) !important; }
        .mkt-sort-btn { transition: color 0.15s, border-color 0.15s, background 0.15s; }
        .mkt-page-btn { transition: color 0.15s, border-color 0.15s, background 0.15s; }
      `}</style>

      <div style={{ maxWidth: 860, margin: '0 auto', padding: '0 12px 80px' }}>

        {/* Header */}
        <div className="mkt-top" style={{
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '12px 0 10px',
          borderBottom: '0.5px solid var(--bdr)',
          marginBottom: 12, position: 'sticky', top: 52,
          background: 'var(--bg)', zIndex: 10,
        }}>
          <div>
            {/* THE ONE HEADING (bounty PM-B19): the page name was printed three times (a hidden heading, this title and the header's screen name), and a Back button went to wherever the reader had been. This title is now the page's h1; navigation is the nav's job. */}
            <h1 style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--txt)', margin: 0 }}>
              {t('MARKETS_PAGE_TITLE')}
            </h1>
            {!feedDown && (
              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 1 }}>
                {t('MARKETS_COINS_LIVE_SUFFIX', { count: countText(liveCount) })}
              </div>
            )}
            {!feedDown && <DataAge style={{ marginTop: 1 }} />}
          </div>
          {!feedDown && (
            <div className="mkt-mono mkt-counts" style={{ marginLeft: 'auto', display: 'flex', gap: 14, fontSize: 'var(--fs-caption)' }}>
              <span style={{ color: 'var(--green-2)' }}>{t('MARKETS_BULLISH_COUNT', { count: countText(bullCount) })}</span>
              <span style={{ color: 'var(--red)' }}>{t('MARKETS_BEARISH_COUNT', { count: countText(bearCount) })}</span>
              <span style={{ color: 'var(--txt3)' }}>{t('MARKETS_NEUTRAL_COUNT', { count: countText(Math.max(0, liveCount - bullCount - bearCount)) })}</span>
            </div>
          )}
        </div>

        {/* Search + Sort */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
          <input
            value={query}
            onChange={e => { setQuery(e.target.value); setPage(0); }}
            placeholder={t('MARKETS_SEARCH_PLACEHOLDER')}
            style={{
              flex: 1, minWidth: 120,
              background: 'var(--bg1)', border: '0.5px solid var(--bdr)',
              borderRadius: 0, padding: '7px 12px',
              fontSize: 'var(--fs-caption)', color: 'var(--txt)',
            }}
          />
          {(['volume', 'change', 'grade', 'signal', 'name'] as SortKey[]).map(key => (
            <button
              key={key}
              className="mkt-sort-btn"
              onClick={() => handleSort(key)}
              style={{
                padding: '6px 12px', fontSize: 'var(--fs-caption)',
                border: 'none',
                borderRadius: 0,
                background: 'transparent',
                textDecoration: sort === key ? 'underline' : 'none',
                textUnderlineOffset: 4,
                color: sort === key ? 'var(--accent-2)' : 'var(--txt3)',
                cursor: 'pointer',
              }}
            >
              {t(SORT_LABEL_KEYS[key])} {sort === key ? (sortAsc ? '↑' : '↓') : ''}
            </button>
          ))}
        </div>

        {/* THE ONE-LINE PAGE TIP, ABOVE THE TABLE, NAMING THE TWO COLUMNS A NEW CUSTOMER CANNOT READ (#1185 PIC-1, owner picture option B): the same line, close and replay link Arena, Scanner, Journal and Alerts carry, read with the columns in view. */}
        {!feedDown && <PageHintLine pageKey="markets" body={t('MARKETS_HINT_BODY')} />}

        {/* THE LETTERS HAVE WORDS HERE TOO (#1185, PM 2026-11-17): the same one-line legend /dashboard carries, so the Grade column is readable without the tooltip. */}
        {!feedDown && (
          <div className="csb2-grade-legend" data-testid="mkt-grade-legend">
            {(['A', 'B', 'C', 'D', 'F'] as const).map(g => <span key={g}><strong style={{ color: 'var(--txt2)' }}>{g}</strong> {t(`COIN_HEALTH_GRADE_${g}` as const)}</span>)}
          </div>
        )}

        {/* Column headers */}
        {noSignals && <div role="status" className="mkt-no-signals" data-testid="mkt-no-signals">{t('MARKETS_NO_SIGNALS_BANNER')}</div>}
        {!feedDown && <div className={`mkt-mono mkt-hdr-row${noSignals ? ' mkt-nosig' : ''}`} style={{
          display: 'grid',
          gridTemplateColumns: ROW_COLS,
          padding: '0 10px 6px',
          fontSize: 'var(--fs-micro)', fontWeight: 700,
          color: 'var(--txt3)',
          borderBottom: '0.5px solid var(--bdr)', marginBottom: 2,
        }}>
          <div>
            <Tip width={250} text={t('MARKETS_GRADE_TIP2')}>{t('MARKETS_GRADE_COL_LABEL')}</Tip>
          </div>
          <div className="mkt-coin-cell" style={{ paddingLeft: 10 }}>{t('MARKETS_COIN_COL_LABEL')}</div>
          <div className="mkt-col-spark" />
          <div style={{ textAlign: 'right' }}>{t('MARKETS_PRICE_COL_LABEL')}</div>
          <div style={{ textAlign: 'right' }}>{t('MARKETS_24H_COL_LABEL')}</div>
          <div className="mkt-col-pressure" style={{ paddingLeft: 16 }}>
            <Tip width={250} text={t('MARKETS_PRESSURE_TIP')}>{t('MARKETS_PRESSURE_COL_LABEL')}</Tip>
          </div>
          <div style={{ paddingLeft: 12 }}>
            <Tip width={250} text={t('MARKETS_SIGNAL_TIP')}>{t('MARKETS_SIGNAL_COL_LABEL')}</Tip>
          </div>
        </div>}

        {/* Rows */}
        {!wsReady ? (
          <div role="status" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px' }}>
            <span className="sr-only">{t('MARKETS_LOADING_SR')}</span>
            {Array.from({ length: 10 }).map((_, i) => (
              <SkeletonBar key={i} height={40} radius={0} style={{ opacity: 1 - i * 0.06 }} />
            ))}
          </div>
        ) : feedDown ? <FeedDownNotice /> : pageRows.map(id => {
          const d      = store.coins[id];
          const dec    = COIN_DEC[id] ?? 2;
          /* AN UNKNOWN CHANGE IS NOT ZERO (#1651): `?? 0` drew a coin with no quote as a real +0.00%. Null stays null and the cell stays empty. */
          const chg    = d?.change ?? null;
          const up     = chg != null && chg >= 0;
          const health = computeCoinHealth(d, id);
          const sig    = topSignal(d);
          /* #1494 class: null, not 50. This one also PRINTS the number - a coin with no taker data read
             "50% buy" in plain text beside a half-filled bar, which is not a weaker claim than a real
             reading, it is the same claim. Unknown now shows '-', as price and signal already do. */
          const tbp    = d?.takerBuyRatio != null ? Math.round(d.takerBuyRatio * 100) : null;
          const barCol = tbp == null ? '#555' : tbp >= 55 ? 'var(--green-2)' : tbp <= 45 ? 'var(--red)' : '#555';
          const badgeCol = coinBadgeColor(id);

          return (
            <div
              key={id}
              className={`mkt-row${noSignals ? ' mkt-nosig' : ''}`}
              onClick={() => goToArena(id)}
              style={{
                display: 'grid',
                gridTemplateColumns: ROW_COLS,
                alignItems: 'center',
                padding: '8px 10px',
                /* THE ROW LINE IS DRAWN (#1185): at rgba .03 it was invisible, so the only line under a row was the buy-pressure accent below, whose width is the buy share - which read as a divider stopping at about half the table. The accent stays as an accent over a full line. */
                borderBottom: '0.5px solid var(--bdr)',
                cursor: 'pointer',
                position: 'relative',
              }}
            >
              {/* Grade */}
              {/* A COIN WITH NO PRICE HAS NO GRADE: the chip is left out instead of drawing the worst letter, F, for "not measured" (failure-text audit A2). */}
              {health.hasData ? (
                <div {...healthGradeA11y(health.grade, health.labelKey, t)} style={{
                  width: 22, height: 22, borderRadius: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 'var(--fs-caption)', fontWeight: 800,
                  color: health.color,
                  fontFamily: 'var(--font-mono), monospace',
                }}>
                  {health.partial ? '-' : health.grade}
                </div>
              ) : <div />}

              {/* Coin badge + name */}
              <div className="mkt-coin-cell" style={{ paddingLeft: 10, display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <CoinIcon coin={id} size={18} color={badgeCol} bg={withAlpha(badgeCol, '24')} />
                {/* THE COIN NAME IS THE CONTROL, not the row (#943).

                    The row keeps its onClick so a mouse still hits anywhere,
                    but the keyboard path is this button. A row-as-button was
                    the obvious shape and is the wrong one: its accessible name
                    is the whole row read out - "BTC 64,213 -2.34% smart buyers"
                    - which is reachable and unusable, and it puts one tab stop
                    on every row of a fifty-row table.

                    stopPropagation because the row's own handler would
                    otherwise fire a second time for the same gesture. */}
                <button
                  type="button"
                  className="mkt-row-btn"
                  onClick={e => { e.stopPropagation(); goToArena(id); }}
                >
                  {id.toUpperCase()}
                </button>
              </div>

              {/* Sparkline */}
              <div className="mkt-col-spark" style={{ display: 'flex', justifyContent: 'center' }}>
                <Sparkline24h coin={id} width={34} height={14} />
              </div>

              {/* Price */}
              <div className={`mkt-mono mkt-price${d?.price && ('$' + fmtPrice(d.price, dec)).length > 9 ? ' mkt-price-long' : ''}${d?.price ? '' : ' mkt-price-gap'}`} style={{ textAlign: 'right', fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt2)' }}>
                {/* A MISSING QUOTE (#1651, PM, owner's "no failing data" order 2026-11-19): an ellipsis while the first read is still coming; once it is not coming the cell is EMPTY (a blank, not "No data"). Prod: bonk, pepe and xau carry no taker-buy ratio in the market snapshot, so the pressure cell said "No data" on those rows. */}
                {d?.price ? <LivePrice value={d.price} text={'$' + fmtPrice(d.price, dec)} resetKey={id} coin={id} /> : store.scannerFeed.universe === 'pending' ? '…' : ' '}
              </div>

              {/* Change */}
              <div className="mkt-mono" style={{
                textAlign: 'right', fontSize: 'var(--fs-caption)', fontWeight: 700,
                color: up ? 'var(--green-2)' : 'var(--red)',
              }}>
                {chg != null ? (up ? '+' : '') + chg.toFixed(2) + '%' : null}
              </div>

              {/* Pressure bar */}
              <div className="mkt-col-pressure" style={{ paddingLeft: 16, paddingRight: 8 }}>
                <div style={{ height: 3, background: 'rgba(255,255,255,0.06)', borderRadius: 0 }}>
                  <div style={{ height: '100%', width: (tbp ?? 0) + '%', background: barCol, borderRadius: 0 }} />
                </div>
                <div className="mkt-mono" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 2 }}>
                  {tbp == null ? (store.scannerFeed.universe === 'pending' ? '…' : ' ') : t('MARKETS_BUY_PCT_SUFFIX', { pct: tbp })}
                </div>
              </div>

              {/* Signal */}
              <div className="mkt-signal" title={sig.key ? t(sig.key, { pct: sig.pct ?? '' }) : undefined} style={{
                paddingLeft: 12, fontSize: 'var(--fs-caption)',
                color: sig.col === 'var(--txt-dim)' ? 'var(--txt3)' : sig.col,
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              }}>
                {sig.key ? (
                  <>
                    <span className="mkt-sig-full">{t(sig.key, { pct: sig.pct ?? '' })}</span>
                    <span className="mkt-sig-short">{t(SIGNAL_SHORT[sig.key] ?? sig.key, { pct: sig.pct ?? '' })}</span>
                  </>
                ) : null}
              </div>

              {/* Bottom accent line = buy pressure */}
              <div className="mkt-accent" style={{
                position: 'absolute', bottom: 0, left: 0,
                width: (tbp ?? 0) + '%', height: 1,
                background: barCol, opacity: 0.2,
              }} />
            </div>
          );
        })}

        {rows.length === 0 && !feedDown && (
          <div style={{ padding: '32px 10px', textAlign: 'center', fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
            {t('MARKETS_NO_MATCH', { query })}
          </div>
        )}

        {/* Pagination */}
        {rows.length > 0 && !feedDown && (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            gap: 10, flexWrap: 'wrap', padding: '14px 10px 0', marginTop: 4,
            borderTop: '0.5px solid var(--bdr)',
          }}>
            <span className="mkt-mono" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
              {t('MARKETS_RANGE_OF', { start: rangeStart, end: rangeEnd, total: rows.length })}
            </span>
            {/* 4 px APART, AS BEFORE (row 330, PM: the look stays): each button's touch box (globals.css, .mkt-page-btn::after) is 44 px high and reaches 2 px, half this gap, past each side, so neighbours never overlap. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                className="mkt-page-btn"
                onClick={() => setPage(p => Math.max(0, p - 1))}
                disabled={pageSafe === 0}
                style={{
                  padding: '5px 10px', fontSize: 'var(--fs-caption)', borderRadius: 0,
                  border: '0.5px solid var(--bdr)', background: 'transparent',
                  color: pageSafe === 0 ? 'var(--txt3)' : 'var(--txt2)',
                  cursor: pageSafe === 0 ? 'default' : 'pointer', opacity: pageSafe === 0 ? 0.4 : 1,
                }}
              >
                {t('MARKETS_PREV_BUTTON')}
              </button>
              {Array.from({ length: pageCount }, (_, i) => i).map(i => (
                <button
                  key={i}
                  className="mkt-page-btn"
                  onClick={() => setPage(i)}
                  style={{
                    width: 26, height: 26, fontSize: 'var(--fs-caption)', fontWeight: 700, borderRadius: 0,
                    border: `0.5px solid ${i === pageSafe ? 'var(--accent-bdr)' : 'var(--bdr)'}`,
                    /* --accent-solid and --on-accent, not --accent and '#fff' (#775).
                         A filled control belongs on --accent-solid, and the
                         pairing matters: --on-accent alone does not rescue
                         --accent, because it IS white in the current design
                         where --accent measures 3.98. Same change as
                         TradeJournal's history pagination. */
                      background: i === pageSafe ? 'var(--accent-solid)' : 'transparent',
                    color: i === pageSafe ? 'var(--on-accent)' : 'var(--txt3)',
                    cursor: 'pointer',
                  }}
                >
                  {i + 1}
                </button>
              ))}
              <button
                className="mkt-page-btn"
                onClick={() => setPage(p => Math.min(pageCount - 1, p + 1))}
                disabled={pageSafe >= pageCount - 1}
                style={{
                  padding: '5px 10px', fontSize: 'var(--fs-caption)', borderRadius: 0,
                  border: '0.5px solid var(--bdr)', background: 'transparent',
                  color: pageSafe >= pageCount - 1 ? 'var(--txt3)' : 'var(--txt2)',
                  cursor: pageSafe >= pageCount - 1 ? 'default' : 'pointer', opacity: pageSafe >= pageCount - 1 ? 0.4 : 1,
                }}
              >
                {t('MARKETS_NEXT_BUTTON2')}
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
