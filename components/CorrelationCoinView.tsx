'use client';
/* THE CORRELATION PAGE, ONE COIN AT A TIME (owner-approved picture, .work/correlation-new-ui, 28 Dec 2026; built exactly to it).
 * Pick a coin and a range: every other coin is a dot placed by how closely it moved, the five most and least alike are listed with a bar, every coin
 * can be listed, the colour grid of every pair and the closest pairs in the market sit beside it (open on a wide screen, folded on a phone).
 * The phone grid carries no names to scroll away (row 248): a square is tapped to read its pair.
 * The states the picture does not show (loading, every read failed, too few coins to compare, no prices for the picked coin) are one plain line in
 * the same style, with a button only where there is something to do. Prices are read by lib/useCorrelationReturns.ts (the old page's rules). */
import { useEffect, useMemo, useRef, useState } from 'react';
import styles from './CorrelationCoinView.module.css';
import { COINS, COIN_LABELS, type CoinId } from '@/lib/marketStore';
import { pearsonByTime } from '@/lib/correlationMath';
import { useLabels } from '@/lib/labels';
import { dateLocale } from '@/lib/dateLocale';
import { useKeptChoice } from '@/lib/useKeptChoice';
import type { LabelKey } from '@/lib/labelKeys';
import { CORRELATION_RANGES, useCorrelationReturns, type CorrelationRangeKey } from '@/lib/useCorrelationReturns';

const RANGE_KEYS = CORRELATION_RANGES.map(r => r.key);
const RANGE_LABEL: Record<CorrelationRangeKey, LabelKey> = { '24h': 'CORRELATION_RANGE_24H', '7d': 'CORRELATION_RANGE_7D', '30d': 'CORRELATION_RANGE_30D' };
const RANGE_SAY: Record<CorrelationRangeKey, LabelKey> = { '24h': 'CORR_SAY_RANGE_24H', '7d': 'CORR_SAY_RANGE_7D', '30d': 'CORR_SAY_RANGE_30D' };
/** fewer coins than this to compare with the picked one is "too few to say how it moves" */
const MIN_COMPARED = 5;
/** the page shows before every coin is read once the picked one and this many coins have prices */
const EARLY_COINS = 40;

/** a correlation as the picture prints it: two decimals, a true minus sign */
const fmt = (r: number) => (r < 0 ? '−' : '') + Math.abs(r).toFixed(2);
/** the picture's colour for a value: green (or red below zero) mixed into the bar track, stronger the closer the link */
const tint = (r: number) => `color-mix(in oklab, var(--cv-${r < 0 ? 'red' : 'green'}) ${Math.round(18 + Math.min(1, Math.abs(r) / 0.9) * 82)}%, var(--cv-rest))`;
const label = (id: CoinId) => COIN_LABELS[id] ?? id.toUpperCase();

interface Row { id: CoinId; r: number }
interface Pair { a: CoinId; b: CoinId; r: number }

export default function CorrelationCoinView() {
  const { t, locale } = useLabels();
  const [rangeKey, setRangeKey] = useKeptChoice<CorrelationRangeKey>('corr-range', '7d', RANGE_KEYS);
  const [sel, setSel] = useKeptChoice<CoinId>('corr-coin', COINS[0], COINS);
  const { rets, loading, reading, settled, allFailed, readAt, retry } = useCorrelationReturns(rangeKey);
  const [hot, setHot] = useState<CoinId | null>(null);
  const [cell, setCell] = useState<[CoinId, CoinId] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [wide, setWide] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);
  const [pairsOpen, setPairsOpen] = useState(false);
  const [themeTick, setThemeTick] = useState(0);
  const plotRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLCanvasElement>(null);
  const [plotW, setPlotW] = useState(0);
  const [gridW, setGridW] = useState(0);

  /* the pair values, worked out once per set of returns */
  const corr = useMemo(() => {
    const m = new Map<string, number>();
    for (let i = 0; i < COINS.length; i++) for (let j = i + 1; j < COINS.length; j++) {
      const a = rets[COINS[i]], b = rets[COINS[j]];
      if (!a || !b) continue;
      const r = pearsonByTime(a, b);   // only on the candle times both coins have (row 250)
      if (r != null && Number.isFinite(r)) m.set(`${COINS[i]}|${COINS[j]}`, r);
    }
    return m;
  }, [rets]);
  const at = (a: CoinId, b: CoinId): number | null => {
    if (a === b) return null;
    const ia = COINS.indexOf(a), ib = COINS.indexOf(b);
    return corr.get(ia < ib ? `${a}|${b}` : `${b}|${a}`) ?? null;
  };

  const list: Row[] = COINS.filter(id => id !== sel).map(id => ({ id, r: at(sel, id) })).filter((o): o is Row => o.r != null).sort((x, y) => y.r - x.r);
  const avg = list.length ? list.reduce((s, o) => s + o.r, 0) / list.length : null;
  const haveSel = !!rets[sel];
  const withData = COINS.filter(id => rets[id]).length;
  /* which state the coin side is in (the grid and the pairs are market-wide and show whenever there are pairs) */
  /* THE PAGE SHOWS ONCE THE PICKED COIN AND MOST OF THE REST ARE IN (PM 2026-12-28): one slow coin used to hold everything back for up to 10 s; with the
     picked coin and at least EARLY_COINS of the 50 read, the page shows and the note says how many have prices while the rest arrive. Try again
     shows the loading line while it reads. */
  const early = haveSel && withData >= EARLY_COINS;
  const state: 'loading' | 'failed' | 'missing' | 'few' | 'ready' =
    allFailed ? (reading ? 'loading' : 'failed') : loading && !early ? 'loading' : !haveSel ? 'missing' : list.length < MIN_COMPARED ? 'few' : 'ready';
  const marketShown = !allFailed && (!loading || withData >= EARLY_COINS);

  const pairs = useMemo(() => {
    const out: Pair[] = [];
    corr.forEach((r, k) => { const [a, b] = k.split('|') as [CoinId, CoinId]; out.push({ a, b, r }); });
    return out.filter(p => p.r > 0).sort((x, y) => y.r - x.r);   // a pair below zero is not close (PM)
  }, [corr]);

  /* wide screen: both boxes open and not foldable; a phone or tablet starts folded */
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 980px)');
    const apply = () => { setWide(mq.matches); if (mq.matches) { setGridOpen(true); setPairsOpen(true); } };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  /* the canvas reads the theme's colours: redraw when the theme changes */
  useEffect(() => {
    const mo = new MutationObserver(() => setThemeTick(n => n + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  /* the plot and the grid are laid out on their own widths */
  useEffect(() => {
    /* the grid is laid out on its BOX's width (the canvas itself may be narrower once squares are capped at 28 px) */
    const ro = new ResizeObserver(() => { setPlotW(plotRef.current?.clientWidth ?? 0); setGridW(gridRef.current?.parentElement?.clientWidth ?? 0); });
    if (plotRef.current) ro.observe(plotRef.current);
    if (gridRef.current?.parentElement) ro.observe(gridRef.current.parentElement);
    return () => ro.disconnect();
  }, [state, gridOpen]);

  const pick = (id: CoinId) => {
    setSel(id); setHot(null); setCell(null);
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  /* ---- the dots: one per coin, stacked in columns by value (the picture's layout) ---- */
  const dots = (() => {
    if (!plotW || !list.length) return { dots: [] as Array<Row & { x: number; y: number; s: number }>, h: 96, neg: false };
    const neg = list[list.length - 1].r < 0, lo = neg ? -1 : 0, bin = neg ? 0.1 : 0.05, n = Math.round((1 - lo) / bin), cw = plotW / n, H = 172;
    const g: Record<number, Row[]> = {};
    list.forEach(o => { const b = Math.min(n - 1, Math.max(0, Math.floor((o.r - lo) / bin))); (g[b] ??= []).push(o); });
    const mx = Math.max(...Object.values(g).map(a => a.length)), per = Math.max(1, Math.ceil(mx / Math.floor(H / Math.min(15, cw)))), s = Math.min(15, cw / per);
    const out: Array<Row & { x: number; y: number; s: number }> = [];
    for (const b in g) [...g[b]].reverse().forEach((o, k) => { const c = per > 1 ? k % per : 0, r = per > 1 ? Math.floor(k / per) : k; out.push({ ...o, x: +b * cw + (cw - s * per) / 2 + c * s, y: r * s, s: s - 2 }); });
    return { dots: out, h: Math.max(96, Math.ceil(mx / per) * s + 6), neg };
  })();

  const plotClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), X = e.clientX - r.left, Y = r.bottom - e.clientY;
    let best = Infinity, id: CoinId | null = null;
    for (const d of dots.dots) { const q = (d.x + d.s / 2 - X) ** 2 + (d.y + d.s / 2 - Y) ** 2; if (q < best) { best = q; id = d.id; } }
    setHot(id);
  };
  const plotKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const s = e.key === 'ArrowRight' ? -1 : e.key === 'ArrowLeft' ? 1 : 0;
    if (!s || !list.length) return;
    e.preventDefault();
    const k = list.findIndex(o => o.id === hot);
    setHot(list[k < 0 ? 0 : Math.min(list.length - 1, Math.max(0, k + s))].id);
  };

  /* ---- the grid: every coin with prices, the picked one first, then by how alike it is ---- */
  const order: CoinId[] = haveSel ? [sel, ...list.map(o => o.id), ...COINS.filter(id => id !== sel && rets[id] && !list.some(o => o.id === id))] : COINS.filter(id => rets[id]);
  /* a square is at most 28 px (PM: with few coins the grid was four giant squares); the grid then ends where it ends */
  const big = gridW > 700, gpad = big ? 64 : 0, gs = order.length ? Math.min(28, (gridW - gpad) / order.length) : 0;
  useEffect(() => {
    const c = gridRef.current;
    if (!c || !gridW || !gridOpen || !order.length) return;
    const h = gpad + gs * order.length, k = window.devicePixelRatio || 1;
    const gw = gpad + gs * order.length;
    c.style.height = `${h}px`; c.style.width = `${gw}px`; c.width = gw * k; c.height = h * k;
    const x = c.getContext('2d');
    if (!x) return;
    x.scale(k, k);
    const probe = document.createElement('i');
    c.parentElement!.append(probe);
    const css = (v: string) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
    const G = css('--cv-green'), R = css('--cv-red'), Z = css('--cv-rest'), T = css('--cv-soft'), I = css('--cv-ink'), A = css('--cv-gold');
    const font = getComputedStyle(c).fontFamily;
    probe.remove();
    x.font = `500 ${Math.min(12, gs * 0.8)}px ${font}`;
    order.forEach((a, i) => {
      order.forEach((b, j) => {
        const v = at(a, b), X = gpad + j * gs, Y = gpad + i * gs, q = big ? 1 : 0.4;
        x.globalAlpha = 1; x.fillStyle = a === b ? A : Z; x.fillRect(X, Y, gs - q, gs - q);
        if (v != null) { x.globalAlpha = Math.min(1, Math.abs(v) / 0.95) ** 1.6; x.fillStyle = v < 0 ? R : G; x.fillRect(X, Y, gs - q, gs - q); }
      });
      x.globalAlpha = 1;
      if (big) {
        const on = cell && (cell[0] === a || cell[1] === a);
        x.fillStyle = on ? I : T; x.textAlign = 'right'; x.textBaseline = 'middle';
        x.fillText(label(a), gpad - 6, gpad + i * gs + gs / 2);
        x.save(); x.translate(gpad + i * gs + gs / 2, gpad - 6); x.rotate(-Math.PI / 2); x.textAlign = 'left'; x.fillText(label(a), 0, 0); x.restore();
      }
    });
    if (cell) { const i = order.indexOf(cell[0]), j = order.indexOf(cell[1]); if (i >= 0 && j >= 0) { x.strokeStyle = I; x.lineWidth = 2; x.strokeRect(gpad + j * gs, gpad + i * gs, gs - 1, gs - 1); } }
  });   // drawn after every render: the canvas is the page's own picture of the current state (cheap: about 2,500 squares)

  const gridPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), j = Math.floor((e.clientX - r.left - gpad) / gs), i = Math.floor((e.clientY - r.top - gpad) / gs);
    if (i >= 0 && j >= 0 && i < order.length && j < order.length && (!cell || cell[0] !== order[i] || cell[1] !== order[j])) setCell([order[i], order[j]]);
  };
  const gridKey = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    const m = ({ ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowUp: [-1, 0], ArrowDown: [1, 0] } as Record<string, [number, number]>)[e.key];
    if (!m || !order.length) return;
    e.preventDefault();
    const c = cell ?? [order[0], order[0]];
    setCell([0, 1].map(k => order[Math.min(order.length - 1, Math.max(0, order.indexOf(c[k]) + m[k]))]) as [CoinId, CoinId]);
  };
  void themeTick;   // a theme change re-renders, and the canvas effect above redraws with the new colours

  const row = (o: { key: string; name: string; r: number; onPick: () => void; aria: string }) => (
    <button key={o.key} className={styles.row} onClick={o.onPick} aria-label={o.aria}>
      <span>{o.name}</span><span>{fmt(o.r)}</span>
      <i className={styles.bar} style={{ ['--w' as string]: `${Math.abs(o.r) * 100}%`, ['--c' as string]: tint(o.r) }} />
    </button>
  );
  const coinRow = (o: Row) => row({ key: o.id, name: label(o.id), r: o.r, onPick: () => pick(o.id), aria: t('CORR_ROW_ARIA', { name: label(o.id), value: fmt(o.r), coin: label(o.id) }) });
  /* HOW CLOSELY, NOT HOW MANY (PM, item L 13): the word comes from the average correlation, so it says how closely coins moved, never a share of coins. Same cuts. */
  const word: LabelKey | null = avg == null ? null : avg < 0.30 ? 'CORR_SAY_LITTLE' : avg < 0.55 ? 'CORR_SAY_PARTLY' : avg < 0.75 ? 'CORR_SAY_MOSTLY' : 'CORR_SAY_CLOSELY';
  const hotV = hot ? at(sel, hot) : null;
  const cellV = cell && cell[0] !== cell[1] ? at(cell[0], cell[1]) : null;
  const n = label(sel);

  return (
    <div className={styles.root}>
      <div className={styles.wide}>
        <section>
          <div className={styles.top}>
            <h1 className={styles.title}>
              {t('CORR_MOVES_WITH')}{' '}
              <span className={styles.pick}>
                <span>{n}</span>
                <svg viewBox="0 0 13 9" aria-hidden="true"><path d="M1.5 1.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
                <select aria-label={t('CORR_COIN_PICK_ARIA')} value={sel} onChange={e => pick(e.target.value as CoinId)}>
                  {COINS.map(id => <option key={id} value={id}>{label(id)}</option>)}
                </select>
              </span>
            </h1>
            <div className={styles.range} role="group" aria-label={t('CORR_RANGE_ARIA')}>
              {RANGE_KEYS.map(k => <button key={k} aria-pressed={rangeKey === k} onClick={() => { setRangeKey(k); setHot(null); setCell(null); }}>{t(RANGE_LABEL[k])}</button>)}
            </div>
          </div>

          {state === 'ready' && avg != null && word && <>
            <p className={styles.say}><b>{t(word, { coin: n })}</b> {t(RANGE_SAY[rangeKey])} {t('CORR_SAY_AVG', { avg: fmt(avg) })}</p>
            <div ref={plotRef} className={styles.plot} style={{ height: dots.h }} tabIndex={0} role="listbox" aria-label={t('CORR_PLOT_ARIA')} aria-activedescendant={hot ? `cv-dot-${hot}` : undefined} onClick={plotClick} onKeyDown={plotKey}>
              {dots.neg && <div className={styles.zero} style={{ left: '50%' }} />}
              {dots.dots.map(d => <div key={d.id} id={`cv-dot-${d.id}`} role="option" aria-selected={hot === d.id} aria-label={`${label(d.id)} ${fmt(d.r)}`} className={`${styles.dot}${hot === d.id ? ` ${styles.dotOn}` : ''}`} style={{ left: d.x, bottom: d.y, width: d.s, height: d.s, background: tint(d.r) }} />)}
            </div>
            <div className={styles.axis}>
              {dots.neg && <span>{t('CORR_AXIS_OPPOSITE')}</span>}<span>{t('CORR_AXIS_NONE')}</span><span>{t('CORR_AXIS_SAME')}</span>
            </div>
            <p className={styles.read} aria-live="polite">
              {hot && hotV != null ? <><b>{label(hot)}</b> {t('CORR_DOT_READ', { value: fmt(hotV), coin: n })}</> : <span className={styles.hint}>{t('CORR_DOT_HINT')}</span>}
            </p>
            <div className={styles.lists}>
              <div><h2 className={styles.h2}>{t('CORR_MOST_ALIKE')}</h2>{list.slice(0, 5).map(coinRow)}</div>
              {/* NO COIN IN BOTH LISTS (row 329): with fewer than ten coins compared, the least-alike list takes only the coins the most-alike list did not; with five or fewer it has none and is left out, heading included. */}
              {list.length > 5 && <div><h2 className={styles.h2}>{t('CORR_LEAST_ALIKE')}</h2>{list.slice(Math.max(5, list.length - 5)).reverse().map(coinRow)}</div>}
            </div>
            <button className={styles.more} aria-expanded={showAll} onClick={() => setShowAll(v => !v)}>{showAll ? t('CORR_SHOW_FEWER') : t('CORR_SHOW_ALL', { n: list.length })}</button>
            {showAll && <div className={styles.all}>{list.map(coinRow)}</div>}
          </>}

          {state === 'loading' && <div className={styles.state} role="status"><p>{t('CORR_LOADING', { n: settled, m: COINS.length })}</p></div>}
          {state === 'failed' && <div className={styles.state} role="alert">
            <p>{t('CORRELATION_LOAD_FAILED')}</p>
            <button className={styles.stateBtn} onClick={retry}>{t('COMMON_TRY_AGAIN')}</button>
          </div>}
          {state === 'missing' && <div className={styles.state}><p><b>{t('CORR_MISSING_TITLE', { coin: n })}</b> {t('CORR_MISSING_BODY')}</p></div>}
          {state === 'few' && <div className={styles.state}><p><b>{t('CORR_FEW_TITLE', { coin: n })}</b> {t('CORR_FEW_BODY', { n: list.length, m: COINS.length - 1 })}</p></div>}
        </section>

        {marketShown && corr.size > 0 && <section className={styles.right}>
          <details className={styles.box} open={gridOpen} onToggle={e => { if (!wide) setGridOpen((e.currentTarget as HTMLDetailsElement).open); }}>
            <summary tabIndex={wide ? -1 : 0}>{t('CORR_GRID_TITLE')}</summary>
            <div>
              <canvas ref={gridRef} tabIndex={0} role="application" aria-label={t('CORR_GRID_ARIA')} aria-describedby="cv-grid-read" onPointerMove={gridPoint} onPointerDown={gridPoint} onKeyDown={gridKey} />
              <p id="cv-grid-read" className={styles.read} aria-live="polite">
                {cell && cellV != null ? <><b>{t('CORR_PAIR_NAME', { a: label(cell[0]), b: label(cell[1]) })}</b> {fmt(cellV)}</> : <span className={styles.hint}>{t(big ? 'CORR_GRID_HINT_POINT' : 'CORR_GRID_HINT_TAP')}</span>}
              </p>
            </div>
          </details>
          {/* no pair above zero: the box is left out, heading included */}
          {pairs.length > 0 && <details className={styles.box} open={pairsOpen} onToggle={e => { if (!wide) setPairsOpen((e.currentTarget as HTMLDetailsElement).open); }}>
            <summary tabIndex={wide ? -1 : 0}>{t('CORR_PAIRS_TITLE')}</summary>
            <div className={styles.pairs}>
              {pairs.slice(0, 5).map(p => row({ key: `${p.a}|${p.b}`, name: t('CORR_PAIR_NAME', { a: label(p.a), b: label(p.b) }), r: p.r, onPick: () => pick(p.a), aria: t('CORR_ROW_ARIA', { name: t('CORR_PAIR_NAME', { a: label(p.a), b: label(p.b) }), value: fmt(p.r), coin: label(p.a) }) }))}
            </div>
          </details>}
        </section>}
      </div>
      {readAt != null && !allFailed && state !== 'loading' && <p className={styles.note}>
        {t('CORR_PRICES_READ', { time: new Date(readAt).toLocaleString(dateLocale(locale), { dateStyle: 'medium', timeStyle: 'short' }) })}
        {withData < COINS.length && <> {t('CORR_COINS_READ', { n: withData, m: COINS.length })}</>}
      </p>}
    </div>
  );
}
