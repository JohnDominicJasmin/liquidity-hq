'use client';
import { useState, useEffect, useRef } from 'react';
import { useMarket, COIN_LABELS, COIN_DEC, fmtPrice, type CoinId } from '@/lib/marketStore';
import { Warn, IconCheck, IconCross } from '@/components/icons';
import EmptyState from '@/components/EmptyState';
import Tip from '@/components/Tip';
import { useLabels } from '@/lib/labels';
import { calcRiskReward, fmtBreakeven } from '@/lib/riskReward';
import { capInput } from '@/lib/calcInput';
import { useKeptText, readKeptText } from '@/lib/useKeptChoice';
import { liveFill, filledForAnotherCoin } from '@/lib/liveFill';

function fmtUSD(v: number) {
  // B5 (PM's review, 2026-12-25): under $1 about four significant digits (PEPE 0.0000043, DOGE 0.1523), not two decimals that read $0.00.
  const a = Math.abs(v);
  if (a > 0 && a < 1) return '$' + a.toFixed(Math.min(12, 3 - Math.floor(Math.log10(a))));
  if (v >= 100) return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return '$' + v.toFixed(4);
}

export default function RiskRewardCalc({ coin }: { coin: CoinId | '' }) {
  const { store } = useMarket();
  const { t } = useLabels();
  // V13: kept for this browser tab; signing out clears it.
  const [entry,  setEntry]  = useKeptText('calc_rr_entry');
  const [sl,     setSl]     = useKeptText('calc_rr_sl');
  const [tp,     setTp]     = useKeptText('calc_rr_tp');
  const [winRate, setWinRate] = useKeptText('calc_rr_winrate', '50');
  /* THE 50 IS A STARTING VALUE, NOT THE READER'S (path 17): until they type or pick a win rate, the verdict says the rate is assumed. */
  const [winRateChosen, setWinRateChosen] = useState(false);

  const livePrice = coin ? (store.coins[coin]?.price ?? null) : null;

  // Coin is picked one level up (shared across all calculator tabs) - fill
  // Entry with its live price whenever the shared pick changes, including
  // on mount (e.g. switching back to this tab).
  // (V13: done in an effect now, so nothing is written to storage while rendering.)
  // V13 (R1-R3): the live price fills the box only when it is empty, untouched since the app filled it, or the coin was changed by hand (lib/liveFill.ts).
  const fillPrevCoin = useRef<string | null>(null);
  useEffect(() => {
    if (!coin) return;
    const p = store.coins[coin]?.price;
    /* R1: no price yet: nothing is marked; this runs again when it arrives. The old coin's app-filled price does not stay in the box meanwhile. */
    if (p == null) { if (filledForAnotherCoin('calc_rr_fill', coin, readKeptText('calc_rr_entry') ?? '')) setEntry(''); return; }
    const byHand = fillPrevCoin.current !== null && fillPrevCoin.current !== coin;
    fillPrevCoin.current = coin;
    const next = liveFill('calc_rr_fill', coin, String(p), readKeptText('calc_rr_entry') ?? '', byHand);
    if (next !== null) setEntry(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coin, livePrice == null]);

  const result = calcRiskReward(
    parseFloat(entry)   || 0,
    parseFloat(sl)      || 0,
    parseFloat(tp)      || 0,
    Number.isFinite(parseFloat(winRate)) ? parseFloat(winRate) : 50,   /* a typed 0 is 0, not the 50 default (owner sweep) */
  );

  return (
    <div>
      <div style={{ padding: '1rem 0 0.75rem' }}>
        <h2 style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)', marginBottom: 2 }}>{t('CALC_RR_TITLE')}</h2>
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('CALC_RR_SUBTITLE')}</div>
      </div>

      <div className="ps-card">
        <div className="ps-card-lbl">{t('CALC_RR_TRADE_LEVELS_LABEL')}</div>
        {coin && (
          <div className="ps-coin-row">
            <div className="ps-coin-irow">
              {livePrice != null ? (
                <button type="button" className="ps-live-btn" onClick={() => setEntry(String(livePrice))} title={t('CALC_RR_LIVE_PRICE_TITLE')}>
                  <span className="ps-live-dot" /> {COIN_LABELS[coin]} {fmtPrice(livePrice, COIN_DEC[coin])}
                </button>
              ) : (
                <span className="ps-live-wait">{t('CALC_RR_PRICE_LOADING', { coin: COIN_LABELS[coin] })}</span>
              )}
            </div>
          </div>
        )}
        <div className="ps-row">
          <div className="ps-field">
            <label className="ps-lbl">{t('CALC_RR_ENTRY_PRICE_LABEL')}</label>
            <div className="ps-irow">
              <span className="ps-affix">$</span>
              <input className="ps-inp" aria-label={t('CALC_RR_ENTRY_PRICE_LABEL')} type="number" placeholder="0.00" value={entry} onChange={e => setEntry(e.target.value)} />
            </div>
          </div>
          <div className="ps-field">
            <label className="ps-lbl">{t('CALC_RR_STOP_LOSS_LABEL')}</label>
            <div className="ps-irow">
              <span className="ps-affix">$</span>
              <input className="ps-inp ps-inp-stop" aria-label={t('CALC_RR_STOP_LOSS_LABEL')} type="number" placeholder="0.00" value={sl} onChange={e => setSl(e.target.value)} />
            </div>
          </div>
        </div>
        <div className="ps-row" style={{ marginTop: 10 }}>
          <div className="ps-field">
            <label className="ps-lbl">{t('CALC_RR_TP_LABEL')}</label>
            <div className="ps-irow">
              <span className="ps-affix">$</span>
              <input className="ps-inp ps-inp-tp" aria-label={t('CALC_RR_TP_LABEL')} type="number" placeholder="0.00" value={tp} onChange={e => setTp(e.target.value)} />
            </div>
          </div>
          <div className="ps-field ps-field-sm">
            <label className="ps-lbl">{t('CALC_RR_WIN_RATE_LABEL')}</label>
            <div className="ps-irow">
              <input className="ps-inp" aria-label={t('CALC_RR_WIN_RATE_LABEL')} type="number" placeholder="50" min="0" max="100" value={winRate} onChange={e => { setWinRate(capInput(e.target.value, 100)); setWinRateChosen(true); }} />
              <span className="ps-affix ps-suffix">%</span>
            </div>
          </div>
        </div>
        <div className="ps-presets" style={{ marginTop: 10 }}>
          {['40', '45', '50', '55', '60'].map(w => (
            <button key={w} className={`ps-preset${winRate === w ? ' on' : ''}`} onClick={() => { setWinRate(w); setWinRateChosen(true); }}>{w}%</button>
          ))}
        </div>
      </div>

      {result ? (
        <>
          {result.tpOnWrongSide ? (
            <div className="ps-banner" style={{ background: 'var(--red-bg)', color: 'var(--red)', border: '0.5px solid var(--red-bdr)' }}>
              {t('CALC_RR_BANNER_TP_WRONG_SIDE', { side: result.isLong ? t('CALC_RR_LONG_WORD') : t('CALC_RR_SHORT_WORD') })}
            </div>
          ) : (
            <div className="ps-banner" style={
              result.isLong
                ? { background: 'var(--green-bg)', color: 'var(--green)', border: '0.5px solid var(--green-bdr)' }
                : { background: 'var(--red-bg)',   color: 'var(--red)',   border: '0.5px solid var(--red-bdr)'   }
            }>
              {result.isLong
                ? t('CALC_RR_BANNER_LONG', { rr: result.rr.toFixed(2) })
                : t('CALC_RR_BANNER_SHORT', { rr: result.rr.toFixed(2) })}
            </div>
          )}
          <div className="ps-results">
            {!result.tpOnWrongSide && (
              <>
                <div className={`ps-result ${result.rr >= 2 ? 'ps-result-profit' : result.rr < 1.5 ? 'ps-result-danger' : ''}`}>
                  <div className="ps-rlbl"><Tip text={t('CALC_RR_RATIO_TIP')}>{t('CALC_RR_RATIO_LABEL')}</Tip></div>
                  <div className="ps-rval">
                    {result.rr.toFixed(2)}R&nbsp;{result.rr >= 2 ? <IconCheck style={{ verticalAlign: '-2px' }} /> : result.rr < 1.5 ? <IconCross style={{ verticalAlign: '-2px' }} /> : null}
                  </div>
                </div>
                <div className={`ps-result ${result.ev > 0 ? 'ps-result-profit' : 'ps-result-danger'}`}>
                  <div className="ps-rlbl"><Tip text={t('CALC_RR_EV_TIP')}>{t('CALC_RR_EV_LABEL')}</Tip></div>
                  <div className="ps-rval">{result.ev >= 0 ? '+' : ''}{fmtUSD(result.ev)}</div>
                </div>
                <div className="ps-result">
                  <div className="ps-rlbl"><Tip text={t('CALC_RR_BREAKEVEN_TIP')}>{t('CALC_RR_BREAKEVEN_LABEL')}</Tip></div>
                  <div className="ps-rval">{result.breakevenWR.toFixed(1)}%</div>
                </div>
              </>
            )}
            <div className="ps-result">
              <div className="ps-rlbl">{t('CALC_RR_RESULT_SL_DISTANCE')}</div>
              <div className="ps-rval">{fmtUSD(result.slDist)}, {result.slPct.toFixed(2)}%</div>
            </div>
            <div className="ps-result">
              <div className="ps-rlbl">{t('CALC_RR_RESULT_TP_DISTANCE')}</div>
              <div className="ps-rval">{fmtUSD(result.tpDist)}, {result.tpPct.toFixed(2)}%</div>
            </div>
          </div>
          {result.tpOnWrongSide ? (
            <div className="ps-warn"><Warn /> {t('CALC_RR_WARN_TP_WRONG_SIDE')}</div>
          ) : (
            <>
              {result.rr < 1.5 && (
                <div className="ps-warn"><Warn /> {t('CALC_RR_WARN_LOW_RR2', { breakeven: fmtBreakeven(result.rr) })}</div>
              )}
              {result.ev < 0 && (
                <div className="ps-warn"><Warn /> {winRateChosen ? t('CALC_RR_WARN_NEGATIVE_EV2', { winRate }) : t('CALC_RR_WARN_NEGATIVE_EV3', { winRate })}</div>
              )}
              {result.rr >= 2 && result.ev > 0 && (
                <div style={{ background: 'var(--green-bg)', border: '0.5px solid var(--green-bdr)', borderRadius: 8, padding: '8px 12px', fontSize: 'var(--fs-caption)', color: 'var(--green)', marginBottom: 8 }}>
                  {winRateChosen ? t('CALC_RR_POSITIVE_EV_BANNER2', { rr: result.rr.toFixed(2) }) : t('CALC_RR_POSITIVE_EV_BANNER3', { rr: result.rr.toFixed(2), winRate })}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <EmptyState dashed title={t(entry && sl && tp ? 'CALC_CHECK_VALUES' : 'CALC_RR_EMPTY_TITLE')} />
      )}
    </div>
  );
}
