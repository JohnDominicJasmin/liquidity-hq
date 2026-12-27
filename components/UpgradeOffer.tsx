'use client';
/* The top of /upgrade (#1630, the approved picture of 25 Dec 2026; heading and chart read approved by the owner 27 Dec): title, one line, the two
 * plans as rows (yearly first, monthly picked), one button that says the price, the founding line, the trust line; on the right (below on a phone)
 * a real Arena chart with an example AI read played over it once. Picking a row changes the button's price; nothing is bought until the button is
 * pressed. Every price comes from the server's quote (lib/usePriceQuote.ts). */
import { useEffect, useRef } from 'react';
import Image from 'next/image';
import { useLabels } from '@/lib/labels';
import { FOUNDING_SEATS, PRICES, usd, type BillingPeriod } from '@/lib/pricing';
import type { PageQuote } from '@/lib/usePriceQuote';

/* THE PICTURE AND WHAT IS READ FROM IT, IN ONE PLACE (PM, 27 Dec). Every number below is measured from this exact picture: BTC 1h, last candle
   20 Dec 2026 00:00 UTC, close 46,958. If the picture is ever taken again (chart labels in the site's font, bug list row 195), the numbers, the date
   and the highlight positions here change WITH it, or the page shows a read of a chart it does not show. The picture is 1120 x 860 (the slot's width
   at 2x) and the page shows its top 1120 x 650. Highlight positions are in the picture's own pixels (the SVG uses its viewBox). */
const CHART_SRC = '/upgrade/arena-chart.webp';
const CHART_W = 1120, CHART_H = 860;
const DEMO = {
  at: Date.UTC(2026, 11, 20),        // the last candle's day (UTC, the chart's own day), named in the caption
  trend: { above: 3, of: 4 },         // price is above 3 of the 4 trend lines
  resistance: [46921, 47043],         // the gold zone, y 88 to 108
  support: [46075, 46320],            // the green zone, y 206 to 246
  needs: 47043,                       // a 1h close above the top of the resistance zone (the gold line at y 88)
  resistanceBox: { y: 88, h: 20 },
  supportBox: { y: 206, h: 40 },
  needsY: 88,
  trendPath: 'M-1 368L23 378L47 388L72 394L96 399L120 404L144 411L168 421L192 428L217 435L241 444L265 456L289 457L313 448L338 439L362 427L386 414L410 403L434 395L458 381L483 374L507 368L531 354L555 329L579 310L603 291L628 274L652 257L676 240L700 223L724 211L748 199L773 187L797 175L821 164L845 153L869 143L893 135L918 129L942 128L966 128L990 126L1014 124L1038 118L1063 113L1087 111L1111 110',
} as const;
/* Numbers and the date in the page's language, with ONE fixed form per language so the server and the browser write the same text (no hydration
   mismatch): English as "20 December" and "46,921". */
const DEMO_INTL: Record<string, string> = { en: 'en-GB', ko: 'ko', zh: 'zh', ru: 'ru', ar: 'ar-u-nu-latn' };

interface Props {
  quote: PageQuote & { reload: () => void };
  period: BillingPeriod;
  onPeriod: (p: BillingPeriod) => void;
  onBuy: () => void;
  /** The button can be pressed (auth and plan are known, the prices are in, a plan can be opened for the picked period, nothing is loading). */
  canBuy: boolean;
  /** Shown instead of the button's label while the checkout is being asked for. */
  busyLabel?: string | null;
  /** One line under the button: the price changed, or the checkout could not open. */
  alert?: string | null;
  /** The trial line, when a trial is running. */
  trialLine?: string | null;
}

/* U2 (PM): until the server has answered, the space of an amount is kept but nothing is shown, so no price jumps to another. */
/* U8: blank figure spaces (the width of digits), never a hidden "$000" a search engine could read as a price. */
const HOLD = <span aria-hidden="true">{'\u2007\u2007\u2007\u2007'}</span>;

/* THE EXAMPLE READ, PLAYED ONCE (owner, 27 Dec). CSS only (app/globals.css .uo-demo): it starts by itself from the first paint, so a computer with
   the chart in view needs no script and sees no flash, and it ends in the finished read. The picture is never hidden: a cover in the page's colour
   slides off it. This script only does two things: if less than 40% of it is on screen when the page wakes (a phone), it puts it back to the start
   while nobody sees it (.wait) and lets it play once 40% is visible; and "Play again" restarts it. Never in a loop. Screen readers read the finished
   panel once ("AI is reading the chart" is hidden from them, nothing is announced). */
function ChartDemo() {
  const { t, locale } = useLabels();
  const box = useRef<HTMLDivElement>(null);
  const restart = () => {
    const el = box.current;
    if (!el) return;
    el.classList.add('wait');
    void el.offsetWidth;   // the held start is applied before the animations come back, so they all start again from the top
    el.classList.remove('wait');
  };
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let first = true;
    const io = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      if (!e) return;
      if (first) {
        first = false;
        if (e.intersectionRatio >= 0.4) { io.disconnect(); return; }   // on screen already: the running animation is left alone
        el.classList.add('wait');
        return;
      }
      if (e.intersectionRatio >= 0.4) { el.classList.remove('wait'); io.disconnect(); }
    }, { threshold: [0, 0.4] });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const loc = DEMO_INTL[locale] ?? 'en-GB';
  const n = (v: number) => new Intl.NumberFormat(loc, { maximumFractionDigits: 0 }).format(v);
  const date = new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(DEMO.at);
  return (
    <div className="uo-shot uo-demo" ref={box} data-testid="upgrade-demo">
      <div className="uo-pic">
        <Image src={CHART_SRC} width={CHART_W} height={CHART_H} alt={t('UPGRADE_OFFER_CHART_ALT')} sizes="(max-width: 900px) 100vw, 560px" priority />
        <div className="uo-cover" aria-hidden="true" />
        {/* Drawn over a picture that is dark in both themes, so its colours are fixed rather than the theme's. */}
        <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} aria-hidden="true" focusable="false">
          <rect className="uo-hl uo-z1" x="0" y={DEMO.resistanceBox.y} width={CHART_W} height={DEMO.resistanceBox.h} fill="#d8a627" opacity=".5" />
          <rect className="uo-hl uo-z2" x="0" y={DEMO.supportBox.y} width={CHART_W} height={DEMO.supportBox.h} fill="#34d399" opacity=".3" />
          <path className="uo-trend" pathLength={1} fill="none" stroke="#f2f2f3" strokeWidth="5" strokeLinejoin="round" d={DEMO.trendPath} />
          <line className="uo-hl uo-need" x1="0" x2={CHART_W} y1={DEMO.needsY} y2={DEMO.needsY} stroke="#d8a627" strokeWidth="4" />
        </svg>
      </div>
      <div className="uo-read">
        <p className="uo-state">
          <span className="uo-busy" aria-hidden="true">{t('UPGRADE_DEMO_BUSY')}</span>
          <span className="uo-done">{t('UPGRADE_DEMO_DONE')}</span>
        </p>
        <dl>
          <div className="uo-r uo-r1"><dt>{t('UPGRADE_DEMO_TREND')}</dt><dd>{t('UPGRADE_DEMO_TREND_VALUE', { n: DEMO.trend.above, m: DEMO.trend.of })}</dd></div>
          <div className="uo-r uo-r2"><dt>{t('UPGRADE_DEMO_RESISTANCE')}</dt><dd>{t('UPGRADE_DEMO_RESISTANCE_VALUE', { low: n(DEMO.resistance[0]), high: n(DEMO.resistance[1]) })}</dd></div>
          <div className="uo-r uo-r3"><dt>{t('UPGRADE_DEMO_SUPPORT')}</dt><dd>{t('UPGRADE_DEMO_SUPPORT_VALUE', { low: n(DEMO.support[0]), high: n(DEMO.support[1]) })}</dd></div>
          <div className="uo-r uo-r4"><dt>{t('UPGRADE_DEMO_NEEDS')}</dt><dd>{t('UPGRADE_DEMO_NEEDS_VALUE', { price: n(DEMO.needs) })}</dd></div>
        </dl>
      </div>
      <div className="uo-under">
        <span>{t('UPGRADE_DEMO_CAPTION', { date })}</span>
        <button type="button" className="uo-again" onClick={restart} data-testid="upgrade-demo-again">{t('UPGRADE_DEMO_AGAIN')}</button>
      </div>
    </div>
  );
}

export default function UpgradeOffer({ quote, period, onPeriod, onBuy, canBuy, busyLabel, alert, trialLine }: Props) {
  const { t } = useLabels();
  const ready = quote.status === 'ready';
  const founding = ready && (quote.monthly?.tier === 'founding' || quote.annual?.tier === 'founding');
  const shown = quote[period];
  const rows: Array<{ p: BillingPeriod; name: string; save?: string; per: string }> = [
    { p: 'annual', name: t('UPGRADE_OFFER_YEARLY'), save: t('UPGRADE_OFFER_YEARLY_SAVE'), per: t('UPGRADE_OFFER_PER_YEAR') },
    { p: 'monthly', name: t('UPGRADE_OFFER_MONTHLY'), per: t('UPGRADE_OFFER_PER_MONTH') },
  ];
  const ctaKey = period === 'annual' ? 'UPGRADE_OFFER_CTA_YEARLY' : 'UPGRADE_OFFER_CTA_MONTHLY';
  /* The button's sentence with the price in its place; before the prices are in, the price's space is held and the button cannot be pressed. */
  const ctaParts = t(ctaKey, { price: '\u0000' }).split('\u0000');
  return (
    <div className="uo-top">
      <div>
        <h1 className="uo-title">{t('UPGRADE_OFFER_TITLE')}</h1>
        <p className="uo-sub">{t('UPGRADE_OFFER_SUB')}</p>
        {trialLine && <p className="uo-trial" data-testid="upgrade-trial-line">{trialLine}</p>}
        {/* U5 (PM): real radio inputs, so the arrow keys move between the two plans; drawn as rows. */}
        <fieldset className="uo-plans" aria-busy={quote.status === 'loading'}>
          <legend className="sr-only">{t('UPGRADE_OFFER_PLANS_LEGEND')}</legend>
          {rows.map(r => {
            const q = quote[r.p];
            return (
              <label key={r.p} className={`uo-plan${period === r.p ? ' on' : ''}`} data-testid={`upgrade-plan-${r.p}`} data-tier={q?.tier ?? ''}>
                <input type="radio" name="upgrade-period" value={r.p} checked={period === r.p} onChange={() => onPeriod(r.p)} disabled={!!busyLabel} className="sr-only" />
                <span className="uo-dot" aria-hidden="true" />
                <span className="uo-name">{r.name}{r.save && <span className="uo-save">{r.save}</span>}</span>
                <span className="uo-amt">{q ? usd(q.usd) : HOLD}<span className="uo-per">{r.per}</span></span>
              </label>
            );
          })}
        </fieldset>
        <button type="button" className="uo-go" data-testid="upgrade-buy" onClick={onBuy} disabled={!canBuy || !!busyLabel || !shown} aria-busy={!!busyLabel}>
          {busyLabel ?? <>{ctaParts[0]}{shown ? usd(shown.usd) : HOLD}{ctaParts.slice(1).join('')}</>}
        </button>
        {quote.status === 'failed' && (
          <p className="uo-alert" role="alert" data-testid="upgrade-prices-failed">
            {t('UPGRADE_OFFER_PRICES_FAILED')}{' '}
            <button type="button" className="uo-retry" onClick={quote.reload}>{t('UPGRADE_OFFER_RETRY')}</button>
          </p>
        )}
        {alert && <p className="uo-alert" role="alert" data-testid="upgrade-offer-alert">{alert}</p>}
        {/* The founding note (PM, 25 Dec): shown WHOLE only while a founding place is free, from the server's own count. "Your price stays the same"
            is promised to the first 50 members only (the Terms: everyone else may see a later price change), so the standard price shows no note at all
            (PM, 26 Dec). Before the server has answered, its room is held, hidden, so the page does not move when the founding price arrives. */}
        {(founding || !ready) && <p className="uo-note" data-testid="upgrade-founding-note" data-founding={founding ? '1' : '0'} aria-hidden={ready ? undefined : true} style={ready ? undefined : { visibility: 'hidden' }}>
          <b>{t('UPGRADE_OFFER_FOUNDING_LEAD', { seats: FOUNDING_SEATS })}</b>{' '}
          {t('UPGRADE_OFFER_PRICE_STAYS')}
          {' '}{t('UPGRADE_OFFER_FOUNDING_AFTER', { monthly: usd(PRICES.standard.monthly), annual: usd(PRICES.standard.annual) })}
        </p>}
        <p className="uo-trust">{t('UPGRADE_OFFER_TRUST')}</p>
      </div>
      <ChartDemo />
    </div>
  );
}
