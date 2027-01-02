'use client';
import { useState } from 'react';
import { useLabels } from '@/lib/labels';
import type { StrategyDef } from '@/lib/strategies';
import type { StrategySignalState } from '@/lib/useStrategySignal';
import { priceText } from '@/lib/numberFormat';
import { currencyPrefix } from '@/lib/coins';
import { watchedItems } from '@/lib/strategies/chartDrawings';
import { strategyReasonText } from '@/lib/strategies/reason';
import { stopTooClose } from '@/lib/strategies/shared';
import { dateLocale } from '@/lib/dateLocale';
import { signalTimeText } from '@/lib/signalTimeText';
import { planCopyVars } from '@/lib/planCopyVars';

/* THE STRATEGY CALL BOX (owner decision 2026-11-14, option A: ONE strategy menu). The picked strategy's call sits DIRECTLY UNDER the "Strategy set" dropdown, inside the Strategy
 * panel: its name, a one-line description, BUY / SELL / WAIT with the reason in plain words, the invalidation line where the strategy has one, and "Signals, not predictions". A failed read
 * says so (never drawn as WAIT: unknown is not neutral); loading has its own line.
 *
 * THE CALL'S HEIGHT IS RESERVED, per part (QA measured the first version: one 208 px reserve for the whole box was shorter than every strategy's box, 274 to 370 px, so the call
 * arriving still pushed the panels beneath it by 66 to 162 px). The name and the description are STATIC for a picked strategy (known the moment it is picked), so they need no reserve; the part
 * that changes is the call itself (loading -> BUY / SELL / WAIT with the reason, the invalidation line and the liquidity note), and THAT part sits in `.strat-call-dyn`, which keeps the
 * height of the tallest call (globals.css). Loading, unavailable and every verdict therefore occupy the same height, and the call arriving or changing moves nothing below it. */
interface Props {
  def: StrategyDef;
  state: StrategySignalState;
  /** The coin the call is for: its prices carry ITS currency sign (HK$ on a Hong Kong listing), not a bare "$". */
  coin?: string;
  /** The chart's timeframe: on 1w / 1M a strategy with callOnLongTf may name its missing lines on the levels line, so the block reserves room for it at once. */
  tf?: string;
  /** Row 370: opens the plan's lock (the upgrade sheet, or sign-in when signed out). */
  onCoinLockOpen?: () => void;
}

export default function StrategyCallBox({ def, state, coin, tf, onCoinLockOpen }: Props) {
  const { t, locale } = useLabels();
  /* priceText writes "$". On a coin quoted in another currency (the Hong Kong rows, "HK$") that is the wrong currency, so every price this box prints goes through here: for a dollar coin it is the same string, untouched. */
  const sign = currencyPrefix(coin);
  const money = (s: string) => (sign === '$' ? s : s.split('$').join(sign));
  /* The description is ONE line with an ellipsis; the toggle opens it in place (owner, 2026-11-15: the box took too much room). Opened text is the user's own action, so it is not part of the reserve. */
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === def.id;
  const r = state.result;
  const colour = r?.verdict === 'buy' ? 'var(--green)' : r?.verdict === 'sell' ? 'var(--red)' : 'var(--txt2)';
  /* ON WAIT THE CALL BLOCK WOULD BE MOSTLY EMPTY (its height is reserved for the tallest call), so it lists the levels the strategy is watching, as text, from the same overlay data the chart draws: only 'watch' and 'confirm' levels (the wrong-if level is a BUY/SELL concern), lowest price first, at most four. Nothing is invented: no levels, no line. */
  /* THE SAME GEOMETRY THE CHART DRAWS, AS TEXT (owner, 2026-11-19: the chart shows it, the panel names it in one short line): the levels, the box edges of a zone and where each line ends now. */
  const watched = watchedItems(r);
  /* The same sentence the AI read is handed for this strategy (lib/strategies/reason.ts). */
  /* a time in the reason is in the reader's own clock, like the last-signal line */
  const localTime = (ms: number) => new Date(ms).toLocaleString(dateLocale(locale), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  /* WAITING FOR THE OTHER SIDE (PM 2026-12-28): with Buy and Sell alternating, the next signal after a Sell can only be a Buy and the other way round,
     so a wait with a last signal says so first; the strategy's own reason follows, read beside that last signal. */
  /* row 388 (e): an over signal no longer stands, so the wait names what the next signal needs (WAIT_*), never "still" (STILL_*) beside "is over" */
  const lastDir = r?.verdict === 'wait' && !state.lastSignal?.turned ? state.lastSignal?.dir ?? null : null;
  const own = r ? strategyReasonText(def, r, t, sign, localTime, lastDir) : '';
  const reason = lastDir ? `${t(lastDir === 'long' ? 'STRAT_WAITING_FOR_SELL' : 'STRAT_WAITING_FOR_BUY')}${locale === 'zh' ? '' : ' '}${own}` : own;
  /* FLAT, ANSWER FIRST (owner, 2026-11-15, PM distill pass): no card inside the panel's card and no name heading (the dropdown above already shows it). Order: the call (verdict, reason, invalidation) in the
     reserved .strat-call-dyn block, then the one-line description with its Expand / Collapse link, then "Signals, not predictions" directly after it. Spare reserved height falls at the bottom of the call block. */
  return (
    <div data-testid="strategy-call-box" data-strategy={def.id} data-long-tf={def.callOnLongTf && (tf === '1w' || tf === '1M') ? '' : undefined} aria-live="polite" className="strat-call-box" style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div className="strat-call-dyn" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {state.coinLock ? (
        /* ROW 370: the coin rule locks this coin's signals on the viewer's plan: no call, the plan's own lock line, which opens the plan's lock as the
           page's other locked controls do (the upgrade sheet; sign-in when signed out). The strategy's lines stay on the chart. */
        <>
          <div data-testid="strategy-call-verdict" data-verdict="locked" style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--txt2)' }}>{t('ARENA_VERDICT_PRO')}</div>
          <button type="button" data-testid="strategy-call-locked" onClick={onCoinLockOpen} style={{ margin: 0, padding: 0, border: 0, background: 'none', textAlign: 'left', cursor: onCoinLockOpen ? 'pointer' : 'default', fontSize: 'var(--fs-label)', color: 'var(--txt)', lineHeight: 1.4, textDecoration: onCoinLockOpen ? 'underline' : 'none', textUnderlineOffset: 3 }}>
            {state.coinLock === 'signed_out' ? t('ARENA_SIGNED_OUT_LOCK_LINE2', planCopyVars(locale)) : t(state.coinLock === 'trial' ? 'ARENA_COIN_LOCK_LINE_TRIAL' : 'ARENA_COIN_LOCK_LINE', { coin: (coin ?? '').toUpperCase() })}
          </button>
        </>
      ) : state.unavailable ? (
        <>
          <div data-testid="strategy-call-verdict" data-verdict="wait" style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--txt2)' }}>{t('STRAT_VERDICT_WAIT')}</div>
          <p data-testid="strategy-call-cant-run" style={{ margin: 0, fontSize: 'var(--fs-label)', color: 'var(--txt)', lineHeight: 1.4 }}>{t(state.unavailable.reasonKey, state.unavailable.vars)}</p>
        </>
      ) : state.linesOnly ? (
        <>
          <div data-testid="strategy-call-verdict" data-verdict="wait" style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--txt2)' }}>{t('STRAT_VERDICT_WAIT')}</div>
          <p data-testid="strategy-call-lines-only" style={{ margin: 0, fontSize: 'var(--fs-label)', color: 'var(--txt)', lineHeight: 1.4 }}>
            {state.linesOnly.missing.length > 0
              ? t('STRAT_LINES_ONLY_MISSING', { tf: state.linesOnly.tf, missing: (state.linesOnly.missingNames ?? state.linesOnly.missing.map(n => `EMA ${n}`)).join(', '), need: state.linesOnly.need, have: state.linesOnly.have })
              : t('STRAT_LINES_ONLY_OK', { tf: state.linesOnly.tf })}
          </p>
        </>
      ) : state.unsupportedTf ? (
        <div data-testid="strategy-call-tf-unavailable" style={{ color: 'var(--txt2)', fontSize: 'var(--fs-caption)' }}>{t('STRAT_TF_UNAVAILABLE')}</div>
      ) : state.error ? (
        <>
          <div data-testid="strategy-call-unavailable" style={{ color: 'var(--amber)', fontSize: 'var(--fs-label)', fontWeight: 600 }}>{t('STRAT_UNAVAILABLE')}</div>
          <p data-testid="strategy-call-unavailable-detail" style={{ margin: 0, fontSize: 'var(--fs-caption)', color: 'var(--txt2)' }}>{t('STRAT_UNAVAILABLE_DETAIL')}</p>
          {state.retry && (
            <button type="button" data-testid="strategy-call-retry" onClick={state.retry} style={{ alignSelf: 'flex-start', minHeight: 32, padding: '0 14px', border: '0.5px solid var(--bdr)', borderRadius: 8, background: 'transparent', color: 'var(--txt)', fontSize: 'var(--fs-caption)', fontWeight: 600, cursor: 'pointer' }}>{t('SETTINGS_SAVE_RETRY_BUTTON')}</button>
          )}
        </>
      ) : !r ? (
        <>
          {/* Static placeholder bars in the shape of a call (no shimmer): they fill the reserved height while the read loads. */}
          <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ width: 46, height: 12, borderRadius: 3, background: 'var(--bg3)' }} />
            <div style={{ width: '100%', height: 11, borderRadius: 3, background: 'var(--bg3)' }} />
            <div style={{ width: '74%', height: 11, borderRadius: 3, background: 'var(--bg3)' }} />
          </div>
          <div data-testid="strategy-call-loading" style={{ color: 'var(--txt2)', fontSize: 'var(--fs-caption)' }}>{t('STRAT_LOADING')}</div>
        </>
      ) : (
        <>
          <div data-testid="strategy-call-verdict" data-verdict={r.verdict} style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: colour }}>
            {r.verdict === 'wait' && state.lastSignal
              /* RULE 8 (owner's order 2026-12-28): no new signal is due because the last one still stands, so the box says which one and since when, in the reader's
                 own clock, instead of a bare Wait; with no time when that direction started longer ago than the walk looks back. */
              ? <span data-testid="strategy-call-last-signal" data-dir={state.lastSignal.dir} data-over={state.lastSignal.turned ? '1' : undefined}>{state.lastSignal.turned && state.lastSignal.ts != null
                  /* ROW 388 (e): the last signal is over: the trend turned and the chase limit gave no opposite signal */
                  ? t(state.lastSignal.dir === 'long' ? 'SIGNAL_OVER_BUY' : 'SIGNAL_OVER_SELL', { time: signalTimeText(state.lastSignal.ts, dateLocale(locale), tf), time2: signalTimeText(state.lastSignal.turned.ts, dateLocale(locale), tf) })
                  : state.lastSignal.ts != null
                  ? t(state.lastSignal.dir === 'long' ? 'STRAT_LAST_SIGNAL_BUY' : 'STRAT_LAST_SIGNAL_SELL', { time: signalTimeText(state.lastSignal.ts, dateLocale(locale), tf) })
                  : t(state.lastSignal.dir === 'long' ? 'STRAT_LAST_SIGNAL_BUY_NOTIME' : 'STRAT_LAST_SIGNAL_SELL_NOTIME')}</span>
              : t(r.verdict === 'buy' ? 'STRAT_VERDICT_BUY' : r.verdict === 'sell' ? 'STRAT_VERDICT_SELL' : 'STRAT_VERDICT_WAIT')}
            {/* A FAILED REFRESH KEEPS THE PREVIOUS CALL WITH ITS AGE (audit A10): the call was last confirmed this long ago; the hook retries within a minute. Same line as the verdict: no height added. */}
            {state.staleSince != null && (() => {
              const secs = Math.max(0, Math.floor((Date.now() - state.staleSince) / 1000));
              const age = secs < 60 ? t('ARENA_FRESHNESS_JUST_NOW') : secs < 3600 ? t('ARENA_FRESHNESS_MINUTES_AGO', { n: Math.floor(secs / 60) }) : t('ARENA_FRESHNESS_HOURS_AGO', { n: Math.floor(secs / 3600) });
              return <span data-testid="strategy-call-stale" style={{ marginLeft: 8, fontWeight: 400, letterSpacing: 0, color: 'var(--txt3)' }}>{age}</span>;
            })()}
          </div>
          <p data-testid="strategy-call-reason" title={reason} className={open ? undefined : 'strat-call-reason-clamp'} style={{ margin: 0, fontSize: 'var(--fs-label)', color: 'var(--txt)', lineHeight: 1.4 }}>{reason}</p>
          {/* THE LEVELS ARE ALWAYS VISIBLE (PM): "wrong if" and the levels watched are what a trader acts on, so they are ONE line under the reason, never behind the chevron. Closed, the reason is clamped to two lines and this line ends in an
              ellipsis if it is long; open, both show in full. The call block's reserve is exactly verdict + 2 reason lines + this line (globals.css --strat-call-dyn). */}
          {/* ROW 368: on 1w / 1M the lines that lack the history to be drawn there are named on this same line (after the levels), so the call block keeps
              its reserved height (--strat-call-dyn) and nothing below moves when the read arrives. */}
          {(watched.length > 0 || (r.verdict !== 'wait' && typeof r.params.inv === 'number') || state.linesMissing) && (
            <p className={open ? undefined : 'strat-call-levels'} style={{ margin: 0, fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.35 }}>
              {r.verdict !== 'wait' && typeof r.params.inv === 'number' && (stopTooClose(r.params.entry, r.params.stop ?? r.params.inv)
                /* row 219: no trade box for this call, so no levels either; the sentence takes the place of "Wrong if beyond" */
                ? <span data-testid="strategy-call-no-box">{t('STRAT_NO_BOX_STOP_TOO_CLOSE')}</span>
                : <span data-testid="strategy-call-invalidation">{t('STRAT_INVALIDATION', { price: money(priceText(r.params.inv)) })}</span>
              )}
              {r.verdict !== 'wait' && typeof r.params.inv === 'number' && watched.length > 0 && ' · '}
              {watched.length > 0 && (
                <span data-testid="strategy-call-watching">
                  <span style={{ fontWeight: 600 }}>{t('STRAT_WATCHING')}: </span>
                  {watched.map(l => `${t(l.labelKey, l.labelParams)} ${money(l.price)}`).join(', ')}
                </span>
              )}
              {state.linesMissing && ((r.verdict !== 'wait' && typeof r.params.inv === 'number') || watched.length > 0) && ' · '}
              {state.linesMissing && (
                <span data-testid="strategy-call-lines-missing">{t('STRAT_LINES_MISSING', { tf: state.linesMissing.tf, missing: state.linesMissing.missingNames.join(', '), need: state.linesMissing.need, have: state.linesMissing.have })}</span>
              )}
            </p>
          )}
          {state.marketClosed && (
            <p data-testid="strategy-call-market-closed" style={{ margin: 0, fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.35 }}>{t('STRAT_MKT_CLOSED_NOTE', { price: money(priceText(state.marketClosed.lastClose)) })}</p>
          )}
          {open && r.verdict !== 'wait' && r.params.liq === true && (
            <p style={{ margin: 0, fontSize: 'var(--fs-caption)', color: 'var(--txt2)' }}>{t('STRAT_LIQ_NOTE')}</p>
          )}
        </>
      )}
      </div>
      <div style={{ display: 'flex', alignItems: open ? 'flex-start' : 'center', gap: 8 }}>
        <p data-testid="strategy-call-desc" style={{ margin: 0, fontSize: 'var(--fs-caption)', color: 'var(--txt3)', flex: '1 1 auto', minWidth: 0, ...(open ? {} : { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }) }}>{t(def.descKey)}</p>
        {/* An ICON, not text (owner, 2026-11-15): inline SVG chevron (a glyph renders differently in ko/zh fonts), 28 px hit area pulled back with a negative margin so the row keeps its height. */}
        <button type="button" className="strat-desc-toggle" data-testid="strategy-call-desc-toggle" aria-expanded={open} aria-label={open ? t('CHAT_COLLAPSE') : t('CHAT_EXPAND')} title={open ? t('CHAT_COLLAPSE') : t('CHAT_EXPAND')} onClick={() => setOpenFor(open ? null : def.id)}>
          <svg className="strat-desc-chevron" data-open={open ? 'true' : 'false'} width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 5l4 4 4-4" /></svg>
        </button>
      </div>
      {/* "Signals, not predictions." is part of the expanded explainer, not a line of its own (the panel had to be shorter). */}
      {open && <p data-testid="strategy-call-note" style={{ margin: 0, fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.35 }}>{t('STRAT_NOT_PREDICTIONS')}</p>}
    </div>
  );
}
