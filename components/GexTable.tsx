'use client';
import { useMarket } from '@/lib/marketStore';
import { SkeletonBar } from '@/components/Skeleton';
import { useLabels } from '@/lib/labels';
import { useGraceElapsed } from '@/lib/useGrace';
import { fmtUsdCompactBody } from '@/lib/fmtUsdCompact';
import { dateLocale } from '@/lib/dateLocale';
import { useNow } from '@/lib/useNow';
import { ageLabel } from '@/lib/ageLabel';

/** A strike in thousands, for the "$66K"-style rows and the lean reason: whole thousands without decimals, any other strike with one,
 *  so 65,500 reads 65.5 and not 66. */
function strikeK(strike: number): string {
  const k = strike / 1000;
  return Number.isInteger(k) ? k.toFixed(0) : k.toFixed(1);
}

function fmtGex(v: number): string {
  const abs = Math.abs(v);
  const sign = v >= 0 ? '+' : '−';
  return sign + '$' + fmtUsdCompactBody(abs, { b: 2, m: 0, k: null });
}

export default function GexTable() {
  const { t, locale } = useLabels();
  const { store } = useMarket();
  const { btcNetGex, btcGexFlip, btcGexLevels, btcMaxPain, btcMaxPainExpiry } = store;
  /* Row 223: the expiry the max pain belongs to, in the page's language. The UTC date on purpose: it is the contract's own date (Deribit settles
     at 08:00 UTC), the same on every clock. */
  const maxPainDate = btcMaxPainExpiry != null
    ? new Date(btcMaxPainExpiry).toLocaleDateString(dateLocale(locale), { day: 'numeric', month: 'short', timeZone: 'UTC' })
    : null;

  const gexLoaded = btcNetGex !== null && btcGexLevels.length > 0;
  /* NO OPTIONS READ AFTER 15 SECONDS: the panel is left out instead of shimmering for ever (failure-text audit A18). The options fetch fails silently in the provider, so this is the only place that can tell "still coming" from "not coming". It appears by itself if the data lands later. */
  const graceOver = useGraceElapsed();
  /* HOW OLD THE FIGURES ARE (row 325): the time of the last read that had gamma, kept while later reads fail, so the age keeps growing and the figures stay; before any good read the panel is left out below, never zeros. */
  const now = useNow(30_000);
  const gexAge = store.btcGexAt != null ? t('CORRELATION_AS_OF', { age: ageLabel(Math.max(0, now - store.btcGexAt), t) }) : null;
  if (!gexLoaded && graceOver) return null;
  const isLongGamma = (btcNetGex ?? 0) >= 0;

  const gexCol     = isLongGamma ? 'var(--green-fg)' : 'var(--red)';
  const gexBg      = isLongGamma ? 'color-mix(in srgb, var(--green-2) 12%, transparent)' : 'color-mix(in srgb, var(--red) 12%, transparent)';
  const gexBorder  = isLongGamma ? 'color-mix(in srgb, var(--green-2) 30%, transparent)'  : 'color-mix(in srgb, var(--red) 30%, transparent)';

  const maxAbsGex = btcGexLevels.length
    ? Math.max(...btcGexLevels.map(l => Math.abs(l.gex)))
    : 1;

  const spotPrice = store.coins.btc?.price ?? 0;

  return (
    <div className="gex-table">
      {/* Title + net GEX chip */}
      <div className="gex-title-row">
        {/* No `opacity` here (#836). The parent is already `--txt3`, which is
            tuned to sit just above 4.5:1, so multiplying it computed #a1a2a2 =
            1.95:1 in light terminal - the worst text ratio measured anywhere on
            the platform. Same trap as .pf-footer-bottom-note, .mr-scale-good,
            .st-locked-list and .lp-footer-ack; this is the fifth instance.
            The suffix is de-emphasised by size and weight, which it already
            was, rather than by dimming ink that has no room left to dim. */}
        <div className="gex-title">{t('GEX_TABLE_TITLE')} <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 400 }}>{t('GEX_TABLE_TITLE_SUFFIX')}</span></div>
        {gexLoaded ? (
          <div
            className="gex-net-chip"
            style={{ color: gexCol, background: gexBg, border: `0.5px solid ${gexBorder}` }}
          >
            {t('GEX_TABLE_NET_LABEL', { value: fmtGex(btcNetGex!) })}
          </div>
        ) : (
          <div className="gex-net-chip" style={{ background: 'transparent' }}>
            <SkeletonBar width={56} height={11} radius={4} />
            <span className="sr-only">{t('GEX_TABLE_FETCHING_SR')}</span>
          </div>
        )}
        {btcMaxPain != null && (
          <div className="gex-meta">{maxPainDate ? t('GEX_TABLE_MAX_PAIN_LABEL_EXPIRY', { date: maxPainDate, price: btcMaxPain.toLocaleString(dateLocale(locale)) }) : t('GEX_TABLE_MAX_PAIN_LABEL', { price: btcMaxPain.toLocaleString(dateLocale(locale)) })} <span style={{ fontWeight: 400, color: 'var(--txt2)' }}>{t('GEX_TABLE_MAX_PAIN_DESC')}</span></div>
        )}
      </div>

      {/* Plain one-liner: what this whole panel is, for someone new to options */}
      <div className="gex-subtitle" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.5, margin: '2px 0 8px', padding: '0 14px' }}>
        {t('GEX_TABLE_SUBTITLE')}
        {gexLoaded && gexAge && <> <span data-testid="gex-age">{gexAge}</span></>}
      </div>

      {/* Signal interpretation */}
      <div className="gex-signal-row">
        {gexLoaded ? (() => {
          const largestGexLevel = btcGexLevels.length > 0
            ? btcGexLevels.reduce((a, b) => Math.abs(a.gex) > Math.abs(b.gex) ? a : b)
            : null;

          let lean: 'bull' | 'bear' | 'neutral' = 'neutral';
          let leanReason = '';
          if (btcGexFlip != null && spotPrice > 0) {
            if (spotPrice > btcGexFlip) {
              lean = 'bull';
              leanReason = t('GEX_TABLE_LEAN_ABOVE_FLIP', { flip: btcGexFlip.toLocaleString(dateLocale(locale)) });
            } else {
              lean = 'bear';
              leanReason = t('GEX_TABLE_LEAN_BELOW_FLIP', { flip: btcGexFlip.toLocaleString(dateLocale(locale)) });
            }
          } else if (largestGexLevel && spotPrice > 0) {
            if (largestGexLevel.strike > spotPrice) {
              lean = 'bull';
              leanReason = t('GEX_TABLE_LEAN_MAGNET_ABOVE', { strike: strikeK(largestGexLevel.strike) });
            } else {
              lean = 'bear';
              leanReason = t('GEX_TABLE_LEAN_MAGNET_BELOW', { strike: strikeK(largestGexLevel.strike) });
            }
          }

          const leanColor = lean === 'bull' ? 'var(--green-2)' : lean === 'bear' ? 'var(--red)' : 'var(--txt3)';
          const leanLabel = lean === 'bull' ? t('GEX_TABLE_LEAN_BULLISH') : lean === 'bear' ? t('GEX_TABLE_LEAN_BEARISH') : t('GEX_TABLE_LEAN_NEUTRAL');
          const regimeLabel = isLongGamma ? t('GEX_TABLE_REGIME_RANGING') : t('GEX_TABLE_REGIME_TRENDING');
          const regimeColor = isLongGamma ? 'var(--green-2)' : 'var(--red)';
          const regimeDesc  = isLongGamma
            ? t('GEX_TABLE_REGIME_DESC_RANGING')
            : t('GEX_TABLE_REGIME_DESC_TRENDING');

          return (
            <>
              <span style={{ color: leanColor, fontWeight: 700 }}>{leanLabel}</span>
              {leanReason && <span style={{ color: 'var(--txt2)' }}> - {leanReason}</span>}
              <span style={{ color: 'var(--txt3)' }}> · </span>
              <span style={{ color: regimeColor }}>{regimeLabel}</span>
              <span style={{ color: 'var(--txt2)' }}> {t('GEX_TABLE_REGIME_WORD')} - {regimeDesc}</span>
            </>
          );
        })() : (
          <>
            <SkeletonBar width="60%" height={12} radius={4} />
            <span className="sr-only">{t('GEX_TABLE_CALCULATING_SR')}</span>
          </>
        )}
      </div>

      {/* Strike chart */}
      {gexLoaded && btcGexLevels.length > 0 && (
        <>
          <div className="gex-hdr">
            <div>{t('GEX_TABLE_COL_PRICE_LEVEL')}</div><div>{t('GEX_TABLE_COL_WALL_STRENGTH')}</div><div>{t('GEX_TABLE_COL_SIZE')}</div>
          </div>
          {btcGexLevels.map(({ strike, gex }) => {
            const pct   = maxAbsGex > 0 ? Math.abs(gex) / maxAbsGex * 100 : 0;
            const col   = gex >= 0 ? 'var(--green-2)' : 'var(--red)';
            const vcol  = gex >= 0 ? 'var(--green-fg)' : 'var(--red)';
            const isAtm = spotPrice > 0 && Math.abs(strike - spotPrice) / spotPrice < 0.005;
            return (
              <div key={strike} className={`gex-row${isAtm ? ' gex-row-atm' : ''}`}>
                <div className="gex-strike" style={isAtm ? { color: 'var(--txt)' } : {}}>
                  ${strike >= 1000 ? strikeK(strike) + 'K' : strike}
                  {isAtm && <span className="gex-atm-marker">{t('GEX_TABLE_CURRENT_PRICE_MARKER')}</span>}
                </div>
                <div className="gex-bar-wrap">
                  <div className="gex-bar-fill" style={{ width: `${pct}%`, background: col }} />
                </div>
                <div className="gex-value" style={{ color: vcol }}>{fmtGex(gex)}</div>
              </div>
            );
          })}
        </>
      )}

      {/* Flip level + pin */}
      {gexLoaded && (
        <div className="gex-flip-row">
          {btcGexFlip != null && (
            <div>
              {t('GEX_TABLE_FLIP_LINE_LABEL')} <span>${btcGexFlip.toLocaleString(dateLocale(locale))}</span>
              <span style={{ color: 'var(--txt3)', fontWeight: 400 }}> {t('GEX_TABLE_FLIP_LINE_DESC', { dir: (btcGexFlip < (spotPrice || btcGexFlip)) ? t('GEX_TABLE_DIR_BELOW') : t('GEX_TABLE_DIR_ABOVE') })}</span>
            </div>
          )}
          {btcGexLevels.length > 0 && (() => {
            const top = btcGexLevels.reduce((a, b) => Math.abs(a.gex) > Math.abs(b.gex) ? a : b);
            return (
              <div>
                {t('GEX_TABLE_STRONGEST_MAGNET_LABEL')} <span>${top.strike.toLocaleString(dateLocale(locale))}</span>
                <span style={{ color: 'var(--txt3)', fontWeight: 400 }}> {t('GEX_TABLE_STRONGEST_MAGNET_DESC')}</span>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
