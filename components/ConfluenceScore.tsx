'use client';
import { useEffect, useState } from 'react';
import { useMarket } from '@/lib/marketStore';
import type { CoinId } from '@/lib/marketStore';
import { Warn } from '@/components/icons';
import { withAlpha } from '@/lib/color';
import type { StrategySignal } from '@/lib/useEMAStrategy';
import { scoreBias } from './StopLossZone';
import {
  computeConfluence, orderFlowFactor, multiTfRsiFactor, gexRegimeFactor, computeMacroRisk,
  type ConfluenceFactorInput, type CalEvent, type ReasonPart,
} from '@/lib/confluence';
import Tip from './Tip';
import { useLabels } from '@/lib/labels';
import type { LabelKey } from '@/lib/labelKeys';
import { useNews } from './NewsProvider';
import { computeSectorRotation, isAlt } from '@/lib/sectorRotation';
import type { PASignal } from '@/lib/priceAction';
import { usePerpSpot } from '@/lib/usePerpSpot';
import { perpScorePenalty, perpNoticeTone } from '@/lib/perpSpot';
import { sentenceCase } from '@/lib/sentenceCase';
import ArenaVerdictPublisher from '@/components/ArenaVerdictPublisher';

/* The three factors named inside lib/confluence.ts carry an English label; shown through their label keys (142qe3). */
const LIB_FACTOR_KEYS: Record<string, LabelKey> = {
  'Order Flow Setup': 'CONFLUENCE_SCORE_FACTOR_ORDER_FLOW',
  'Multi-TF RSI Alignment': 'CONFLUENCE_SCORE_FACTOR_MTF_RSI',
  'Options Gamma (GEX)': 'CONFLUENCE_SCORE_FACTOR_GEX',
};

/* ROW 381: how long the box and its top-row cell say Loading while the main readings are still on their way (see below). Past it the score is
   made from what is there, or the box says Unavailable when nothing is, so a read that failed never stays on Loading. */
const CONFLUENCE_WAIT_MS = 10_000;

/** Row 381: mounted with the score, it tells the panel that this coin's score has been shown (so a later ribbon re-read does not show Loading again). */
function ScoreShown({ coin, onShown }: { coin: string; onShown: (coin: string) => void }) {
  useEffect(() => { onShown(coin); }, [coin, onShown]);
  return null;
}

/* A macro-risk reason in the page's language (142qe3); a reason with no label key keeps the text it came with. */
function reasonText(part: ReasonPart | null | undefined, english: string, t: (key: LabelKey, vars?: Record<string, string | number>) => string): string {
  if (!part) return english;
  const when = part.whenKey ? t(part.whenKey, { n: part.whenN ?? 0 }) : null;
  return t(part.key, { ...(part.vars ?? {}), ...(when != null ? { when } : {}) });
}

const VERDICT_CONFIG: Record<string, { labelKey: LabelKey; color: string }> = {
  STRONG_BULL:  { labelKey: 'CONFLUENCE_SCORE_VERDICT_STRONG_BULL',  color: 'var(--green-2)' },
  LEANING_BULL: { labelKey: 'CONFLUENCE_SCORE_VERDICT_LEANING_BULL', color: 'var(--green-soft)' },
  MIXED:        { labelKey: 'CONFLUENCE_SCORE_VERDICT_MIXED',        color: 'var(--txt-dim)' },
  LEANING_BEAR: { labelKey: 'CONFLUENCE_SCORE_VERDICT_LEANING_BEAR', color: 'var(--red-soft)' },
  STRONG_BEAR:  { labelKey: 'CONFLUENCE_SCORE_VERDICT_STRONG_BEAR',  color: 'var(--red)' },
};

export default function ConfluenceScore(
  { coin, emaSignal, jpyUsd, structure, aboveCeiling = false }:
  /** aboveCeiling: the chart is on a timeframe above the analysis ceiling (1W/1M). The ribbon itself is read there, but the Confluence Score stays at 1D and below by decision, so it leaves the ribbon out. */
  { coin: CoinId; emaSignal: StrategySignal; jpyUsd: number | null; structure: PASignal | null; aboveCeiling?: boolean },
) {
  /* ROW 381: the coin whose wait for the main readings is over (see CONFLUENCE_WAIT_MS), and the coin a score has been shown for; a new coin starts
     its own wait. Once a coin's score has been shown the box never goes back to Loading for it (a timeframe switch re-reads only the ribbon). */
  const [waitOverFor, setWaitOverFor] = useState<string | null>(null);
  const [shownFor, setShownFor] = useState<string | null>(null);
  useEffect(() => { const id = setTimeout(() => setWaitOverFor(coin), CONFLUENCE_WAIT_MS); return () => clearTimeout(id); }, [coin]);
  const { t } = useLabels();
  const { store } = useMarket();
  const d = store.coins[coin];
  // Reads the calendar NewsProvider already holds instead of fetching it again
  // on a 5-minute timer. Same data, one shared push-fed copy per tab.
  const { econRaw: econEvents, econStale } = useNews();
  /* Perps vs spot feeds the score from #340 - the same reading the dashboard
     card and the AI prompts use, so all three cannot disagree. */
  const perpSpot = usePerpSpot(coin);

  if (!d?.price) return null;

  // RSI excluded here: the Multi-TF RSI factor below is built from the same
  // three values, so counting them inside order flow too voted the same
  // evidence twice. See scoreBias in StopLossZone.
  const of = scoreBias(d, { includeRsi: false });
  // Computed for alts only - majors get a null direction so the factor below
  // drops out entirely rather than voting neutral on a question that does not
  // apply to them.
  const rotation = isAlt(coin)
    ? computeSectorRotation(store, coin)
    : { line: '-', direction: null as null };

  /* The ribbon was actually read on this timeframe. Choppiness and RSI divergence come from that read, so without it they were never measured and
     a penalty row with active: false would say "clear" about something nobody checked. They drop out instead, as the EMA factor does. */
  const ribbonRead = !(emaSignal.loading || emaSignal.verdict === 'LOADING' || emaSignal.error || emaSignal.signalLock || aboveCeiling);

  const factors: ConfluenceFactorInput[] = [
    /* THE EMA FACTOR DROPS OUT WHEN THERE IS NO READ, rather than voting neutral (#1185).
     *
     * `confluence.ts` adds a directional factor's weight to `directionalTotal` UNCONDITIONALLY and
     * only adds to `bullW`/`bearW` when it votes. So a neutral factor is 30 points of denominator
     * that can never be voted - it does not read as "no opinion", it DILUTES the score toward 0.
     * While the ribbon is loading, the Confluence Score was therefore quietly wrong rather than
     * absent, and the dilution is invisible: the number looks like a real reading.
     *
     * DROPPING IT, NOT `active: false`: `active` is only consulted for PENALTY factors
     * (`ConfluenceScore.tsx:243` derives it from `dir` for directional ones), so adding it here
     * would have changed nothing. The house pattern for a directional factor with no reading is to
     * leave it out of the array - the same thing `rotation` does below, and for the same reason the
     * comment above it gives: it "drops out entirely rather than voting neutral on a question that
     * does not apply". `computeConfluence`'s denominator is the sum of factors actually present,
     * which is what makes that safe.
     *
     * It uses `ribbonRead`, so above the analysis ceiling (1W/1M) there is no EMA row and no vote
     * either: the ribbon is read on those timeframes, but the Confluence Score stays at 1D and below
     * by decision. */
    ...(!ribbonRead
      ? []
      : [{
          kind: 'directional' as const,
          label: t('CONFLUENCE_SCORE_FACTOR_EMA_RIBBON'),
          dir: ((emaSignal.verdict === 'LONG_SETUP' || emaSignal.verdict === 'TRENDING_LONG') ? 'bull'
             : (emaSignal.verdict === 'SHORT_SETUP' || emaSignal.verdict === 'TRENDING_SHORT') ? 'bear' : 'neutral') as 'bull' | 'bear' | 'neutral',
          weight: 30,
        }]),
    orderFlowFactor(of.bias),
    /* NO RSI READ, NO VOTE (#1185): with all three timeframes missing the factor used to vote neutral, which still adds its 20 points to the
       denominator and quietly pulls the score toward 0, the same dilution the EMA factor above was fixed for. It drops out instead. One or two
       timeframes landing still vote on what is there. */
    ...(d.rsi14 == null && d.rsi1h == null && d.rsi4h == null ? [] : [multiTfRsiFactor(d.rsi14, d.rsi1h, d.rsi4h)]),
    // GEX is BTC-only (options data) and a REGIME MODIFIER, not a directional
    // vote: long gamma = ranging → dampens confidence in the trend signals;
    // short gamma = trending → no penalty. Included only for BTC, and only with an options reading: with none the row would read "clear".
    ...(coin === 'btc' && store.btcNetGex != null ? [gexRegimeFactor(store.btcNetGex)] : []),
    // Sector rotation - ALTS ONLY, and only when there is data to judge it by.
    //
    // Alts are a money-flow game: capital rotating into BTC drains the alt
    // complex regardless of how clean an individual alt's technicals look, and
    // that headwind bites hardest in a bear market. So it votes directionally -
    // bull when capital is moving into alts, bear when it is moving into BTC.
    //
    // Excluded for BTC and the other majors on purpose: "is capital rotating
    // into alts" is not a meaningful question to ask about BTC itself, and
    // answering it for ETH would mislead, since ETH leads the alt complex
    // rather than following it. Same reasoning that keeps GEX BTC-only above.
    //
    // Weight 20 matches Multi-TF RSI - a real input, deliberately below the
    // coin's own trend (EMA 30) and order flow (25), because rotation shapes
    // the odds on a setup rather than being the setup.
    //
    // Omitted entirely when direction is null. A directional factor still adds
    // to the denominator even when it votes neutral, so emitting one on missing
    // data would quietly dilute every other signal to say nothing.
    ...(rotation.direction
      ? [{
          kind: 'directional' as const,
          label: t('CONFLUENCE_SCORE_FACTOR_SECTOR_ROTATION'),
          dir: (rotation.direction === 'to_alts' ? 'bull'
              : rotation.direction === 'to_btc' ? 'bear'
              : 'neutral') as 'bull' | 'bear' | 'neutral',
          weight: 20,
        }]
      : []),
    // Market structure - the only factor here read from price alone, and the
    // reason it is worth having: every other directional input above is derived
    // from the EMA ribbon or from derivatives positioning, so before this the
    // "confluence" could agree with itself while price was breaking the other
    // way. BOS and CHoCH vote the same direction; they differ in what they mean
    // (continuation vs a first hint of a turn), not in which way price broke.
    //
    // Weight 20, matching sector rotation and Multi-TF RSI - a real independent
    // vote, deliberately under the coin's own trend (EMA 30) and order flow
    // (25). A single swing break is evidence, not a thesis.
    //
    // Volume-backed breaks only. lib/priceAction flags a break as backed when
    // the breaking candle traded >=1.2x its trailing 20-bar average; a break on
    // thin volume is exactly the kind that gets retraced, and counting it the
    // same would put noise on equal footing with participation. Unbacked breaks
    // still draw on the chart - they are shown, just not voted on.
    //
    // Omitted entirely (not voted neutral) when there is no qualifying break: a
    // directional factor adds to the denominator even when neutral, so emitting
    // one on absent data would dilute every other signal to say nothing. Same
    // reasoning as sector rotation above.
    ...(structure?.volumeBacked
      ? [{
          kind: 'directional' as const,
          label: t('CONFLUENCE_SCORE_FACTOR_STRUCTURE'),
          dir: (structure.dir === 'bull' ? 'bull' : 'bear') as 'bull' | 'bear' | 'neutral',
          weight: 20,
        }]
      : []),
    /* Futures-led moves discount the score (#340, owner picked Option B).
     *
     * A PENALTY, not a directional vote - the same shape as gexRegimeFactor
     * above. "This move is leverage-led" says the evidence behind the read is
     * weaker, not that the trade is the other way, and penalties feed
     * `raw *= shrink` which cannot change a sign.
     *
     * `unknown` contributes NOTHING here on purpose. A silently-lowered score
     * would tell the user the evidence was weighed and found wanting when it
     * was never available - the band below says so in words instead. */
    ...(perpSpot && perpScorePenalty(perpSpot.lean) > 0
      ? [{
          kind: 'penalty' as const,
          label: t('CONFLUENCE_SCORE_FACTOR_PERP_LED'),
          weight: perpScorePenalty(perpSpot.lean),
          active: true,
        }]
      : []),
    ...(ribbonRead && emaSignal.chopRegime != null ? [{
      kind: 'penalty' as const,
      label: t('CONFLUENCE_SCORE_FACTOR_CHOPPINESS'),
      weight: 15, active: emaSignal.chopRegime === 'choppy',
    }] : []),
    // T16: the penalty counts only a clear divergence within the last 10 closed candles (lib/divergence.ts clearDivergences)
    ...(ribbonRead ? [{
      kind: 'penalty' as const,
      label: t('CONFLUENCE_SCORE_FACTOR_RSI_DIVERGENCE'),
      weight: 15, active: emaSignal.reversalWarnings.some(w => w.barsAgo != null && w.barsAgo <= 10),
    }] : []),
  ];

  const result = computeConfluence(factors);
  /* ROW 381: NO SCORE WHILE THE MAIN READINGS ARE ON THEIR WAY. A score made from whatever landed first says something false: "+0, Mixed" from the
     empty order-flow vote alone, or "-100, Strong bear" from VWAP alone (one input, bear 1 of 1). So the box and its top-row cell say Loading (no
     number, no scale bar) while (a) the ribbon is still being read (an error, a lock or a timeframe above the ceiling is an answer, not a wait),
     (b) no order-flow input has arrived, or (c) none of the three RSI values has, until CONFLUENCE_WAIT_MS has passed. Then the score is made from
     what is there, as before; with no reading at all the box says Unavailable. Once a coin's score has been shown it stays (shownFor). */
  const ribbonWaiting = !(emaSignal.error || emaSignal.signalLock || aboveCeiling) && (emaSignal.loading || emaSignal.verdict === 'LOADING');
  const orderFlowRead = d.cvdDivergence != null || d.takerBuyRatio != null || d.poc != null || d.vwap != null || d.fundingRate != null || d.liqDelta != null || d.oiTrend != null || d.oiTrendAnswered === true;
  const rsiRead = d.rsi14 != null || d.rsi1h != null || d.rsi4h != null;
  const hasReading = ribbonRead || orderFlowRead || rsiRead || !!rotation.direction || !!structure?.volumeBacked;
  const waitOver = waitOverFor === coin, shown = shownFor === coin;
  const waiting = !shown && !waitOver && (ribbonWaiting || !orderFlowRead || !rsiRead);
  const panelState: 'loading' | 'unavailable' | 'ready' = waiting ? 'loading' : hasReading ? 'ready' : 'unavailable';

  const cfg = VERDICT_CONFIG[result.verdict];
  // store.real10y is the 10Y real yield (#311). It adds a line to the macro
  // band and nothing to `result.score` - see the note in computeMacroRisk.
  const macro = computeMacroRisk(econEvents, jpyUsd, Date.now(), econStale, store.real10y);

  /* The perps reading gets a line whenever it is doing something - either it
     discounted the score, or it could not be measured and the user is owed that
     fact explicitly. QA's point on #340: reduced certainty and "we could not
     check" are different claims and both have to be visible. */
  /* THE SENTENCE IS READ FROM LABELS, IN THE VISITOR'S LANGUAGE: lib/perpSpot.ts keeps its English because the Arena's AI prompt reads it verbatim (it was shown here as it is, English on /ko, /zh and /ru). The same three sentences, the same number, as labels; the English text is the same words. */
  const perpTimes = perpSpot && perpSpot.relative != null ? `${perpSpot.relative.toFixed(1)}x` : '';
  const perpLine =
    perpSpot?.lean === 'perp' ? t('PERP_SPOT_EXPLAIN_PERP', { times: perpTimes })
    : perpSpot?.lean === 'unknown'
      ? t('CONFLUENCE_PERP_SPOT_NOT_USED', { n: factors.length })   // says what WAS used (PM 2026-11-20): the #340 disclosure without a failure word
      : perpSpot?.lean === 'spot' ? t('PERP_SPOT_EXPLAIN_SPOT', { times: perpTimes })
      : perpSpot?.lean === 'normal' ? t('PERP_SPOT_EXPLAIN_NORMAL')
      : perpSpot?.explanation ?? null;

  /* Only two of the four readings are a REASON TO SIZE DOWN, and only those two
   * colour the band amber. `balanced` and `spot` are now shown too (owner, in
   * session) - previously they fell through to null, so "spot is doing the
   * buying" - the most confirming thing this measure can say - appeared nowhere
   * on this page. Showing them in amber would turn a confirmation into a
   * warning, so they get a neutral row instead.
   *
   * NONE of this touches `result.score`: the line is rendered from the same
   * reading the score already ignores for these leans. `perpScorePenalty` is
   * unchanged and still fires only for `perp`, which is what
   * qa/e2e/score-perps-coupling.spec.ts pins. */
  const perpCaution = !!perpSpot && perpNoticeTone(perpSpot.lean) === 'caution';
  /* `unknown` renders in the same amber band as `caution` on purpose (#298).
     "We could not check for upcoming releases" is a reason to size down, which
     is what amber already means here - and giving it a colour of its own would
     add a fourth state to a card whose whole job is to be read in a second. */
  const macroCol = macro.level === 'danger' ? 'var(--red)'
    : (macro.level === 'caution' || macro.unknown || perpCaution) ? 'var(--amber)' : null;

  return (
    <div className="sms-card" id="arena-panel-confluence" data-confluence-state={panelState}>
      {panelState !== 'ready' ? (
        <>
          <ArenaVerdictPublisher slot="confluence" coin={coin} state={panelState} text={t(panelState === 'unavailable' ? 'ARENA_VERDICT_UNAVAILABLE' : 'ARENA_VERDICT_LOADING')} />
          <div className="sms-header">
            <div>
              <div className="sms-title"><Tip text={t('CONFLUENCE_SCORE_TOOLTIP')}>{t('CONFLUENCE_SCORE_TITLE')}</Tip></div>
              <div className="sms-sub">{t('CONFLUENCE_SCORE_SUBTITLE', { coin: coin.toUpperCase() })}</div>
            </div>
          </div>
          <div role="status" style={{ margin: '0 14px 14px', fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt3)' }}>
            {t(panelState === 'unavailable' ? 'ARENA_VERDICT_UNAVAILABLE' : 'COMMON_LOADING')}
          </div>
        </>
      ) : (<>
      <ScoreShown coin={coin} onShown={setShownFor} />
      <ArenaVerdictPublisher slot="confluence" coin={coin} state="ready" text={sentenceCase(t(cfg.labelKey))} short={result.verdict === 'STRONG_BULL' ? t('ARENA_VSHORT_STRONG_BULL') : result.verdict === 'STRONG_BEAR' ? t('ARENA_VSHORT_STRONG_BEAR') : result.verdict === 'MIXED' ? t('ARENA_VSHORT_MIXED') : undefined} tone={result.verdict === 'STRONG_BULL' || result.verdict === 'LEANING_BULL' ? 'bull' : result.verdict === 'STRONG_BEAR' || result.verdict === 'LEANING_BEAR' ? 'bear' : 'neutral'} />
      <div className="sms-header">
        <div>
          <div className="sms-title">
            <Tip text={!perpCaution && perpLine && perpSpot?.lean !== 'unknown' ? `${t('CONFLUENCE_SCORE_TOOLTIP')} ${perpLine}` : t('CONFLUENCE_SCORE_TOOLTIP')}>
              {t('CONFLUENCE_SCORE_TITLE')}
            </Tip>
          </div>
          <div className="sms-sub">{t('CONFLUENCE_SCORE_SUBTITLE', { coin: coin.toUpperCase() })}</div>
        </div>
        <div className="sms-verdict" style={{ color: cfg.color, background: withAlpha(cfg.color, '14') }}>
          {result.score >= 0 ? '+' : ''}{result.score}
        </div>
      </div>

      {macroCol && (
        <div className="sms-macro" title={[...macro.reasons.map((r, i) => reasonText(macro.reasonParts?.[i], r, t)), ...(perpCaution && perpLine ? [perpLine] : [])].join(' · ')} style={{
          margin: '0 14px 10px', fontSize: 'var(--fs-caption)', fontWeight: 600, lineHeight: 1.5,
          color: macroCol, padding: '8px 10px', borderRadius: 8,
          background: withAlpha(macroCol, '14'), border: `0.5px solid ${withAlpha(macroCol, '44')}`,
        }}>
          {macro.reasons.map((r, i) => <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Warn /> {reasonText(macro.reasonParts?.[i], r, t)}</div>)}
          {perpCaution && perpLine && <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Warn /> {perpLine}</div>}
        </div>
      )}

      {/* balanced / spot-led: shown, but not dressed as a warning. */}
      {!perpCaution && perpLine && (
        <div className="sms-perp-note" data-unusual={perpSpot?.lean === 'unknown' ? '1' : '0'} data-testid="confluence-perp-line" style={{
          margin: '0 14px 10px', fontSize: 'var(--fs-caption)', fontWeight: 600, lineHeight: 1.5,
          color: 'var(--txt3)', padding: '8px 10px', borderRadius: 8,
          background: 'var(--bg2)', border: '0.5px solid var(--bdr)',
        }}>
          {perpLine}
        </div>
      )}

      <div style={{
        margin: '0 14px 12px', fontSize: 'var(--fs-caption)', fontWeight: 700, color: cfg.color,
        padding: '6px 10px', borderRadius: 8, textAlign: 'center',
        background: withAlpha(cfg.color, '10'), border: `0.5px solid ${withAlpha(cfg.color, '33')}`,
      }}>
        {sentenceCase(t(cfg.labelKey))}
      </div>

      {/* THE SCORE ON ITS SCALE (approved Arena layout, 2026-12-22): the number alone was confusing, so the bar shows where it sits between -100 (bear) and +100 (bull). Drawn from 981 px (CSS). */}
      <div className="sms-scale" data-testid="confluence-scale">
        <div className="sms-scale-track" role="img" aria-label={`${result.score >= 0 ? '+' : ''}${result.score}, ${t('CONFLUENCE_SCORE_SCALE')}`}>
          <span className="sms-scale-mid" />
          <span className="sms-scale-fill" style={{ left: result.score >= 0 ? '50%' : `${50 - Math.min(50, Math.abs(result.score) / 2)}%`, width: `${Math.min(50, Math.abs(result.score) / 2)}%`, background: result.verdict === 'MIXED' ? 'var(--txt2)' : cfg.color }} />
        </div>
        <div className="sms-scale-cap">{t('CONFLUENCE_SCORE_SCALE')}</div>
      </div>

      <div style={{ padding: '0 14px 14px', display: 'flex', flexDirection: 'column', gap: 5 }}>
        {factors.map((f, i) => {
          const isPenalty = f.kind === 'penalty';
          const active = isPenalty ? f.active : f.dir !== 'neutral';
          const col = isPenalty ? (f.active ? 'var(--amber)' : 'var(--txt3)')
            : f.dir === 'bull' ? 'var(--green-2)' : f.dir === 'bear' ? 'var(--red)' : 'var(--txt3)';
          const valueText = isPenalty
            ? (f.active ? t('CONFLUENCE_SCORE_PENALTY_ACTIVE', { weight: f.weight }) : t('CONFLUENCE_SCORE_PENALTY_CLEAR'))
            /* The SIGN carries the direction, not the glyph (#939). This read
               `▲ 12` / `▼ 12` - same number both ways, with bull/bear only in
               the arrow, so a screen reader heard "12" for a bearish factor
               and "12" for a bullish one. Same defect as the seven Math.abs
               sites; different mechanism, which is why a grep for Math.abs
               said this file was clean and I repeated that. */
            : (f.dir === 'neutral' ? '-' : `${f.dir === 'bull' ? '▲' : '▼'}\u00a0${f.dir === 'bull' ? '+' : '-'}${f.weight}`);
          return (
            <div key={i} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              fontSize: 'var(--fs-caption)', padding: '4px 8px', borderRadius: 6,
              background: active ? withAlpha(col, '0c') : 'transparent',
            }}>
              <span style={{ color: 'var(--txt2)' }}>{LIB_FACTOR_KEYS[f.label] ? t(LIB_FACTOR_KEYS[f.label]) : f.label}</span>
              <span className={!isPenalty && f.dir === 'bull' ? 'cs-val-bull' : undefined} style={{ color: col, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0, marginLeft: 8 }}>{valueText}</span>   {/* the triangle and its number never part (PM, item Q: "▼ -20" broke between them in ru at 1024-1440) */}
            </div>
          );
        })}
      </div>
      </>)}
    </div>
  );
}
