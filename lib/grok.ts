import { coinSearchName, coinTicker } from './coinNews.ts';
import { SHARE_EDGES } from './fundingBands.ts';
import { deadlineSignal } from './deadlineSignal.ts';
import { extractReadInputs, dropContradictingClauses, dropStructuredContradictions, levelContradictsClose, misreadSides, priceSupportFromPrompt, dropUnsupportedPrices, unsupportedPrices } from './readSanity.ts';
import { getAuthToken } from './supabase.ts';
import { nextResetLocalTime } from './resetTime.ts';
import { wilderRsiSeries } from './rsi.ts';
import { priceText } from './numberFormat.ts';
import { stopTooClose } from './strategies/shared.ts';
import type { ArenaStrategyRead, StrategyReading } from './arenaStrategyRead.ts';

export interface GrokUsageInfo {
  deep_used:     number; deep_limit:     number;
  quick_used:    number; quick_limit:    number;
  chat_used:     number; chat_limit:     number;
  search_used:   number; search_limit:   number;
  briefing_used: number; briefing_limit: number;
  // Shared daily budget across all 11 one-shot AI tools (thesis check, pine
  // script, SMC snapshot, on-chain, ...). Pro-only - a 0 limit means this tier
  // has no pool (free is capped per tool instead), and the UI hides the ring.
  // Optional because a cached/in-flight response from before this field
  // existed would otherwise render NaN.
  tool_pool_used?:  number;
  tool_pool_limit?: number;
}

/** Client-side proxy call - routes through /api/grok (key stays server-side, rate-limited).
 *  getAuthToken(), not a raw getSession() - #1168. This backs Arena's QUICK/DEEP/ASK AI
 *  buttons, and the caller's own `finally` (which resets the loading spinner) never runs
 *  until this call settles - an unbounded getSession() here hung the button forever on a
 *  degraded auth backend, on the single most-used action in the app. */
/**
 * Ask the server for a read.
 *
 * THIS SENDS DATA, NOT A PROMPT (#1631 item 5). It used to post the finished text with `coin` and `tf`
 * beside it as labels, which was the whole defect: the server's coin and timeframe gates could only check
 * the labels, so a hand-made request could declare one coin and ask about another. The server now builds
 * the prompt from `ctx` and `chart`, and reads the gated values out of the same objects - `coin` and
 * `session` from the context, `tf` from the chart - so there is no second place for a request to disagree
 * with itself.
 *
 * `selection` travels as indicator IDENTIFIERS. The sentences that tell the model to weigh them live on
 * the server, because they are instructions rather than data and this call is caller-controlled.
 */
/** Client deadlines for the read call (ms). Exported so the PR table and the tests name the same numbers. */
export { GROK_QUICK_TIMEOUT_MS, GROK_DEEP_TIMEOUT_MS } from './grokDeadlines.ts';
import { GROK_QUICK_TIMEOUT_MS, GROK_DEEP_TIMEOUT_MS } from './grokDeadlines.ts';

export async function callGrokViaProxy(
  ctx: GrokContext,
  chart: ChartData,
  type: 'quick' | 'deep',
  selection: readonly string[] = [],
  /** The reader's language. The server validates it (resolveReadLocale) and asks for the free text in it. */
  locale: string = 'en',
  /** The picked Arena strategy's id, or null. Only the id is sent: the server computes the strategy's call itself from its own candles. */
  strategy: string | null = null,
): Promise<{ result: CombinedResult; usage: GrokUsageInfo | null }> {
  const token = await getAuthToken();

  /* A read that never answers must end in an honest error, never a disabled button forever (OWNER-RULES 21). The server aborts its own
     upstream call at 180 s (lib/xai.ts), so Deep (which searches) is given just over that and Quick a shorter bound. */
  let res: Response;
  try {
    res = await fetch('/api/grok', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ context: ctx, chart, type, selection, locale, strategy }),
      signal: deadlineSignal(type === 'deep' ? GROK_DEEP_TIMEOUT_MS : GROK_QUICK_TIMEOUT_MS),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'TimeoutError') throw Object.assign(new Error('READ_TIMEOUT'), { code: 'READ_TIMEOUT' });
    // 142qc1: a connection that dropped is a TypeError whose text ("Failed to fetch") is the browser's own. Passed on as a code so the page says it in words.
    if (e instanceof TypeError) throw Object.assign(new Error('READ_DROPPED'), { code: 'READ_DROPPED' });
    throw e;
  }

  if (!res.ok) {
    /* `?? {}`: a failure whose body is the JSON literal `null` parsed to null and threw a TypeError at the first `err.` read, before any code or log line (QA review of #2723). */
    const err = ((await res.json().catch(() => ({}))) ?? {}) as { error?: string; code?: string; refunded?: boolean; charged?: boolean; refundState?: 'given' | 'queued' | 'refused'; usage?: GrokUsageInfo };
    // The Pro gate (#1263) answers 403 { error: 'PRO_REQUIRED', message } with the code in
    // `error`, not `code`. Passed on as a code so the caller can show its own labelled locked
    // state - used as the message it reached Arena's banner as the raw text "PRO_REQUIRED".
    if (res.status === 403 && err.error === 'PRO_REQUIRED') {
      throw Object.assign(new Error('PRO_REQUIRED'), { code: 'PRO_REQUIRED', usage: err.usage });
    }
    // #1596: refused because the coin is Pro-only for this account. Passed on as a code so the page shows its labelled line, not raw text.
    if (res.status === 403 && err.code === 'COIN_LOCKED') {
      throw Object.assign(new Error('COIN_LOCKED'), { code: 'COIN_LOCKED', usage: err.usage });
    }
    /* #1631 item 5: this tab is running JS from before the route stopped accepting a browser-built prompt. The generic branch below
       would pass the code through anyway, but it would show the server's English sentence - and this is the one refusal a PAYING user
       can hit by doing nothing wrong, on the button they pay for. It gets a translated line telling them to reload, not a failure. */
    if (err.code === 'STALE_CLIENT') {
      throw Object.assign(new Error('STALE_CLIENT'), { code: 'STALE_CLIENT', usage: err.usage });
    }
    /* #1263: the coin selector offers every instrument both venues trade, and the AI read covers the
       tracked list only. Passed on as a code so the page says which coins can be read, in the user's
       language, instead of the server's "Invalid request." - a sentence that blames them for picking
       an entry we rendered. */
    if (err.code === 'COIN_NOT_TRACKED') {
      throw Object.assign(new Error('COIN_NOT_TRACKED'), { code: 'COIN_NOT_TRACKED', usage: err.usage });
    }
    /* A SERVER FAILURE NAMES ITSELF IN THE CONSOLE (#1651): six signed-in 502s on a Deep click were seen and the URL was never identified, because the
       thrown error carried only the server's sentence. One fixed line: method, path, status, read type and the server's error code (a closed
       upper-case word, or 'none' for a proxy page with no JSON). No query string, token, header, request body, user id or email can reach it. */
    if (res.status >= 500) {
      const code = typeof err.code === 'string' && /^[A-Z_]{1,32}$/.test(err.code) ? err.code : 'none';
      console.error(`[read] POST /api/grok ${res.status} ${type} ${code}`);
    }
    /* 142fa: refusals the page words itself. The server's English line (one of them asked for a reload) is never shown. */
    if (err.code === 'PLAN_UNKNOWN' || err.code === 'UNAVAILABLE' || err.code === 'MARKET_UNAVAILABLE' || err.code === 'COIN_REQUIRED') {
      throw Object.assign(new Error(err.code), { code: err.code, usage: err.usage, charged: err.charged });
    }
    const msg = err.code === 'RATE_LIMIT'
      ? `${err.error ?? 'Rate limit reached.'} Resets at ${nextResetLocalTime()}.`
      : err.error ?? 'The AI read failed. Try again.';  // never the vendor name (product UI says "AI" only)
    /* `reason` is which cap was hit (the server's x-ai-reason header), so the page can say it in the customer's language and clock instead of showing the server's English sentence (PM-B65). */
    throw Object.assign(new Error(msg), { code: err.code, refunded: err.refunded, refundState: err.refundState, usage: err.usage, status: res.status, reason: res.headers?.get?.('x-ai-reason') ?? '' });
  }

  /* The answer is checked here, once, because every reader downstream (the page's raid alert, the result card, the history, the saved
     signal) reads fields straight off `result`. A 200 whose body is `{}`, not JSON, or a result without a signal used to come back as
     `{ result: undefined }` and surface as the raw text "Cannot read properties of undefined (reading 'raidSetup')" (#1583). The real
     route cannot produce that (parseCombinedResponse always returns every field), so this guards a proxy, a cache, a stale deploy or a
     stub. A missing signal or confidence is REFUSED rather than defaulted: "unknown" must not be shown as FLAT or 0%. */
  let body: unknown;
  try { body = await res.json(); } catch { body = null; }
  const b = (typeof body === 'object' && body !== null ? body : {}) as { result?: unknown; usage?: unknown };
  const result = normalizeCombinedResult(b.result, chart.tf, ctx.session);
  /* No `refunded` flag, DELIBERATELY. This is a 200 the route believed it answered, so it reserved the read and never called
     refundUsageColumn - the read really is counted. The page treats an absent flag as counted for exactly this reason, which also
     makes the absent case the safe default everywhere else: a transport that drops the field understates our generosity rather
     than telling a customer their money came back when it did not. */
  if (!result) throw Object.assign(new Error(GROK_EMPTY_ANSWER_MESSAGE), { code: 'BAD_ANSWER' });
  return { result, usage: normalizeGrokUsage(b.usage) };
}

const USAGE_KEYS = ['deep_used', 'deep_limit', 'quick_used', 'quick_limit', 'chat_used', 'chat_limit', 'search_used', 'search_limit', 'briefing_used', 'briefing_limit'] as const;

/** The usage the page shows in its chips, or null. A partial object would put `undefined` into the counters (NaN, "undefined of undefined"), and
 *  null is the value every consumer already handles ("unknown" shows nothing rather than a false 0). */
export function normalizeGrokUsage(raw: unknown): GrokUsageInfo | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const u = raw as Record<string, unknown>;
  for (const k of USAGE_KEYS) if (typeof u[k] !== 'number' || !Number.isFinite(u[k] as number)) return null;
  return raw as GrokUsageInfo;
}

/** Shown when the AI endpoint answered 200 but with nothing usable. Plain, no jargon, says what to do. */
export const GROK_EMPTY_ANSWER_MESSAGE = 'The AI read came back empty. Try again in a moment.';

/** #1651 item 3: shown when the answer named no verdict we can read, even after one retry. Never replaced by a default FLAT ("Wait"). */
export const GROK_UNREADABLE_ANSWER_MESSAGE = 'The AI answer did not give a clear verdict, so it is not shown. Try again in a moment.';

/* Re-exported from lib/verdictChecks.ts, which must stay import-free: the Deep canary runs with no
 * `npm ci`, and importing a VALUE from this file drags in lib/supabase.ts and @supabase/supabase-js.
 * That broke the canary's selfcheck job in CI while passing locally. Importers here are unaffected. */
export { VERDICT_RESTATED_CHECK, READ_MISMATCH_CHECK } from './verdictChecks.ts';
import { READ_MISMATCH_CHECK } from './verdictChecks.ts';

/** Shown when the answer was stopped at the output limit: a read that ends mid-thought is never shown as a finished one. The use is given back. */
export const GROK_CUT_SHORT_MESSAGE = 'This read was cut short, so it is not shown. Try again in a moment.';

/** Shown when the read's own sentences all contradicted the market data it was given. The use is given back. */
export const GROK_MISMATCH_MESSAGE = "This read didn't match the market data, so it isn't shown. Try again in a moment.";

/** The SIGNAL and CONFIDENCE lines, shared by parseVerdict and parseCombinedResponse so the two can never read an answer differently.
 *  `\*{0,2}` after the colon: "**SIGNAL:** BEARISH" (bold label, value outside it) left "**" between the colon and the value after the
 *  line-edge strip, missed the match and was read as FLAT at 0% (#1651 item 3, found by its probe). */
/* ANCHORED (#1651 AI read hunt): the label starts a line (after a bullet or a number) or follows a separator, and the value ends at a word boundary, so "SIGNAL: FLATTENING" is not FLAT and a label inside a sentence is not a verdict. */
const LABEL_START = String.raw`(?:^|[|;])[ \t]*(?:[-*>#]+[ \t]*)?(?:\d+[.)][ \t]*)?`;
const SIGNAL_LINE = new RegExp(`${LABEL_START}SIGNAL:\\s*(LEAN BULLISH|LEAN BEARISH|BULLISH|BEARISH|FLAT)\\b`, 'im');
const CONFIDENCE_LINE = new RegExp(`${LABEL_START}CONFIDENCE:[ \\t]*([^\\n|;]*)`, 'im');

/** THE CONFIDENCE AS A WHOLE NUMBER 0-100, OR NULL (#1651 AI read hunt). The scales a model uses are read for what they say: "72", "72%", "0.8" (a share, so 80), "8/10" (80), "85/100". A range ("85-90"), anything
 *  else after the number, a value outside 0-100 or no number is NOT turned into a number: the caller treats it as unreadable (one restate, then refusal and refund). A wrong number is worse than none. */
export function parseConfidenceText(raw: string | undefined | null): number | null {
  if (raw == null) return null;
  const m = /^\s*(\d+(?:\.\d+)?)\s*(%|\/\s*(\d+(?:\.\d+)?))?\s*(.*)$/.exec(raw);
  if (!m) return null;
  if (m[4] && !/^[.)\]]*$/.test(m[4].trim()) && /^(?:-|\u2013|\u2014|~|to\b)\s*\d/i.test(m[4].trim())) return null;   // a range
  const n = Number(m[1]);
  let v: number;
  let scaled = false;   // a share or a ratio turned into a percentage is rounded; a number the model wrote as a percentage keeps its whole part (90.7 reads as 90, as it always did)
  if (m[3] !== undefined) { const d = Number(m[3]); if (!(d > 0)) return null; v = (n / d) * 100; scaled = true; }
  else if (m[2] === '%') v = n;
  else if (m[1].includes('.') && n <= 1) { v = n * 100; scaled = true; }
  else v = n;
  if (!Number.isFinite(v) || v < 0 || v > 100) return null;
  return scaled ? Math.round(v) : Math.floor(v);
}

/* #1721: markdown is STRIPPED before matching rather than tolerated inside the pattern. `\*{0,2}` used to sit between the colon and
   the whitespace, so "**SIGNAL:** BULLISH" matched and "SIGNAL: **BULLISH**" did not - and bolding the VALUE is the single most
   ordinary thing a model does to a labelled field. The asymmetry was invisible precisely because the pattern looked like it handled
   asterisks. Widening it again would buy one more spelling and still miss `*BULLISH*`, `__BULLISH__` and backticks; one strip covers
   the class. The emphasis characters are the only thing removed - letters, digits and the colon are untouched, so UNREADABLE stays
   unreadable rather than being coerced into a verdict. */
const stripMarkdown = (line: string) => line.replace(/[*_`]/g, '');

/** #1651 item 3: the verdict read STRICTLY - one of the five signals and a whole-number confidence 0-100 - or null. parseCombinedResponse
 *  reads the same two lines but falls back to FLAT and 0 when they are missing, so an answer the model wrote in the wrong shape used to be
 *  shown as a confident-looking "Wait". The route asks once more when this is null, then refuses. Same normalisation and patterns as
 *  parseCombinedResponse, so every answer that parsed before still parses. */
export function parseVerdict(text: string): { signal: CombinedResult['signal']; confidence: number } | null {
  const clean = normalizeHeaders(text).split('\n').map(stripMarkdown).join('\n');
  const signal = clean.match(SIGNAL_LINE)?.[1]?.toUpperCase();
  const confidence = parseConfidenceText(clean.match(CONFIDENCE_LINE)?.[1]);
  if (!signal || confidence === null) return null;
  return { signal: signal as CombinedResult['signal'], confidence };
}

/** #1651 item 3: the one retry. It asks the model to restate the verdict its OWN answer reached - not to analyse again, so it needs no
 *  search and no market data - and to say UNREADABLE rather than invent one. The answer is cut to 8,000 characters (a Deep answer is
 *  bounded at 2,000 output tokens, well inside that). */
export function buildVerdictRepairPrompt(answer: string): string {
  return [
    'Below is a market analysis. Restate the verdict it reaches in exactly two lines and nothing else:',
    'SIGNAL: one of BULLISH, LEAN BULLISH, FLAT, LEAN BEARISH, BEARISH',
    'CONFIDENCE: a whole number from 0 to 100',
    'Use only what the analysis itself concludes. Do not analyse the market again. If the analysis reaches no verdict, reply with the single word UNREADABLE.',
    '',
    '--- ANALYSIS ---',
    answer.slice(0, 8000),
  ].join('\n');
}

/** The most WHY bullets a read can carry, Quick and Deep alike (owner rule 22; PM 2026-11-18: 3 bullets, 12 words). */
export const WHY_MAX = 3;
/** A bullet over this many words is not a reason a reader takes in at a glance (rule 22 asks for 12); the parser drops it rather than cutting it mid-sentence, and the card falls back to the first sentences of `reasoning` when none is left. */
const WHY_MAX_WORDS = 12;
const WHY_LINE_QUICK = "WHY: [UP TO 3 lines, each starting with '- ': ONE reason per line, 12 words or fewer, plain words a beginner understands (no abbreviations the reader must look up), stating what the data shows now - never a forecast, never advice.]";
const WHY_LINE_DEEP = WHY_LINE_QUICK;
const SIGNALS: ReadonlyArray<CombinedResult['signal']> = ['BULLISH', 'LEAN BULLISH', 'FLAT', 'LEAN BEARISH', 'BEARISH'];
const strOrEmpty = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

/** A complete CombinedResult from whatever the endpoint sent, or null when it is not an answer at all. Missing LISTS and TEXT become empty
 *  (nothing to show is a true statement); a missing or invalid `signal` or `confidence` is NOT filled in (that would present an unknown
 *  as a real verdict), so the result is refused. */
export function normalizeCombinedResult(raw: unknown, tf: string, session: string): CombinedResult | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.signal !== 'string' || !SIGNALS.includes(r.signal as CombinedResult['signal'])) return null;
  if (typeof r.confidence !== 'number' || !Number.isFinite(r.confidence)) return null;
  const levels = Array.isArray(r.levels)
    ? (r.levels as unknown[]).filter((l): l is CombinedResult['levels'][number] => {
        const x = l as Record<string, unknown> | null;
        return !!x && typeof x.price === 'number' && Number.isFinite(x.price) && typeof x.label === 'string' && (x.type === 'support' || x.type === 'resistance');
      })
    : [];
  const strings = (v: unknown): string[] => (Array.isArray(v) ? (v as unknown[]).filter((x): x is string => typeof x === 'string') : []);
  const bias = r.bias === 'BULLISH' || r.bias === 'BEARISH' || r.bias === 'NEUTRAL' ? r.bias : null;
  const raidSetup = r.raidSetup === 'SHORT SQUEEZE' || r.raidSetup === 'LONG FLUSH' ? r.raidSetup : null;
  const c = r.counted as Record<string, unknown> | null | undefined;
  const counted = c && typeof c === 'object' && Number.isInteger(c.bullish) && Number.isInteger(c.bearish)
    ? { bullish: c.bullish as number, bearish: c.bearish as number } : null;
  /* #1631 A+D: carried only when the answer has them. A result from before them (a cache, a stub) has none, and "absent" is the true
     reading - an invented empty list would claim the server checked something it never saw. */
  const extra: Pick<CombinedResult, 'citations' | 'counted' | 'checks' | 'why' | 'patternBias' | 'fixedLevels'> = {};
  const fl = r.fixedLevels as Record<string, unknown> | null | undefined;
  if (fl && typeof fl === 'object') {
    const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
    extra.fixedLevels = { above: num(fl.above), below: num(fl.below) };
  }
  if ('citations' in r) extra.citations = strings(r.citations).filter((u) => /^https?:\/\//.test(u)).slice(0, 10);
  if ('counted' in r) extra.counted = counted;
  if ('checks' in r) extra.checks = strings(r.checks);
  if ('why' in r) extra.why = strings(r.why).slice(0, WHY_MAX);
  // Index-aligned with `patterns`, so it is kept only when it still lines up with them; anything that is not one of the three enums is null (neutral colour).
  if (Array.isArray(r.patternBias) && Array.isArray(r.patterns) && r.patternBias.length === strings(r.patterns).length) {
    extra.patternBias = (r.patternBias as unknown[]).map((b) => (b === 'BULLISH' || b === 'BEARISH' || b === 'NEUTRAL' ? b : null));
  }
  return {
    signal: r.signal as CombinedResult['signal'],
    confidence: Math.max(0, Math.min(100, r.confidence)),
    levels,
    chartAnalysis: strOrEmpty(r.chartAnalysis),
    patterns: strings(r.patterns),
    reasoning: strOrEmpty(r.reasoning),
    catalysts: strings(r.catalysts),
    waitFor: strOrNull(r.waitFor),
    bias,
    raidSetup,
    raidTarget: strOrNull(r.raidTarget),
    raidTrigger: strOrNull(r.raidTrigger),
    ...extra,
    analyzedAt: typeof r.analyzedAt === 'number' && Number.isFinite(r.analyzedAt) ? r.analyzedAt : Date.now(),
    tf: typeof r.tf === 'string' && r.tf ? r.tf : tf,
    session: typeof r.session === 'string' && r.session ? r.session : session,
  };
}

/** Fetch today's usage without running an analysis - call on page mount.
 *  getAuthToken(), not a raw getSession() - #1165/#1166 bounded it. This is
 *  mounted root-wide (GrokUsageProvider, in AppShell) for every signed-in
 *  visitor on every route, so an unbounded call here hangs the whole app,
 *  not just this feature. A timed-out token already falls through the same
 *  `if (!token) return null` path below as a genuinely missing one - the
 *  provider already renders nothing rather than a false "0 used" for a
 *  null usage (see GrokUsageProvider.tsx and every consumer's `if (!usage)`
 *  guard), so there is no silent-empty-quota risk here the way there was
 *  for loadPriceAlerts. */
export async function fetchGrokUsage(): Promise<GrokUsageInfo | null> {
  const token = await getAuthToken();
  if (!token) return null;
  try {
    const res = await fetch('/api/grok', {
      headers: { Authorization: `Bearer ${token}` },
      signal: deadlineSignal(20_000),
    });
    if (!res.ok) return null;
    const { usage } = await res.json() as { usage: GrokUsageInfo | null };
    return usage;
  } catch { return null; }
}

export interface GrokContext {
  coin: string;
  price: string;
  change24h: string;
  fundingRate: string;
  openInterest: string;
  fearGreed: string;
  btcDominance: string;
  session: string;
  clusters: string;
  news: string;
  /* technicals */
  rsi14: string;
  ma20: string;
  priceVsMA: string;
  volRatio: string;
  longShortRatio: string;
  /* macro */
  oilPrice: string;
  bonds10y: string;   // US 10Y Treasury yield, nominal (#1631 C)
  real10y: string;    // US 10Y TIPS real yield, FRED DFII10 (#311)
  /* spot ETF net flows by US trading day, newest first, e.g. "2026-10-20 +$23.2M | 2026-10-19 +$526.7M" or "unavailable" (#1631 A) */
  etfFlows: string;
  ethEtfFlows: string;
  /* upcoming events */
  upcomingEvents: string;
  /* multi-timeframe RSI */
  rsi1h: string;
  rsi4h: string;
  rsiDaily: string;
  /* cumulative volume delta */
  cvd: string;
  cvdDivergence: string; // 'Bullish divergence', 'Bearish divergence', or 'None'
  /* basis (perp premium vs spot) */
  basis: string;
  /* fibonacci nearest level */
  fibNearest: string;
  /* order book walls */
  orderWalls: string;
  /* Bollinger Squeeze score */
  squeezeScore: string;
  /* Deribit options */
  pcRatio: string;
  maxPain: string;
  /* Gamma Exposure (GEX) */
  btcGex: string;
  /* exchange & on-chain flows */
  exchangeNetFlow: string;
  stablecoinFlow: string;
  /* liquidation cascade */
  cascadeLine: string;
  /* whale net flow (last 1h, selected coin) */
  whaleFlow: string;
  /* liquidation clusters */
  liqLevels: string;
  /* BTC dominance trend */
  btcDomTrend: string;
  /* where capital sits between BTC and the alt complex - see lib/sectorRotation.ts */
  sectorRotation: string;
  /* latest market-structure break from price alone - see lib/priceAction.ts */
  structureBreak: string;
  /* volume profile */
  pocLine: string;
  /* macro correlations */
  dxyLine: string;
  spxLine: string;
  goldLine: string;
  /* Taker Buy/Sell aggression ratio */
  takerRatio: string;
  /* Coinbase Premium Index */
  cbPremium: string;
  /* VWAP vs current price */
  vwap: string;
  /* OI Trend vs Price divergence */
  oiTrend: string;
  /* cross-exchange funding rate comparison */
  crossExchangeFunding: string;
  /* Setup Scanner - squeeze risk score for selected coin */
  setupScan: string;
  /* Distribution score - big players taking profit into strength */
  distribution: string;
  /* OI 1h change from OI Spike Scanner */
  oi1hChange: string;
  /* Market Structure (4H BOS/CHoCH) */
  marketStructure: string;
  /* Absorption Detector (15M) */
  absorptionScore: string;
  /* Yen carry trade risk */
  yenWatch: string;
  /* Perps vs spot - is the move real buying or leverage (#340) */
  perpSpot: string;
  /* EMA Ribbon Strategy (Triple EMA 9/20/50, 4H) */
  emaStrategy: string;
  /* Context beside the ribbon signal (row 364): ATR(14) and the EMA50 slope; neither decides the signal */
  emaATR:      string;
  ema50Slope:  string;
  /* WaveTrend (Cipher B) confirming layer - cross-from-extreme or divergence */
  waveTrend:   string;
}

export interface GrokResult {
  signal: 'BULLISH' | 'LEAN BULLISH' | 'FLAT' | 'LEAN BEARISH' | 'BEARISH';
  confidence: number;
  reasoning: string;
}

/* THE TRADER'S RSI LINES (#1651, owner sweep 2026-11-18). The rule text said "< 30" / "> 70" whatever the trader's chart drew. useEMAStrategy puts
   the trader's lines on the ribbon line when they differ from 70 / 30 ("overbought line 75, oversold line 25"); the rules use them, else 70 / 30. */
export function traderRsiLines(emaStrategy: string | undefined): { ob: number; os: number } {
  const m = emaStrategy?.match(/overbought line (\d+), oversold line (\d+)/);
  const ob = m ? Number(m[1]) : NaN, os = m ? Number(m[2]) : NaN;
  if (!(Number.isFinite(ob) && Number.isFinite(os) && os < ob)) return { ob: 70, os: 30 };
  // Clamped like the chart and the settings clamp them (overbought 50-95, oversold 5-50): the line arrives from the browser (QA R1b).
  return { ob: Math.min(95, Math.max(50, ob)), os: Math.min(50, Math.max(5, os)) };
}

/* THE LONG-SHARE EDGES ARE THE APP'S OWN (lib/fundingBands.ts SHARE_EDGES): from 58% a side is leaning, from 65% heavy. The prompt used the ratios 1.8, 1.5, 1.3 and 0.55, which no page shows (path 19). */
const LS_MILD = Math.round(SHARE_EDGES.mild * 100);
const LS_HEAVY = Math.round(SHARE_EDGES.heavy * 100);
const LS_SHORT_HEAVY = 100 - LS_HEAVY;

export function buildPrompt(ctx: GrokContext): string {
  const { ob: rsiOb, os: rsiOs } = traderRsiLines(ctx.emaStrategy);
  const traderEma = /EMA ribbon at the trader's lengths/.test(ctx.emaStrategy ?? '');
  /* #1631 B: BTC's option market (Deribit P/C, max pain, GEX) and the Coinbase BTC premium are BTC's own data. They were handed to every
     coin - with "WEIGHT GEX HEAVILY" - and a Pro XRP Deep read rested its "bearish regime" on BTC's premium. Only a BTC read gets them now. */
  const isBtc = /^BTC\b/i.test(ctx.coin);
  const btcOnly = (lines: string[]): string[] => (isBtc ? lines : []);
  /* THE COIN IT IS ABOUT, BY NAME AND TICKER (row 242): Deep's searches ask about this coin; BTC keeps its own question. */
  const coinId = String(ctx.coin).split('/')[0].toLowerCase();
  const ticker = coinTicker(coinId), coinName = coinSearchName(coinId);
  const lines = [
    `You are LiquidityAI - a crypto derivatives and macro analyst. Your job is to combine ALL available data and describe what it shows for ${ctx.coin}: which way it leans now and why. Describe; never advise a trade.`,
    // ONE MISSING-VALUE RULE (#1651): every field below falls back to one of these when it has no reading.
    'A value of "-", "N/A", "Not available" or "unavailable" means there is no reading: say it is missing, never estimate it.',
    '',
    '=== PRICE ACTION ===',
    `Coin: ${ctx.coin}  |  Price: ${ctx.price}  |  24h Change: ${ctx.change24h}`,
    '',
    '=== TECHNICALS ===',
    `RSI (14, 15m): ${ctx.rsi14}`,
    `MA20 (15m): ${ctx.ma20}  |  Price vs MA20: ${ctx.priceVsMA}`,
    `Volume ratio (current/avg): ${ctx.volRatio}`,
    `Long/Short ratio: ${ctx.longShortRatio}`,
    '',
    '=== TECHNICALS (MULTI-TIMEFRAME) ===',
    `EMA Ribbon Strategy: ${ctx.emaStrategy}`,
    '(VERDICT KEY - LONG_SETUP: bullish ribbon 9>20>50 + daily above 200 SMA + price pulled back to 20 EMA value zone = long-setup conditions met. SHORT_SETUP: reverse = short-setup conditions met. TRENDING_LONG/BEARISH: ribbon aligned but price not in the value zone - a directional lean only. FREEZE: ribbon is tangled (EMAs not stacked) or price broke through 50 EMA against trend = no clear bias, avoid new positions.)',
    /* #1631 D: the ribbon rules feed the ONE tier table (SIGNAL DECISION GUIDE) instead of defining tiers of their own. "Upgrade to
       BULLISH with 2 more signals" here, "3+ exhaustion signals + reversal candle" there, and GEX's "fade breakouts" were three
       definitions, and runs resolved them differently. */
    'EMA RIBBON - how it feeds the SIGNAL DECISION GUIDE below (the guide is the only place tiers are defined):',
    '  • LONG_SETUP → one bullish signal (+20 to the bullish case) AND a BULLISH trigger: price pulled back into the value zone. With 2+ other bullish signals the count reaches 3 → BULLISH.',
    '  • SHORT_SETUP → one bearish signal (+20 to the bearish case) AND a BEARISH trigger. With 2+ other bearish signals → BEARISH.',
    '  • TRENDING_LONG → one bullish signal (+10), NOT a trigger - price is not at the entry zone, so on its own it cannot make BULLISH.',
    '  • TRENDING_SHORT → one bearish signal (+10), NOT a trigger - on its own it cannot make BEARISH.',
    '  • FREEZE → ribbon is in consolidation. Prefer FLAT unless one side counts 4+ signals.',
    `EMA50 Slope (last 5 bars): ${ctx.ema50Slope}`,
    `ATR(14) buffer: ${ctx.emaATR}`,
    '(BUY / SELL SIGNAL RULE - the rule the chart draws its marks with. A mark is one closed candle; your read weighs all the evidence and may come out the other way. Never say that a mark on the chart is missing, wrong or invalid; if your own conclusion is the other direction, say so in plain words and name the reason. A Buy is a closed candle above the EMA 9 and the EMA 20, with the EMA 9 higher than it was 2 candles earlier and the EMA 9 or the close at least 0.3 x ATR(14) above the EMA 20; a Sell is the mirror. EMA 50, EMA 100 and MA 200 show the larger trend and do not decide the signal. A signal is left off the chart when the close is more than 4 x ATR(14) past the low (a Sell: high) of the last 12 candles. With the trader\'s stricter setting the close must also be beyond the EMA 50, with the EMA 9 beyond the EMA 20. The EMA50 slope and the ATR lines above are context: a flat EMA 50, a small margin past it or a narrow EMA 9/20 gap does not make a mark invalid.)',
    `WaveTrend (Cipher B momentum): ${ctx.waveTrend}`,
    '(WaveTrend is a confirming layer, NOT a 4th mandatory anti-chop filter - it checks for a bullish/bearish divergence or a cross-from-oversold/overbought agreeing with the EMA signal direction. If it confirms, say so. If it does not confirm, do not downgrade - just note the momentum oscillator has not caught up yet.)',
    `Market Structure (4H): ${ctx.marketStructure}`,
    `Latest structure break (price action only): ${ctx.structureBreak}`,
    '(BOS = price took out the prior swing in the direction it was already going: continuation. CHoCH = it took one out AGAINST the prevailing swing structure: the first hint the trend may be turning. This is derived from swing highs and lows alone - it is INDEPENDENT of the EMA ribbon signal above, so when the two disagree, say so rather than resolving it silently. A break on above-average volume carries more weight than one that drifted through on light volume.)',
    '(BOS = Break of Structure = trend continuation in the same direction. CHoCH = Change of Character = structural reversal signal. A bearish CHoCH means the 4H trend just flipped bearish - strong bias filter against longs. A bullish CHoCH = trend just flipped bullish.)',
    `RSI (14, 1h):  ${ctx.rsi1h}`,
    `RSI (14, 4h):  ${ctx.rsi4h}`,
    `RSI (14, 1D):  ${ctx.rsiDaily}`,
    `CVD (1h):  ${ctx.cvd}`,
    `CVD Divergence:  ${ctx.cvdDivergence}`,
    `Absorption Detector (15M):  ${ctx.absorptionScore}`,
    '(Absorption = high volume + small candle bodies → big player absorbing orders. ACCUM = buyers absorbing sells, price should fall but holds → hidden accumulation. DISTRIB = sellers absorbing buys, price should rise but stalls → hidden distribution. Strong + CVD confirm + 1H confirm = high conviction.)',
    `Fibonacci nearest level:  ${ctx.fibNearest}`,
    `Volume Profile POC/VAH/VAL:  ${ctx.pocLine}`,
    `VWAP (last 25 h):  ${ctx.vwap}`,
    `Taker Buy/Sell ratio:  ${ctx.takerRatio}`,
    '',
    '=== DERIVATIVES / POSITIONING ===',
    `Funding rate (Binance, single, per 8 hours): ${ctx.fundingRate}`,
    `Cross-exchange funding (Binance | Bybit | Avg, each per 8 hours): ${ctx.crossExchangeFunding}`,
    '(Funding is the rate per 8 hours, the same unit the app shows. The words beside the numbers use the same bands the app shows: heavy at +0.05% or more and at -0.03% or less. Divergence between exchanges means the two trader bases are positioned differently.)',
    `Open Interest: ${ctx.openInterest}`,
    `OI 1h Change: ${ctx.oi1hChange}`,
    `OI Trend vs Price (over the last 60 minutes, same window for OI and price):  ${ctx.oiTrend}`,
    '',
    '=== DERIVATIVES - EXTENDED ===',
    /* PRICE premium. Distinct from the ACTIVITY line in the MACRO block below,
       which is a volume ratio - both were called "perp vs spot" until #340 and
       a model handed both can reasonably contradict itself between them. */
    `Perp basis - PRICE premium of perps over spot: ${ctx.basis}`,
    `Squeeze score:  ${ctx.squeezeScore}`,
    `Setup Scanner: ${ctx.setupScan}`,
    '(Setup Scanner score 0-100: measures how one-sided the positioning is. Long-heavy = funding positive and most accounts long. Short-heavy = funding negative and most accounts short. It describes positioning; it is not a forecast.)',
    `Distribution score: ${ctx.distribution}`,
    '(Distribution score 0-100: how strongly flow says big players are taking profit INTO strength - CVD sellers into strength, open interest unwinding out of a rally, top traders leaning out of longs, retail still paying positive funding. Only computed after a 24h run-up. ≥70 = active distribution: strong caution on new longs, favour trailing stops / partial exits. 45-69 = early signs.)',
    '',
    ...btcOnly([
      '=== OPTIONS MARKET (DERIBIT) ===',
      `BTC Put/Call Ratio:  ${ctx.pcRatio}`,
      `BTC Max Pain Strike:  ${ctx.maxPain}`,
      '(Max pain = the strike where the total option payout at expiry is smallest. It is a reading, not a forecast of where price goes.)',
      `BTC Gamma Exposure (GEX):  ${ctx.btcGex}`,
      '(Positive GEX = dealers LONG gamma = buy dips/sell rips = price pins near large strikes. Negative GEX = dealers SHORT gamma = moves amplified = trending conditions. Zero-gamma flip level is key - crossing it changes dealer hedging direction.)',
      /* #1631 D: GEX says HOW price moves, not WHERE. Check 2 had a run read long gamma as "mean-reversion higher". It now decides one
         thing the tier table can use - whether a breakout counts - and never a direction. */
      'GEX SETS THE REGIME FOR BTC, NEVER THE DIRECTION: in LONG gamma, dealers suppress volatility so the market ranges - a breakout or BOS is expected to fade and counts as 0 signals, while the pullback triggers (LONG_SETUP / SHORT_SETUP) and fades at range extremes count normally (the max-pain pull is a tiebreaker near expiry only). In SHORT gamma, dealers amplify moves - breakouts are real and count as 1 signal each. Never write "mean-reversion higher" or "mean-reversion lower": GEX alone gives no direction. A conflict between GEX and another rule is settled by the PRECEDENCE list in the SIGNAL DECISION GUIDE.',
      '',
      '=== COINBASE PREMIUM INDEX ===',
      `CB Premium (Coinbase BTC/USD − exchange BTC/USDT converted to USD):  ${ctx.cbPremium}`,
      '(Premium = the Coinbase BTC/USD price minus the Binance BTC price in USD. Positive = Coinbase trades above Binance; negative = below. It is a reading, not a verdict.)',
      '',
    ]),
    ...(isBtc ? [] : [`(BTC's options data, GEX and the Coinbase BTC premium are BTC's own market and are not given for ${ctx.coin}. Do not judge ${ctx.coin} by them.)`, '']),
    '=== ORDER BOOK LIQUIDITY ===',
    /* `|| '-'` RATHER THAN BARE, and the same reason for all three of these (#1631 step 2).
       `parseArenaContext` requires every field to be a STRING but only checks `session` for
       non-empty, so `orderWalls: ''` is a valid request. A bare insertion then leaves this header
       with nothing under it, and an empty section below "ORDER BOOK LIQUIDITY" reads as "there is
       no order book liquidity" - unknown drawn as zero, in the one place nothing is visible to
       check afterwards. `'-'` is what the Arena page itself sends when the walls are absent
       (app/(main)/arena/page.tsx:1051), so this adds no new vocabulary. */
    ctx.orderWalls || '-',
    '',
    '=== MACRO ===',
    `US Oil (CL=F): ${ctx.oilPrice}`,
    `US 10Y Treasury yield (nominal): ${ctx.bonds10y}`,
    `US 10Y TIPS (real) yield (FRED DFII10): ${ctx.real10y}`,
    `DXY (US Dollar Index): ${ctx.dxyLine}`,
    `USD/JPY (Yen Carry Trade): ${ctx.yenWatch}`,
    /* Deliberately the SAME sentence the dashboard card shows. One vocabulary
       across every surface - if the model phrases this differently from the
       card, a user reading both sees two facts where there is one.
       Labelled ACTIVITY to keep it distinct from the basis line above, which is
       a price premium. They measure different things and can point opposite
       ways at the same moment. */
    `Perp vs spot ACTIVITY - trading volume, not price: ${ctx.perpSpot}`,
    `S&P 500: ${ctx.spxLine}`,
    `Gold (XAU/USD): ${ctx.goldLine}`,
    `BTC Dominance (trend): ${ctx.btcDomTrend}`,
    `Fear & Greed: ${ctx.fearGreed}`,
    '',
    '=== SECTOR ROTATION (BTC vs alts) ===',
    `${ctx.sectorRotation}`,
    '(Alts are a money-flow game: capital rotating into BTC drains the alt complex regardless of how clean an individual alt setup looks, and that headwind matters most in a bear market. Treat "capital rotating INTO BTC" as a real reason to downgrade conviction on an alt long even when its own technicals are constructive - and the reverse for alt longs during alt season. Volume/open-interest share shows whether a move has real participation behind it or is a thin bounce.)',
    '',
    '=== EXCHANGE & ON-CHAIN FLOWS ===',
    `BTC exchange net flow (24h):  ${ctx.exchangeNetFlow}`,
    `USDT+USDC stablecoin supply:  ${ctx.stablecoinFlow}`,
    `Liquidation cascade (last 4h): ${ctx.cascadeLine}`,
    '(A liquidation cascade = a burst of forced liquidations. A LONG cascade means longs were liquidated; a SHORT cascade means shorts were. What follows it is for you to weigh with the other data, not given here.)',
    `Whale net flow (last 1h, ${ctx.coin}): ${ctx.whaleFlow}`,
    '(Net = the dollar value of large buys minus large sells in the last hour, at or above the dollar size stated. Large single trades >$1M are noted as they happened, not as a forecast.)',
    '',
    // RETAIL SENTIMENT (Google Trends) removed 2026-07-31. Google blocks the
    // unofficial endpoint - confirmed failing from Render and locally - so the
    // value was permanently the 'AI will search' fallback, never a number.
    // That fallback only means something in Deep mode, which has web_search;
    // Quick mode has no tools, so it was a standing instruction the model
    // could not act on, spending tokens to say nothing. Restore alongside a
    // source that actually answers, not as a search prompt.
    /* THE #637 CAVEAT IS GONE BECAUSE THE DATA CHANGED, NOT BECAUSE IT STOPPED
       MATTERING. This header used to read "BTC LIQUIDATION CLUSTERS (BTC-wide,
       not the analysed coin)", because ctx.liqLevels came from
       store.btcLiqLevels and carried bare prices with no coin in them - an
       analysis of SOL was handed BTC's levels with nothing marking whose they
       were, and a model asked for a per-coin read weaves those in rather than
       rejecting them. The source is now LiqFeed's buckets, which carry `coin`
       and are filtered to the analysed one before they get here (#814), so the
       header can finally name the coin instead of warning about it.

       Worth keeping the old sentence's reasoning: every sibling field in this
       prompt names its scope - "CB Premium (Coinbase BTC - Binance BTC)",
       "BTC exchange net flow", "BTC Put/Call Ratio". A section that does not
       is the one a model will misattribute.

       REALIZED IS IN THE HEADER AND HAS TO STAY THERE. These are liquidations
       that ALREADY happened - price memory, fuel spent. Coinglass sold
       PREDICTED levels, where open positions WOULD blow up, which reads as a
       forward magnet. A model handed "liquidation clusters" with no qualifier
       reasons about them as the second kind, and it will do so confidently.
       The owner ruled the wording for the chart overlay on #766; it matters
       more here, because nothing in a prompt is visible to check afterwards. */
    `=== REALIZED LIQUIDATION CLUSTERS (${ctx.coin}, last 24h - where liquidations ALREADY happened, not predicted levels) ===`,
    /* `|| 'Not available'` - the exact string lib/liqClusters.ts:47 produces when there are no
       clusters, so the model sees one vocabulary rather than two. This header asserts the
       liquidations ALREADY happened, which makes an empty body the worst of the three: it reads as
       a confirmed quiet 24h. Liquidations arrive over a WebSocket the browser owns, so the server
       cannot source them - this fallback is the only thing standing between an empty field and a
       false statement. */
    ctx.liqLevels || 'Not available',
    '',
    '=== MACRO EVENTS - RELEASED (LAST 24H) + UPCOMING (48H) ===',
    '(CRITICAL: Any central bank decision - FOMC, BOJ, ECB, BOE - or tier-1 data released in the last 24h MUST anchor your macro bias. Do not let 1–2 weak technical signals override a confirmed Fed hold/hike or BOJ policy shift. For BOJ specifically: a rate hike = JPY strengthens = global carry trade unwind = risk-off across all assets including crypto. If the current BOJ stance is not in the data above, say it is not available rather than assuming it.)',
    ctx.upcomingEvents || 'No events in window',
    '',
    '=== LIVE NEWS FEED (up to 15 alerts: the headlines about this coin first, then the market\'s, crypto sources first; UTC time, age and source on each line) ===',
    /* The page's own unloaded-feed wording, verbatim (app/(main)/arena/page.tsx:1263), which
       __tests__/aiFeedsUnknownNotEmpty.test.mts U3 asserts says "unavailable" and tells the model
       not to assume. An empty string here would bypass that cell entirely - it reads the page's
       expression, not this insertion. */
    ctx.news || 'News feed unavailable (not loaded) - do not assume there is no news',
    '',
    /* BACK SINCE #1631 A, with dates. Removed 2026-07-31 because SoSoValue answered from neither host and the line was permanently
       'AI will search live'. The authenticated API has answered since #175, and check 2 found Deep missing a +$526.7M day because the
       prompt carried no flows at all. A missing reading says "unavailable" - never a search instruction. */
    '=== SPOT ETF NET FLOWS (SoSoValue, by US trading day, newest first) ===',
    `BTC spot ETFs: ${ctx.etfFlows}`,
    `ETH spot ETFs: ${ctx.ethEtfFlows}`,
    '(A flow is a catalyst for the day it is dated, not for today unless today is that day - always say its date.)',
    '',
    '=== SESSION ===',
    `Current session: ${ctx.session}`,
    '',
    '=== MOMENTUM REGIME FILTER - READ THIS BEFORE FORMING ANY BIAS ===',
    `(The long-share edges here are the app's own: from ${LS_MILD}% a side is leaning, from ${LS_HEAVY}% heavy. Taker 55% and 60%, the 24h move of 8% and the volume ratio are rules of thumb, not readings the app shows.)`,
    'Classify the current regime FIRST. Oscillators (RSI, CVD divergence) only matter INSIDE a regime - they do NOT override it.',
    '',
    'BEARISH MOMENTUM REGIME - present if 3 or more of these are true:',
    `  • 24h change worse than −8% → ${ctx.change24h}`,
    `  • Price below EMA9 AND EMA9 below SMA200 (check chart section below)`,
    `  • OI Trend is strong_down or weak_down → ${ctx.oiTrend}`,
    `  • Long share at or above ${LS_HEAVY}% → ${ctx.longShortRatio}`,
    `  • Taker sell > 55% → ${ctx.takerRatio}`,
    // #1631 B (PM audit): BTC's Coinbase premium is BTC's own market - fenced here too, or an XRP prompt says "not given for XRP" and then
    // counts it toward a bearish regime twenty lines later.
    ...btcOnly([`  • Negative CB premium → ${ctx.cbPremium}`]),
    `  • Price below VWAP → ${ctx.vwap}`,
    '',
    'IF IN BEARISH MOMENTUM REGIME:',
    `  • RSI oversold (< ${rsiOs}) = STRONG DOWNSIDE MOMENTUM - NOT a buy signal alone. Combine with exhaustion checklist.`,
    '  • CVD bullish divergence during selloff = absorption signal. Still require reversal candle confirmation before calling BULLISH.',
    '  • Fibonacci support + 3+ exhaustion signals = a BULLISH case even in a bearish regime, once the reversal-candle trigger prints (SIGNAL DECISION GUIDE).',
    `  • Long share at or above ${LS_HEAVY}% during selloff = overleveraged longs at FLUSH RISK = one bearish signal, not a bullish one.`,
    '  • The tier comes from the SIGNAL DECISION GUIDE below; this regime decides which checklist feeds the count. A bullish tier here needs the reversal-candle trigger.',
    '  • "Falling knife" rule: Never buy an asset down >8% in 24h and still accelerating lower - but 3+ exhaustion signals at key support overrides this.',
    '',
    'BULLISH MOMENTUM REGIME - present if 3 or more of these are true:',
    `  • 24h change better than +8% → ${ctx.change24h}`,
    `  • Price above EMA9 AND EMA9 above SMA200`,
    `  • OI Trend is strong_up → ${ctx.oiTrend}`,
    `  • Long share at or below ${LS_SHORT_HEAVY}% (crowded shorts = squeeze risk)`,
    `  • Taker buy > 55% → ${ctx.takerRatio}`,
    '',
    'IF IN BULLISH MOMENTUM REGIME:',
    `  • RSI overbought (> ${rsiOb}) = STRONG UPSIDE MOMENTUM - not automatically a sell signal in a trending move.`,
    `  • Long share at or below ${LS_SHORT_HEAVY}% (crowded shorts) = squeeze risk = one bullish signal.`,
    '',
    'NEUTRAL REGIME: No clear momentum. Apply all signals equally.',
    ...(rsiOb !== 70 || rsiOs !== 30 ? [`(Overbought / oversold use the trader's own RSI lines, ${rsiOb} / ${rsiOs}. The RSI values given are RSI(14).)`] : []),
    ...(traderEma ? ["(EMA9 / SMA200 in these rules are the chart lines given in the chart section. The trader's own ribbon lengths and values are in the selected indicator readings on the EMA Ribbon line.)"] : []),
    '',
    '=== PULLBACK EXHAUSTION vs FALLING KNIFE CHECKLIST (Required in BEARISH REGIME) ===',
    'You MUST determine whether selling is EXHAUSTING or CONTINUING before choosing BULLISH/BEARISH/FLAT.',
    'Count how many of each apply using the candle data, volume, and derivatives provided:',
    '',
    'EXHAUSTION SIGNALS - selling may be ending, reversal likely forming:',
    '  ✓ Volume on the LAST 3 candles is LOWER than the 3 candles before them (V field in candle data)',
    `  ✓ Long share has DROPPED back below ${LS_MILD}% - overleveraged longs have been flushed, reset complete`,
    `  ✓ Funding rate turned NEUTRAL or NEGATIVE - overcrowded longs cleared → ${ctx.crossExchangeFunding}`,
    `  ✓ Taker sell ratio DECLINING toward 50% on recent candles → ${ctx.takerRatio}`,
    `  ✓ OI trend = weak_down or flat (long exits nearly complete, not new shorts) → ${ctx.oiTrend}`,
    '  ✓ Price printed a WICK / HAMMER candle at a key support (visible in candle OHLC: Low much lower than Close)',
    '  ✓ CVD bullish divergence + volume declining together (absorption AND fewer sellers)',
    '  ✓ Price held at a MAJOR FIB level (61.8%, 78.6%) for 2+ candles without breaking',
    '',
    '  Each EXHAUSTION signal counts as one bullish signal in the SIGNAL DECISION GUIDE: 2 → LEAN BULLISH at most, 3+ with a reversal candle at support → BULLISH.',
    '  5+ EXHAUSTION signals → strong reversal case: higher confidence, same tier rules.',
    '',
    'CONTINUATION SIGNALS - selling is still in progress:',
    '  ✗ Volume INCREASING on down candles (new sellers entering, not exhaustion)',
    `  ✗ Long share still at or above ${LS_MILD}% - longs not flushed yet, more pain ahead`,
    '  ✗ Funding rate still POSITIVE - longs still paying, flush incomplete',
    '  ✗ Taker sell ratio sustained ABOVE 60% - sellers fully in control',
    '  ✗ OI trend = strong_down - new shorts entering, directional conviction lower',
    '  ✗ Clean lower lows with NO wicks - no absorption at support, just selling',
    '  ✗ Price accelerating below key EMAs or supports without any pause candle',
    '',
    '  Each CONTINUATION signal counts as one bearish signal in the SIGNAL DECISION GUIDE: 2 → LEAN BEARISH at most, 3+ with a breakdown candle through support → BEARISH.',
    '  5+ CONTINUATION signals → strong continuation case: higher confidence, same tier rules.',
    '',
    '=== LIVE SEARCH TASK ===',
    `Search RIGHT NOW for WHY ${ctx.coin} and crypto markets are moving today. Use web_search and x_search for:`,
    isBtc
      ? `1. Search "bitcoin price today why" and "crypto market news ${new Date().toISOString().slice(0,10)}" - find the ACTUAL catalyst behind today's price action.`
      : `1. Search "${coinName === ticker ? ticker : `${coinName} ${ticker}`} price today why" and "${ticker} news ${new Date().toISOString().slice(0,10)}" - find the ACTUAL catalyst behind ${ticker}'s price action today, then "crypto market news ${new Date().toISOString().slice(0,10)}" for the market around it.`,
    '2. War, conflict, sanctions, or geopolitical events in last 24h - search "war news crypto", "US strikes", "Russia Ukraine", "Middle East" on X and web.',
    '3. Any posts from @realDonaldTrump or @WhiteHouse on Bitcoin, crypto, tariffs, Fed, or interest rates.',
    '4. Fed, FOMC, CPI, PPI, Treasury statements from last 48h. Search "Fed crypto" and "interest rates".',
    '5. BTC and ETH spot ETF flows NEWER than the dated SPOT ETF section above (IBIT, FBTC, ARKB, BITB, ETHA, FETH, EZET).',
    '6. Any SEC, CFTC, or Congressional crypto bills or rulings.',
    '7. Any major exchange news (Binance, Coinbase, Bybit hacks, large liquidations, whale moves).',
    isBtc ? '8. Search X for "BTC" and "crypto" right now - what are traders saying is driving the move?' : `8. Search X for "$${ticker}"${coinName === ticker ? '' : ` and "${coinName}"`} right now - what are traders saying about ${ticker}, and how much are they talking about it?`,
    /* #1631 A: check 2's Deep runs named catalysts with no source and presented 16 h and 52 h old events as live, and one said "no
       catalysts" without evidence of having looked. Every catalyst now carries where and when it came from. */
    'Every catalyst you take from these searches needs its source and its UTC publication time from the search result itself - never from memory. Do not write that there are no catalysts unless you ran these searches and found none; then write "- None found (searched: <what you searched>)".',
    '',
    '=== YOUR ANALYSIS TASK ===',
    'STEP 1: Apply the MOMENTUM REGIME FILTER above to classify the regime (Bearish / Bullish / Neutral).',
    'STEP 2: Synthesize ALL data within that regime context. Do NOT let oscillators override the regime.',
    '',
    '1. TECHNICALS - REGIME-AWARE:',
    '   • In BEARISH REGIME: RSI oversold = strong downside momentum. EMA9 < SMA200 = bearish structure. Do NOT use oversold RSI as a buy trigger.',
    '   • In BULLISH REGIME: RSI overbought = strong upside momentum. EMA9 > SMA200 = bullish structure.',
    '   • Price vs MA20, EMA cross and volume confirmation still apply.',
    '2. DERIVATIVES: Funding rate direction bias, OI trend vs price, long/short imbalance.',
    `   • Long share at or above ${LS_HEAVY}% during a DECLINE = crowded longs at flush risk = BEARISH signal, not bullish.`,
    `   • Long share at or below ${LS_SHORT_HEAVY}% during a RALLY = crowded shorts at squeeze risk = BULLISH signal.`,
    '3. MACRO: Oil price direction (risk-on/off signal), bond yields (rising = risk-off), BTC dominance.',
    '4. ETF FLOWS: use the dated SPOT ETF section - net inflows = institutional accumulation (bullish), net outflows = distribution (bearish); large flows can drive 3–8% moves. Say the date of any flow you cite.',
    '5. NEWS & SOCIAL: Fed/FOMC statements, SEC rulings, inflation prints (CPI/PPI), geopolitical risk.',
    '6. TRUMP/WHITE HOUSE: Presidential posts or executive orders about crypto can move price sharply; cite the post if one is in the data. Rate policy signals affect risk appetite.',
    '7. SENTIMENT: Fear & Greed extreme readings as contrarian signals - BUT only in NEUTRAL regime. In Bearish regime, extreme fear can persist.',
    '8. SESSION: NY session (high liquidity) vs Asia/London.',
    '9. FIBONACCI: In NEUTRAL regime, fib levels (61.8%, 38.2%) are levels where price has often reacted. In BEARISH REGIME, treat fib supports as possible pause zones, not reversals.',
    '10. ORDER FLOW (CVD): Positive CVD = net buying. Negative = selling pressure. In BEARISH REGIME, CVD bullish divergence is often a temporary absorption trap - require price confirmation before treating as reversal.',
    ...btcOnly(['11. OPTIONS (DERIBIT): a put/call ratio above 1.2 is a rule of thumb for put-heavy positioning. Max pain is the strike where the total option payout at expiry is smallest. A positive basis is the premium of perps over spot, a reading and not a verdict.']),
    /* Added with #340. Rule 11 gives a bullish reading for positive basis, and
       the activity line can say "leverage-led" at the same instant - both true,
       measuring different things. Without this the model can assert both in one
       answer and the user cannot tell which the app believes. */
    '11b. PERP BASIS vs PERP ACTIVITY are DIFFERENT and may disagree. Basis is the PRICE premium of perps over spot. Activity is how much perp trading VOLUME there is against spot, measured against its own normal for that coin. Positive basis with normal activity = healthy demand for leverage. Positive basis with elevated activity = the move is leverage-led and unwinds faster. If they conflict, say so explicitly rather than choosing one silently.',
    ...btcOnly(['12. GEX (GAMMA EXPOSURE, BTC): the volatility regime, never a direction - apply it as the GEX block above says (a breakout counts 0 in long gamma, 1 in short gamma). A zero-gamma flip crossing is a regime shift: say so.']),
    '13. ORDER BOOK: Large bid walls = support. Large ask walls = resistance. Price often hunts walls before reversing.',
    '14. STABLECOIN FLOWS: judge by the 7d/30d change given, never by the level. Growing USDT+USDC supply = dry powder entering = bullish medium-term. Shrinking = capital leaving - never call a shrinking or unknown supply dry powder.',
    '15. EXCHANGE FLOWS: BTC flowing INTO exchanges = sell pressure. Flowing OUT = accumulation.',
    ...btcOnly(['16. COINBASE PREMIUM: CB premium positive = Coinbase trades above other venues (US demand). Negative = US selling / risk-off.']),
    '17. VWAP: Price above VWAP = institutions paying up (bullish). Price below VWAP = distributing (bearish).',
    '18. OI TREND: OI↑+Price↑ = real trend with conviction. OI↑+Price↓ = new short conviction. OI↓+Price↑ = short covering only (weak). OI↓+Price↓ = long exits (panic).',
    '19. TAKER RATIO: Taker buy >60% = aggressive buyers = real demand (bullish). Taker sell >60% = sellers dumping into bids = distribution/panic (bearish). 55% to 60% is leaning.',
    '',
    /* #1631 D: the ONE place tiers are defined. The ribbon, the regime checklists, GEX and the chart section used to define tiers of their
       own (and the chart section a second table), so the same data produced LEAN in one run and BULLISH in the next. The COUNTED line in
       the output lets applyResultChecks hold the answer to this table. */
    '=== SIGNAL DECISION GUIDE - the ONLY tier definitions; every other rule feeds it ===',
    'Count signals FIRST, each one once, from the data above (the exhaustion / continuation checklists, the EMA ribbon, structure breaks, order flow, derivatives, macro). Then pick the tier:',
    '',
    'BEARISH:      3+ bearish signals, more than the bullish count, AND a trigger - SHORT_SETUP (pullback into the value zone) or a breakdown candle through support after 3+ continuation signals.',
    'LEAN BEARISH: 2+ bearish signals and more than the bullish count (or a bearish regime with 1+), but no trigger yet. State what would trigger BEARISH.',
    'FLAT:         neither side qualifies for a LEAN - the counts are tied, or the leading side has fewer than 2 and there is no regime. No directional edge.',
    'LEAN BULLISH: 2+ bullish signals and more than the bearish count (or a bullish regime with 1+), but no trigger yet. State what would trigger BULLISH.',
    'BULLISH:      3+ bullish signals, more than the bearish count, AND a trigger - LONG_SETUP (pullback into the value zone) or a reversal candle at support after 3+ exhaustion signals.',
    '',
    'PRECEDENCE when rules point different ways - apply them in this order and name the one that decided:',
    '  1. The momentum regime (the filter above).',
    '  2. The signal count and the tier table above.',
    '  3. Caps: TRENDING_LONG / TRENDING_SHORT are not triggers; FREEZE prefers FLAT unless one side has 4+; for BTC, the GEX regime decides whether a breakout counts.',
    '  4. Never the tier or the direction: perps vs spot, session, WaveTrend, FREEZE. The app adjusts CONFIDENCE for these itself after your answer.',
    'If your count meets a tier and you output a lower one, say which rule above held it back.',
    '',
    /* #1631, owner's screenshot 2026-11-10: the read came back saying "clear bearish technical
       structure with TRENDING_SHORT ribbon". The tokens above are the vocabulary the RULES are
       written in - they have to be, since that is how the caps and the regime filter are stated -
       so the model is taught them deliberately and then has no instruction against printing them.
       This is that instruction. `applyPlainWords` in this file is the backstop for when it is
       ignored; neither replaces the other. */
    'WRITING STYLE - the names above are INTERNAL. Words like TRENDING_SHORT, LONG_SETUP, FREEZE,',
    'BOS, CHOCH, LONG_SQ and SHORT_SQ are how these rules are written, NOT words a reader knows.',
    'Reason with them; never print them. Say what they mean in plain words - "trending down",',
    '"a long setup", "no clear trend", "a break of structure" - and never quote a field name or a',
    'field value back to the reader.',
    '',
    /* #340, Option B, chosen by the owner from worked examples: a signal at
       8/10 confidence that is futures-led becomes 6/10. On this 0-100 scale
       that is -20. The spot-led mirror is half, +10.
       Phrased as a confidence adjustment rather than a direction rule because
       futures-led means the evidence behind the read is weaker, NOT that the
       trade is the other way - the same reason the Confluence side uses a
       penalty rather than a directional vote. */
    /* CONFIDENCE ARITHMETIC IS DONE IN CODE (#1651, owner sweep 2026-11-18): the model was told to subtract 20 / 10 / 15 and add 10 / 5, and
       models do arithmetic unreliably. adjustConfidence() below applies the same numbers to the model's CONFIDENCE after parsing. */
    'PERPS VS SPOT and SESSION - never change the direction or the tier. Give CONFIDENCE from the signal count and the bands only: the app applies the perps-vs-spot, session, WaveTrend and FREEZE adjustments to it after your answer, so do not apply them yourself.',
    '  - Futures-led (perp activity elevated vs its own normal): the move is driven by leverage rather than by people buying the coin. Do NOT flip the signal direction for this.',
    '  - Spot-led (perp activity unusually quiet): more of the move is real buying.',
    '  - Could not be measured: SAY in your reasoning that the perps-vs-spot check was unavailable for this coin.',
    '  • Pre-NY / Asia: LEAN BEARISH and LEAN BULLISH are fully valid. "Pre-NY session" is NEVER a standalone reason for FLAT.',
    '',
    /* #1631 item 1: the third line used to read "NEVER output FLAT just because you are uncertain - own the direction when signals
       support it." It was written when FLAT was being used as a dodge, and the anti-dodge half is kept. The absolute is dropped,
       because it now fights two things that did not exist when it was added: the guardrail injected into every system prompt, which
       forbids claiming certainty the model does not have, and item 2's parser, which refuses an unreadable verdict rather than
       defaulting it - so "no edge" is a state the system can represent and act on. An absolute NEVER pressures a direction out of a
       read whose honest answer is that there isn't one. */
    'FLAT is NOT the safe default - when one side leads with 2+ signals, the SIGNAL DECISION GUIDE gives a LEAN.',
    'FLAT means: no directional edge at all. Not "risky session" or "cautious".',
    'Do not use FLAT as a dodge for a session you dislike or a chart you find awkward - if the signals support a direction, take it.',
    'But when there genuinely is no edge, FLAT is the correct answer and saying so is not a failure.',
    '',
    'Output in EXACTLY this format - no extra text before or after:',
    'SIGNAL: [BULLISH or BEARISH or FLAT]',
    'CONFIDENCE: [0-100]',
    'REASONING:',
    '[At most 3 short sentences, 45 words in total, citing the specific signals that drove your decision. Name which technicals, macro factors, and news items matter most right now.]',
  ];
  return factsFirst(lines, isBtc, ticker).join('\n');
}

/* WHAT EACH COIN IS READ BY FIRST (row 242, owner: BTC follows liquidity, the smaller coins and meme coins follow news and hype). Only the ORDER of
   the facts and one plain instruction; no section is added, dropped or changed. BTC: the realised liquidation clusters and the derivatives block (its
   funding) come right after the price; any other coin: the news feed (its own headlines first) does. A section is a "=== ... ===" header line and the
   lines after it up to and including the next blank line. */
function factsFirst(lines: string[], isBtc: boolean, ticker: string): string[] {
  const at = (prefix: string) => lines.findIndex(l => typeof l === 'string' && l.startsWith(prefix));
  const sectionAt = (i: number): [number, number] => { let j = i + 1; while (j < lines.length && lines[j] !== '') j++; return [i, Math.min(lines.length, j + 1)]; };
  const priceAt = at('=== PRICE ACTION ===');
  if (priceAt < 0) return lines;
  const want = isBtc ? ['=== REALIZED LIQUIDATION CLUSTERS', '=== DERIVATIVES / POSITIONING ==='] : ['=== LIVE NEWS FEED'];
  const spans = want.map(at).filter(i => i > priceAt).map(sectionAt).sort((x, y) => x[0] - y[0]);
  if (!spans.length) return lines;
  const moved = spans.flatMap(([a, b]) => lines.slice(a, b));
  const rest = lines.filter((_, i) => !spans.some(([a, b]) => i >= a && i < b));
  const [, pb] = sectionAt(rest.indexOf(lines[priceAt]));
  const note = isBtc
    ? 'For BTC, read the liquidation clusters and funding first (just below), then the rest.'
    : `For ${ticker}, read the news about ${ticker} first (just below), then the rest. If no headline is about ${ticker}, say so; never invent one.`;
  return [...rest.slice(0, pb), note, '', ...moved, ...rest.slice(pb)];
}

// ── Indicator helpers (used by readMarket in Arena) ───────────────────────

export function calcEMA(closes: number[], period: number): (number | null)[] {
  const n = closes.length;
  const out: (number | null)[] = new Array(n).fill(null);
  if (n < period) return out;
  const k = 2 / (period + 1);
  let ema = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = ema;
  for (let i = period; i < n; i++) { ema = closes[i] * k + ema * (1 - k); out[i] = ema; }
  return out;
}

export function calcSMA(closes: number[], period: number): (number | null)[] {
  const n = closes.length;
  const out: (number | null)[] = new Array(n).fill(null);
  for (let i = period - 1; i < n; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += closes[j];
    out[i] = sum / period;
  }
  return out;
}

/** Wilder RSI series with null where undefined - the app's one RSI (lib/rsi.ts, #1626 C). Pass CLOSED candles. */
export function calcRSI(closes: number[], period = 14): (number | null)[] {
  return wilderRsiSeries(closes, period).map(v => (Number.isFinite(v) ? v : null));
}

// ── Combined chart + market prompt ────────────────────────────────────────

export interface ChartData {
  tf: string;
  ema9: number | null;
  sma200: number | null;
  rsi: number | null;
  recent20: string;
  hi: number;
  lo: number;
  lastClose: number;
  detectedPatterns?: string; // algorithmically pre-detected basic patterns as context for Grok
}

export interface CombinedResult {
  signal: 'BULLISH' | 'LEAN BULLISH' | 'FLAT' | 'LEAN BEARISH' | 'BEARISH';
  confidence: number;
  levels: { price: number; label: string; type: 'support' | 'resistance' }[];
  chartAnalysis: string;
  patterns: string[];   // detected chart patterns (e.g. "Bear flag", "H&S", etc.)
  reasoning: string;
  catalysts: string[];
  waitFor: string | null;  // FLAT only: what to watch before entering
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | null;  // FLAT only: directional lean
  raidSetup: 'SHORT SQUEEZE' | 'LONG FLUSH' | null;  // liquidity raid potential
  raidTarget: string | null;   // price level / range where liquidations cluster
  raidTrigger: string | null;  // one-line confirmation signal
  /* The three below are always set by the server since #1631 A+D, and absent on a result from before them. */
  /** #1631 A: the web/X sources Deep's search returned (url_citation annotations + the citations list). Empty for Quick. */
  citations?: string[];
  /** The server's fixed watch levels for this read (lib/readLevels.ts, the same numbers the prompt quotes): the nearest resistance above and support below the last close, or null when none could be computed. The headline under a directional verdict falls back to them when the read's own LEVELS hold no usable support or resistance (PM 2026-11-20). Absent on a result from before this field. */
  fixedLevels?: { above: number | null; below: number | null } | null;
  /** #1631 D: the signals the model says it counted per side (its COUNTED line), or null when it gave none. */
  counted?: { bullish: number; bearish: number } | null;
  /** #1631 D: what applyResultChecks changed or could not check, in plain words. Not shown in the UI. */
  checks?: string[];
  /** THE READ'S WHY, 1-3 plain-word reasons (Deep up to 5), each 12 words or fewer, stating what the data shows now (owner rule 22). Absent on a read from before it or when the model gave none: the card then falls back to the first sentences of `reasoning`. */
  why?: string[];
  /** The direction the model tagged each pattern with ("- Rising wedge | BEARISH"), index-aligned with `patterns`; null where it gave none. The pill is coloured from this enum, never from the
   *  (possibly translated) name. Absent when no pattern carried a tag (a read from before it, or a model that ignored it). */
  patternBias?: (PatternBias | null)[];
  /** The side of EMA9 / SMA200 / VWAP the model says price is on (its SIDES line, asked for in non-English reads). Checked against the prompt's own numbers by applyResultChecks. */
  sides?: Partial<Record<'ema9' | 'sma200' | 'vwap', 'above' | 'below'>>;
  analyzedAt: number;
  tf: string;
  session: string;
}

export type PatternBias = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export function buildCombinedPrompt(ctx: GrokContext, chart: ChartData): string {
  const base = buildPrompt(ctx);
  const rsiLines = traderRsiLines(ctx.emaStrategy);
  // Inject chart section + replace output format
  const splitAt = base.indexOf('Output in EXACTLY this format');
  const body = splitAt > -1 ? base.slice(0, splitAt) : base;

  const chartSection = [
    '=== CHART DATA (CANDLES + INDICATORS) ===',
    // #1631 B: prices with the decimals their size needs. toFixed(0) printed XRP's $2.31 as "$1" on every line here.
    `Timeframe: ${chart.tf}  |  Last Close: ${priceText(chart.lastClose)}`,
    `Range (visible 80 candles): High ${priceText(chart.hi)} / Low ${priceText(chart.lo)}`,
    `EMA 9:   ${chart.ema9   != null ? priceText(chart.ema9)   : '-'}`,
    `SMA 200: ${chart.sma200 != null ? priceText(chart.sma200) : '-'}`,
    `RSI(14): ${chart.rsi    != null ? chart.rsi.toFixed(1) + (chart.rsi >= rsiLines.ob ? ' (Overbought)' : chart.rsi <= rsiLines.os ? ' (Oversold)' : ' (Neutral)') : '-'}`,
    `EMA/SMA cross: ${chart.ema9 != null && chart.sma200 != null ? (chart.ema9 > chart.sma200 ? 'EMA 9 ABOVE SMA 200 - bullish structure (one bullish signal)' : 'EMA 9 BELOW SMA 200 - bearish structure (one bearish signal); a bullish tier still needs the reversal-candle trigger') : '-'}`,
    `Price vs SMA200: ${chart.sma200 != null ? (chart.lastClose > chart.sma200 ? `ABOVE SMA200 (${priceText(chart.sma200)}) - bullish` : `BELOW SMA200 (${priceText(chart.sma200)}) - bearish, do not call BULLISH without the reversal-candle trigger (SIGNAL DECISION GUIDE)`) : '-'}`,
    // #1631 C: says what is sent. Arena slices the last 15 (the field is still called recent20); the label claimed 20.
    `Last 15 candles (OHLC): ${chart.recent20}`,
    chart.detectedPatterns ? `Pre-detected basic patterns: ${chart.detectedPatterns}` : '',
    '',
    'Cross-reference the candle key levels with order book walls, liquidation clusters, and derivatives data above.',
    '',
    `=== TECHNICALS vs MACRO WEIGHTING (${chart.tf} timeframe) ===`,
    chart.tf === '1m'
      ? 'WEIGHTING: Technicals 97% | Macro 3% - 1-minute scalp. Macro is near-irrelevant for tick-level price action. Only factor: a major CB decision or geopolitical shock in the last 30 min, whose reaction dominates the candles.'
      : chart.tf === '5m'
        ? 'WEIGHTING: Technicals 95% | Macro 5% - 5-minute scalp. Technicals dominate. Macro only matters as a risk factor: a scheduled tier-1 release within 15 min makes the read less reliable; say so.'
        : chart.tf === '15m'
          ? 'WEIGHTING: Technicals 90% | Macro 10% - 15-minute intraday. Technicals drive the call. Macro sets the session background: if a tier-1 event (FOMC, NFP, CPI) was released <3h ago, treat macro weight as 20% while the data reaction is still playing out.'
          : chart.tf === '30m'
            ? 'WEIGHTING: Technicals 85% | Macro 15% - 30-minute intraday. Macro sets the session bias direction; technicals set the lean. If a major event printed in the last 6h, elevate macro to 25% - price is still digesting the move.'
            : chart.tf === '1h'
              ? 'WEIGHTING: Technicals 75% | Macro 25% - 1-hour. Technicals lead but macro context must align. If macro and technicals conflict, say so and lower the confidence.'
              : chart.tf === '4h'
                ? 'WEIGHTING: Technicals 55% | Macro 45% - 4-hour swing. Macro is a near-equal co-driver. Fed stance, DXY direction, BOJ carry risk, and geopolitical regime each carry real weight at this timeframe. Do not call a 4h BULLISH against a hawkish macro backdrop without 3+ strong technical confirmations.'
                : 'WEIGHTING: Technicals 50% | Macro 50% - daily timeframe. Equal weight. Central bank stance, DXY trend, BOJ policy, geopolitical risk, and ETF flows are as important as chart structure. A daily technical setup that contradicts the macro regime needs strong confirmation before it sets the lean.',
    'REMINDER: Apply the MOMENTUM REGIME FILTER above before deciding direction. In a confirmed bearish regime a bullish tier needs the reversal-candle trigger - oscillators alone never override the regime.',
    '',
    // #1631 D: confidence bands only. This used to be a second tier table that disagreed with the SIGNAL DECISION GUIDE.
    '=== CONFIDENCE BANDS (the tiers are defined only in the SIGNAL DECISION GUIDE above) ===',
    'LEAN BEARISH / LEAN BULLISH: 55–75% confidence. FLAT: 65–85% confidence.',
    'LEAN / FLAT REASONING must say: exactly which signals were counted, what price level triggers the upgrade to BEARISH or BULLISH.',
    '',
    'CRITICAL: Output ONLY these exact lines, no markdown, no bold (**), no extra text:',
    'SIGNAL: [BEARISH or LEAN BEARISH or FLAT or LEAN BULLISH or BULLISH]',
    'BIAS_LEAN: [Required ONLY when SIGNAL is FLAT - write BULLISH, BEARISH, or NEUTRAL to show your lean. Write N/A for all other signals.]',
    'CONFIDENCE: [0-100]',
    // #1631 D: the count the tier rests on, in a fixed shape so the server can check the tier against it.
    'COUNTED: bullish [n] ([the bullish signals you counted, comma separated]) | bearish [n] ([the bearish signals you counted])',
    WHY_LINE_QUICK,
    '- [reason 1]',
    '- [reason 2]',
    '- [reason 3]',
    // #1631 B: with no cluster data both XRP runs still invented a "long flush" target. No data, no raid.
    ...(/^\s*Not (available|used)/i.test(ctx.liqLevels ?? '') ? ['(No liquidation cluster data is available for this coin, so a raid cannot be judged: write RAID_SETUP: NONE, RAID_TARGET: N/A, RAID_TRIGGER: N/A.)'] : []),
    'RAID_SETUP: [Analyze the liquidation clusters, long/short crowding, funding rate, and order walls to determine IF a liquidity raid is likely. Output one of: SHORT SQUEEZE (shorts overcrowded + upside liquidation cluster reachable) | LONG FLUSH (longs overcrowded + downside liquidation cluster reachable) | NONE. A raid is likely when: one side is heavily crowded AND there is a visible liquidation cluster within 2-5% of current price AND funding confirms the crowding direction.]',
    'RAID_TARGET: [The specific price level or range where the liquidation cluster sits. Format: "$X.XX" or "$X.XX – $X.XX". Write N/A if RAID_SETUP is NONE.]',
    'RAID_TRIGGER: [One sentence: the specific price action, volume, or candle pattern that would CONFIRM the raid is starting. E.g. "Break and hold above $2.05 on the 15m with volume spike triggers short liquidation cascade." Write N/A if RAID_SETUP is NONE.]',
    'LEVELS:',
    '- [price]: [label] | [support or resistance]',
    '- [price]: [label] | [support or resistance]',
    '- [price]: [label] | [support or resistance]',
    /* #1631 A (and audit item 6): one line per catalyst, "claim | source | UTC time (age)". Quick has no search, and its old template
       demanded catalysts "RIGHT NOW" with an empty news feed - an invitation to invent one. Lines without a source and a date are dropped
       by the parser; "None ..." means none. */
    '(CATALYSTS: only from the dated data in this prompt - news feed, released events, ETF flows - or a search result returned in THIS answer, never from memory. Older than 6h: say its age and whether price has since reversed (compare the candles). If there is none, write exactly "- None in input".)',
    'CATALYSTS:',
    '- [claim] | [source] | [YYYY-MM-DD HH:MM UTC (age)]',
    '- [second catalyst, same format, if any]',
    '- [third catalyst, same format, if any]',
    'CHART_ANALYSIS: [ONE sentence, at most 15 words, on candles and indicators only - no mention of macro here]',
    'PATTERNS:',
    '- [identify chart patterns from the candle data: e.g. "Bear flag", "Bull flag", "Head and shoulders", "Double top", "Double bottom", "Ascending triangle", "Descending triangle", "Rising wedge", "Falling wedge", "Bullish engulfing", "Bearish engulfing", "Doji reversal", "Higher highs / higher lows", "Lower highs / lower lows" - be specific with price context. End each pattern line with " | BULLISH", " | BEARISH" or " | NEUTRAL" for the direction the pattern points. Write "None detected" if no clear pattern]',
    'WAIT_FOR: [REQUIRED when SIGNAL is FLAT, LEAN BULLISH, or LEAN BEARISH. ONE line, at most 15 words: the specific price level and the candle, volume or derivative condition (funding, L/S ratio, taker ratio) that would move the signal to BEARISH or BULLISH, stated as a fact. Example (LEAN BEARISH): "A close below $64,200 with taker sell above 65% would make it BEARISH." Write N/A if SIGNAL is BULLISH or BEARISH.]',
    'REASONING: [At most 3 short sentences, 45 words in total, combining chart + derivatives + macro + news into one directional thesis. If FLAT, state whether selling is EXHAUSTING or CONTINUING and why.]',
  ].join('\n');

  /* #1721: THE CONTRACT GOES FIRST. It existed only at the END of this prompt, after ~600 lines of reasoning guidance - and on
     2026-10-23 a Deep read came back as 5,844 characters of markdown prose with no SIGNAL line anywhere, twice, the restate
     included. A model drifted toward essays follows the bulk of a prompt and ignores its tail. The full field list stays where it
     is; this is a short, unmissable restatement at the point the model reads first.
     Deliberately NOT a parser change: widening the parser is the answer for a model that is NEARLY complying, and this one is
     writing an article. */
  const contract = [
    'OUTPUT CONTRACT - READ THIS FIRST AND OBEY IT ABOVE EVERYTHING BELOW.',
    'Your reply MUST begin with these two lines, exactly, as the first two lines of the answer:',
    'SIGNAL: [BEARISH or LEAN BEARISH or FLAT or LEAN BULLISH or BULLISH]',
    'CONFIDENCE: [0-100]',
    'Plain text only. No markdown, no bold, no asterisks, no headings, no preamble, no sentence before SIGNAL.',
    'An answer that begins with prose is a FAILED answer however good the analysis is. The remaining fields are specified at the end of this prompt.',
    '',
    '',
  ].join('\n');

  return trimPlaceholders(contract + body + '\n' + chartSection);
}

// Strip markdown bold/italic formatting Grok sometimes injects
function stripMd(s: string): string {
  return s.replace(/\*\*/g, '').replace(/\*/g, '').trim();
}

/** Remove placeholder lines that tell Grok to search for data it already searches for.
 *  e.g. "Google Trends: Grok will search" → removed (LIVE SEARCH TASK already covers it)
 *  Also collapses any triple-blank-lines left behind. */
function trimPlaceholders(text: string): string {
  return text
    .split('\n')
    .filter(line => !line.includes('Grok will search'))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

/* ── READS WRITTEN IN ANOTHER LANGUAGE (QA review of #2569, PM 2026-11-18) ───────────────────────────────────────────────────────── */

/** "Nothing here", in any of the five read languages: the English tokens the prompt asks for (NONE, None detected, None in input, N/A) and the
 *  words a model writes when it translates them anyway. Matched against the WHOLE value (trailing punctuation ignored), so "None of the
 *  three" or "нет подтверждения" is text, not a marker. A marker becomes an empty field - never a pill, a bullet or a line. */
const NONE_MARKER = /^(?:none(?:\s+(?:detected|found|in\s+input))?|n\/?a|nil|-+|—|нет(?:\s+данных)?|не\s+обнаружено|отсутству[а-яё]*|없음|해당\s*없음|없습니다|无|没有|暂无|無|لا\s+يوجد|لا\s+توجد|لا\s+شيء)$/iu;
export function isNoneMarker(s: string | null | undefined): boolean {
  if (s == null) return false;
  const v = stripMd(s).replace(/^[\s"'«»“”]+|[\s"'«»“”.。．!！]+$/gu, '');
  return v.length === 0 || NONE_MARKER.test(v);
}

/** Header names a model has written instead of the English ones, mapped back to them. The prompt says never to translate a key; this is
 *  the fallback for when one is translated anyway, which otherwise leaves only a bare verdict (or nothing) readable. */
const TRANSLATED_HEADERS: Record<string, string> = Object.fromEntries(([
  ['SIGNAL', ['СИГНАЛ', '신호', '信号', '信號', 'الإشارة', 'الاشارة', 'إشارة']],
  ['BIAS_LEAN', ['УКЛОН', 'НАКЛОН', 'СМЕЩЕНИЕ', '편향', '바이어스', '偏向', '倾向', 'الميل', 'الانحياز']],
  ['CONFIDENCE', ['УВЕРЕННОСТЬ', '신뢰도', '확신도', '置信度', '信心', 'الثقة']],
  ['COUNTED', ['ПОДСЧЁТ', 'ПОДСЧЕТ', 'ПОСЧИТАНО', 'УЧТЕНО', '집계', '카운트', '计数', '统计', 'العدد', 'المحسوب']],
  ['WHY', ['ПОЧЕМУ', 'ПРИЧИНЫ', '이유', '왜', '原因', '为什么', 'لماذا', 'الأسباب']],
  ['RAID_SETUP', ['НАСТРОЙКА_РЕЙДА', 'НАСТРОЙКА РЕЙДА', 'СЕТАП_РЕЙДА', 'СЕТАП РЕЙДА', '레이드_설정', '레이드 설정', '突袭设置', '猎杀设置', 'إعداد_الغارة', 'إعداد الغارة']],
  ['RAID_TARGET', ['ЦЕЛЬ_РЕЙДА', 'ЦЕЛЬ РЕЙДА', '레이드_목표', '레이드 목표', '突袭目标', '猎杀目标', 'هدف_الغارة', 'هدف الغارة']],
  ['RAID_TRIGGER', ['ТРИГГЕР_РЕЙДА', 'ТРИГГЕР РЕЙДА', '레이드_트리거', '레이드 트리거', '突袭触发', '猎杀触发', 'محفز_الغارة', 'محفز الغارة']],
  ['LEVELS', ['УРОВНИ', '레벨', '수준', '가격대', '价位', '水平', '关键位', 'المستويات']],
  ['CATALYSTS', ['КАТАЛИЗАТОРЫ', '촉매', '촉매제', '催化剂', 'المحفزات']],
  ['CHART_ANALYSIS', ['АНАЛИЗ_ГРАФИКА', 'АНАЛИЗ ГРАФИКА', '차트_분석', '차트 분석', '图表分析', 'تحليل_الرسم', 'تحليل الرسم البياني', 'تحليل الرسم']],
  ['PATTERNS', ['ПАТТЕРНЫ', 'ФИГУРЫ', 'МОДЕЛИ', '패턴', '形态', '模式', 'الأنماط']],
  ['WAIT_FOR', ['ЖДАТЬ', 'ОЖИДАТЬ', 'ЧЕГО_ЖДАТЬ', 'ЧЕГО ЖДАТЬ', 'ЖДАТЬ_ЧЕГО', '대기', '기다릴_것', '기다릴 것', '等待', 'انتظر', 'انتظار']],
  ['REASONING', ['ОБОСНОВАНИЕ', 'РАССУЖДЕНИЕ', 'АРГУМЕНТАЦИЯ', '추론', '근거', '推理', '理由', 'الاستدلال', 'التعليل']],
  ['SIDES', ['СТОРОНЫ', 'ПОЛОЖЕНИЕ', '위치', '位置', 'المواقع']],
] as const).flatMap(([en, names]) => names.map((n) => [n.toUpperCase(), en])));
const ENGLISH_HEADERS = ['SIGNAL', 'BIAS_LEAN', 'CONFIDENCE', 'COUNTED', 'WHY', 'RAID_SETUP', 'RAID_TARGET', 'RAID_TRIGGER', 'LEVELS', 'CATALYSTS', 'CHART_ANALYSIS', 'PATTERNS', 'WAIT_FOR', 'REASONING', 'SIDES'];
const HEADER_LINE = new RegExp(
  `^(\\s*[*_]*)(${[...Object.keys(TRANSLATED_HEADERS), ...ENGLISH_HEADERS].sort((a, b) => b.length - a.length).map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})([*_]*)\\s*([:：])`,
  'gimu',
);

/** Translated header names (and a full-width colon) at the start of a line become the English header the parser reads. An English header
 *  with an ASCII colon is left exactly as written, so an English answer is returned unchanged. */
export function normalizeHeaders(text: string): string {
  return text.replace(HEADER_LINE, (whole, pre: string, name: string, post: string, colon: string) => {
    const upper = name.toUpperCase();
    const en = TRANSLATED_HEADERS[upper];
    if (!en && colon === ':') return whole;
    return `${pre}${en ?? upper}${post}:`;
  });
}

/** The SIDES line ("SIDES: EMA9 ABOVE | SMA200 BELOW | VWAP ABOVE"), or undefined when there is none or it names nothing readable. */
function parseSides(clean: string): CombinedResult['sides'] {
  const line = clean.split('\n').map((l) => l.replace(/\*+/g, '').trim()).find((l) => /^SIDES\s*:/i.test(l));
  if (!line) return undefined;
  const out: NonNullable<CombinedResult['sides']> = {};
  for (const m of line.matchAll(/(EMA\s?9|SMA\s?200|VWAP)\s*[:=]?\s*(ABOVE|BELOW)/gi)) {
    const t = /VWAP/i.test(m[1]) ? 'vwap' : /SMA/i.test(m[1]) ? 'sma200' : 'ema9';
    out[t] = m[2].toLowerCase() as 'above' | 'below';
  }
  return Object.keys(out).length ? out : undefined;
}

// Match a field label that Grok may wrap in **bold**
function fieldRx(name: string): RegExp {
  return new RegExp('\\*{0,2}' + name + '\\*{0,2}:\\s*', 'i');
}

/* NO LONGER EXPORTED, and that is the point rather than tidiness. This function answers FLAT at
   0% for an answer that never said so, and nothing inside it prevents that reaching a user - the
   protection was a promise made in another file, that every caller checks `parseVerdict` first.
   `parseCombinedRead` below is the entry point that REFUSES instead, and __tests__/aiReadChecks
   pins that it returns null rather than defaulting. Un-exporting is what makes the safe path the
   only reachable one; a comment asking callers to prefer it is not a mechanism.
   Nothing outside this file imported it - checked before removing the keyword. */
function parseCombinedResponse(rawText: string, tf: string, session: string, nowMs: number = Date.now()): CombinedResult {
  // Translated header names become the English ones first (a no-op for an English answer).
  const text = normalizeHeaders(rawText);
  // Normalise: strip leading ** from every line so field detection works
  const edged = text.split('\n').map(l => l.replace(/^\*{1,2}/, '').replace(/\*{1,2}$/, '')).join('\n');
  // The SIDES line is read here and then removed, so it can never end up inside a prose field that runs to the next header (or to the end).
  const sides = parseSides(edged);
  const clean = sides === undefined ? edged : edged.split('\n').filter((l) => !/^\s*SIDES\s*:/i.test(l)).join('\n');

  const pn = (s?: string): number | null => { const v = parseFloat((s ?? '').replace(/[,$]/g, '')); return isNaN(v) || v <= 0 ? null : v; };

  /* #1721: the two VERDICT lines are matched against a markdown-stripped copy, the same way parseVerdict does, so the two parsers
     agree about what a verdict looks like. Only these two - `clean` keeps its lighter line-edge strip for every other field, because
     stripping emphasis across the whole answer would quietly edit the reasoning and catalyst text that gets displayed. Without this,
     removing `\*{0,2}` from the shared patterns would have REGRESSED "**SIGNAL:** BULLISH" here into FLAT at 0 - caught by running
     both parsers over the shapes rather than only the one I had changed. */
  const verdictText = text.split('\n').map(stripMarkdown).join('\n');

  /* A missing verdict falls back to FLAT at 0% here. NOTHING IN THIS FUNCTION PREVENTS THAT REACHING A USER - the protection is that
     the caller checked `parseVerdict` first, which is a promise made in another file. Call `parseCombinedRead` below instead; it
     refuses. This pair is deleted in step 3, once QA's tests are off this entry point. */
  const signal     = (verdictText.match(SIGNAL_LINE)?.[1]?.toUpperCase() ?? 'FLAT') as CombinedResult['signal'];
  const biasRaw    = clean.match(/BIAS_LEAN:\s*(BULLISH|BEARISH|NEUTRAL)/i)?.[1]?.toUpperCase();
  const bias: CombinedResult['bias'] = signal === 'LEAN BULLISH' ? 'BULLISH'
    : signal === 'LEAN BEARISH' ? 'BEARISH'
    : (biasRaw === 'BULLISH' || biasRaw === 'BEARISH' || biasRaw === 'NEUTRAL') ? biasRaw as CombinedResult['bias']
    : null;
  const confidence = parseConfidenceText(verdictText.match(CONFIDENCE_LINE)?.[1]) ?? 0;

  const levels: CombinedResult['levels'] = [];
  const levSect = clean.match(/LEVELS:\s*\n([\s\S]*?)(?=CATALYSTS:|CHART_ANALYSIS:|REASONING:|$)/i)?.[1] ?? '';
  for (const line of levSect.split('\n')) {
    const m = line.match(/-\s*\$?([\d,.]+):\s*([^|]+)\|\s*(support|resistance)/i);
    if (m) { const p = pn(m[1]); if (p) levels.push({ price: p, label: m[2].trim(), type: m[3].toLowerCase() as 'support'|'resistance' }); }
  }

  /* #1631 A: a catalyst is "claim | source | UTC date (age)". A line without a source and a date is dropped rather than shown: both
     Deep runs in check 2 presented 16 h and 52 h old events as live, uncited, and nothing on screen could tell them apart from a real
     one. "None in input" / "None found" is the model saying so, and like "None detected" in PATTERNS it is not listed as a catalyst. */
  const catalysts: string[] = [];
  const catSect = clean.match(/CATALYSTS:\s*\n([\s\S]*?)(?=CHART_ANALYSIS:|REASONING:|$)/i)?.[1] ?? '';
  for (const line of catSect.split('\n')) {
    const m = line.match(/^-\s*(.+)/);
    if (!m) continue;
    const c = formatCatalyst(stripMd(m[1]), nowMs);
    if (c) catalysts.push(c);
  }

  // #1631 D: the counts the tier check in applyResultChecks needs.
  const counted = parseCounted(clean);

  /* THE WHY BULLETS (owner rule 22): up to WHY_MAX lines of '- reason' under WHY:, up to the next field. A bullet that says none, or is longer than WHY_MAX_WORDS, is dropped. */
  const why: string[] = [];
  const whySect = clean.match(/(?:^|\n)\*{0,2}WHY\*{0,2}:[^\n]*\n([\s\S]*?)(?=\n\*{0,2}(?:RAID_SETUP|RAID_TARGET|RAID_TRIGGER|LEVELS|CATALYSTS|CHART_ANALYSIS|PATTERNS|WAIT_FOR|REASONING)\*{0,2}:|$)/i)?.[1] ?? '';
  for (const line of whySect.split('\n')) {
    const m = line.match(/^\s*[-•]\s*(.+)/);
    if (!m) continue;
    const b = stripMd(m[1]);
    if (!b || /^(none|n\/a|\[reason)/i.test(b) || isNoneMarker(b) || b.split(/\s+/).length > WHY_MAX_WORDS) continue;
    if (why.length < WHY_MAX) why.push(b);
  }

  // CHART_ANALYSIS - stop at PATTERNS or WAIT_FOR or REASONING
  const chartAnalysisRaw = stripMd(
    clean.match(/CHART_ANALYSIS:\s*([\s\S]*?)(?=\n\*{0,2}PATTERNS\*{0,2}:|\n\*{0,2}WAIT_FOR\*{0,2}:|\n\*{0,2}REASONING\*{0,2}:|$)/i)?.[1] ?? ''
  );
  const chartAnalysis = isNoneMarker(chartAnalysisRaw) ? '' : chartAnalysisRaw;

  // PATTERNS - list of detected chart patterns, each with the direction tag the prompt asks for (" | BEARISH"), read as an enum
  const patterns: string[] = [];
  const patternBias: (PatternBias | null)[] = [];
  const patSect = clean.match(/PATTERNS:\s*\n([\s\S]*?)(?=\n\*{0,2}WAIT_FOR\*{0,2}:|\n\*{0,2}REASONING\*{0,2}:|$)/i)?.[1] ?? '';
  for (const line of patSect.split('\n')) {
    const m = line.match(/^-\s*(.+)/);
    if (m) {
      /* ONE BULLET CAN NAME SEVERAL PATTERNS ("- Double top; Tight consolidation", seen on a Deep run, #1631), and the
         card shows one pill per entry, so a semicolon-joined bullet read as a single pattern with a semicolon in it.
         Split on the semicolon and apply the "none" check to each part. Commas are left alone: they appear INSIDE
         one pattern's own description ("Bear flag, 4h"). */
      for (const part of stripMd(m[1]).split(/\s*;\s*/)) {
        const tag = /\s*\|\s*(BULLISH|BEARISH|NEUTRAL)\s*$/i.exec(part);
        const p = (tag ? part.slice(0, tag.index) : part).trim();
        // A "none" marker in any of the five languages is no pattern at all, never a pill.
        if (p && p.toLowerCase() !== 'none detected' && p.toLowerCase() !== 'none' && !isNoneMarker(p)) {
          patterns.push(p);
          patternBias.push(tag ? (tag[1].toUpperCase() as PatternBias) : null);
        }
      }
    }
  }

  // WAIT_FOR - actionable watch conditions when signal is FLAT
  const waitForRaw = stripMd(
    clean.match(/\*{0,2}WAIT_FOR\*{0,2}:\s*([\s\S]*?)(?=\n\*{0,2}REASONING\*{0,2}:|$)/i)?.[1] ?? ''
  );
  const waitFor = (waitForRaw && waitForRaw.toLowerCase() !== 'n/a' && !isNoneMarker(waitForRaw) && waitForRaw.trim().length > 5)
    ? waitForRaw.trim()
    : null;

  // WAIT_FOR stops at RAID_SETUP
  const waitForRaw2 = stripMd(
    clean.match(/\*{0,2}WAIT_FOR\*{0,2}:\s*([\s\S]*?)(?=\n\*{0,2}RAID_SETUP\*{0,2}:|\n\*{0,2}REASONING\*{0,2}:|$)/i)?.[1] ?? ''
  );
  const waitForFinal = (waitForRaw2 && waitForRaw2.toLowerCase() !== 'n/a' && !isNoneMarker(waitForRaw2) && waitForRaw2.trim().length > 5)
    ? waitForRaw2.trim() : waitFor;

  // RAID fields
  const raidRaw    = clean.match(/RAID_SETUP:\s*(SHORT SQUEEZE|LONG FLUSH|NONE)/i)?.[1]?.toUpperCase();
  const raidSetup  = raidRaw === 'SHORT SQUEEZE' ? 'SHORT SQUEEZE' : raidRaw === 'LONG FLUSH' ? 'LONG FLUSH' : null;
  const raidTargetRaw  = stripMd(clean.match(/RAID_TARGET:\s*([^\n]+)/i)?.[1] ?? '');
  const raidTarget = (raidTargetRaw && !/^n\/a$/i.test(raidTargetRaw.trim()) && !isNoneMarker(raidTargetRaw)) ? raidTargetRaw.trim() : null;
  const raidTriggerRaw = stripMd(clean.match(/RAID_TRIGGER:\s*([^\n]+)/i)?.[1] ?? '');
  const raidTrigger = (raidTriggerRaw && !/^n\/a$/i.test(raidTriggerRaw.trim()) && !isNoneMarker(raidTriggerRaw)) ? raidTriggerRaw.trim() : null;

  // REASONING - handle **REASONING:** pattern
  const reasoningRaw = stripMd(
    clean.match(/\*{0,2}REASONING\*{0,2}:\s*([\s\S]+)/i)?.[1] ?? ''
  );
  const reasoning = isNoneMarker(reasoningRaw) ? '' : reasoningRaw;

  /* The two optional fields are added only when present, so an answer without them parses to exactly the object it always did. */
  const optional: Pick<CombinedResult, 'patternBias' | 'sides'> = {};
  if (patternBias.some((b) => b !== null)) optional.patternBias = patternBias;
  if (sides) optional.sides = sides;
  return { signal, confidence, bias, levels, catalysts, chartAnalysis, patterns, waitFor: waitForFinal ?? waitFor, raidSetup: raidSetup as CombinedResult['raidSetup'], raidTarget, raidTrigger, reasoning, why, citations: [], counted, checks: [], ...optional, analyzedAt: Date.now(), tf, session };
}

/** THE READ, REFUSED RATHER THAN DEFAULTED. Use this. `parseCombinedResponse` above still answers FLAT at 0% for an answer that
 *  states no verdict, and its only protection is that today's one production caller happens to check `parseVerdict` first - a
 *  guarantee held in a different file, by a comment, that the compiler cannot enforce and a second caller would not inherit.
 *
 *  Step 1 of 3, deliberately in this order so no step crosses an ownership line or pushes a red gate:
 *    1. (here) add this, move the route to it.
 *    2. QA moves `__tests__/aiReadChecks.test.mts` onto it - ~10 call sites, each needing a non-null assertion. Dev does not
 *       write tests (CONTRIBUTING.md, owner ruling 2026-09-07), and tsconfig's `include` covers .mts, so changing the signature
 *       underneath those tests turns dev's own pre-push tsc red and the change cannot be pushed at all.
 *    3. dev makes `parseCombinedResponse` non-exported and deletes the `?? 'FLAT'` / `?? '0'` pair outright.
 *
 *  Until step 3 the trapdoor still exists; what this removes is the production path to it. */
export function parseCombinedRead(text: string, tf: string, session: string, nowMs: number = Date.now()): CombinedResult | null {
  return parseVerdict(text) ? parseCombinedResponse(text, tf, session, nowMs) : null;
}

/** A date or an age somewhere in the last part of a catalyst: 2026-10-20, 2026-10-19T14:00Z, Oct 20, 16h ago, 3 days ago. The date is not
 *  required to end on a word boundary, so an ISO time straight after it ("T14:00Z", PM's audit of #1668) still counts. */
const CATALYST_WHEN = /\b(20\d\d-\d\d-\d\d(?!\d)|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\d+\s*(m|min|mins|minutes?|h|hrs?|hours?|d|days?)\s+ago\b)/i;

/** A "source" that names no source: the model's own memory, or nothing. */
const NOT_A_SOURCE = /^(memory|from memory|model|the model|ai|grok|training( data)?|none|unknown|n\/?a|-)$/i;

/** #1631 D: the COUNTED line in any order or separator, bold or not ("bullish 3 (...) | bearish 1", "Bearish: 1, Bullish: 3").
 *  null when there is no COUNTED line, it does not give both numbers, or it gives one side two different numbers.
 *
 *  Each count is read only where its side STARTS a segment, with the parenthesised signal lists removed first. PM's re-audit of #1668:
 *  reading the first "bearish N" anywhere took "bullish 3 (reclaimed bearish 4h breaker) | bearish 1" as 3 v 4, and the tier check then
 *  turned a correct BULLISH into LEAN BEARISH. A signal's own name ("bearish 4h breaker", "bullish 1h FVG") is not a count. */
export function parseCounted(text: string): { bullish: number; bearish: number } | null {
  const line = text.split('\n').map((l) => l.replace(/\*+/g, '').trim()).find((l) => /^COUNTED\s*:/i.test(l));
  if (!line) return null;
  let body = line.replace(/^COUNTED\s*:/i, '');
  for (let prev = ''; prev !== body;) { prev = body; body = body.replace(/\([^()]*\)/g, ' '); }
  const segments = body.split(/[|,;]/).map((s) => s.trim());
  const n = (side: 'bullish' | 'bearish') => {
    const found = new Set<number>();
    for (const s of segments) {
      const m = s.match(new RegExp(`^${side}\\b\\s*[:=]?\\s*(\\d+)`, 'i'));
      if (m) found.add(parseInt(m[1], 10));
    }
    return found.size === 1 ? [...found][0] : null;
  };
  const bullish = n('bullish'), bearish = n('bearish');
  return bullish == null || bearish == null ? null : { bullish, bearish };
}

/** "claim | source | when" -> "claim - source, when"; null for a "None ..." line or one without a source and a date. */
/** The UTC date and time at the start of a catalyst's "when": `2026-10-22 03:51 UTC` or `2026-10-22T03:51Z`. Milliseconds, or null. */
function catalystTimeMs(when: string): number | null {
  const m = when.match(/(20\d\d-\d\d-\d\d)[T ](\d\d):(\d\d)/);
  if (!m) return null;
  const ms = Date.parse(`${m[1]}T${m[2]}:${m[3]}:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

/** How old, in words: minutes under the hour, hours under two days, then days. */
function ageText(ms: number): string {
  const mins = Math.round(ms / 60_000);
  if (mins < 60) return `${Math.max(mins, 0)}m old`;
  const hours = ms / 3_600_000;
  if (hours < 48) return `${hours < 10 ? hours.toFixed(1) : Math.round(hours)}h old`;
  return `${Math.round(hours / 24)}d old`;
}

/* #1651 (QA, 2026-10-22): the AGE is computed HERE from the timestamp, and whatever the model wrote is discarded.
 *
 * A Deep read at 10:55:38 UTC cited "2026-10-22 03:51 UTC (age ~18h)". The timestamp was correct; the article was 7.1 hours old. The age
 * was invented and wrong by eleven hours. That instance overstated staleness, which is the harmless direction - the same mechanism can
 * say "age ~2h" over a day-old story, which reads as breaking news, and that is the direction a trader acts on.
 *
 * Nothing validated it, and it is arithmetic we can do ourselves from a timestamp already on the line. A prompt rule was the other option
 * and was rejected: an instruction can be drifted from, subtraction cannot. If the timestamp cannot be parsed the line keeps its stamp and
 * carries NO age - an age we cannot derive is one we cannot stand behind. A stamp in the future is the model's error, so it gets no age
 * either, and the stamp stays visible so a reader can see what was claimed. */
function formatCatalyst(raw: string, nowMs: number): string | null {
  if (!raw || /^none\b/i.test(raw) || isNoneMarker(raw)) return null;
  const parts = raw.split('|').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 3) return null;
  const when = parts[parts.length - 1];
  if (!CATALYST_WHEN.test(when)) return null;
  const source = parts[parts.length - 2];
  // PM's audit of #1668: a date in the source slot, or "memory" as the source, is not a source.
  if (CATALYST_WHEN.test(source) || NOT_A_SOURCE.test(source)) return null;
  const claim = parts.slice(0, -2).join(' | ');
  const stamp = when.replace(/\s*\((?:[^()]*\b(?:ago|old|age)\b[^()]*)\)\s*$/i, '').trim();
  const ts = catalystTimeMs(stamp);
  const withAge = ts !== null && ts <= nowMs + 5 * 60_000 ? `${stamp} (${ageText(nowMs - ts)})` : stamp;
  return `${claim} - ${source}, ${withAge}`;
}

/** The perps-vs-spot reading's "could not be measured" sentence (lib/perpSpot.ts), as it reaches the prompt. */
const SPOT_UNAVAILABLE = 'Spot data unavailable for this coin';

/** The sentences the server adds to a read's reasoning, as label templates (ARENA_READ_NOTE_*), so a ko/zh/ru/ar read gets them in its own
 *  language. `verdict` names the tiers in that language ({shown} / {said}); without it the enum is printed, as the English note always did.
 *  ENGLISH_READ_NOTES equal the label defaults in lib/labelDefaults.en.json byte for byte. */
export interface ReadNotes {
  tierUnchecked: string;
  tierCounted: string;
  spotMissing: string;
  verdict?: Partial<Record<CombinedResult['signal'], string>>;
}
export const ENGLISH_READ_NOTES: ReadNotes = {
  tierUnchecked: '(Shown as {shown}: no signal count to confirm {said}.)',
  tierCounted: "(Shown as {shown}: {bullish} bullish vs {bearish} bearish signals don't support {said}.)",
  spotMissing: 'No spot data for this coin, so confidence skips the spot check.',
};

type Tier = CombinedResult['signal'];

/** Whether the SIGNAL DECISION GUIDE allows `tier` for these counts. The parser cannot see a trigger or the regime, so a full tier needs only
 *  its count (3+ and more than the other side) and a LEAN needs 1+ and more than the other side (the guide's "or a regime with 1+"). */
function tierAllowed(tier: Tier, c: { bullish: number; bearish: number }): boolean {
  if (tier === 'BULLISH') return c.bullish >= 3 && c.bullish > c.bearish;
  if (tier === 'BEARISH') return c.bearish >= 3 && c.bearish > c.bullish;
  if (tier === 'LEAN BULLISH') return c.bullish >= 1 && c.bullish > c.bearish;
  if (tier === 'LEAN BEARISH') return c.bearish >= 1 && c.bearish > c.bullish;
  return true; // FLAT is never "more" than the count says
}

/** The tier the count itself gives, short of a full tier (no trigger is visible to the parser): a tie is FLAT, else LEAN of the side ahead. */
function tierFromCounts(c: { bullish: number; bearish: number }): Tier {
  if (c.bullish === c.bearish) return 'FLAT';
  return c.bullish > c.bearish ? 'LEAN BULLISH' : 'LEAN BEARISH';
}

/** CONFIDENCE ADJUSTMENTS, COMPUTED IN CODE FROM THE PROMPT'S OWN LINES (#1651, owner sweep 2026-11-18). The prompt used to ask the model to do
 *  this arithmetic. Same numbers as before (#340 Option B for perps vs spot): futures-led -20, spot-led +10, Pre-NY / Asia session -10, ribbon
 *  FREEZE -15, WaveTrend confirming +5. A line that is missing or says it could not be measured adds nothing. */
export function adjustConfidence(prompt: string): { delta: number; reasons: string[] } {
  const line = (prefix: string) => {
    const i = prompt.indexOf(prefix);
    if (i < 0) return '';
    const end = prompt.indexOf('\n', i);
    return prompt.slice(i + prefix.length, end < 0 ? undefined : end).trim();
  };
  let delta = 0;
  const reasons: string[] = [];
  const add = (n: number, why: string) => { delta += n; reasons.push(`${n > 0 ? '+' : ''}${n} ${why}`); };
  const perp = line('Perp vs spot ACTIVITY - trading volume, not price:');
  if (/Futures trading is [\d.]+x its usual share against spot/.test(perp)) add(-20, 'futures-led');
  else if (/Futures trading is unusually quiet/.test(perp)) add(10, 'spot-led');
  if (/^(Pre-NY|Asia Session)\b/.test(line('Current session:'))) add(-10, 'Pre-NY / Asia session');
  /* While the ribbon is still loading, the Arena sends the PREVIOUS selection's ribbon line behind a "[Still loading ...]" caveat, and the WaveTrend line
     comes from the same frozen reading (app/(main)/arena/page.tsx). Neither adjusts this coin's confidence then. FREEZE counts only as the verdict right
     after the ribbon's own "[... ribbon ...]" tag. */
  const ribbon = line('EMA Ribbon Strategy:');
  const ribbonCurrent = !/^\[Still loading/i.test(ribbon);
  if (ribbonCurrent && /^\[[^\]]*ribbon[^\]]*\]\s*FREEZE\b/.test(ribbon)) add(-15, 'ribbon FREEZE');
  if (ribbonCurrent && /^CONFIRMING\b/.test(line('WaveTrend (Cipher B momentum):'))) add(5, 'WaveTrend confirming');
  return { delta, reasons };
}

/** #1631 D: the rules the prompt states that the answer can be checked against, applied after parsing, on the server (it has the prompt).
 *  - The tier must be one the SIGNAL DECISION GUIDE allows for the model's own COUNTED line. One it does not allow is replaced by the tier
 *    the count gives (PM's audit of #1668: it used to fall back to the same side's LEAN, so BULLISH on 0 vs 5 became LEAN BULLISH 75),
 *    confidence capped at 75, with one sentence saying why. A full tier with no readable COUNTED line cannot be checked, so it is shown
 *    as its LEAN, never presented as checked.
 *  - With no liquidation cluster data a raid cannot be judged (#1631 B): any raid the model wrote anyway is dropped.
 *  - A perps-vs-spot check that could not be measured must be SAID (the prompt requires it); when the reasoning does not, it is added.
 *  Everything changed is listed in `checks`. */
export function applyResultChecks(result: CombinedResult, prompt: string, notes: ReadNotes = ENGLISH_READ_NOTES): CombinedResult {
  const r: CombinedResult & { checks: string[] } = { ...result, checks: [...(result.checks ?? [])] };

  /* PROSE MUST NOT CONTRADICT THE INPUTS (PM audit 2026-11-17: "price below EMA9 / below VWAP" while price was above both). A claim that states the wrong side of EMA9, SMA200 or VWAP is fixed or dropped, never shown,
     and what was dropped goes in `checks` (logged by the route, not shown in the UI). See lib/readSanity.ts. */
  {
    const inputs = extractReadInputs(prompt);
    const note2 = (field: string, dropped: string[]) => r.checks.push(`prose fixed or dropped (${field}): wrong side of EMA9 / SMA200 / VWAP - "${dropped.join('" / "').slice(0, 160)}"`);
    // every prose field a reader sees: the summary, the chart read, the "Confirms to ..." / "Wait for" line, the raid trigger, the catalysts. Quick and Deep both come through here.
    for (const field of ['reasoning', 'chartAnalysis', 'waitFor', 'raidTrigger'] as const) {
      const cur = r[field];
      if (typeof cur !== 'string' || !cur) continue;
      const { text, dropped } = dropContradictingClauses(cur, inputs);
      if (dropped.length) {
        (r as unknown as Record<string, string | null>)[field] = text.trim() ? text : (field === 'chartAnalysis' ? '' : null);
        if (!text.trim() && field === 'reasoning') { r.reasoning = ''; if (!r.checks.includes(READ_MISMATCH_CHECK)) r.checks.push(READ_MISMATCH_CHECK); }
        note2(field, dropped);
      }
    }
    if (Array.isArray(r.why)) {
      const nextWhy: string[] = [];
      for (const w of r.why) {
        const { text, dropped } = dropContradictingClauses(w, inputs);
        if (dropped.length) note2('why', dropped);
        if (text.trim()) nextWhy.push(text);
      }
      r.why = nextWhy;
    }
    if (Array.isArray(r.catalysts)) {
      const nextCat: string[] = [];
      for (const c of r.catalysts) {
        const { text, dropped } = dropContradictingClauses(c, inputs);
        if (dropped.length) note2('catalysts', dropped);
        if (text.trim()) nextCat.push(text);
      }
      r.catalysts = nextCat;
    }

    /* THE SAME RULE IN ANY LANGUAGE (QA review of #2569). The pass above reads English direction words, so a ko/zh/ru/ar read went through
       it unchecked. This pass compares structured things only: the SIDES the model declared against the prompt's numbers (a sentence naming
       a misread indicator is dropped), a price written next to EMA9 / SMA200 against the input, and each level's type against the close.
       Same fallback as above: reasoning and chartAnalysis are never emptied by it. */
    const misread = misreadSides(r.sides, inputs);
    if (misread.length) r.checks.push(`declared side wrong for ${misread.join(', ')}`);
    for (const field of ['reasoning', 'chartAnalysis', 'waitFor', 'raidTrigger'] as const) {
      const cur = r[field];
      if (typeof cur !== 'string' || !cur) continue;
      const { text, dropped } = dropStructuredContradictions(cur, inputs, misread);
      if (dropped.length) {
        (r as unknown as Record<string, string | null>)[field] = text.trim() ? text : (field === 'chartAnalysis' ? '' : null);
        if (!text.trim() && field === 'reasoning') { r.reasoning = ''; if (!r.checks.includes(READ_MISMATCH_CHECK)) r.checks.push(READ_MISMATCH_CHECK); }
        note2(field, dropped);
      }
    }
    for (const list of ['why', 'catalysts'] as const) {
      const items = r[list];
      if (!Array.isArray(items)) continue;
      const next: string[] = [];
      for (const it of items) {
        const { text, dropped } = dropStructuredContradictions(it, inputs, misread);
        if (dropped.length) note2(list, dropped);
        if (text.trim()) next.push(text);
      }
      r[list] = next;
    }
    const keptLevels = r.levels.filter((l) => !levelContradictsClose(l, inputs));
    if (keptLevels.length !== r.levels.length) {
      r.checks.push(`level dropped: type contradicts the close (${r.levels.filter((l) => levelContradictsClose(l, inputs)).map((l) => `${l.type} ${l.price}`).join(', ')})`);
      r.levels = keptLevels;
    }
  }

  // Confidence adjustments in code, before the tier check below (whose cap at 75 then still holds).
  const adj = adjustConfidence(prompt);
  const adjusted = adj.delta !== 0;
  if (adjusted) {
    r.confidence = Math.max(0, Math.min(100, Math.round(r.confidence + adj.delta)));
    r.checks.push(`confidence adjusted in code: ${adj.reasons.join(', ')}`);
  }

  const said = r.signal;
  const fill = (template: string, vars: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (whole, k: string) => (k in vars ? String(vars[k]) : whole));
  const tierName = (t: Tier) => notes.verdict?.[t] ?? t;
  const note = (s: string) => { r.reasoning = `${r.reasoning}${r.reasoning ? ' ' : ''}${s}`; };
  const show = (tier: Tier) => {
    r.signal = tier;
    r.bias = tier === 'LEAN BULLISH' ? 'BULLISH' : tier === 'LEAN BEARISH' ? 'BEARISH'
      : r.counted && r.counted.bullish !== r.counted.bearish ? (r.counted.bullish > r.counted.bearish ? 'BULLISH' : 'BEARISH') : 'NEUTRAL';
    r.confidence = Math.min(r.confidence, 75);
  };
  if (!r.counted) {
    if (said === 'BULLISH' || said === 'BEARISH') {
      const lean: Tier = said === 'BULLISH' ? 'LEAN BULLISH' : 'LEAN BEARISH';
      r.checks.push(`${said} shown as ${lean}: no readable COUNTED line, so the tier could not be checked`);
      note(fill(notes.tierUnchecked, { shown: tierName(lean), said: tierName(said) }));
      show(lean);
    } else if (said !== 'FLAT') {
      r.checks.push(`${said} not checked: no readable COUNTED line`);
    }
  } else if (!tierAllowed(said, r.counted)) {
    const tier = tierFromCounts(r.counted);
    r.checks.push(`${said} shown as ${tier}: ${r.counted.bullish} bullish vs ${r.counted.bearish} bearish counted`);
    note(fill(notes.tierCounted, { shown: tierName(tier), said: tierName(said), bullish: r.counted.bullish, bearish: r.counted.bearish }));
    show(tier);
  }

  /* A LEAN NEVER EXCEEDS 75 AFTER THE ADJUSTMENT (QA K9 on #2585). The prompt's band for a LEAN is 55-75; the code adjustment above could push one to
     85. After an adjustment, and after any tier correction, a LEAN is capped at 75. Nothing else is clamped (PM): no floor, FLAT and BULLISH / BEARISH
     keep the adjusted number. A model number with no adjustment is left as the model gave it. */
  if (adjusted && (r.signal === 'LEAN BULLISH' || r.signal === 'LEAN BEARISH') && r.confidence > 75) {
    r.checks.push(`confidence ${r.confidence} capped at 75 (${r.signal})`);
    r.confidence = 75;
  }

  if (/=== REALIZED LIQUIDATION CLUSTERS[^\n]*===\s*\n\s*Not (available|used)/.test(prompt) && (r.raidSetup || r.raidTarget || r.raidTrigger)) {
    r.checks.push('raid dropped: no liquidation cluster data');
    r.raidSetup = null; r.raidTarget = null; r.raidTrigger = null;
  }

  // PM's audit of #1668: any "spot" ("BTC spot ETF inflows") used to count as the disclosure. It must name the perps-vs-spot check.
  if (prompt.includes(SPOT_UNAVAILABLE) && !/perps?[\s-]*(vs\.?|versus|against)[\s-]*spot|spot[\s-]*(data|volume|activity|led|reading)|futures[\s-]*led/i.test(r.reasoning)) {
    r.checks.push('perps-vs-spot disclosure added');
    r.reasoning = `${r.reasoning}${r.reasoning ? ' ' : ''}${notes.spotMissing}`;
  }

  /* INTERNAL NAMES MUST NOT REACH A READER (#1631, owner's screenshot 2026-11-10: "clear bearish
     technical structure with TRENDING_SHORT ribbon" and "4 bearish signals (ribbon TRENDING_SHORT,
     BOS breakdown...)").

     WHY A BACKSTOP AND NOT JUST THE PROMPT: the model is TAUGHT this vocabulary on purpose. The
     scoring rules in this file name the tokens, because that is how the rules are expressed - see
     "TRENDING_SHORT -> one bearish signal (+10)" above - and the context line hands it
     `sig.verdict` raw so those rules can be applied. So the tokens have to stay in the INPUT, and
     the only reliable place to stop them reaching the OUTPUT is here, after the fact. A prompt
     instruction alone is a request; this is the part that holds. */
  const replaced = applyPlainWords(r);
  if (replaced.length) r.checks.push(`internal names rewritten in plain words: ${replaced.join(', ')}`);

  return r;
}

/** THE PRICE PASS, run after applyResultChecks (kept out of it so that function's call and signature stay as they were): every price the read's text names must sit near a price we sent (lib/readSanity.ts). */
export function applyPriceSupport(result: CombinedResult, prompt: string, range: { low: number; high: number } | null = null): CombinedResult {
  const r: CombinedResult & { checks: string[] } = { ...result, checks: [...(result.checks ?? [])] };
  const inputs = extractReadInputs(prompt);
  {
    /* EVERY PRICE THE TEXT NAMES MUST SIT NEAR A PRICE WE SENT (#1651 AI read hunt, PM 2026-12-10; lib/readSanity.ts). A sentence with a price nothing supports is dropped; a reasoning left empty refuses the read, as above. The catalysts are the one
       place a price may come from outside the data (a headline's own figure), so they are left alone. */
    const support = priceSupportFromPrompt(prompt, range, inputs);
    const note3 = (field: string, dropped: string[]) => r.checks.push(`prose dropped (${field}): a price no sent price supports - "${dropped.join('" / "').slice(0, 160)}"`);
    for (const field of ['reasoning', 'chartAnalysis', 'waitFor', 'raidTrigger'] as const) {
      const cur = r[field];
      if (typeof cur !== 'string' || !cur) continue;
      const { text, dropped } = dropUnsupportedPrices(cur, support);
      if (dropped.length) {
        (r as unknown as Record<string, string | null>)[field] = text.trim() ? text : (field === 'chartAnalysis' ? '' : null);
        if (!text.trim() && field === 'reasoning') { r.reasoning = ''; if (!r.checks.includes(READ_MISMATCH_CHECK)) r.checks.push(READ_MISMATCH_CHECK); }
        note3(field, dropped);
      }
    }
    if (Array.isArray(r.why)) {
      const next: string[] = [];
      for (const w of r.why) {
        const { text, dropped } = dropUnsupportedPrices(w, support);
        if (dropped.length) note3('why', dropped);
        if (text.trim()) next.push(text);
      }
      r.why = next;
    }
    if (typeof r.raidTarget === 'string' && r.raidTarget && unsupportedPrices(r.raidTarget, support).length > 0) {
      r.checks.push(`raid target dropped: a price no sent price supports - "${r.raidTarget.slice(0, 100)}"`);
      r.raidTarget = null;
    }
  }
  return r;
}

/* The tokens a reader must never see, and what they say instead.
 *
 * MATCHED CASE-SENSITIVELY ON THE UPPERCASE FORM, with word boundaries, and that is the whole
 * safety argument:
 *   - `FREEZE` is a leak; "freeze" in a sentence is ordinary English and is left alone.
 *   - `\b` stops a token inside another word, the same mistake as "ban" inside "bank" that the news
 *     matcher already had to fix.
 *   - `NEUTRAL` is DELIBERATELY ABSENT. It is an ordinary English word and also a declared value of
 *     `bias`, which the UI renders itself - mapping it here would rewrite correct prose.
 *
 * `BOS` IS MAPPED THOUGH IT IS A REAL TRADING TERM, because the owner's screenshot flagged it. A
 * trader knows "break of structure"; someone who has just arrived does not know "BOS", and the
 * plain-words rule is written for the second reader. */
const PLAIN_WORDS: ReadonlyArray<readonly [token: string, plain: string]> = [
  ['LONG_SETUP', 'long setup'],
  ['SHORT_SETUP', 'short setup'],
  ['TRENDING_LONG', 'trending up'],
  ['TRENDING_SHORT', 'trending down'],
  ['STRONG_BULL', 'strongly bullish'],
  ['LONG_SQ', 'long squeeze'],
  ['SHORT_SQ', 'short squeeze'],
  ['CHOCH', 'change of character'],
  ['BOS', 'break of structure'],
  ['FREEZE', 'no clear trend'],
  ['LOADING', 'still loading'],
];

/** Rewrites internal names in every field a reader can see. Returns the tokens it replaced. */
/* UNDERSCORE RUNS, matched whole. QA's finding on the first version of this function, and it was a
 * real hole: **`_` is a word character**, so `\bBOS\b` cannot match inside `BOS_CONFIRMED` - there
 * is no boundary between `S` and `_`. So `BOS_CONFIRMED` and `TRENDING_SHORT_RIBBON` went to the
 * reader untouched, and those compounds are the model's natural habit with these names.
 *
 * My own `BOSS` control passed and gave me false confidence: it proved `\b` stops a token bleeding
 * into a longer WORD, which is a different question from a token joined by an UNDERSCORE.
 *
 * So the run is matched as one unit and consumed whole. A lookaround that matched `BOS` inside
 * `BOS_CONFIRMED` would leave `_CONFIRMED` behind, which is worse than leaving it alone. */
const TOKEN_RUN = /[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+/g;

/** Plain words for one underscore run, by longest known prefix. Returns null when nothing is known. */
function plainRun(run: string): string | null {
  const exact = PLAIN_WORDS.find(([t]) => t === run);
  if (exact) return exact[1];
  /* LONGEST KNOWN PREFIX, so a known token keeps its real phrase and only the tail is lowercased:
     `TRENDING_SHORT_RIBBON` -> "trending down ribbon", `BOS_CONFIRMED` -> "break of structure
     confirmed". Segment-wise rather than character-wise, so a prefix can only end on an underscore
     and `TRENDING_SHORTISH` can never be read as `TRENDING_SHORT` + "ish". */
  const parts = run.split('_');
  for (let take = parts.length - 1; take >= 1; take--) {
    const prefix = parts.slice(0, take).join('_');
    const known = PLAIN_WORDS.find(([t]) => t === prefix);
    if (known) return [known[1], ...parts.slice(take).map(p => p.toLowerCase())].join(' ');
  }
  return null;
}

export function applyPlainWords(r: CombinedResult): string[] {
  const hit = new Set<string>();
  const fix = (s: string): string => {
    /* RUNS FIRST. `TRENDING_SHORT` is both an entry in PLAIN_WORDS and an underscore run; handling
       runs first means the compound forms are caught by the same pass, and the single-token loop
       below then has nothing left to do for them. */
    let out = s.replace(TOKEN_RUN, (run) => {
      const plain = plainRun(run);
      hit.add(run);
      /* AN UNKNOWN RUN IS STILL REWRITTEN, and still recorded. Lowercasing it reads better than
         shouting an internal name at the reader, and the `checks` entry is what makes a token we
         have never seen NOISY rather than silent - which is the point QA asked for. The cost is
         that a legitimate upper-case compound in prose would be lowercased too; it would appear in
         `checks`, which is where someone would notice. */
      return plain ?? run.split('_').map(p => p.toLowerCase()).join(' ');
    });
    for (const [token, plain] of PLAIN_WORDS) {
      if (token.includes('_')) continue;          // already handled by the run pass above
      const re = new RegExp(`\\b${token}\\b`, 'g');   // case-SENSITIVE on purpose - see above
      if (re.test(out)) { hit.add(token); out = out.replace(re, plain); }
    }
    return out;
  };
  /* Every prose field, not just `reasoning`. The screenshot showed it in the long-form read, but
     the same text is generated for all of these and a sweep that covers one is a sweep that moves
     the leak rather than closing it. `signal`, `bias` and `raidSetup` are NOT here: they are enums
     the UI renders through its own labels, never printed raw. */
  r.chartAnalysis = fix(r.chartAnalysis);
  r.reasoning     = fix(r.reasoning);
  r.patterns      = r.patterns.map(fix);
  r.catalysts     = r.catalysts.map(fix);
  if (r.why)         r.why         = r.why.map(fix);
  if (r.waitFor)     r.waitFor     = fix(r.waitFor);
  if (r.raidTarget)  r.raidTarget  = fix(r.raidTarget);
  if (r.raidTrigger) r.raidTrigger = fix(r.raidTrigger);
  r.levels = r.levels.map(l => ({ ...l, label: fix(l.label) }));
  return [...hit];
}

/* ── Quick prompt - strips the LIVE SEARCH TASK block (no web search needed) ── */
export function buildQuickPrompt(ctx: GrokContext, chart: ChartData): string {
  const full = buildCombinedPrompt(ctx, chart);
  const s = full.indexOf('\n=== LIVE SEARCH TASK ===');
  const e = full.indexOf('\n=== YOUR ANALYSIS TASK ===');
  if (s !== -1 && e !== -1) return full.slice(0, s) + full.slice(e);
  return full;
}

/* ── The whole Arena prompt, in one place (#1631 item 5) ──────────────────────
 *
 * This assembly used to live in app/(main)/arena/page.tsx, which meant the finished text was built in the
 * BROWSER and posted to /api/grok, and the route's coin and timeframe gates could only check the labels
 * sent beside it. Now the route calls this, so the gated values and the prompt come from one validated
 * object. app/api/grok/route.ts is the only caller that matters; the page no longer builds a prompt.
 *
 * THE SELECTION SENTENCES ARE PROMPT TEXT AND THEY LIVE HERE ON PURPOSE. They are instructions - weight
 * these, say so if they disagree - not data. Taking them from the client would have left an injection
 * point inside a route that otherwise looks like it builds its own prompt, which is worse than the
 * original hole for being harder to notice.
 *
 * #1631: THE INSTRUCTION NOW POINTS AT THE READINGS BLOCK, IT NO LONGER ENUMERATES IDS. The selected
 * indicators' latest values travel in the `emaStrategy` line above (lib/useEMAStrategy.ts
 * strategyToGrokLine), and ONLY value-bearing ones are in that block. So the instruction tells the
 * model to weigh the indicators whose readings appear there and nothing else - which means a
 * selected indicator with no value this render (a warm-up bar) is not named anywhere as something to
 * weigh. The old form listed `describeSelection(selection)` by name, which would have named such an
 * indicator with no value line beside it - the exact thing the owner's "never sell inaccurate data"
 * forbids. `selection` is still the gate on whether to say anything at all; it is not enumerated, and
 * its semantics on the paid path are unchanged (its only server consumer is this function). */
export function buildArenaPrompt(
  ctx: GrokContext,
  chart: ChartData,
  type: 'quick' | 'deep',
  selection: readonly string[] = [],
): string {
  const base = type === 'quick' ? buildQuickPrompt(ctx, chart) : buildCombinedPrompt(ctx, chart).replace(WHY_LINE_QUICK, WHY_LINE_DEEP);
  if (selection.length === 0) return base;
  return [
    base,
    '',
    'The trader has chosen to weigh specific indicators. Their current readings appear in the',
    'ribbon line above, each named with its latest value. Weigh ONLY the indicators whose readings',
    'appear there, give them more weight, and say plainly if they disagree with the rest of the data.',
    'Do not weigh, or name as weighted, any indicator that has no reading line above.',
  ].join('\n');
}

/* ── THE TRADER'S STRATEGY IN THE READ (owner order 2026-11-19: "ALL INDICATORS ... MUST BE CONNECTED TO QUICK AND DEEP RESEARCH") ──
 *
 * The selected indicators already reach both reads (buildArenaPrompt above). The picked Arena strategy's call did not: the request carried no
 * strategy at all. Now the route computes the call from its own closed candles (lib/arenaStrategyServer.ts) and this appends it, the same
 * block for Quick and Deep, before the language line. INSTRUCTIONS LIVE HERE, DATA ARRIVES TYPED: the readings are numbers, a fixed verdict
 * word and the label sentence the Arena shows, never text from the request.
 *
 * Picked: the one strategy, and the read must name it and say whether its call agrees or disagrees with the read's SIGNAL.
 * Let the read choose (no strategy, no indicators): every strategy's reading, and the read must name the one it chose.
 * No reading (no candles, too few, unsupported timeframe, a live input missing): said in words, never shown as a WAIT. */
export function strategyReadBlock(read: ArenaStrategyRead): string {
  if (!read || read.readings.length === 0) return '';
  const line = (s: StrategyReading): string => {
    if (s.status === 'none') return `${s.name}: NO READING (${s.why}). Do not guess its call.`;
    const lv = [s.entry != null ? `entry ${priceText(s.entry)}` : '', s.stop != null ? `stop ${priceText(s.stop)}` : '', s.target != null ? `target ${priceText(s.target)}` : ''].filter(Boolean);
    const age = s.barsAgo == null ? '' : s.barsAgo === 0 ? ' Signal on the latest closed candle.' : ` Signal ${s.barsAgo} closed candle${s.barsAgo === 1 ? '' : 's'} ago.`;
    /* Row 219: with the stop this close, trading costs take a third of the risk or more, so the app shows no trade levels for this call. The model is told so, and told not to make them up. */
    if (stopTooClose(s.entry, s.stop)) return `${s.name}: ${s.verdict}. Reason: ${s.reason} No trade levels for this call: its stop is too close to the price to cover trading costs. Do not give an entry, stop or target for this call.${age}`;
    return `${s.name}: ${s.verdict}. Reason: ${s.reason}${lv.length ? ` Levels: ${lv.join(', ')}.` : ''}${age}`;
  };
  const rules = 'These are rule-based signals computed by the app from closed candles on this timeframe: signals, not predictions, and not advice.';
  if (read.mode === 'picked') {
    const s = read.readings[0];
    return [
      '',
      "=== THE TRADER'S STRATEGY ===",
      rules,
      line(s),
      s.status === 'ok'
        ? `Weigh this call with the rest of the data above; it is one input and does not override the SIGNAL DECISION GUIDE. In REASONING, the first sentence must name "${s.name}", give its call (${s.verdict}) and say whether it agrees or disagrees with your SIGNAL, and why in a few words.`
        : `In REASONING, the first sentence must name "${s.name}" and say it has no reading right now.`,
    ].join('\n');
  }
  const usable = read.readings.some(s => s.status === 'ok');
  return [
    '',
    '=== STRATEGY CHECK (the trader let the read choose) ===',
    rules,
    ...read.readings.map(s => `- ${line(s)}`),
    usable
      ? 'Choose the ONE strategy above, among those with a reading, that best fits this chart, and weigh its call with the rest of the data above; it does not override the SIGNAL DECISION GUIDE. In REASONING, the first sentence must name the strategy you chose, give its call (BUY, SELL or WAIT) and say whether it agrees or disagrees with your SIGNAL, and why in a few words.'
      : 'No strategy has a reading right now. In REASONING, the first sentence must say that no strategy had a reading.',
  ].join('\n');
}

/** The Arena prompt with the strategy block appended (unchanged when there is none). Applied before withReadLanguage, which must stay last. */
export function withStrategyRead(prompt: string, read: ArenaStrategyRead): string {
  const block = strategyReadBlock(read);
  return block ? `${prompt}\n${block}` : prompt;
}

/** A tokenized stock read while the US cash session is closed (lib/marketHours.ts; PM, 2026-11-19): the prompt says so and names the last close, so the model does not read an overnight perpetual price as a live reaction. Fixed words and the server-formatted price only: nothing
 *  from the request reaches this line. Unchanged when the market is open or the coin is not a stock. Applied before withReadLanguage, which must stay last. */
export function withMarketClosedNote(prompt: string, closed: boolean, coin: string, price: string): string {
  if (!closed) return prompt;
  return `${prompt}
MARKET STATUS: ${coin.toUpperCase()} is a tokenized US stock and the US cash market is closed right now. Last close: ${price}. The price and the 24h change above are the last session's, not a live reaction: say the market is closed and read the last close as it is.`;
}

/** The prompt with the server's fixed watch levels appended (lib/readLevels.ts; PM, 2026-11-19: two reads minutes apart on one coin set different confirm and cancel levels because each read invented its own). Fixed numbers, formatted here;
 *  nothing from the request reaches this block. Unchanged when no levels could be computed. Applied before withReadLanguage, which must stay last. */
export function withReadLevels(prompt: string, levels: { close: number; above: number | null; below: number | null } | null, takerPct: number): string {
  if (!levels) return prompt;
  const lines = [
    'FIXED WATCH LEVELS (computed by the server from the closed candles of this timeframe; every read of this coin and timeframe gets the same numbers until a candle closes). Quote these exact numbers wherever you name a price to watch, a confirmation or a cancellation, and do not choose other levels or other thresholds:',
    `- Last close: ${priceText(levels.close)}`,
    levels.above != null ? `- Nearest resistance above: ${priceText(levels.above)} (a close above it cancels a bearish lean and is the level to clear for a bullish break)` : '- Nearest resistance above: none on the chart (say so; do not invent one)',
    levels.below != null ? `- Nearest support below: ${priceText(levels.below)} (a close below it confirms a bearish break and cancels a bullish lean)` : '- Nearest support below: none on the chart (say so; do not invent one)',
    `- Taker-ratio threshold to confirm a lean: ${takerPct}% of taker volume on that side.`,
  ];
  return `${prompt}\n${lines.join('\n')}`;
}

/** The Arena prompt with the language instruction appended, last, so it is the final thing the model reads. English is returned unchanged. */
export function withReadLanguage(prompt: string, locale: ReadLocale): string {
  const lang = readLanguageInstruction(locale);
  return lang ? `${prompt}\n\n${lang}` : prompt;
}

/* ── The language of the read (PM ru sign-off 2026-11-18: the read was English in every locale) ──
 *
 * The languages the app has labels for. Anything else, missing or malformed, is English: the value comes from the request body,
 * and it is used only to pick one of these fixed sentences, so nothing the client sends reaches the prompt as text. */
export const READ_LOCALES = ['en', 'ko', 'zh', 'ru', 'ar'] as const;
export type ReadLocale = (typeof READ_LOCALES)[number];

export function resolveReadLocale(v: unknown): ReadLocale {
  return typeof v === 'string' && (READ_LOCALES as readonly string[]).includes(v) ? (v as ReadLocale) : 'en';
}

const READ_LANGUAGE_NAMES: Record<Exclude<ReadLocale, 'en'>, string> = {
  ko: 'Korean',
  zh: 'Simplified Chinese',
  ru: 'Russian',
  ar: 'Arabic',
};

/** The one instruction that sets the language of the free text, or '' for English (the English prompt is unchanged).
 *  Everything the parser reads stays in English: the field names, the verdict, bias and raid words, the COUNTED line, the level type,
 *  the "none" markers and the catalyst timestamp. parseCombinedResponse matches those literally, so only the text between them moves. */
export function readLanguageInstruction(locale: ReadLocale): string {
  if (locale === 'en') return '';
  const name = READ_LANGUAGE_NAMES[locale];
  return [
    `=== LANGUAGE: ${name.toUpperCase()} (${locale}) ===`,
    `Translate VALUES only, never keys. Write every free-text value in ${name}: the WHY reasons, the level labels, the RAID_TRIGGER sentence, the catalyst claims, CHART_ANALYSIS, the PATTERNS names, WAIT_FOR and REASONING.`,
    'Keep these exactly as specified, in English, because the answer is read by a program:',
    '- every header exactly in English, with its colon, never translated: SIGNAL:, BIAS_LEAN:, CONFIDENCE:, COUNTED:, SIDES:, WHY:, RAID_SETUP:, RAID_TARGET:, RAID_TRIGGER:, LEVELS:, CATALYSTS:, CHART_ANALYSIS:, PATTERNS:, WAIT_FOR:, REASONING:',
    '- the values of SIGNAL, BIAS_LEAN and RAID_SETUP: BULLISH, LEAN BULLISH, FLAT, LEAN BEARISH, BEARISH, NEUTRAL, SHORT SQUEEZE, LONG FLUSH, NONE',
    '- the whole COUNTED line, the words support and resistance in LEVELS, the direction tag at the end of each PATTERNS line (| BULLISH, | BEARISH, | NEUTRAL)',
    '- for an empty field or an empty list write the English token NONE, never a translated word for "none"',
    '- the catalyst time in the format YYYY-MM-DD HH:MM UTC, indicator names (EMA 9, SMA 200, VWAP), coin tickers, prices and numbers.',
    'Directly after the COUNTED line, add one line in exactly this form, stating where the last close sits against each indicator in the data above:',
    'SIDES: EMA9 [ABOVE or BELOW] | SMA200 [ABOVE or BELOW] | VWAP [ABOVE or BELOW]',
  ].join('\n');
}

/* ── THE OUTPUT CAP PER READ (QA review of #2569, item 5) ──────────────────────────────────────────────────────────────────────────────
 * A Russian read measured about 1.9x the bytes of the English one, so the English caps would cut a translated read off. English keeps its caps
 * exactly. For the other languages: max(current cap, ceil(en p95 x 2.2)), rounded up to the next 50. The en p95 is from the dev usage log
 * (completion_tokens, last 60 days, measured by QA 2026-11-18): Quick 1,191 (n=4, max 1,201) and Deep 2,251 (n=24, max 2,345). Small
 * samples, Quick especially - revisit once the log holds more non-English reads. */
export const READ_OUTPUT_CAPS = {
  en: { quickGrok: 800, quickClaude: 1600, deep: 2000 },
  translated: { quick: 2650, deep: 5000 },
} as const;

export function readOutputCap(type: 'quick' | 'deep', engine: 'grok' | 'claude', locale: ReadLocale): number {
  const en = type === 'deep' ? READ_OUTPUT_CAPS.en.deep : engine === 'grok' ? READ_OUTPUT_CAPS.en.quickGrok : READ_OUTPUT_CAPS.en.quickClaude;
  if (locale === 'en') return en;
  return Math.max(en, type === 'deep' ? READ_OUTPUT_CAPS.translated.deep : READ_OUTPUT_CAPS.translated.quick);
}

/* callGrokQuick / callGrokCombined / callGrok and their parseResponse helper
   used to live here. All four were dead - nothing in the app has called them
   since the AI routes moved to doing their own xAI requests, and each one held
   its own copy of the request shape, so they were three more places to forget
   when the API changed.

   Removing them also settles a boundary problem: this module is imported by
   client components (Arena, KLineProChart, UsageRings, GrokUsageProvider), so
   the xAI health hook could not live here - lib/apiHealth pulls in
   supabase-admin, which must never reach a client bundle. The live call sites
   are all server routes and now go through lib/xai.ts instead. */
