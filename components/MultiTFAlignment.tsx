'use client';
import { useEffect, useState } from 'react';
import { useMarket } from '@/lib/marketStore';
import { COINS } from '@/lib/coins';
import type { RsiTf } from '@/lib/rsiFromCandles';
import Tip from '@/components/Tip';
import { useLabels } from '@/lib/labels';
import { useAuth } from '@/components/AuthProvider';
import { isGatedTf } from '@/lib/limits';
import { formatRsi } from '@/lib/rsi';
import { publishVerdict, clearVerdict } from '@/lib/arenaVerdicts';

/* A stored capital label shown in sentence case (M6 item 1). Kept local: this file's test loads it with a fixed list of modules. */
const sentenceCase = (s: string): string => s.charAt(0) + s.slice(1).toLowerCase();

/* 'unknown' IS NOT 'neutral' (#1185). An absent RSI used to return 'neutral', which is also what a
   real 43-57 reading returns - so the badge said "Neutral" whether the market was balanced or we
   had no number at all, and those are different facts. The bar was already honest (it renders
   transparent when `rsi == null`, see RsiRow below); it was the badge that claimed a reading. */
type Bias = 'bullish' | 'bearish' | 'neutral' | 'unknown';

function getBias(rsi: number | null): Bias {
  if (rsi == null || !Number.isFinite(rsi)) return 'unknown';   // NaN/Infinity is no reading, the same rule as RsiRow's guard (QA review of #2576)
  if (rsi > 57) return 'bullish';
  if (rsi < 43) return 'bearish';
  return 'neutral';
}

function barFill(bias: Bias): string {
  if (bias === 'bullish') return 'var(--green-2)';
  if (bias === 'bearish') return 'var(--red)';
  /* --border-input, not a white literal (#653). The two arms above name a
     token and the neutral arm named nothing, so it could not follow a theme:
     white at 18% over --bg1 composites to 1.74:1 in dark and 1.04:1 in
     light. --border-input is the governed neutral boundary and measures
     3.05 / 3.62. NOT --mark-idle, whose comment says "signal marker when NOT
     firing" and would be the semantic fit - it measures 1.20, worse than the
     white it would replace. */
  return 'var(--border-input)';
}

function valColor(bias: Bias): string {
  if (bias === 'bullish') return 'var(--green-2)';
  if (bias === 'bearish') return 'var(--red)';
  return 'var(--txt2)';
}

function BiasBadge({ bias }: { bias: Bias }) {
  const { t } = useLabels();
  /* `unknown` gets its own glyph and words, not the neutral arrow: an em dash reads as "nothing
     here" where "→" reads as "sideways", which is a claim about the market. */
  const icon = bias === 'bullish' ? '▲' : bias === 'bearish' ? '▼' : bias === 'unknown' ? '—' : '→';
  const label = bias === 'bullish' ? t('MULTI_TF_ALIGNMENT_BIAS_BULLISH')
              : bias === 'bearish' ? t('MULTI_TF_ALIGNMENT_BIAS_BEARISH')
              : bias === 'unknown' ? t('MULTI_TF_ALIGNMENT_BIAS_UNKNOWN')
              : t('MULTI_TF_ALIGNMENT_BIAS_NEUTRAL');
  /* Bullish TEXT takes --green-fg, not --green-2 (#738).
   *
   * The badge puts its label on a 12% tint of its own signal colour - the
   * "signal colour on its own tint" shape --green-fg was created for (#652).
   * --green-2 aliases to --green under terminal, and terminal-light's --green
   * was chosen against FLAT grounds: its own comment names 4.752:1 on --bg2 as
   * the binding figure. On a tint of itself it does not hold.
   *
   * Measured on terminal light, --green on a 12% tint of itself:
   *
   *     --bg0  4.84      --bg1  4.35      --bg2  4.05
   *     --green-fg       6.53             5.87        5.47
   *
   * 4.35 is exactly what QA measured on /arena, so this is the mechanism
   * rather than a lookalike.
   *
   * BEARISH IS DELIBERATELY UNCHANGED. The symmetric edit would be --red-fg,
   * and the established pattern uses both - but --red on its own 12% tint
   * measures 6.06 / 5.43 / 5.06 and passes on every ground. Applying the
   * pattern for consistency would be a change with no defect behind it, and
   * it would spend --red-fg's meaning on a case that does not need it.
   *
   * bg and border keep the base token: the tint carries state, the foreground
   * carries legibility. Same split as MultiTFSqueezeView (#708). */
  const color = bias === 'bullish' ? 'var(--green-fg)' : bias === 'bearish' ? 'var(--red)' : 'var(--txt3)';
  const border = bias === 'bullish' ? 'color-mix(in srgb, var(--green-2) 40%, transparent)' : bias === 'bearish' ? 'color-mix(in srgb, var(--red) 40%, transparent)' : 'var(--border-input)';
  const bg = bias === 'bullish' ? 'color-mix(in srgb, var(--green-2) 12%, transparent)' : bias === 'bearish' ? 'color-mix(in srgb, var(--red) 12%, transparent)' : 'transparent';
  return (
    <span className="tf-bias" style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      padding: '2px 8px', borderRadius: 6,
      border: `1px solid ${border}`, background: bg,
      fontSize: 'var(--fs-caption)', fontWeight: 600, color, whiteSpace: 'nowrap',
    }}>
      <span className="tf-bias-icon">{icon} </span>{label}
    </span>
  );
}

/* `locked` strips the SIGNAL, then blurs what is left (#310).
 *
 * Order matters and it is the whole point. A blur that leaves the red/green
 * showing still leaks the call: someone who cannot read "62" can still read
 * bullish-or-bearish from the colour, and the badge carries it on its own. So
 * the bias is forced to 'neutral' BEFORE render - an absent colour is a fact,
 * whereas a blur radius is a guess about how much is unreadable.
 *
 * Same shape as #273, where backtesting was gated and still advertised: the
 * feature was blocked and the information was not. */
function RsiRow({ tf, rsi, bias, last, locked }: { tf: string; rsi: number | null; bias: Bias; last?: boolean; locked?: boolean }) {
  const { t } = useLabels();
  /* A timeframe with no reading is left out, never a bare dash (owner sweep 2026-11-18; QA staging sweep). A LOCKED row still shows, blurred. */
  if (!locked && (rsi == null || !Number.isFinite(rsi))) return null;
  if (locked) { rsi = null; bias = 'unknown'; }   // no reading, same as an absent RSI (#1185)
  const pct = rsi != null ? Math.min(100, Math.max(0, rsi)) : 0;
  return (
    <div className="tf-row" style={{
      display: 'grid',
      gridTemplateColumns: 'subgrid',   // the columns are the table's (.tf-table): every row and the header share one set of widths
      gridColumn: '1 / -1',
      alignItems: 'center',
      padding: '9px 0',
      borderBottom: last ? 'none' : '1px solid rgba(255,255,255,0.05)',
    }}>
      <span style={{ fontSize: 'var(--fs-caption)', fontWeight: 700, color: 'var(--txt2)' }}>{tf}</span>
      {/* Only the SIGNAL is obscured - the timeframe label above stays sharp, so a
          free user can see that 5m and 15m exist and are Pro rather than facing
          an unexplained smear. aria-hidden on each blurred part keeps a screen
          reader from reading out a value the screen is deliberately hiding. */}
      {/* dir="ltr": a QUANTITATIVE AXIS DOES NOT MIRROR (#353).
           An RSI track runs 0 on the left to 100 on the right, with the 50
           midline fixed at 50%. Mirroring it inverts the reading - an
           oversold bar would render as overbought, perfectly, and lie.
           This one is STATIC (left: '50%'), which is why the #353 survey
           missed it: that enumeration filtered for COMPUTED offsets, and a
           hardcoded percentage on an axis mirrors just as wrongly. */}
      <div dir="ltr" aria-hidden={locked || undefined} style={{ position: 'relative', height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.08)', ...(locked ? { filter: 'blur(5px)' } : {}) }}>
        <div style={{
          position: 'absolute', left: 0, top: 0, bottom: 0,
          width: `${pct}%`, borderRadius: 3,
          background: rsi == null ? 'transparent' : barFill(bias),
        }} />
        <div style={{
          position: 'absolute', left: '50%', top: -2, bottom: -2,
          width: 1, background: 'rgba(255,255,255,0.2)',
        }} />
      </div>
      <span aria-hidden={locked || undefined} style={{
        fontSize: 'var(--fs-label)', fontWeight: 700, textAlign: 'right',
        color: rsi == null ? 'var(--txt3)' : valColor(bias),
        fontFamily: 'var(--font-mono), monospace', whiteSpace: 'nowrap',
        ...(locked ? { filter: 'blur(5px)', userSelect: 'none' as const } : {}),
      }}>
        {locked ? '' : formatRsi(rsi)}
      </span>
      <div style={{ display: 'flex', justifyContent: 'flex-end', position: 'relative' }}>
        <div aria-hidden={locked || undefined} style={{ display: 'flex', justifyContent: 'flex-end', ...(locked ? { filter: 'blur(5px)', userSelect: 'none' as const } : {}) }}>
          {!locked && <BiasBadge bias={bias} />}
        </div>
        {/* THE LOCK IS SAID: a blurred row alone read as broken data. The same lock and "Pro" as the chart toolbar's locked timeframes. */}
        {locked && <span className="tf-lock" data-testid="tf-locked-pro"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>{t('ARENA_VERDICT_PRO')}</span>}
      </div>
    </div>
  );
}

/* ROW 366: a coin outside the curated list has no reading from /api/market/rsi. Its RSI comes from the candles the Arena already read for it
   (`candleRsi`, lib/rsiFromCandles.ts): no wait for a reading that is not coming, and no request of its own. */
/** How long the card waits for a first RSI answer that does not come before it says there is no data. */
const RSI_READ_CAP_MS = 60_000;

export default function MultiTFAlignment({ coin: coinProp, candleRsi, candleRsiLoading = false }: { coin?: string; candleRsi?: Partial<Record<RsiTf, number>>; candleRsiLoading?: boolean }) {
  const { t } = useLabels();
  const { store } = useMarket();
  /* Same `entitled` the rest of the app gates on - Pro OR active trial - so this
     card and the timeframe switcher in Arena can never disagree about who is a
     paying user (#310). */
  const { user, entitlementStatus, entitlementsLoading, loading: authLoading } = useAuth();
  /* Locked only once we KNOW the user is not entitled. While auth resolves,
     nothing is blurred: a Pro user briefly seeing their own paid signal smeared
     is a worse error than a free user seeing it a moment longer, and the row is
     re-rendered the instant the role lands.

     #1119: 'unknown' locks too, same as a confirmed not_entitled - no text
     here claims the user is on the free plan (the row is just blurred/capped
     with a "Pro only" tooltip, true regardless), so treating unknown as
     locked isn't the false assertion the owner's ruling forbids, it's just
     not granting something unconfirmed. */
  /* not while the plan is still resolving: a Pro account's Fast timeframes were drawn locked for the first 0.3-0.8 s (#1651) */
  const locked = (tf: string) => !authLoading && !(!!user && entitlementsLoading) && entitlementStatus !== 'entitled' && isGatedTf(tf);
  const coin = (coinProp ?? store.selectedCoin) as ReturnType<typeof useMarket>['store']['selectedCoin'];
  const d = store.coins[coin];
  const fromCandles = !(COINS as readonly string[]).includes(coin);
  const cr = fromCandles ? candleRsi ?? {} : null;

  const rsi5m     = cr ? cr['5m'] ?? null : d?.rsi5m ?? null;
  const rsi14     = cr ? cr['15m'] ?? null : d?.rsi14 ?? null;
  const rsi1h     = cr ? cr['1h'] ?? null : d?.rsi1h ?? null;
  const rsi4h     = cr ? cr['4h'] ?? null : d?.rsi4h ?? null;
  const rsiDaily  = cr ? cr['1d'] ?? null : d?.rsiDaily ?? null;
  const rsiWeekly = cr ? cr['1w'] ?? null : d?.rsiWeekly ?? null;
  const rsiMonthly = cr ? cr['1M'] ?? null : d?.rsiMonthly ?? null;

  const bias5m     = getBias(rsi5m);
  const bias14     = getBias(rsi14);
  const bias1h     = getBias(rsi1h);
  const bias4h     = getBias(rsi4h);
  const biasDaily  = getBias(rsiDaily);
  const biasWeekly = getBias(rsiWeekly);
  const biasMonthly = getBias(rsiMonthly);

  /* GATED ROWS ARE EXCLUDED FROM THE VERDICT (#310).
   *
   * Blurring 5m and 15m while still counting them would leak them straight back
   * out: the headline verdict is derived from the same biases, so a free user
   * could read the hidden signal off the aggregate. The majority threshold below
   * already scales to however many timeframes are wired in, so dropping two
   * needs no other change - it becomes a 5-timeframe majority instead of 7. */
  const biases = [
    ...(locked('5m')  ? [] : [bias5m]),
    ...(locked('15m') ? [] : [bias14]),
    bias1h, bias4h, biasDaily, biasWeekly, biasMonthly,
  ];
  const bullCount = biases.filter(b => b === 'bullish').length;
  const bearCount = biases.filter(b => b === 'bearish').length;
  // Majority of the timeframes that HAVE a reading. A hidden row (no RSI) is not a vote: counting it made three Bullish rows out of three read
  // "Mixed signals" when the other timeframes had no data (QA review of #2576).
  const majority = Math.floor(biases.filter(b => b !== 'unknown').length / 2) + 1;

  /* NO READINGS IS NOT "MIXED" (PM audit 2026-11-17, high): with fewer than two timeframes carrying an RSI value the card said "Mixed signals / no clear bias" over rows of dashes, which reads as an analysis. It says
     "No data" and "RSI readings unavailable right now" instead. */
  const noData = biases.filter(b => b !== 'unknown').length < 2;
  /* BEFORE THE FIRST READ ARRIVES THE CARD IS LOADING, NOT 'NO DATA' (PM): it says 'No data' only after the same 20 s grace the EMA card uses, or when the price feed reports failed. */
  const [graceOver, setGraceOver] = useState(false);
  useEffect(() => {
    setGraceOver(false);
    if (!noData) return;
    const id = setTimeout(() => setGraceOver(true), 20_000);
    return () => clearTimeout(id);
  }, [noData, coin]);
  /* THE GRACE COUNTS ONLY ONCE THE RSI READ HAS ANSWERED OR FAILED (PM, 2 Jan 2027): a cold server fill can take longer than 20 s, and the card said
     "Unavailable" for readings still on their way, then the verdict a few seconds later. While the read is out the card says loading; a first
     read that never answers counts as failed after RSI_READ_CAP_MS, so the card cannot wait for ever. */
  const rsiPending = !fromCandles && store.rsiRead === 'pending';
  const [capOver, setCapOver] = useState(false);
  useEffect(() => {
    setCapOver(false);
    if (!noData || !rsiPending) return;
    const id = setTimeout(() => setCapOver(true), RSI_READ_CAP_MS);
    return () => clearTimeout(id);
  }, [noData, rsiPending, coin]);
  /* A coin read from its own candles waits only for that read (row 366), never for the route's grace. */
  const noDataShown = noData && (fromCandles ? !candleRsiLoading : (graceOver && !rsiPending) || capOver || store.pricesFailed);
  const loadingState = noData && !noDataShown;

  /* ALIGNED MEANS NONE AGAINST (row 241, PM 2026-12-28): a majority with even one timeframe the other way is "Conflicting", not Bullish or Bearish - the same rule
     as the Confluence score's Multi-TF RSI factor (lib/confluence.ts), so the card and the panel never disagree about whether the timeframes line up. */
  const verdict: 'bullish' | 'bearish' | 'conflicting' | 'mixed' =
    bullCount >= majority && bearCount === 0 ? 'bullish'
    : bearCount >= majority && bullCount === 0 ? 'bearish'
    : (bullCount > 0 && bearCount > 0) ? 'conflicting'
    : 'mixed';

  const verdictLabel = loadingState ? t('EMA_PHASE_LOADING') : noData ? t('MULTI_TF_ALIGNMENT_VERDICT_NO_DATA') : verdict === 'bullish' ? t('MULTI_TF_ALIGNMENT_VERDICT_BULLISH') : verdict === 'bearish' ? t('MULTI_TF_ALIGNMENT_VERDICT_BEARISH') : verdict === 'conflicting' ? t('MULTI_TF_ALIGNMENT_VERDICT_CONFLICTING') : t('MULTI_TF_ALIGNMENT_VERDICT_MIXED');
  /* BULLISH TEXT IS --green-fg, NOT --green-2 (#1185 axe item): in the light terminal theme --green-2 (#14702c) on its own 10% tint over the card measured 4.48:1 on --bg1 and 4.17:1 on --bg2, under AA at 12px bold; --green-fg (#0f5a22) is 6.04 / 5.63 and is what the row chips already use (#738). The tint and border stay --green-2. */
  const verdictColor = noData ? 'var(--txt3)' : verdict === 'bullish' ? 'var(--green-fg)' : verdict === 'bearish' ? 'var(--red)' : verdict === 'conflicting' ? 'var(--amber)' : 'var(--txt3)';
  const verdictBorder = noData ? 'var(--bdr)' : verdict === 'bullish' ? 'color-mix(in srgb, var(--green-2) 40%, transparent)' : verdict === 'bearish' ? 'color-mix(in srgb, var(--red) 40%, transparent)' : verdict === 'conflicting' ? 'color-mix(in srgb, var(--amber) 40%, transparent)' : 'var(--border-input)';
  const verdictBg = noData ? 'transparent' : verdict === 'bullish' ? 'color-mix(in srgb, var(--green-2) 10%, transparent)' : verdict === 'bearish' ? 'color-mix(in srgb, var(--red) 10%, transparent)' : verdict === 'conflicting' ? 'color-mix(in srgb, var(--amber) 10%, transparent)' : 'transparent';

  /* NOTHING TO SHOW AFTER THE WAIT: THE CARD IS LEFT OUT (QA signed-out matrix 2020-11-20, owner's zero-failure-text rule): it said "No data" over rows of dashes and "RSI readings unavailable right now". Every hook above has run, so returning here is safe. */
  /* The Arena header's verdict row shows this card's verdict (lib/arenaVerdicts.ts): the same words, for this coin only. */
  useEffect(() => {
    publishVerdict('timeframes', { coin, state: loadingState ? 'loading' : noData ? 'unavailable' : 'ready', text: verdictLabel, tone: verdict === 'bullish' ? 'bull' : verdict === 'bearish' ? 'bear' : verdict === 'conflicting' ? 'warn' : 'neutral' });
    return () => clearVerdict('timeframes', coin);
  }, [coin, loadingState, noData, verdictLabel, verdict]);

  if (noDataShown) return null;

  const footerText = loadingState
    ? ''
    : noData
    ? t('MULTI_TF_ALIGNMENT_FOOTER_NO_DATA')
    : verdict === 'bullish'
    ? t('MULTI_TF_ALIGNMENT_FOOTER_BULLISH')
    : verdict === 'bearish'
    ? t('MULTI_TF_ALIGNMENT_FOOTER_BEARISH')
    : verdict === 'conflicting'
    ? t('MULTI_TF_ALIGNMENT_FOOTER_CONFLICTING')
    : t('MULTI_TF_ALIGNMENT_FOOTER_MIXED');

  return (
    <div className="edge-card" id="arena-panel-timeframes" style={{ marginBottom: 10 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
        {/* minWidth: 0 so a long title (Russian) can shrink and wrap instead of pushing the verdict badge past the screen at 390 px (QA's element dump: the badge ended at 459 px). */}
        <div style={{ minWidth: 0, flex: '1 1 auto' }}>
          {/* The title WRAPS (PM: a cut-off title hides what the card is, and Russian is where it would cut): the label class is nowrap + ellipsis for the one-line cards, so this one opts out. */}
          <div className="edge-card-label" style={{ marginBottom: 2, whiteSpace: 'normal', overflow: 'visible', textOverflow: 'clip', overflowWrap: 'break-word' }}>
            <Tip width={240} text={`${t('MULTI_TF_ALIGNMENT_TOOLTIP')} ${t('MULTI_TF_ALIGNMENT_SUBTITLE', { coin: coin.toUpperCase() })} ${footerText}`.trim()}>
              {t('MULTI_TF_ALIGNMENT_TITLE')}
            </Tip>
          </div>
          <div className="tf-sub" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>
            {t('MULTI_TF_ALIGNMENT_SUBTITLE', { coin: coin.toUpperCase() })}
          </div>
        </div>
        <span className="tf-verdict" style={{
          display: 'inline-flex', alignItems: 'center',
          padding: '3px 10px', borderRadius: 6,
          border: `1px solid ${verdictBorder}`, background: verdictBg,
          fontSize: 'var(--fs-caption)', fontWeight: 700, color: verdictColor,
          whiteSpace: 'nowrap', flexShrink: 0, marginTop: 1,
        }}>
          {verdictLabel}
        </span>
      </div>

      {/* THE NUMBER AND THE BADGE TAKE THEIR OWN WIDTH, THE RSI BAR GIVES WAY (QA, Arena ru 390: "Медвежий" lay over the RSI number, "40.7" read
          "40."; the header "Значение" was wider than its 34 px column). One grid for the header and every row (subgrid), so the columns still line up;
          the value and bias columns are as wide as their widest cell in this language, and only the bar shrinks. */}
      <div className="tf-table" style={{ display: 'grid', gridTemplateColumns: '28px minmax(0, 1fr) max-content max-content', columnGap: 8 }}>
      {/* Column headers */}
      <div className="tf-cols" style={{
        display: 'grid', gridTemplateColumns: 'subgrid', gridColumn: '1 / -1',
        marginTop: 12, marginBottom: 0,
      }}>
        <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--txt3)', fontWeight: 600 }}>{t('MULTI_TF_ALIGNMENT_COL_TF')}</span>
        <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--txt3)', fontWeight: 600 }}>{t('MULTI_TF_ALIGNMENT_COL_RSI')}</span>
        <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--txt3)', fontWeight: 600, textAlign: 'right', whiteSpace: 'nowrap' }}>{sentenceCase(t('MULTI_TF_ALIGNMENT_COL_VAL'))}</span>
        <span style={{ fontSize: 'var(--fs-micro)', color: 'var(--txt3)', fontWeight: 600, textAlign: 'right', whiteSpace: 'nowrap' }}>{sentenceCase(t('MULTI_TF_ALIGNMENT_COL_BIAS'))}</span>
      </div>

      <RsiRow tf="5m"  rsi={rsi5m} bias={bias5m} locked={locked('5m')} />
      <RsiRow tf="15m" rsi={rsi14} bias={bias14} locked={locked('15m')} />
      <RsiRow tf="1h"  rsi={rsi1h} bias={bias1h} />
      <RsiRow tf="4h"  rsi={rsi4h} bias={bias4h} />
      <RsiRow tf="1D"  rsi={rsiDaily} bias={biasDaily} />
      <RsiRow tf="1W"  rsi={rsiWeekly} bias={biasWeekly} />
      <RsiRow tf="1M"  rsi={rsiMonthly} bias={biasMonthly} last />
      </div>

      {/* Footer */}
      <div className="tf-foot" style={{
        marginTop: 10, padding: '8px 10px', borderRadius: 8,
        background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)',
        fontSize: 'var(--fs-caption)', color: 'var(--txt2)',
      }}>
        {footerText}
      </div>
    </div>
  );
}
