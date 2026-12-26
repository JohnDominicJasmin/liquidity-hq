'use client';
/* The top of /upgrade (#1630, the approved picture of 25 Dec 2026): title, one line, the two plans as rows (yearly first, monthly picked), one
 * button that says the price, the founding line, the trust line; on the right (below on a phone) a real Arena chart. Picking a row changes the
 * button's price; nothing is bought until the button is pressed. Every price comes from the server's quote (lib/usePriceQuote.ts). */
import Image from 'next/image';
import { useLabels } from '@/lib/labels';
import { FOUNDING_SEATS, PRICES, usd, type BillingPeriod } from '@/lib/pricing';
import type { PageQuote } from '@/lib/usePriceQuote';

/* ONE NAME FOR THE CHART PICTURE (PM, 25 Dec): when the picture is taken again (chart labels in the site's font, bug list row 195), only this
   file changes. 1120 x 860, the slot's width at 2x. */
const CHART_SRC = '/upgrade/arena-chart.webp';
const CHART_W = 1120, CHART_H = 860;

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
          <legend className="sr-only">{t('UPGRADE_OFFER_TITLE')}</legend>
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
      <div className="uo-shot">
        <Image src={CHART_SRC} width={CHART_W} height={CHART_H} alt={t('UPGRADE_OFFER_CHART_ALT')} sizes="(max-width: 900px) 100vw, 560px" priority />
      </div>
    </div>
  );
}
