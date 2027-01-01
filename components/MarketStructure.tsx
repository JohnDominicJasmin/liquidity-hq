'use client';
import { CLOSE_SKEW_MS, dropFormingBy, msUntilNextClose, endsBeforeJustClosed, LATE_REPEAT_MS } from '@/lib/candles';
import { dateLocale } from '@/lib/dateLocale';
import { wakeWhenOverdue } from '@/lib/candleWake';
import { onBackOnline } from '@/lib/reconnectDelay';
import { fetchQuiet } from '@/lib/fetchQuiet';
import { useState, useEffect, useRef, useCallback } from 'react';
import { CoinId, BINANCE_SYMS, BYBIT_SYMS, venueSymbols } from '@/lib/marketStore';
import { currencyPrefix } from '@/lib/coins';
import { symbolDenominationFactor, binanceKlineSource, arenaPriceUnit } from '@/lib/coins';
import { withAlpha } from '@/lib/color';
import { SkeletonBar } from '@/components/Skeleton';
import { useLabels } from '@/lib/labels';
import { reportShownError } from '@/lib/shownErrors';
import type { LabelKey } from '@/lib/labelKeys';
import { detectStructureSignals, structureState, type PACandle } from '@/lib/priceAction';
import { fetchBybitKlinesRetry } from '@/lib/bybitKlines';

/* ── Types ── */
interface Candle { t: number; o: number; h: number; l: number; c: number; v: number }

export interface StructureEvent {
  type:       'BOS' | 'CHoCH';
  dir:        'bullish' | 'bearish';
  price:      number;   // broken level
  ts:         number;   // candle timestamp
  candlesAgo: number;   // how many 4H candles ago
}

export interface MSData {
  bias:          'BULLISH' | 'BEARISH' | 'RANGING';
  lastEvent:     StructureEvent | null;
  lastSwingHigh: number | null;
  lastSwingLow:  number | null;
  events:        StructureEvent[];  // most recent first
}

/* ── BOS / CHoCH analysis ──────────────────────────────────────────────
   BOS   = price breaks a swing in the SAME direction as current trend  → continuation
   CHoCH = price breaks a swing AGAINST the current trend               → possible reversal

   Delegated to lib/priceAction.ts, which is also what the Arena chart's
   Structure markers, the Telegram structure alerts and the AI prompt context
   all read. This component used to carry a second, independent implementation:
   its own swing detector, its own break walk, and a trend variable set to
   whichever direction the LAST break went. Two consequences, both visible to
   the user:

     1. Breaks were detected at swing points rather than on candle closes, so
        the card and the chart markers disagreed about WHEN structure broke.
     2. Because consecutive breaks alternate direction about half the time,
        deriving trend from the last break labelled roughly half of all events
        CHoCH - the card would call a routine continuation a structure flip,
        including the "STRUCTURE FLIP" tag fed into the AI context, while the
        chart called the same bar a plain BOS.

   One definition now. The card reads differently than it used to: far fewer
   CHoCH labels, and event timing that lines up with the chart markers.
─────────────────────────────────────────────────────────────────────── */
function analyzeStructure(candles: Candle[]): MSData {
  const pa: PACandle[] = candles.map(c => ({
    timestamp: c.t, open: c.o, high: c.h, low: c.l, close: c.c, volume: c.v,
  }));
  const { trend, lastSwingHigh, lastSwingLow } = structureState(pa);
  const bias = trend === 'up' ? 'BULLISH' : trend === 'down' ? 'BEARISH' : 'RANGING';

  // candlesAgo is measured from the breaking candle, which is what the card's
  // "~8h ago" reads off. Signals carry a timestamp rather than an index, so map
  // back through the series once instead of scanning per signal.
  const idxByTs = new Map(candles.map((c, i) => [c.t, i]));

  const events: StructureEvent[] = detectStructureSignals(pa)
    .map(s => ({
      type: (s.kind === 'CHOCH' ? 'CHoCH' : 'BOS') as StructureEvent['type'],
      dir: (s.dir === 'bull' ? 'bullish' : 'bearish') as StructureEvent['dir'],
      // The level that was taken out, not the breaking close - unchanged from
      // what this card displayed before, and what "broken level" means to a
      // reader comparing it against the swing levels shown below it.
      price: s.level,
      ts: s.timestamp,
      candlesAgo: candles.length - 1 - (idxByTs.get(s.timestamp) ?? candles.length - 1),
    }))
    .reverse()      // most recent first
    .slice(0, 5);

  return { bias, lastEvent: events[0] ?? null, lastSwingHigh, lastSwingLow, events };
}

/* ── Candle-age → human time (each candle = 4h) ── */
function fmtAge(candlesAgo: number, t: (k: LabelKey, v?: Record<string, string | number>) => string): string {
  if (candlesAgo === 0) return t('MARKET_STRUCTURE_AGO_CURRENT');
  const h = candlesAgo * 4;
  if (h < 24) return t('MARKET_STRUCTURE_AGO_H', { h });
  const d = Math.floor(h / 24);
  const r = h % 24;
  return r ? t('MARKET_STRUCTURE_AGO_DH', { d, r }) : t('MARKET_STRUCTURE_AGO_D', { d });
}

/* ── Price formatter ──
   The sub-0.01 tiers exist because PEPE and BONK trade around 0.0000027. The
   old floor was 4 decimal places, which rendered every one of those as "$0" -
   invisible until the 1000x Bybit normalisation landed and the real per-token
   price finally reached this function. Significant digits rather than a fixed
   scale, so the same call works for BTC at 64,000 and PEPE at 0.0000027. */
function fmtP(n: number, loc?: string): string {   // row 308: `loc` = the page's language
  if (n >= 10000) return n.toLocaleString(loc, { maximumFractionDigits: 0 });
  if (n >= 100)   return n.toLocaleString(loc, { maximumFractionDigits: 2 });
  if (n >= 1)     return n.toLocaleString(loc, { maximumFractionDigits: 3 });
  if (n >= 0.01)  return n.toLocaleString(loc, { maximumFractionDigits: 4 });
  // toLocaleString caps at 20 fraction digits; significant digits keeps a
  // meaningful number of them regardless of how many leading zeros there are.
  return n.toLocaleString(loc, { maximumSignificantDigits: 4 });
}

/* ── Event colour helpers ── */
function evCol(ev: StructureEvent): string {
  return ev.type === 'CHoCH'
    // Bullish CHoCH used to hardcode the current design's blue (#1a7aff) -
    // the only branch of either helper that wasn't a token, invisible until
    // terminal un-hid this component (#598). --accent takes gold on
    // terminal and the same blue on the current design, so this is a fix
    // for both, not just terminal.
    ? (ev.dir === 'bullish' ? 'var(--accent)' : 'var(--red)')
    : (ev.dir === 'bullish' ? 'var(--green-2)' : 'var(--red)');
}
function evBg(ev: StructureEvent): string {
  return ev.type === 'CHoCH'
    ? (ev.dir === 'bullish' ? withAlpha('var(--accent)', '1a') : 'color-mix(in srgb, var(--red) 10%, transparent)')
    : (ev.dir === 'bullish' ? 'color-mix(in srgb, var(--green-2) 10%, transparent)'  : 'color-mix(in srgb, var(--red) 10%, transparent)');
}

/* ── Component ── */
interface Props { coin: CoinId; onData?: (d: MSData | null) => void }

export default function MarketStructure({ coin, onData }: Props) {
  const { t, locale } = useLabels();
  const [data,    setData]    = useState<MSData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err,     setErr]     = useState('');
  useEffect(() => { if (err) reportShownError('indicators', 'MARKET_STRUCTURE_FAILED', { coin: String(coin).toLowerCase() }); }, [err, coin]);
  const cbRef = useRef(onData);
  useEffect(() => { cbRef.current = onData; }, [onData]);

  /* ONE RUN AT A TIME, FOR ONE COIN (PM's review, 2026-12-25): a slow answer for the previous coin is dropped: only the current coin's run reports. */
  const runRef = useRef(0);
  const load = useCallback(async () => {
    const run = ++runRef.current;
    let ok = false;
    let lastOpen: number | null = null;   // the newest closed candle read (S2: a late venue is read again soon)
    const requestedAt = Date.now();   // row 216: closed as of the request, not of a late answer (a read running when the device fell asleep)
    setLoading(true); setErr('');
    try {
      const binSym = BINANCE_SYMS[coin] as string | undefined;
      /* BYBIT FROM THE UNIVERSE, BINANCE LEFT ON THE EDITORIAL MAP, and the asymmetry is the point
         (#1263). Bybit is the primary here and `venueSymbols` covers all 462, so a non-core coin now
         gets data. The Binance call below is `source=binance` - SPOT - and the universe has no
         spot-verified column: `venueSymbols().binance` is a FUTURES symbol, which the spot allowlist
         refuses by design (#2127). Passing it would manufacture a request that can never succeed and
         call it a fallback, which is the `SPXUSDT` defect the klines route documents. So a non-core
         coin is served by Bybit and simply has no spot fallback, exactly as `fet` has none today. */
      const bytSym = venueSymbols(coin).bybit as string | undefined;
      let candles: Candle[];

      if (binSym) {
        const r = await fetchQuiet(`/api/market/klines?source=${binanceKlineSource(coin)}&symbol=${binSym}&interval=4h&limit=100`);
        if (!r.ok) throw new Error('Binance 4H fetch failed');
        const raw = await r.json() as (string | number)[][];
        /* IN THE ARENA'S PRICE UNIT (PM, 2026-11-20, QA on #2706: the card and the AI context quoted per-token swings beside a per-1000 price): per-token first (the symbol's own denomination), then the coin's Arena unit (arenaPriceUnit, lib/coins.ts). 1 for ordinary coins. */
        const bf = symbolDenominationFactor(binSym) * arenaPriceUnit(coin);
        candles = raw.map(k => ({ t: +k[0], o: +k[1] * bf, h: +k[2] * bf, l: +k[3] * bf, c: +k[4] * bf, v: +k[5] }));
      } else if (bytSym) {
        // #1080: retry shared with every other Bybit-klines caller (see
        // lib/bybitKlines.ts). Exhaustion throws into this function's
        // existing catch, same as the old !r.ok check did - the error state
        // below already surfaces it.
        const d = await fetchBybitKlinesRetry(bytSym, '240', 100, { attemptTimeoutMs: 15_000 });
        if (d === null) throw new Error('Bybit klines failed after retry');
        // Per-1000 quoting on 1000PEPEUSDT / 1000BONKUSDT. This card prints the
        // broken level and both swing levels as dollar prices, so without the
        // factor they read 1000x against the ticker right above them.
        const pf = symbolDenominationFactor(bytSym) * arenaPriceUnit(coin);   // per-token, then the Arena's unit (1000x coins quote the chart's unit)
        candles = [...(d.result?.list ?? [])].reverse().map(k => ({
          t: +k[0], o: +k[1] * pf, h: +k[2] * pf, l: +k[3] * pf, c: +k[4] * pf, v: +k[5],
        }));
      } else {
        throw new Error('No data source for ' + coin);
      }

      if (run !== runRef.current) return null;
      /* closed 4h candles only (PM's review, 2026-12-25): a break on the forming candle can undo itself */
      const closedBars = dropFormingBy(candles, k => k.t, 4 * 3_600_000, requestedAt - CLOSE_SKEW_MS);
      const ms = analyzeStructure(closedBars);
      lastOpen = closedBars.length ? closedBars[closedBars.length - 1].t : null;
      setData(ms);
      cbRef.current?.(ms);
      ok = true;
    } catch (e) {
      if (run !== runRef.current) return null;
      setErr(e instanceof Error ? e.message : 'Failed');
      cbRef.current?.(null);
    } finally {
      if (run === runRef.current) setLoading(false);
    }
    return ok ? { lastOpen } : null;
  }, [coin]);

  /* Fetch on coin change, then again at each 4h CLOSE plus the settle time (R8, PM's review 2026-12-25), not 4 h after the page opened; a failed read is tried
     again within a minute. An answer of an older run is ignored by runRef in load. */
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    /* ROW 216: when the timer was due and whether a read is running (lib/candleWake.ts); one read at a time, and runRef in load drops an older answer. */
    let dueAt: number | null = null;
    let running = false;
    /* ROW 355: whether the last read failed, so the browser's "online" wakes a read at once instead of at the minute */
    let lastFailed = false;
    const tick = async () => {
      if (running || stopped) return;
      running = true;
      if (timer) { clearTimeout(timer); timer = undefined; }
      dueAt = null;
      /* Row 216: `running` is cleared even if load throws unexpectedly, so a wake-up can always read again. load ends: fetchQuiet gives Binance 20 s,
         the Bybit fallback three tries of 15 s. */
      let read: Awaited<ReturnType<typeof load>> = null;
      try { read = await load(); } finally { running = false; }
      if (stopped) return;
      lastFailed = read == null;
      // S2 (PM's review of #3584): a read that ended before the 4h candle that just closed (the venue is late) is read again soon, as the two signal hooks do.
      const late = read != null && endsBeforeJustClosed(read.lastOpen, 4 * 3_600_000, Date.now() - CLOSE_SKEW_MS);
      const wait = read == null ? 60_000 : late ? LATE_REPEAT_MS : msUntilNextClose(4 * 3_600_000, Date.now()) + CLOSE_SKEW_MS + 1_000;
      dueAt = Date.now() + wait;
      timer = setTimeout(tick, wait);
    };
    void tick();
    /* ROW 216: a timer that a sleep froze is woken: past its due time (a 4h candle has closed) the structure is read again at once. */
    const offWake = wakeWhenOverdue(() => dueAt, () => { void tick(); });
    const offOnline = onBackOnline(() => { if (lastFailed) void tick(); });   // row 355: back online after a failed read, read at once
    return () => { stopped = true; offWake(); offOnline(); if (timer) clearTimeout(timer); runRef.current++; };
  }, [load]);

  /* ── Loading skeleton ── */
  if (loading && !data) {
    return (
      <div className="ms-card" role="status" aria-live="polite">
        <span className="sr-only">{t('MARKET_STRUCTURE_LOADING_SR')}</span>
        <div className="ms-header">
          <span className="ms-title">{t('MARKET_STRUCTURE_TITLE')}</span>
          <SkeletonBar width={50} height={11} radius={4} />
        </div>
        <div className="ms-last-event">
          <SkeletonBar width={72} height={18} radius={5} />
          <SkeletonBar width={60} height={14} radius={3} />
        </div>
        <div className="ms-levels">
          <SkeletonBar width={70} height={14} radius={3} />
          <SkeletonBar width={70} height={14} radius={3} />
        </div>
      </div>
    );
  }

  /* ── Error state ── */
  if (err && !data) {
    return (
      <div className="ms-card">
        <div className="ms-header">
          <span className="ms-title">{t('MARKET_STRUCTURE_TITLE')}</span>
          {/* ROW 355 (OWNER-RULES 30): no "try again" with nothing to press; the panel reads again by itself (within a minute, at once when back online) */}
          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('STRATEGY_PANEL_RETRYING')}</span>
        </div>
      </div>
    );
  }

  const d  = data!;
  const le = d.lastEvent;
  const biasCol = d.bias === 'BULLISH' ? 'var(--green-2)' : d.bias === 'BEARISH' ? 'var(--red)' : 'var(--txt3)';

  return (
    <div className="ms-card">

      {/* ── Header: title + bias ── */}
      <div className="ms-header">
        <span className="ms-title">{t('MARKET_STRUCTURE_TITLE')}</span>
        <span className="ms-bias" style={{ color: biasCol }}>{d.bias}</span>
      </div>

      {/* ── Last event ── */}
      {le && (
        <div className="ms-last-event" style={{ borderColor: withAlpha(evCol(le), '33'), background: evBg(le) }}>
          {/* #644, owner's ruling: the event badges paint a FLAT --bg1 rather
             than a tint of their own colour, so the text is not sitting on a
             wash of itself. All six states then clear AA - 8.21/5.24/7.19
             dark, 6.09/6.65/5.12 light - and the direction colour survives,
             which is what the alternatives cost.
             Inline rather than CSS because the background is an inline
             style; a stylesheet rule would lose to it without !important,
             the specificity trap #629 and #630 both hit from opposite
             directions. */}
          <span className="ms-ev-badge" style={{ background: 'var(--bg1)', color: evCol(le), border: `0.5px solid ${withAlpha(evCol(le), '44')}` }}>
            {/* The direction is in the NAME, not only the glyph (#968). Without it a
                      screen reader gets "BOS" or "CHoCH" and no direction at all -
                      worse than the Math.abs sites in #944, which at least left a
                      magnitude. `le.dir` is already the English word, so this needs
                      no new copy. */}
                  <span aria-label={`${le.type} ${le.dir}`}>
                    {le.type} <span className="ms-dir-glyph" aria-hidden="true">{le.dir === 'bullish' ? '▲' : '▼'}</span>
                  </span>
          </span>
          <span className="ms-ev-price">{currencyPrefix(coin)}{fmtP(le.price, dateLocale(locale))}</span>
          <span className="ms-ev-ago">{fmtAge(le.candlesAgo, t)}</span>
          {le.type === 'CHoCH' && (
            <span style={{ fontSize: 'var(--fs-caption)', color: evCol(le), fontWeight: 700, marginLeft: 4 }}>{t('MARKET_STRUCTURE_FLIP_TAG')}</span>
          )}
        </div>
      )}

      {/* ── Key swing levels ── */}
      <div className="ms-levels">
        {d.lastSwingHigh != null && (
          <div className="ms-level">
            <span className="ms-level-lbl">{t('MARKET_STRUCTURE_SWING_HIGH_LABEL')}</span>
            <span className="ms-level-val" style={{ color: 'var(--red)' }}>{currencyPrefix(coin)}{fmtP(d.lastSwingHigh, dateLocale(locale))}</span>
          </div>
        )}
        {d.lastSwingLow != null && (
          <div className="ms-level">
            <span className="ms-level-lbl">{t('MARKET_STRUCTURE_SWING_LOW_LABEL')}</span>
            <span className="ms-level-val" style={{ color: 'var(--green-2)' }}>{currencyPrefix(coin)}{fmtP(d.lastSwingLow, dateLocale(locale))}</span>
          </div>
        )}
      </div>

      {/* ── Recent event history (skip the first since it's already shown above) ── */}
      {d.events.length > 1 && (
        <div className="ms-history">
          {d.events.slice(1, 5).map((ev, i) => (
            <div key={i} className="ms-hist-row">
              <span className="ms-hist-badge" style={{ background: 'var(--bg1)', color: evCol(ev) }}>
                <span aria-label={`${ev.type} ${ev.dir}`}>
                    {ev.type} <span className="ms-dir-glyph" aria-hidden="true">{ev.dir === 'bullish' ? '▲' : '▼'}</span>
                  </span>
              </span>
              <span className="ms-hist-price">{currencyPrefix(coin)}{fmtP(ev.price, dateLocale(locale))}</span>
              <span className="ms-hist-ago">{fmtAge(ev.candlesAgo, t)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="ms-footer">
        {t('MARKET_STRUCTURE_FOOTER')}
      </div>
    </div>
  );
}
