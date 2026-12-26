'use client';
import { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { COINS, COIN_LABELS, type CoinId } from '@/lib/marketStore';
import CoinIcon from '@/components/CoinIcon';
import PositionSizer    from '@/components/PositionSizer';
import LiquidationCalc  from '@/components/LiquidationCalc';
import PnLCalc          from '@/components/PnLCalc';
import RiskRewardCalc   from '@/components/RiskRewardCalc';
import FundingCostCalc  from '@/components/FundingCostCalc';
import DcaCalc          from '@/components/DcaCalc';
import { useLabels } from '@/lib/labels';
import PageHint from '@/components/PageHint';
import { useKeptChoice, readKept, writeKept } from '@/lib/useKeptChoice';
import { useBackCloses } from '@/lib/useBackCloses';

const TABS = [
  { id: 'sizer',       key: 'CALC_TAB_SIZER'       },
  { id: 'liquidation', key: 'CALC_TAB_LIQUIDATION' },
  { id: 'pnl',         key: 'CALC_TAB_PNL'         },
  { id: 'rr',          key: 'CALC_TAB_RR'          },
  { id: 'funding',     key: 'CALC_TAB_FUNDING'     },
  { id: 'dca',         key: 'CALC_TAB_DCA'         },
] as const;

function CalcPageContent() {
  const searchParams = useSearchParams();
  // V13 (navigation plan, 2026-12-25): the open calculator is kept for this browser tab.
  const [tab, setTab] = useKeptChoice<string>('calc_tab', 'sizer', TABS.map(x => x.id));
  // 142dh: a calculator, once opened, stays on the page and is only hidden, so what was typed in it is there on the way back.
  const [opened, setOpened] = useState<readonly string[]>(['sizer']);
  const openTab = (id: string) => { setTab(id); setOpened(prev => (prev.includes(id) ? prev : [...prev, id])); };
  // A kept tab read back after mount is opened too.
  useEffect(() => { setOpened(prev => (prev.includes(tab) ? prev : [...prev, tab])); }, [tab]);
  const { t } = useLabels();

  // Coin selection lives here, one level above the tabs, so it survives
  // switching between Position Sizer / Liquidation / PnL / etc instead of
  // each calculator owning (and losing) its own pick on unmount.
  const [coin, setCoin] = useState<CoinId | ''>(() => {
    const c = searchParams.get('coin')?.toLowerCase() ?? '';
    return (COINS as string[]).includes(c) ? c as CoinId : '';
  });
  const [coinMenuOpen, setCoinMenuOpen] = useState(false);
  // V13: phone Back closes only the coin menu.
  useBackCloses(coinMenuOpen, () => setCoinMenuOpen(false), 'calc-coin');
  // V13: a coin named in the link wins; without one, the kept pick comes back.
  useEffect(() => {
    if (searchParams.get('coin')) return;
    const kept = readKept<CoinId>('calc_coin', COINS as readonly CoinId[]);
    if (kept) setCoin(kept);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const coinMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (coin) url.searchParams.set('coin', coin); else url.searchParams.delete('coin');
    writeKept('calc_coin', coin);
    // V13: the history entry keeps its state (Next's own and the Back marks); a null here broke Back after a coin pick.
    window.history.replaceState(window.history.state, '', url.toString());
  }, [coin]);

  useEffect(() => {
    if (!coinMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (coinMenuRef.current && !coinMenuRef.current.contains(e.target as Node)) setCoinMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCoinMenuOpen(false); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [coinMenuOpen]);

  return (
    <>

      <div className="ps-presets" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
        {TABS.map(tabDef => (
          <button key={tabDef.id} className={`ps-preset${tab === tabDef.id ? ' on' : ''}`} onClick={() => openTab(tabDef.id)}>
            {t(tabDef.key)}
          </button>
        ))}
      </div>

      {/* Shared coin picker - persists across tabs; each calculator below
          auto-fills its own relevant price field from whatever's picked
          here, so switching tools doesn't mean re-selecting the coin. */}
      <div className="ps-coin-row" style={{ marginBottom: 16 }}>
        <label className="ps-lbl">{t('CALC_COIN_LABEL')} <span className="ps-opt">{t('CALC_COIN_OPTIONAL_HINT')}</span></label>
        <div className="ps-coin-irow">
          <div className="ps-coin-combo" ref={coinMenuRef}>
            <button
              type="button"
              className="ps-coin-trigger"
              aria-haspopup="listbox"
              aria-expanded={coinMenuOpen}
              onClick={() => setCoinMenuOpen(o => !o)}
            >
              {coin
                ? <CoinIcon coin={coin} size={18} />
                : <span className="ps-coin-trigger-dot" />}
              <span className="ps-coin-trigger-label">{coin ? COIN_LABELS[coin] : t('CALC_COIN_ANY_LABEL')}</span>
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="ps-coin-chevron">
                <path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {coinMenuOpen && (
              <div className="ps-coin-menu" role="listbox">
                <button
                  type="button"
                  role="option"
                  aria-selected={coin === ''}
                  className={`ps-coin-opt${coin === '' ? ' on' : ''}`}
                  onClick={() => { setCoin(''); setCoinMenuOpen(false); }}
                >
                  <span className="ps-coin-opt-dot" />
                  <span>{t('CALC_COIN_ANY_LABEL')}</span>
                </button>
                {COINS.map(c => (
                  <button
                    key={c}
                    type="button"
                    role="option"
                    aria-selected={coin === c}
                    className={`ps-coin-opt${coin === c ? ' on' : ''}`}
                    onClick={() => { setCoin(c); setCoinMenuOpen(false); }}
                  >
                    <CoinIcon coin={c} size={18} />
                    <span>{COIN_LABELS[c]}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {opened.includes('sizer')       && <div hidden={tab !== 'sizer'}><PositionSizer coin={coin} /></div>}
      {opened.includes('liquidation') && <div hidden={tab !== 'liquidation'}><LiquidationCalc coin={coin} /></div>}
      {opened.includes('pnl')         && <div hidden={tab !== 'pnl'}><PnLCalc coin={coin} /></div>}
      {opened.includes('rr')          && <div hidden={tab !== 'rr'}><RiskRewardCalc coin={coin} /></div>}
      {opened.includes('funding')     && <div hidden={tab !== 'funding'}><FundingCostCalc coin={coin} /></div>}
      {opened.includes('dca')         && <div hidden={tab !== 'dca'}><DcaCalc coin={coin} /></div>}
    </>
  );
}

/* #1740: THE HEADING AND THE HINT SIT ABOVE THE SUSPENSE BOUNDARY, NOT INSIDE IT.
 *
 * `CalcPageContent` calls `useSearchParams()`, which on a statically rendered route makes the closest
 * Suspense boundary serve its FALLBACK into the HTML. This boundary had no fallback, so `/calc` served
 * nothing of its own: 62 words against a 90-word 404 baseline on the same build, and zero <h1> despite
 * the sr-only one below having existed since #1113. It was inside the boundary the whole time.
 *
 * Measured rather than read off the docs: `data-page-hint` appears once on /econ-calendar and once on
 * /scanner, and ZERO times on /calc - same component, same production build. That is what distinguishes
 * this from the other three pages, which render their shells correctly and are missing only live data.
 *
 * The tabs and the calculators stay inside. They are interactive and there is nothing in them for a
 * crawler; only the heading and the intro need to survive without JavaScript. Nothing moves on screen -
 * same elements, same order, same wrapper - so this is not a visual change. */
export default function CalcPage() {
  const { t } = useLabels();
  return (
    <div className="calc-term-wrap">
      {/* #1113: the PageHint is the sole page intro now - both the old subtitle (duplicated its body)
          and the h1 (duplicated its title) were dropped, owner-approved, matching scanner/journal. */}
      <PageHint pageKey="calc" title={t('CALC_HINT_TITLE')} body={t('CALC_HINT_BODY')} />
      {/* For screen readers and search engines only: a page needs a heading that names it, and the hint
          collapses to a chip for returning visitors so it cannot be that heading. */}
      <h1 className="sr-only">{t('CALC_PAGE_TITLE')}</h1>
      <Suspense>
        <CalcPageContent />
      </Suspense>
    </div>
  );
}
