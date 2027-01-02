'use client';
import { useState, useEffect } from 'react';
import { useMarket } from '@/lib/marketStore';
import { useLabels } from '@/lib/labels';
import { macroStampDay } from '@/lib/macroStamp';
import { onPageResume } from '@/lib/socketResume';
import { SkeletonBar } from '@/components/Skeleton';
import { useHoldSpace } from '@/lib/useHoldSpace';
import { dateLocale } from '@/lib/dateLocale';

/* A card's place while its quote has not landed: the four lines a real one has, drawn as bars. */
function MacroPlaceholderItem() {
  return (
    <div className="macro-item" aria-hidden="true">
      <SkeletonBar width="30%" height={14} />
      <SkeletonBar width="60%" height={20} />
      <SkeletonBar width="45%" height={20} />
      <SkeletonBar width="70%" height={17} />
    </div>
  );
}

export default function MacroStrip() {
  const { store } = useMarket();
  const { t, locale } = useLabels();
  const [jpyUsd, setJpyUsd] = useState<number | null>(null);
  const [jpyAsOf, setJpyAsOf] = useState<number | null>(null);
  /* The strip is left out until the first quote lands and then pushed the whole page down (QA #115, /correlation CLS 0.22): its space is held for the first 10 s (lib/useHoldSpace.ts). */
  const holdSpace = useHoldSpace(10_000);

  useEffect(() => {
    const load = () =>
      fetch('/api/forex/jpy')
        .then(r => r.json())
        .then((d: { jpy?: number; asOf?: number }) => { if (d?.jpy) { setJpyUsd(d.jpy); setJpyAsOf(typeof d.asOf === 'number' ? d.asOf : null); } })
        .catch(() => {});
    load();
    const timer = setInterval(load, 5 * 60_000);
    const offResume = onPageResume(load);   // back from an idle tab: re-read now, not at the next 5-minute tick (owner sweep 2026-11-18)
    return () => { clearInterval(timer); offResume(); };
  }, []);

  const jpyCol = jpyUsd == null ? 'var(--txt3)'
    : jpyUsd >= 160 ? 'var(--red)'
    : jpyUsd >= 158 ? 'var(--amber)'
    : 'var(--green)';
  const jpySig = jpyUsd == null ? null
    : jpyUsd >= 160 ? { txt: t('MACRO_STRIP_JPY_INTERVENTION'), col: 'var(--red)' }
    : jpyUsd >= 158 ? { txt: t('MACRO_STRIP_JPY_APPROACHING', { level: '158' }), col: 'var(--amber)' }
    : { txt: t('MACRO_STRIP_JPY_CARRY_STABLE'), col: 'var(--green)' };

  const items = [
    {
      label: 'DXY',
      asOf: store.macroAsOf.dxy,
      price: store.dxy,
      chg: store.dxyChg,
      fmt: (v: number) => v.toFixed(2),
      signal: (chg: number) => chg > 0.2 ? { txt: t('MACRO_STRIP_DXY_UP'), col: 'var(--red)' }
                              : chg < -0.2 ? { txt: t('MACRO_STRIP_DXY_DOWN'), col: 'var(--green)' }
                              : { txt: t('MACRO_STRIP_NEUTRAL'), col: 'var(--txt3)' },
    },
    {
      label: t('MACRO_STRIP_SPX_LABEL'),
      asOf: store.macroAsOf.spx,
      price: store.spx,
      chg: store.spxChg,
      fmt: (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 }),
      signal: (chg: number) => chg > 0.3 ? { txt: t('MACRO_STRIP_SPX_UP', { pct: `${Math.abs(chg).toFixed(1)}%` }), col: 'var(--green)' }
                              : chg < -0.5 ? { txt: t('MACRO_STRIP_SPX_DOWN', { pct: `${Math.abs(chg).toFixed(1)}%` }), col: 'var(--red)' }
                              : { txt: t('MACRO_STRIP_NEUTRAL'), col: 'var(--txt3)' },
    },
    {
      label: t('MACRO_STRIP_GOLD'),
      asOf: store.macroAsOf.gold,
      price: store.gold,
      chg: store.goldChg,
      fmt: (v: number) => '$' + v.toLocaleString('en-US', { maximumFractionDigits: 0 }),
      signal: (chg: number) => chg > 0.5 ? { txt: t('MACRO_STRIP_GOLD_UP'), col: 'var(--amber)' }
                              : chg < -0.5 ? { txt: t('MACRO_STRIP_GOLD_DOWN'), col: 'var(--green)' }
                              : { txt: t('MACRO_STRIP_NEUTRAL'), col: 'var(--txt3)' },
    },
  ];

  /* NOTHING TO SHOW: the strip is left out instead of a title over an empty row (failure-text audit A25). It appears when the first quote lands. */
  if (jpyUsd == null && items.every(i => i.price == null)) {
    /* PLACEHOLDER OF THE SAME SIZE: the strip's own box and title, and the four cards it fills with (DXY, SPX, gold, JPY), each with the lines a real one has. When the first 10 s pass with no quote, the box KEEPS its height and says "No data right now" inside it (PM, 2026-12-12): nothing is removed, so nothing below jumps. */
    return (
      <div className="macro-strip" style={{ position: 'relative' }}>
        <div className="macro-strip-title">{t('MACRO_STRIP_TITLE')}</div>
        {!holdSpace && (
          <div role="status" className="hold-nodata" style={{ position: 'absolute', left: 0, right: 0, top: 36, bottom: 0 }}>{t('HOLD_NO_DATA_NOW')}</div>
        )}
        <div className="macro-strip-row" aria-hidden="true" style={{ visibility: holdSpace ? 'visible' : 'hidden' }}>
          {[0, 1, 2, 3].map(i => <MacroPlaceholderItem key={i} />)}
        </div>
      </div>
    );
  }

  return (
    <div className="macro-strip">
      <div className="macro-strip-title">{t('MACRO_STRIP_TITLE')}</div>
      <div className="macro-strip-row">
        {items.map(({ label, asOf, price, chg, fmt, signal }) => {
          /* A quote with no price is left out of the strip, and a missing change is empty: never a dash (owner sweep 2026-11-18). */
          /* ...but while the first 10 s are held, its place is kept: the quotes land one by one and a strip that grows card by card pushed the page down by 250 px in three steps (live-site audit 2026-12-22, #1185: /correlation CLS 0.39 at 390). */
          if (price == null) return holdSpace ? <MacroPlaceholderItem key={label} /> : null;
          const sig = chg != null ? signal(chg) : null;
          /* A value whose own time is old (a weekend, the night) says so: "Fri close", never Friday's number shown as if it were now (#1651). */
          const stampDay = price != null ? macroStampDay(asOf, Date.now(), dateLocale(locale)) : null;
          const stamp = stampDay ? t('MACRO_STRIP_CLOSE_STAMP', { day: stampDay }) : null;
          return (
            <div key={label} className="macro-item">
              <div className="macro-item-label">{label}</div>
              <div className="macro-item-price">
                {fmt(price)}
              </div>
              <div className="macro-item-chg" style={{
                color: chg == null || Math.abs(chg) < 0.005 ? 'var(--txt3)' : chg > 0 ? 'var(--green)' : 'var(--red)',   // a change that rounds to zero is neutral, no sign
              }}>
                {chg != null ? (Math.abs(chg) < 0.005 ? '0.00%' : (chg > 0 ? '+' : '') + chg.toFixed(2) + '%') : ''}
              </div>
              {sig && (
                <div className="macro-item-signal" style={{ color: sig.col }}>{sig.txt}</div>
              )}
              {stamp && <div className="macro-item-stamp" data-testid="macro-stamp" style={{ color: 'var(--txt3)', fontSize: 'var(--fs-caption)' }}>{stamp}</div>}
            </div>
          );
        })}

        {/* JPY carry trade risk indicator (left out until it has a rate) */}
        {jpyUsd == null && holdSpace && <MacroPlaceholderItem />}
        {jpyUsd != null && <div className="macro-item">
          <div className="macro-item-label">USD/JPY</div>
          <div className="macro-item-price" style={{ color: jpyCol }} title={jpyAsOf != null ? new Date(jpyAsOf).toLocaleString(dateLocale(locale)) : undefined}>
            {jpyUsd.toFixed(2)}
          </div>
          {/* ONE LINE, NOT TWO (PM-B61): the tile said 'USD/JPY at 160+' and, under it, 'USD/JPY at or above 160'. The signal line below says it; the first line is gone. */}
          {jpySig && (
            <div className="macro-item-signal" style={{ color: jpySig.col }}>{jpySig.txt}</div>
          )}
          {/* WHY IT MATTERS, only when the level is a warning (PM-B62). */}
          {jpyUsd >= 158 && <div className="macro-item-why">{t('MACRO_STRIP_JPY_WHY')}</div>}
          {/* C5 (PM's review, 2026-12-25): an old quote carries the same date stamp line as its neighbours ("Fri close"), never shown as if it were now. */}
          {(() => {
            const day = jpyAsOf != null ? macroStampDay(jpyAsOf, Date.now(), dateLocale(locale)) : null;
            return day ? <div className="macro-item-stamp" data-testid="macro-stamp" style={{ color: 'var(--txt3)', fontSize: 'var(--fs-caption)' }}>{t('MACRO_STRIP_CLOSE_STAMP', { day })}</div> : null;
          })()}
        </div>}
      </div>
    </div>
  );
}
