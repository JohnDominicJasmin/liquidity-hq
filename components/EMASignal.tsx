'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { dateLocale } from '@/lib/dateLocale';
import { signalTimeText } from '@/lib/signalTimeText';
import { StrategySignal, StrategyVerdict, SIGNAL_OLD_BARS, type StrategyCondition } from '@/lib/useEMAStrategy';
import { CoinId, useMarket } from '@/lib/marketStore';
import { arenaPriceUnit, currencyPrefix } from '@/lib/coins';
import { ROUND_TRIP_COST_PCT, TAKER_FEE_PCT, SLIPPAGE_PCT } from '@/lib/backtestEngine';
import { SkeletonBar } from '@/components/Skeleton';
import { activatable } from '@/lib/activatable';
import { useLabels } from '@/lib/labels';
import type { LabelKey } from '@/lib/labelKeys';
import Link from 'next/link';
import { Lock } from '@/components/icons';
import { ProRow, useProLock } from '@/components/UpgradeGateModal';
import { signalLockCopy } from '@/lib/signalCoinGate';
import { signInWallHref } from '@/lib/signInWall';   // the coin lock's sign-up comes back on this coin and timeframe (PM, item M)
import { planCopyVars } from '@/lib/planCopyVars';
import { phaseI18n } from '@/lib/emaPhaseI18n';
import { SHOW_PERFORMANCE_STATS } from '@/lib/flags';
import { sentenceCase } from '@/lib/sentenceCase';

const VERDICT_CONFIG: Record<StrategyVerdict, { label: string; labelKey: LabelKey | null; color: string; bg: string; border: string }> = {
  LONG_SETUP:     { label: '▲ LONG SETUP', labelKey: 'EMA_SIGNAL_V_LONG_SETUP',     color: 'var(--green-2)', bg: 'color-mix(in srgb, var(--green-2) 8%, transparent)',  border: 'color-mix(in srgb, var(--green-2) 25%, transparent)'  },
  SHORT_SETUP:    { label: '▼ SHORT SETUP', labelKey: 'EMA_SIGNAL_V_SHORT_SETUP',    color: 'var(--red)', bg: 'color-mix(in srgb, var(--red) 8%, transparent)', border: 'color-mix(in srgb, var(--red) 25%, transparent)' },
  TRENDING_LONG:  { label: '↗ TRENDING LONG', labelKey: 'EMA_SIGNAL_V_TRENDING_LONG',  color: 'var(--green-soft)', bg: 'color-mix(in srgb, var(--green-soft) 6%, transparent)', border: 'color-mix(in srgb, var(--green-soft) 20%, transparent)'  },
  TRENDING_SHORT: { label: '↘ TRENDING SHORT', labelKey: 'EMA_SIGNAL_V_TRENDING_SHORT', color: 'var(--red-soft)', bg: 'color-mix(in srgb, var(--red-soft) 6%, transparent)', border: 'color-mix(in srgb, var(--red-soft) 20%, transparent)'  },
  /* #6b7280 was 4.01:1 - the same grey-500 the econ calendar used for its
     (never-reachable) LOW bucket. FREEZE is a live signal state, not a
     placeholder, so it takes the AA-safe neutral. */
  FREEZE:         { label: '⏸ FREEZE', labelKey: 'EMA_SIGNAL_V_FREEZE',          color: 'var(--txt-dim)', bg: 'rgba(107,114,128,0.06)', border: 'rgba(107,114,128,0.2)'  },
  LOADING:        { label: '…', labelKey: null,                 color: 'var(--txt-dim)',    bg: 'transparent',             border: 'transparent'            },
};

/** THE VERDICT IN PLAIN WORDS for the Arena header's verdict row (approved layout, 2026-12-22): the same label the card shows, without its arrow and capitals ("Freeze", "Long setup"). null while it is loading. */
export function emaVerdictWords(v: StrategyVerdict, t: (k: LabelKey) => string): { text: string | null; tone: 'bull' | 'bear' | 'neutral' } {
  const key = VERDICT_CONFIG[v].labelKey;
  if (!key) return { text: null, tone: 'neutral' };
  const text = sentenceCase(t(key).replace(/^[^\p{L}\p{N}]+/u, '').trim());
  return { text, tone: v === 'LONG_SETUP' || v === 'TRENDING_LONG' ? 'bull' : v === 'SHORT_SETUP' || v === 'TRENDING_SHORT' ? 'bear' : 'neutral' };
}

/* The hook (lib/useEMAStrategy.ts) names each checklist row in English, and the same string goes into the AI prompt, so it is translated HERE for display and left alone there. A label not in this map shows as the hook wrote it. */
const COND_LABEL_KEYS: Record<string, LabelKey> = {
  '200 SMA Filter (Daily)': 'EMA_SIGNAL_COND_200SMA',
  'Counter-trend': 'EMA_SIGNAL_COND_COUNTER',
  'Ribbon Aligned': 'EMA_SIGNAL_COND_RIBBON',
  'Trend Signal (fast/slow cross)': 'EMA_SIGNAL_COND_CROSS',
  'Close vs EMA 50': 'EMA_SIGNAL_COND_CLOSE50',
  'Price in Value Zone': 'EMA_SIGNAL_COND_VALUE',
  'Funding Rate': 'EMA_SIGNAL_COND_FUNDING',
  'Open Interest Confirming': 'EMA_SIGNAL_COND_OI',
  'Volume Above MA': 'EMA_SIGNAL_COND_VOL',
  'WaveTrend Confirming': 'EMA_SIGNAL_COND_WT',
  'RSI Confirming': 'EMA_SIGNAL_COND_RSI',
  'SMA Confirming': 'EMA_SIGNAL_COND_SMA',
  'Bollinger Confirming': 'EMA_SIGNAL_COND_BOLL',
  'PSAR Confirming': 'EMA_SIGNAL_COND_PSAR',
  'MACD Confirming': 'EMA_SIGNAL_COND_MACD',
};

function fmt(n: number | null, decimals = 2, loc?: string): string {   // row 308: `loc` = the page's language on screen; the AI prompt lines leave it out
  if (n == null || isNaN(n)) return '-';
  if (n >= 10000)  return n.toLocaleString(loc, { maximumFractionDigits: 0 });
  if (n >= 100)    return n.toLocaleString(loc, { maximumFractionDigits: 2 });
  if (n >= 1)      return n.toFixed(Math.max(decimals, 3));
  if (n >= 0.001)  return n.toFixed(6);
  return n.toFixed(8);
}

function fireExplain(prompt: string, coin: CoinId) {
  // #1631 (owner 2026-10-21, applied here by PM): fill the question in and wait for Send - a click spends no AI use.
  window.dispatchEvent(new CustomEvent('grok-chat', { detail: { coin, prompt, prefillOnly: true } }));
}

type Translate = (key: LabelKey, vars?: Record<string, string | number>) => string;
/** A check as the card shows it: its name and its reading in the reader's language (the English when the map has no key for it). */
type CondText = (c: StrategyCondition) => { label: string; detail: string };

/* THE EXPLAIN QUESTIONS ARE IN THE READER'S LANGUAGE (row 255, PM 2026-12-29). They were English for every reader, so a Korean, Chinese or Russian
   customer sent an English question and the chat, which answers in the page's language unless the question is clearly written in another one
   (lib/chatPrompt.ts withChatLanguage), answered in English. They ask the AI to describe the signal, never what to do with a trade. */
function buildSignalPrompt(t: Translate, signal: StrategySignal, coin: CoinId, tf: string, signalLabel: string, phase: string, condText: CondText): string {
  const passing = signal.conditions.filter(c => c.pass === true);
  const failing  = signal.conditions.filter(c => c.pass === false);
  const line = (mark: string, c: StrategyCondition) => { const x = condText(c); return `  ${mark} ${x.label}: ${x.detail}`; };
  const condLines = [
    ...passing.map(c => line('✓', c)),
    ...failing.map(c  => line('✗', c)),
  ].join('\n');
  const sltp = signal.sl && signal.tp
    ? t('EMA_EXPLAIN_LINE_SLTP', { sl: `${currencyPrefix(coin)}${fmt(signal.sl)}`, tp: `${currencyPrefix(coin)}${fmt(signal.tp)}` })
    : '';

  return [
    t('EMA_EXPLAIN_SIGNAL_INTRO', { coin: coin.toUpperCase() }),
    '',
    t('EMA_EXPLAIN_LINE_COIN', { coin: coin.toUpperCase(), tf: tf.toUpperCase() }),
    t('EMA_EXPLAIN_LINE_SIGNAL', { signal: signalLabel }),
    t('EMA_EXPLAIN_LINE_PHASE', { phase }),
    t('EMA_EXPLAIN_LINE_CONDITIONS', { passing: passing.length, failing: failing.length, total: signal.conditions.length }),
    condLines,
    sltp,
    '',
    t('EMA_EXPLAIN_ASK3_SIMPLY'),
    t('EMA_EXPLAIN_SIGNAL_Q1'),
    t('EMA_EXPLAIN_SIGNAL_Q2'),
    t('EMA_EXPLAIN_SIGNAL_Q3'),
  ].filter(Boolean).join('\n');
}

function buildConditionPrompt(t: Translate, label: string, pass: boolean | null, detail: string, coin: CoinId, tf: string): string {
  const status = t(pass === true ? 'EMA_EXPLAIN_STATUS_PASSING' : pass === false ? 'EMA_EXPLAIN_STATUS_FAILING' : 'EMA_EXPLAIN_STATUS_NOT_YET');
  return [
    t('EMA_EXPLAIN_COND_INTRO', { label }),
    '',
    t('EMA_EXPLAIN_LINE_COIN', { coin: coin.toUpperCase(), tf: tf.toUpperCase() }),
    t('EMA_EXPLAIN_LINE_STATUS', { status }),
    t('EMA_EXPLAIN_LINE_VALUE', { value: detail }),
    '',
    t('EMA_EXPLAIN_ASK3'),
    t('EMA_EXPLAIN_COND_Q1', { label }),
    t('EMA_EXPLAIN_COND_Q2'),
    t('EMA_EXPLAIN_COND_Q3', { status }),
  ].join('\n');
}

/* `headerAction`: a control drawn at the card's top right on a desktop (the stricter-signals switch, approved Arena layout 2026-12-22); never drawn below 981 px, where the switch sits under the chart as before. */
/* `pullbackWarning`: the Market tab's pullback warning as ONE line, drawn where the counter-trend line is (approved Arena layout follow-up, PM 2026-12-22); absent when there is no warning. */
interface Props { signal: StrategySignal; tf?: string; coin?: CoinId; aboveCeiling?: boolean; headerAction?: ReactNode; pullbackWarning?: string | null }

/* The signal coin gate's locked state (lib/signalCoinGate.ts): in place of the verdict, the checklist and the levels. */
/* FREE: no row of its own - the name joins the page's one "With Pro:" row (owner, 2026-11-17). */
function FreeLockedSignal({ coin }: { coin?: string }) {
  const { t } = useLabels();
  const lock = useProLock(t('EMA_SIGNAL_LOCKED_LINE', { coin: (coin ?? '').toUpperCase() }));
  if (!lock.ready || !lock.leader) return null;
  return <ProRow names={lock.names} onOpen={lock.open} />;
}

function LockedSignal({ lock, coin, tf }: { lock: 'signed_out' | 'free'; coin?: string; tf?: string }) {
  const { t, locale } = useLabels();
  const base = signalLockCopy(lock);
  // Free and trial, and the signed-out line and button (#1263): labelled in every language.
  /* FREE: one line, no button (owner, 2026-11-17): "EMA signals for HYPE - Pro" with the lock icon. Signed out keeps its sign-up link. */
  if (lock === 'free') return <FreeLockedSignal coin={coin} />;
  const copy = base;
  return (
    <div data-testid="signal-locked" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 12px', border: '0.5px solid var(--bdr)', background: 'var(--bg2)' }}>
      <Lock size={14} style={{ color: 'var(--txt3)' }} />
      <span style={{ fontSize: 'var(--fs-label)', color: 'var(--txt2)' }}>{t('ARENA_SIGNED_OUT_LOCK_LINE2', planCopyVars(locale))}</span>
      <Link href={coin ? signInWallHref(`/arena?coin=${coin}${tf ? `&tf=${tf}` : ''}`, '/arena') : copy.href} data-testid="signal-locked-link" style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', border: '1px solid var(--accent)', color: 'var(--accent)', fontSize: 'var(--fs-label)', fontWeight: 700, textDecoration: 'none' }}>{t('ARENA_SIGNED_OUT_LOCK_CTA')}</Link>
    </div>
  );
}

export default function EMASignal({ signal, tf = '4h', coin, aboveCeiling = false, headerAction, pullbackWarning = null }: Props) {
  const { t, locale } = useLabels();
  const nloc = dateLocale(locale);
  /* From 981 px the checklist table is folded behind "See all N checks" (approved Arena layout, 2026-12-22); on a phone it is open, as it always was. The summary above it (the count, the lean, the bar) is always there. */
  const [allChecks, setAllChecks] = useState(false);

  /* A SKELETON THAT NEVER ENDS IS NOT A STATE (PM audit 2026-11-17: the card sat on its skeleton when the candle feed failed or hung). After 20 s of loading for the same coin and timeframe the badge says Unavailable; a signal
     arriving later replaces it. Hooks sit above the early returns below. */
  const [loadingTooLong, setLoadingTooLong] = useState(false);
  /* Row 241 C3: the live price and the Entry's shown state (the rule is below, where the setup is known). Hooks sit above the early returns. */
  const { store } = useMarket();
  const [entryShown, setEntryShown] = useState(true);
  useEffect(() => {
    setLoadingTooLong(false);
    if (!signal.loading) return;
    const id = setTimeout(() => setLoadingTooLong(true), 20_000);
    return () => clearTimeout(id);
  }, [signal.loading, coin, tf]);

  /* ABOVE THE ANALYSIS CEILING (#1263): the chart is on a weekly or monthly timeframe, which the EMA
     signal, the AI read and Draw Structure do not operate at (owner's scope: those stay <= 1d). The
     panel says so rather than showing a 1d verdict under a weekly chart - the same honesty the rest
     of this page applies to a reading it does not have. Placed before every other branch because none of them apply at this timeframe. */
  if (aboveCeiling) {
    return (
      <div data-testid="signal-above-ceiling" style={{ background: 'var(--bg1)', border: '0.5px solid var(--bdr)', borderRadius: 10, padding: '12px 14px', marginBottom: 10 }}>
        <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 6 }}>{t('EMA_SIGNAL_TITLE')}</div>
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', lineHeight: 1.5 }}>
          {t('EMA_SIGNAL_ABOVE_CEILING', { tf: tf.toUpperCase() })}
        </div>
      </div>
    );
  }
  const v   = signal.verdict;
  const isSetup = v === 'LONG_SETUP' || v === 'SHORT_SETUP';
  /* THE ENTRY ONLY WHILE THE PRICE IS IN THE ZONE (row 241 C3, PM 2026-12-28). The setup is judged on the last closed candle; the live price usually leaves the
     zone between the 9 and 20 EMA before the next close. The Entry goes once the live price is more than 0.1 ATR outside the zone, and comes back only when the
     price is back inside it, so it does not flicker at the edge. No timer: the page and a reload agree. */
  /* The store's price is per token; the ribbon's EMAs are in the Arena's unit (x1000 for 1000PEPE and its kin, lib/coins.ts arenaPriceUnit), as on the page. */
  const livePx = coin && store.coins[coin]?.price != null ? store.coins[coin]!.price * arenaPriceUnit(coin) : null;
  const zoneLo = signal.ema9_4h != null && signal.ema20_4h != null ? Math.min(signal.ema9_4h, signal.ema20_4h) : null;
  const zoneHi = signal.ema9_4h != null && signal.ema20_4h != null ? Math.max(signal.ema9_4h, signal.ema20_4h) : null;
  const entryShownNext = !isSetup || livePx == null || zoneLo == null || zoneHi == null ? true
    : entryShown ? !(livePx < zoneLo - 0.1 * (signal.atrLast ?? 0) || livePx > zoneHi + 0.1 * (signal.atrLast ?? 0))
    : livePx >= zoneLo && livePx <= zoneHi;
  if (entryShownNext !== entryShown) setEntryShown(entryShownNext);   // derived state, adjusted during render (no effect)
  // Downgrade the badge instead of the entry itself - testing showed that filtering
  // entry timing (a Choppiness Index gate, a range-position gate) doesn't fix a
  // genuinely weak track record, because a real EMA50 breakout confirmation is always
  // near the edge of its own recent range by definition. What DOES help: not showing
  // a confident-looking SETUP badge when this coin+timeframe has recently lost more
  // than it's won.
  const weak = isSetup && signal.weakEdge;
  /* `cfg.label` stays ENGLISH: it is what the AI prompt below is built from. What the reader sees is `shownLabel`, in their language. */
  const cfg = weak
    ? { label: `${VERDICT_CONFIG[v].label} · WEAK EDGE`, color: 'var(--amber)', bg: 'rgba(251,191,36,0.08)', border: 'rgba(251,191,36,0.25)' }
    : VERDICT_CONFIG[v];
  const vKey = VERDICT_CONFIG[v].labelKey;
  const shownLabel = vKey ? (weak ? `${t(vKey)}, ${t('EMA_SIGNAL_WEAK_EDGE')}` : t(vKey)) : cfg.label;
  const canExplain = coin && !signal.loading && signal.verdict !== 'LOADING' && !signal.signalLock;
  /* The phase line is built in English; the card, and the explain question (row 255), show it in the reader's language, and fall back to the English for a sentence the map does not know. */
  const ph = phaseI18n(signal.phase);
  const shownPhase = ph ? `${t(ph.key, ph.params)}${ph.counterSuffix ? ` - ${t('EMA_PHASE_COUNTER_SUFFIX')}` : ''}` : signal.phase;
  /* A check in the reader's language, as the ledger shows it: for the explain questions. */
  const condText: CondText = c => ({ label: COND_LABEL_KEYS[c.label] ? t(COND_LABEL_KEYS[c.label]) : c.label, detail: c.detailKey ? t(c.detailKey, c.detailVars) : c.detail });

  /* Locked coin: the verdict, checklist, levels, pending setup and record are replaced by the lock; the ribbon values stay. */
  if (signal.signalLock) {
    return (
      <div style={{ background: 'var(--bg1)', border: '0.5px solid var(--bdr)', borderRadius: 10, padding: '12px 14px', marginBottom: 10 }}>
        <div style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 8 }}>{t('EMA_SIGNAL_TITLE')}</div>
        <LockedSignal lock={signal.signalLock} coin={coin} tf={tf} />
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 10 }}>
          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('EMA_SIGNAL_FAST_AVG')} <b style={{ color: 'var(--amber)' }}>{currencyPrefix(coin)}{fmt(signal.ema9_4h, 2, nloc)}</b></span>
          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('EMA_SIGNAL_MID_AVG')} <b style={{ color: 'var(--accent-2)' }}>{currencyPrefix(coin)}{fmt(signal.ema20_4h ?? null, 2, nloc)}</b></span>
          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('EMA_SIGNAL_SLOW_AVG')} <b style={{ color: 'var(--txt2)' }}>{currencyPrefix(coin)}{fmt(signal.ema50_4h ?? null, 2, nloc)}</b></span>
        </div>
      </div>
    );
  }

  return (
    <div className="ema-panel" data-all={allChecks ? '1' : '0'} style={{
      background: 'var(--bg1)',
      border: '0.5px solid var(--bdr)',
      borderRadius: 10,
      padding: '12px 14px',
      marginBottom: 10,
    }}>
      {/* Header. It WRAPS when it must (QA, 320 px: the right-hand pair of chips, "MIXED" and "TRENDING SHORT", is 224 px of nowrap text beside a title that cannot shrink below its longest word, so
          the row ended at x = 348 on a 320 px screen and the whole page scrolled sideways; 360 px and up are unaffected because nothing wraps there). */}
      <div className="ema-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 10, gap: 10 }}>
        {headerAction && <div className="ema-head-action">{headerAction}</div>}
        <div className="ema-head-text">
          <div className="ema-title" style={{ fontSize: 'var(--fs-micro)', fontWeight: 700, color: 'var(--txt3)', marginBottom: 3 }}>
            {t('EMA_SIGNAL_TITLE')}
          </div>
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt-dim)' }}>
            {tf && <span className="ema-desc">{t('EMA_SIGNAL_SUBTITLE', { tf: tf.toUpperCase() })}</span>}   {/* no timeframe yet (item U): no subtitle */}
            {/* ONE VERDICT CHIP, NOT TWO (#1185, PM 2026-11-17): the choppiness reading used to sit beside the verdict as a second chip ("MIXED" next to "TRENDING SHORT"), which read as two contradicting verdicts. It is a quiet note under the title now, with the same tooltip. */}
            {!signal.loading && signal.chopRegime && (() => {
              const label = signal.chopRegime === 'choppy' ? t('EMA_SIGNAL_CHOP_CHOPPY') : signal.chopRegime === 'trending' ? t('EMA_SIGNAL_CHOP_TRENDING') : t('EMA_SIGNAL_CHOP_MIXED');
              const tipKey: LabelKey = signal.chopRegime === 'choppy' ? 'EMA_SIGNAL_CHOP_TIP_CHOPPY' : signal.chopRegime === 'trending' ? 'EMA_SIGNAL_CHOP_TIP_TRENDING' : 'EMA_SIGNAL_CHOP_TIP_MIXED';
              return <span data-testid="ema-chop-note" title={t(tipKey, { index: String(signal.chopIndex?.toFixed(0) ?? '-'), tf: tf.toUpperCase() })} style={{ cursor: 'default' }}><span className="ema-chop-dot"> · </span>{t('EMA_SIGNAL_CHOP_LINE', { state: label })}</span>;
            })()}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6, maxWidth: '100%' }}>
          <span className="ema-chip" style={{
            fontSize: 'var(--fs-caption)', fontWeight: 700,
            padding: '4px 12px', borderRadius: 20,
            color: cfg.color, background: cfg.bg, border: `0.5px solid ${cfg.border}`,
            whiteSpace: 'nowrap',
            display: 'inline-flex', alignItems: 'center',
          }}>
            {signal.loading ? (
              loadingTooLong ? t('STATE_UNAVAILABLE') : (
              <>
                <SkeletonBar width={44} height={12} radius={6} />
                <span className="sr-only">{t('ARENA_SCANNER_LOADING_TITLE')}</span>
              </>
              )
            ) : (<><span className="ema-chip-full">{shownLabel}</span><span className="ema-chip-plain">{sentenceCase(shownLabel.replace(/^[^\p{L}\p{N}]+/u, '').replace(/,.*$/, '').trim())}</span></>)}
          </span>
        </div>
      </div>

      {/* Phase */}
      {!signal.loading && signal.verdict !== 'LOADING' && (
        <div className="ema-phase" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', marginBottom: 10, lineHeight: 1.4 }}>
          {shownPhase}
        </div>
      )}

      {/* HOW OLD THE SIGNAL IS (#1583/#1541, PM's ruling 2026-11-11: every figure carries its age).
          The verdict above describes the ribbon's SIDE, which holds for as long as the ribbon does -
          so the card could read as a current call while the signal behind it fired weeks earlier
          (QA's example: bnb 4h, a short from five weeks back). Bars rather than a date, because
          that is the unit the chart and the strategy are in, and a date invites the reader to work
          out the gap themselves.

          Past SIGNAL_OLD_BARS it says so in amber. Below it, the age alone is the honest statement -
          calling a 12-bar-old signal "recent" would be a judgement the threshold does not support. */}
      {!signal.loading && signal.verdict !== 'LOADING' && signal.signalBarsAgo != null && signal.signalDir && (
        <div className="ema-age" style={{
          fontSize: 'var(--fs-caption)', marginBottom: 10, lineHeight: 1.4,
          color: signal.turned ? 'var(--txt3)' : signal.signalBarsAgo >= SIGNAL_OLD_BARS ? 'var(--amber)' : 'var(--txt3)',
        }}>
          {/* ROW 388 (e): the last signal is over (the trend turned and the chase limit gave no opposite signal): the line says so instead of its age */}
          {signal.turned && signal.signalTimestamp != null
            ? <span data-testid="ema-signal-over">{t(signal.signalDir === 'long' ? 'SIGNAL_OVER_BUY' : 'SIGNAL_OVER_SELL', { time: signalTimeText(signal.signalTimestamp, nloc, tf), time2: signalTimeText(signal.turned.ts, nloc, tf) })}</span>
            : signal.signalBarsAgo >= SIGNAL_OLD_BARS
            ? t('EMA_SIGNAL_AGE_OLD', { dir: t(signal.signalDir === 'long' ? 'CALC_SIZER_LONG_WORD' : 'CALC_SIZER_SHORT_WORD'), bars: String(signal.signalBarsAgo) })
            : t('EMA_SIGNAL_AGE', { dir: t(signal.signalDir === 'long' ? 'CALC_SIZER_LONG_WORD' : 'CALC_SIZER_SHORT_WORD'), bars: String(signal.signalBarsAgo) })}
        </div>
      )}

      {/* #985 gap 1: honest-labels, precisely scoped to what actually
          happened THIS render, not what a selected indicator is capable of.
          #997 (RSI, advisory-only) could truthfully say the call never
          moves. Now that SMA can gate it, "the call doesn't move" would be
          false exactly when it just did, and "your selection can move this"
          would overclaim on every render where it simply agreed with the
          ribbon and changed nothing - two different wrong claims, so this
          branches on verdictChangedBySelection rather than picking one
          sentence for every state. Absent entirely when nothing is
          selected - the unpersonalised case has nothing to disclose. */}
      {!signal.loading && signal.verdict !== 'LOADING' && signal.selectionLabel && (
        <div className="ema-detail" style={{
          display: 'flex', alignItems: 'center', gap: 6,
          fontSize: 'var(--fs-micro)', color: 'var(--amber)',
          marginBottom: 10, lineHeight: 1.4,
        }}>
          {signal.verdictChangedBySelection ? (
            <span>{t('EMA_SIGNAL_SEL_CHANGED', { selection: signal.selectionLabel ?? '', coin: coin ? coin.toUpperCase() : t('EMA_SIGNAL_THIS_COIN') })}</span>
          ) : (
            <span>{t('EMA_SIGNAL_SEL_WEIGHED', { selection: signal.selectionLabel ?? '' })}</span>
          )}
        </div>
      )}

      {/* MARKERS, SEPARATELY FROM THE VERDICT (#1263/#985). Keyed on markersFilteredBySelection, NOT
          selectionLabel: an RSI-only selection sets a label (RSI is weighed in the read) but filters
          no markers (RSI is advisory and never participates), so keying this on the label would claim
          a filtering that did not happen. Says the same thing the chart caption does, from the panel. */}
      {!signal.loading && signal.verdict !== 'LOADING' && signal.markersFilteredBySelection && (
        <div className="ema-detail" style={{
          display: 'flex', alignItems: 'center', gap: 6,
          fontSize: 'var(--fs-micro)', color: 'var(--txt2)',
          marginBottom: 10, lineHeight: 1.4,
        }}>
          <span>{t('EMA_SIGNAL_MARKERS_FILTERED')}</span>
        </div>
      )}

      {/* THE LEDGER (owner picked design A, 2026-12-14): the score and the side it leans, one cell per check, then each check with what it read and its verdict. */}
      {signal.conditions.length > 0 && (() => {
        const checks = signal.conditions.filter(c => !c.warn);
        /* What the verdict column says: the check's own answer, or, where something was read and it has none, the reading judged for the same side.
           The check's own answer is kept beside it for the explain question. */
        const explain = (c: StrategyCondition) => { const x = condText(c); fireExplain(buildConditionPrompt(t, x.label, c.pass, x.detail, coin!, tf), coin!); };
        const rows = checks.map(c => ({ ...c, pass: c.pass ?? c.judged ?? null }));
        const agree = rows.filter(c => c.pass === true).length;
        const against = rows.filter(c => c.pass === false).length;
        const lean = agree > against ? signal.lean ?? null : null;
        const tone = (p: boolean | null) => (p === true ? 'var(--green-fg)' : p === false ? 'var(--red)' : 'var(--txt3)');
        const condLabel = (l: string) => { const k = COND_LABEL_KEYS[l]; return k ? t(k) : l; };
        const read = (r: StrategyCondition['reading']) => (!r ? '' : 'text' in r ? r.text : t(r.key, r.vars));
        const head: React.CSSProperties = { fontSize: 'var(--fs-micro)', fontWeight: 600, color: 'var(--txt3)', textAlign: 'start', padding: '0 0 8px' };
        const cell: React.CSSProperties = { padding: '11px 0', borderTop: '1px solid var(--bdr)', verticalAlign: 'top', lineHeight: 1.4 };
        return (
          <div className="ema-ledger" style={{ fontVariantNumeric: 'tabular-nums', marginBottom: isSetup ? 10 : 0 }}>
            <div className="ema-ledger-title" style={{ fontSize: 'var(--fs-label)', fontWeight: 600, color: 'var(--txt2)' }}>{t('EMA_CHECKLIST_TITLE')}</div>
            <div className="ema-count" style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginTop: 8 }}>
              <div style={{ fontSize: '2.4rem', fontWeight: 700, lineHeight: 1, color: 'var(--txt)' }} dir="ltr">{agree}<span style={{ fontSize: 'var(--fs-body)', fontWeight: 600, color: 'var(--txt3)' }}>/{checks.length}</span></div>
              <div style={{ textAlign: 'end', fontSize: 'var(--fs-caption)', color: 'var(--txt2)' }}>
                {t('EMA_CHECKLIST_AGREE')}
                <b style={{ display: 'block', fontSize: 'var(--fs-body)', color: lean === 'long' ? 'var(--green-fg)' : lean === 'short' ? 'var(--red)' : 'var(--txt2)' }}>
                  {t(lean === 'long' ? 'EMA_LEAN_LONG' : lean === 'short' ? 'EMA_LEAN_SHORT' : 'EMA_LEAN_NONE')}
                </b>
              </div>
            </div>
            <div className="ema-bar" aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: `repeat(${checks.length}, minmax(0, 1fr))`, gap: 4, margin: '16px 0 4px' }}>
              {rows.map((c, i) => <i key={i} style={{ height: 4, background: c.pass === null ? 'var(--bdr2)' : tone(c.pass) }} />)}
            </div>
            {signal.conditions.filter(c => c.warn).map((c, i) => (
              <div key={i} className="ema-warn" title={c.detailKey ? t(c.detailKey) : c.detail} style={{ fontSize: 'var(--fs-caption)', color: 'var(--amber)', marginTop: 8, lineHeight: 1.45 }}>{c.detailKey ? t(c.detailKey) : c.detail}</div>
            ))}
            {pullbackWarning && <div className="ema-warn" data-testid="ema-pullback-warn" style={{ fontSize: 'var(--fs-caption)', color: 'var(--amber)', marginTop: 8, lineHeight: 1.45 }}>{pullbackWarning}</div>}
            <button type="button" className="ema-all-toggle" aria-expanded={allChecks} onClick={() => setAllChecks(v => !v)}>{allChecks ? t('EMA_HIDE_CHECKS') : t('EMA_SEE_ALL_CHECKS', { n: checks.length })}</button>
            <table className="ema-ledger-table" style={{ width: '100%', borderCollapse: 'collapse', marginTop: 16, fontSize: 'var(--fs-caption)' }}>
              <thead><tr><th scope="col" style={head}>{t('EMA_COL_CHECK')}</th><th scope="col" style={{ ...head, paddingInline: 8 }}>{t('EMA_COL_READING')}</th><th scope="col" style={{ ...head, textAlign: 'end' }}>{t('EMA_COL_VERDICT')}</th></tr></thead>
              <tbody>
                {rows.map((c, i) => {
                  const title = canExplain ? t('EMA_SIGNAL_COND_EXPLAIN_TITLE', { label: condLabel(c.label) }) : (c.detailKey ? t(c.detailKey, c.detailVars) : c.detail);
                  return (
                    <tr key={i} title={title}>
                      <td style={{ ...cell, color: 'var(--txt)' }}>
                        {canExplain ? (
                          <button type="button" onClick={() => explain(checks[i])}
                            style={{ display: 'block', background: 'none', border: 0, padding: '4px 0', margin: '-4px 0', font: 'inherit', lineHeight: 'inherit', color: 'inherit', textAlign: 'start', cursor: 'pointer' }}>{condLabel(c.label)}</button>
                        ) : condLabel(c.label)}
                      </td>
                      <td style={{ ...cell, color: 'var(--txt2)', paddingInline: 8 }}>{read(c.reading)}</td>
                      <td style={{ ...cell, textAlign: 'end', fontWeight: 600, color: tone(c.pass) }}>
                        {t(c.pass === true ? 'EMA_VERDICT_AGREES' : c.pass === false ? 'EMA_VERDICT_AGAINST' : 'MULTI_TF_ALIGNMENT_VERDICT_NO_DATA')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })()}

      {/* SL / TP - only for actionable setups */}
      {isSetup && signal.sl && signal.tp && (
        <div style={{
          display: 'flex', gap: 8, flexWrap: 'wrap',
          padding: '8px 10px',
          background: 'rgba(255,255,255,0.02)',
          border: '0.5px solid var(--bdr)',
          borderRadius: 7,
        }}>
          {/* --txt-dash, not --txt3: the row is painted with a 2 percent white overlay and --txt3 measured 4.49:1 on it in dark (QA axe on prod, PM 2026-11-20); --txt-dash is the token made for text on such an overlay (#679), 5.0:1. */}
          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt-dash)', marginRight: 4 }}>{t('EMA_SIGNAL_LEVELS')}</span>
          <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--red)' }}>
            {t('EMA_SIGNAL_SL_LINE', { price: `${currencyPrefix(coin)}${fmt(signal.sl, 2, nloc)}` })}
          </span>
          {entryShownNext && <>
            <span style={{ fontSize: '0.6875rem', color: 'var(--txt-dim)' }}>·</span>
            <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)' }}>
              {t('EMA_SIGNAL_ENTRY_LINE', { price: `${currencyPrefix(coin)}${fmt(signal.ema20_4h, 2, nloc)}` })}
            </span>
          </>}
          <span style={{ fontSize: '0.6875rem', color: 'var(--txt-dim)' }}>·</span>
          <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--green-2)' }}>
            {t('EMA_SIGNAL_TP_LINE', { price: `${currencyPrefix(coin)}${fmt(signal.tp, 2, nloc)}` })}
          </span>
        </div>
      )}

      {/* EMA values strip */}
      {!signal.loading && signal.ema9_4h != null && (
        <div className="ema-values" style={{
          display: 'flex', gap: 14, flexWrap: 'wrap',
          marginTop: 10,
          paddingTop: 8,
          borderTop: '0.5px solid var(--bdr)',
        }}>
          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('EMA_SIGNAL_FAST_AVG')} <b style={{ color: 'var(--amber)' }}>{currencyPrefix(coin)}{fmt(signal.ema9_4h, 2, nloc)}</b></span>
          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('EMA_SIGNAL_MID_AVG')} <b style={{ color: 'var(--accent-2)' }}>{currencyPrefix(coin)}{fmt(signal.ema20_4h ?? null, 2, nloc)}</b></span>
          {/* --txt2, not #f97316 (#638). This was the only literal in a row
              whose three siblings all use tokens, and a literal chosen against
              a dark ground: it measures 2.59:1 on terminal light and fails in
              the current design's light theme too - older than the redesign,
              which makes it older rather than acceptable.
              --txt2 clears AA in all four combinations - current dark 5.03,
              current light 9.15, terminal dark 5.62, terminal light 5.56.
              Not the EMA-50 line's colour on purpose: terminal already paints
              that line #5e646b (KLineProChart's TERMINAL_EMA_COLOR), a
              border-weight grey that fails as text on dark, and there is no
              governed orange in the terminal palette at all - #614 established
              that. */}
          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('EMA_SIGNAL_SLOW_AVG')} <b style={{ color: 'var(--txt2)' }}>{currencyPrefix(coin)}{fmt(signal.ema50_4h ?? null, 2, nloc)}</b></span>
          <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('EMA_SIGNAL_DAILY_TREND')} <b style={{ color: 'var(--accent)' }}>{currencyPrefix(coin)}{fmt(signal.sma200_1d ?? null, 2, nloc)}</b></span>
        </div>
      )}

      {/* A setup still holding its persistence check, as text and not as a marker (owner, 2026-10-07): nothing is drawn on the
          chart until the signal is confirmed, and then it is drawn at the candle where it confirmed. Plain English like the rows
          around it. */}
      {!signal.loading && signal.pendingSetup && (
        <div data-testid="pending-setup" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 8 }}>
          {signal.pendingSetup.dir === 'long' ? t('EMA_SIGNAL_PENDING_BUY') : t('EMA_SIGNAL_PENDING_SELL')} <b style={{ color: 'var(--txt2)' }}>{t('EMA_SIGNAL_HELD_OF', { held: String(Math.min(signal.pendingSetup.held, signal.pendingSetup.need)), need: String(signal.pendingSetup.need) })}</b> {t('EMA_SIGNAL_CANDLES_HELD')}
        </div>
      )}

      {/* Recent record - every signal in the loaded history, backtest fill rules. Hidden while SHOW_PERFORMANCE_STATS is off (owner, 2026-10-16, #1574). */}
      {SHOW_PERFORMANCE_STATS && !signal.loading && signal.recentStats && (
        <div
          title={`Outcome of every signal this strategy fired in the loaded candle history for this coin and timeframe, simulated with the backtest fill rules: entry once the whipsaw hold confirms, stop at the 50 EMA buffer, take profit at 2 to 1. Net of an estimated ${ROUND_TRIP_COST_PCT.toFixed(2)}% round-trip cost (${TAKER_FEE_PCT}% taker fee + ${SLIPPAGE_PCT}% slippage, each side) - not gross.`}
          style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 8, cursor: 'default' }}
        >
          Recent record ({tf.toUpperCase()}):{' '}
          <b style={{ color: 'var(--txt2)' }}>
            {signal.recentStats.wins} wins / {signal.recentStats.losses} losses
          </b>
          {', '}
          <b style={{ color: signal.recentStats.netR >= 0 ? 'var(--green-2)' : 'var(--red)' }}>
            {signal.recentStats.netR >= 0 ? '+' : ''}{signal.recentStats.netR.toFixed(1)}R
          </b>
          {signal.recentStats.open > 0 ? `, ${signal.recentStats.open} open` : ''}
        </div>
      )}

      {/* Explain This Signal button */}
      {canExplain && (
        <button
          className="ema-explain"
          onClick={() => fireExplain(buildSignalPrompt(t, signal, coin!, tf, shownLabel, shownPhase, condText), coin!)}
          style={{
            marginTop: 10,
            width: '100%',
            padding: '7px 0',
            /* Derived from --accent-2, was rgba(90,163,255,...) (#647/#648).
               Written as an rgb() triplet, so a `5aa3ff` grep misses it -
               the same disguise as the rgba(248,113,113,...) tints in #641,
               and the reason QA's selectors were worth more than the hex
               list both times. Terminal aliases --accent-2 to var(--accent)
               in both themes, so token users already followed a theme change
               and this literal did not. --accent-2 IS #5aa3ff at :root, so
               the current design is byte-identical. */
            background: 'color-mix(in srgb, var(--accent-2) 6%, transparent)',
            border: '0.5px solid color-mix(in srgb, var(--accent-2) 20%, transparent)',
            borderRadius: 7,
            fontSize: 'var(--fs-caption)',
            fontWeight: 600,
            color: 'var(--accent-2)',
            cursor: 'pointer',
            transition: 'background 0.15s',
          }}
          onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = 'color-mix(in srgb, var(--accent-2) 12%, transparent)'; }}
          onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'color-mix(in srgb, var(--accent-2) 6%, transparent)'; }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            {t('EMA_SIGNAL_EXPLAIN')}
          </span>
        </button>
      )}

      {signal.staleSince != null && !signal.error && (() => {
        /* the last refresh failed; the signal above is the previous one (audit A15): say when it was last confirmed */
        const secs = Math.max(0, Math.floor((Date.now() - signal.staleSince) / 1000));
        const freshness = secs < 60 ? t('ARENA_FRESHNESS_JUST_NOW') : secs < 3600 ? t('ARENA_FRESHNESS_MINUTES_AGO', { n: Math.floor(secs / 60) }) : t('ARENA_FRESHNESS_HOURS_AGO', { n: Math.floor(secs / 3600) });
        return <div data-testid="ema-signal-stale" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 6 }}>{t('ARENA_UPDATED_FRESHNESS', { freshness })}</div>;
      })()}
      {signal.error && (
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--red)', marginTop: 6 }}>
          {/* #1024 - was the raw exception/message, unlike AbsorptionDetector/
              MarketStructure (translated label only) or OnChainScore (known
              sentinels get labels, only a genuinely unrecognized error falls
              through raw). useEMAStrategy has exactly one known sentinel
              ('INSUFFICIENT_DATA') and otherwise sets `String(err)` from a
              caught exception - never a clean server message - so unlike
              OnChainScore, the fallback here is also translated, not raw. */}
          {signal.error === 'INSUFFICIENT_DATA' ? t('EMA_SIGNAL_INSUFFICIENT_DATA') : t('EMA_SIGNAL_FAILED')}
        </div>
      )}
    </div>
  );
}
