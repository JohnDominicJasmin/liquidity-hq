'use client';
import { useEffect, useRef } from 'react';
import { useMarket } from '@/lib/marketStore';
import type { CoinId } from '@/lib/marketStore';
import { Warn } from '@/components/icons';
import EmptyState from '@/components/EmptyState';
import Tip from '@/components/Tip';
import { useLabels } from '@/lib/labels';
import { calcFundingCost, isFundingPaying, isHighFundingRateWarning } from '@/lib/fundingCost';
import { useKeptChoice, useKeptText, readKeptText } from '@/lib/useKeptChoice';
import { liveFill } from '@/lib/liveFill';

function fmtUSD(v: number) {
  return '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const DURATION_PRESETS = [
  { label: '8h',   hours: 8    },
  { label: '1d',   hours: 24   },
  { label: '3d',   hours: 72   },
  { label: '7d',   hours: 168  },
  { label: '30d',  hours: 720  },
];

export default function FundingCostCalc({ coin = '' }: { coin?: CoinId | '' }) {
  const { t } = useLabels();
  const { store } = useMarket();
  // V13: kept for this browser tab; signing out clears it.
  const [posSize,     setPosSize]     = useKeptText('calc_fc_size');
  const [fundingRate, setFundingRate] = useKeptText('calc_fc_rate', '0.01');
  const [hours,       setHours]       = useKeptText('calc_fc_hours', '24');
  const [side,        setSide]        = useKeptChoice<'long' | 'short'>('calc_fc_side', 'long', ['long', 'short']);

  /* THE SHARED COIN PICK FILLS THE RATE (owner sweep, 2026-12-10): the calculator page says every tool fills from the coin picked above; this one ignored it. The store's rate is per 8 hours, like the label. One-shot per coin change, so later ticks never overwrite what is being edited. */
  const liveRate = coin ? store.coins[coin]?.fundingRate : null;
  const fillPrevCoin = useRef<string | null>(null);
  useEffect(() => {
    if (!coin || liveRate == null || !Number.isFinite(liveRate)) return;
    // V13 (R1-R3): filled only when empty, untouched since the app filled it, or the coin was changed by hand (lib/liveFill.ts).
    const byHand = fillPrevCoin.current !== null && fillPrevCoin.current !== coin;
    fillPrevCoin.current = coin;
    const next = liveFill('calc_fc_fill', coin, String(Number((liveRate * 100).toFixed(4))), readKeptText('calc_fc_rate') ?? '', byHand);
    if (next !== null) setFundingRate(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coin, liveRate == null]);

  const result = calcFundingCost(
    parseFloat(posSize)     || 0,
    parseFloat(fundingRate) || 0,
    parseFloat(hours)       || 0,
  );

  const rate = parseFloat(fundingRate) || 0;
  const isPaying = isFundingPaying(side, rate);

  return (
    <div>
      <div style={{ padding: '1rem 0 0.75rem' }}>
        <h2 style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)', marginBottom: 2 }}>{t('CALC_FUNDING_TITLE')}</h2>
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('CALC_FUNDING_SUBTITLE')}</div>
      </div>

      <div className="ps-card">
        <div className="ps-card-lbl">{t('CALC_FUNDING_POSITION_LABEL')}</div>
        <label className="ps-lbl">{t('CALC_FUNDING_SIDE_LABEL')}</label>
        <div className="ps-presets" style={{ marginTop: 0, marginBottom: 10 }}>
          <button type="button" aria-pressed={side === 'long'} className={`ps-preset${side === 'long' ? ' on' : ''}`} onClick={() => setSide('long')}>{t('CALC_FUNDING_SIDE_LONG')}</button>
          <button type="button" aria-pressed={side === 'short'} className={`ps-preset${side === 'short' ? ' on' : ''}`} onClick={() => setSide('short')}>{t('CALC_FUNDING_SIDE_SHORT')}</button>
        </div>
        <div className="ps-row">
          <div className="ps-field">
            <label className="ps-lbl">{t('CALC_FUNDING_POS_SIZE_LABEL')}</label>
            <div className="ps-irow">
              <span className="ps-affix">$</span>
              <input className="ps-inp" aria-label={t('CALC_FUNDING_POS_SIZE_LABEL')} type="number" placeholder="10000" value={posSize} onChange={e => setPosSize(e.target.value)} />
            </div>
          </div>
          <div className="ps-field ps-field-sm">
            <label className="ps-lbl">{t('CALC_FUNDING_RATE_LABEL')}</label>
            <div className="ps-irow">
              <input className="ps-inp" aria-label={t('CALC_FUNDING_RATE_LABEL')} type="number" placeholder="0.01" step="0.001" value={fundingRate} onChange={e => setFundingRate(e.target.value)} />
              <span className="ps-affix ps-suffix">%</span>
            </div>
          </div>
        </div>
        <div style={{ marginTop: 8, fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
          {rate > 0
            ? t('CALC_FUNDING_RATE_HINT_POSITIVE')
            : rate < 0
              ? t('CALC_FUNDING_RATE_HINT_NEGATIVE')
              : t('CALC_FUNDING_RATE_HINT_NEUTRAL')}
        </div>
      </div>

      <div className="ps-card">
        <div className="ps-card-lbl">{t('CALC_FUNDING_DURATION_LABEL')}</div>
        <div className="ps-row">
          <div className="ps-field">
            <label className="ps-lbl">{t('CALC_FUNDING_DURATION_HOURS_LABEL')}</label>
            <div className="ps-irow">
              <input className="ps-inp" aria-label={t('CALC_FUNDING_DURATION_HOURS_LABEL')} type="number" placeholder="24" min="1" value={hours} onChange={e => setHours(e.target.value)} />
              <span className="ps-affix ps-suffix">h</span>
            </div>
          </div>
        </div>
        <div className="ps-presets" style={{ marginTop: 10 }}>
          {DURATION_PRESETS.map(p => (
            <button key={p.label} className={`ps-preset${hours === String(p.hours) ? ' on' : ''}`} onClick={() => setHours(String(p.hours))}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {result ? (
        <>
          <div className="ps-banner" style={
            isPaying
              ? { background: 'var(--red-bg)',   color: 'var(--red)',   border: '0.5px solid var(--red-bdr)'   }
              : { background: 'var(--green-bg)', color: 'var(--green)', border: '0.5px solid var(--green-bdr)' }
          }>
            {isPaying ? t('CALC_FUNDING_BANNER_PAYING', { count: result.payments }) : t('CALC_FUNDING_BANNER_RECEIVING', { count: result.payments })}
          </div>
          <div className="ps-results">
            <div className={`ps-result ${isPaying ? 'ps-result-danger' : 'ps-result-profit'}`}>
              <div className="ps-rlbl">{t('CALC_FUNDING_RESULT_TOTAL_COST')}</div>
              <div className="ps-rval">{isPaying ? '-' : '+'}{fmtUSD(result.totalCost)}</div>
            </div>
            <div className="ps-result">
              <div className="ps-rlbl">{t('CALC_FUNDING_RESULT_COST_PER_DAY')}</div>
              <div className="ps-rval">{fmtUSD(result.costPerDay)}</div>
            </div>
            <div className="ps-result">
              <div className="ps-rlbl">{t('CALC_FUNDING_RESULT_COST_PER_WEEK')}</div>
              <div className="ps-rval">{fmtUSD(result.costPerWeek)}</div>
            </div>
            <div className="ps-result">
              <div className="ps-rlbl"><Tip text={t('CALC_FUNDING_ANNUALIZED_TIP')}>{t('CALC_FUNDING_ANNUALIZED_LABEL')}</Tip></div>
              <div className="ps-rval">{result.annualRate.toFixed(2)}%</div>
            </div>
            <div className="ps-result">
              <div className="ps-rlbl">{t('CALC_FUNDING_RESULT_NUM_PAYMENTS')}</div>
              <div className="ps-rval">{result.payments}</div>
            </div>
            {/* ONLY WHEN PAYING (F4, math hunt #1651): a trader who receives funding has nothing to cover. */}
            {isPaying && (
              <div className="ps-result">
                <div className="ps-rlbl"><Tip text={t('CALC_FUNDING_BREAKEVEN_TIP')}>{t('CALC_FUNDING_BREAKEVEN_LABEL')}</Tip></div>
                <div className="ps-rval">{fmtUSD(result.breakeven)}</div>
              </div>
            )}
          </div>
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 8 }} data-testid="funding-assumes-note">{t('CALC_FUNDING_ASSUMES_NOTE')}</div>
          {isHighFundingRateWarning(result.annualRate, isPaying) && (
            <div className="ps-warn"><Warn /> {t('CALC_FUNDING_WARN_HIGH_RATE')}</div>
          )}
        </>
      ) : (
        <EmptyState dashed title={t(posSize && fundingRate && hours ? 'CALC_CHECK_VALUES' : 'CALC_FUNDING_EMPTY_TITLE')} />
      )}
    </div>
  );
}
