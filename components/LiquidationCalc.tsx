'use client';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { useState, useEffect, useRef } from 'react';
import { useMarket, COIN_LABELS, COIN_DEC, fmtPrice, type CoinId } from '@/lib/marketStore';
import { Warn } from '@/components/icons';
import EmptyState from '@/components/EmptyState';
import Tip from '@/components/Tip';
import { useLabels } from '@/lib/labels';
import { calcLiquidation, type LiqDir } from '@/lib/liquidationCalc';
import { capInput } from '@/lib/calcInput';
import { useKeptChoice, useKeptText, readKeptText } from '@/lib/useKeptChoice';
import { liveFill, filledForAnotherCoin } from '@/lib/liveFill';

type Dir = LiqDir;

function fmtP(v: number) {
  // B5 (PM's review, 2026-12-25): under $1 about four significant digits (PEPE 0.0000043, DOGE 0.1523), not two decimals that read $0.00.
  const a = Math.abs(v);
  if (a > 0 && a < 1) return '$' + a.toFixed(Math.min(12, 3 - Math.floor(Math.log10(a))));
  if (v >= 10000) return '$' + v.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (v >= 1)     return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return '$' + v.toFixed(6);
}
function fmtUSD(v: number) {
  // B5 (PM's review, 2026-12-25): under $1 about four significant digits (PEPE 0.0000043, DOGE 0.1523), not two decimals that read $0.00.
  const a = Math.abs(v);
  if (a > 0 && a < 1) return '$' + a.toFixed(Math.min(12, 3 - Math.floor(Math.log10(a))));
  return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function LiquidationCalc({ coin }: { coin: CoinId | '' }) {
  const { store } = useMarket();
  const { t } = useLabels();
  /* V13 (navigation plan, 2026-12-25): what was typed stays for this browser tab; signing out clears it. The maintenance margin is filled per coin and is not kept. */
  const [dir,      setDir]      = useKeptChoice<Dir>('calc_liq_dir', 'long', ['long', 'short']);
  const [entry,    setEntry]    = useKeptText('calc_liq_entry');
  const [margin,   setMargin]   = useKeptText('calc_liq_margin');
  const [leverage, setLeverage] = useKeptText('calc_liq_leverage', '10');
  const [mmr,      setMmr]      = useState('0.5');
  // 142w: the maintenance margin starts as Bybit's first-tier rate for the chosen coin (labelled as such), and stays 0.5 when it cannot be read or once the visitor edits it.
  const [mmrTyped,  setMmrTyped]  = useState(false);
  const [mmrSource, setMmrSource] = useState<string | null>(null);
  useEffect(() => {
    setMmrSource(null);
    if (!coin) return;
    let alive = true;
    fetch(`/api/market/maintenance-margin?coin=${encodeURIComponent(coin)}`, { signal: deadlineSignal(10_000) })
      .then(r => (r.ok ? r.json() : null))
      .then((d: { pct?: number } | null) => { if (alive && d && typeof d.pct === 'number' && d.pct > 0) { if (!mmrTyped) setMmr(String(d.pct)); setMmrSource('bybit'); } })
      .catch(() => { /* stays at 0.5 */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coin]);

  const livePrice = coin ? (store.coins[coin]?.price ?? null) : null;

  // Coin is picked one level up (shared across all calculator tabs) - fill
  // Entry with its live price whenever the shared pick changes, including
  // on mount (e.g. switching back to this tab). One-shot per coin change,
  // so later price ticks don't overwrite what the user is editing.
  // V13 (R1-R3): the live price fills the box only when it is empty, untouched since the app filled it, or the coin was changed by hand (lib/liveFill.ts).
  const fillPrevCoin = useRef<string | null>(null);
  useEffect(() => {
    if (!coin) return;
    const p = store.coins[coin]?.price;
    /* R1: no price yet: nothing is marked; this runs again when it arrives. The old coin's app-filled price does not stay in the box meanwhile. */
    if (p == null) { if (filledForAnotherCoin('calc_liq_fill', coin, readKeptText('calc_liq_entry') ?? '')) setEntry(''); return; }
    const byHand = fillPrevCoin.current !== null && fillPrevCoin.current !== coin;
    fillPrevCoin.current = coin;
    const next = liveFill('calc_liq_fill', coin, p.toFixed(COIN_DEC[coin]), readKeptText('calc_liq_entry') ?? '', byHand);
    if (next !== null) setEntry(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coin, livePrice == null]);

  const result = calcLiquidation(
    parseFloat(entry)    || 0,
    parseFloat(margin)   || 0,
    parseFloat(leverage) || 0,
    parseFloat(mmr)      || 0,
    dir,
  );

  return (
    <div>
      <div style={{ padding: '1rem 0 0.75rem' }}>
        <h2 style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)', marginBottom: 2 }}>{t('CALC_LIQ_TITLE')}</h2>
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('CALC_LIQ_SUBTITLE')}</div>
      </div>

      <div className="ps-card">
        <div className="ps-card-lbl">{t('CALC_LIQ_DIRECTION_LABEL')}</div>
        <div className="ps-presets">
          <button className={`ps-preset${dir === 'long'  ? ' on' : ''}`} onClick={() => setDir('long')}>{t('CALC_LIQ_LONG_BUTTON')}</button>
          <button className={`ps-preset${dir === 'short' ? ' on' : ''}`} onClick={() => setDir('short')}>{t('CALC_LIQ_SHORT_BUTTON')}</button>
        </div>
      </div>

      <div className="ps-card">
        <div className="ps-card-lbl">{t('CALC_LIQ_POSITION_LABEL')}</div>
        {coin && (
          <div className="ps-coin-row">
            <div className="ps-coin-irow">
              {livePrice != null ? (
                <button type="button" className="ps-live-btn" onClick={() => setEntry(livePrice.toFixed(COIN_DEC[coin]))} title={t('CALC_LIQ_LIVE_PRICE_TITLE')}>
                  <span className="ps-live-dot" /> {COIN_LABELS[coin]} {fmtPrice(livePrice, COIN_DEC[coin])}
                </button>
              ) : (
                <span className="ps-live-wait">{t('CALC_LIQ_PRICE_LOADING', { coin: COIN_LABELS[coin] })}</span>
              )}
            </div>
          </div>
        )}
        <div className="ps-row">
          <div className="ps-field">
            <label className="ps-lbl">{t('CALC_LIQ_ENTRY_PRICE_LABEL')}</label>
            <div className="ps-irow">
              <span className="ps-affix">$</span>
              <input className="ps-inp" aria-label={t('CALC_LIQ_ENTRY_PRICE_LABEL')} type="number" placeholder="0.00" value={entry} onChange={e => setEntry(e.target.value)} />
            </div>
          </div>
          <div className="ps-field">
            <label className="ps-lbl">{t('CALC_LIQ_MARGIN_LABEL')}</label>
            <div className="ps-irow">
              <span className="ps-affix">$</span>
              <input className="ps-inp" aria-label={t('CALC_LIQ_MARGIN_ARIA')} type="number" placeholder="1000" value={margin} onChange={e => setMargin(e.target.value)} />
            </div>
          </div>
        </div>
        <div className="ps-row" style={{ marginTop: 10 }}>
          <div className="ps-field ps-field-sm">
            <label className="ps-lbl">{t('CALC_LIQ_LEVERAGE_LABEL')}</label>
            <div className="ps-irow">
              <input className="ps-inp" aria-label={t('CALC_LIQ_LEVERAGE_LABEL')} type="number" placeholder="10" min="1" max="125" value={leverage} onChange={e => setLeverage(capInput(e.target.value, 125))} />
              <span className="ps-affix ps-suffix">x</span>
            </div>
          </div>
          <div className="ps-field ps-field-sm">
            <label className="ps-lbl"><Tip text={t('CALC_LIQ_MAINT_MARGIN_TIP')}>{t('CALC_LIQ_MAINT_MARGIN_LABEL')}</Tip></label>
            <div className="ps-irow">
              <input className="ps-inp" aria-label={t('CALC_LIQ_MAINT_MARGIN_LABEL')} type="number" placeholder="0.5" step="0.01" value={mmr} onChange={e => { setMmrTyped(true); setMmrSource(null); setMmr(e.target.value); }} />
              <span className="ps-affix ps-suffix">%</span>
            </div>
            {mmrSource && <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 4 }} data-testid="mmr-source">{t('CALC_LIQ_MMR_SOURCE')}</div>}
          </div>
        </div>
        <div className="ps-presets" style={{ marginTop: 10 }}>
          {['5', '10', '20', '25', '50'].map(l => (
            <button key={l} className={`ps-preset${leverage === l ? ' on' : ''}`} onClick={() => setLeverage(l)}>{l}x</button>
          ))}
        </div>
      </div>

      {result === 'over' ? (
        <div className="ps-warn" data-testid="liq-over-max"><Warn /> {t('CALC_LIQ_OVER_MAX_LEV')}</div>
      ) : result ? (
        <>
          <div className="ps-banner ps-banner-long" style={{ background: 'var(--red-bg)', color: 'var(--red)', border: '0.5px solid var(--red-bdr)' }}>
            {dir === 'long'
              ? t('CALC_LIQ_BANNER_LONG', { price: fmtP(result.liqPrice) })
              : t('CALC_LIQ_BANNER_SHORT', { price: fmtP(result.liqPrice) })}
          </div>
          <div className="ps-results">
            <div className="ps-result ps-result-danger">
              <div className="ps-rlbl">{t('CALC_LIQ_RESULT_LIQ_PRICE')}</div>
              <div className="ps-rval" style={{ color: 'var(--red)' }}>{fmtP(result.liqPrice)}</div>
            </div>
            <div className="ps-result">
              <div className="ps-rlbl">{t('CALC_LIQ_RESULT_DISTANCE')}</div>
              <div className="ps-rval">{fmtUSD(result.distUSD)}, {result.distPct.toFixed(2)}%</div>
            </div>
            <div className="ps-result">
              <div className="ps-rlbl"><Tip text={t('CALC_LIQ_NOTIONAL_TIP')}>{t('CALC_LIQ_NOTIONAL_LABEL')}</Tip></div>
              <div className="ps-rval">{fmtUSD(result.notional)}</div>
            </div>
            <div className="ps-result">
              <div className="ps-rlbl">{t('CALC_LIQ_RESULT_INIT_MARGIN')}</div>
              <div className="ps-rval">{fmtUSD(result.initMargin)}</div>
            </div>
            <div className="ps-result">
              <div className="ps-rlbl">{t('CALC_LIQ_RESULT_MAINT_MARGIN')}</div>
              <div className="ps-rval">{fmtUSD(result.maintMargin)}</div>
            </div>
          </div>
          <div className="ps-note" data-testid="liq-estimate-note" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 8 }}>{t('CALC_LIQ_ESTIMATE_NOTE')}</div>
          {result.distPct < 5 && (
            <div className="ps-warn"><Warn /> {t('CALC_LIQ_WARN_5PCT')}</div>
          )}
          {result.distPct < 10 && result.distPct >= 5 && (
            <div className="ps-warn"><Warn /> {t('CALC_LIQ_WARN_10PCT')}</div>
          )}
        </>
      ) : (
        <EmptyState dashed title={t(entry && margin && leverage && mmr ? 'CALC_CHECK_VALUES' : 'CALC_LIQ_EMPTY_TITLE')} />
      )}
    </div>
  );
}
