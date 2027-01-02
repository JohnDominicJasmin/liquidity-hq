import { NextRequest, NextResponse } from 'next/server';
import { xaiFetch } from '@/lib/xai';
import { GROK_SERVER_DEEP_MS, GROK_SERVER_QUICK_MS } from '@/lib/grokDeadlines';
import { recordAiCall } from '@/lib/aiCallLog';
import { GROK_CUT_SHORT_MESSAGE, GROK_MISMATCH_MESSAGE, READ_MISMATCH_CHECK, applyPriceSupport, applyResultChecks, buildArenaPrompt, buildVerdictRepairPrompt, GROK_EMPTY_ANSWER_MESSAGE, GROK_UNREADABLE_ANSWER_MESSAGE, parseCombinedRead, parseVerdict, readOutputCap, resolveReadLocale, withMarketClosedNote, withReadLevels, VERDICT_RESTATED_CHECK, withReadLanguage, withStrategyRead, ENGLISH_READ_NOTES, type ChartData, type ReadLocale, type ReadNotes, type GrokContext } from '@/lib/grok';
import { arenaContextCoinId, COIN_NOT_TRACKED, parseArenaChart, parseArenaContext, parseArenaStrategy, parseSelection } from '@/lib/arenaContext';
import { serverStrategyRead } from '@/lib/arenaStrategyServer';
import { arenaServerNumbers } from '@/lib/arenaServerNumbers';
import { answerText, answerWasCutOff, searchCitations, searchTools, searchWindow } from '@/lib/xaiAnswer';
import { chartFromCandles } from '@/lib/arenaChartServer';
import { coinKind, arenaPriceUnit, inArenaUnit } from '@/lib/coins';
import { usCashOpen } from '@/lib/marketHours';
import { READ_TAKER_CONFIRM_PCT, readLevels, candleRange, levelsInside } from '@/lib/readLevels';
import { TF_MS } from '@/lib/candles';
import { EMA_SIGNAL_TFS, fetchChartCandles, fetchRibbonCandles, type EMASignalTF } from '@/lib/ribbonCandles';
import { T } from '@/lib/tables';
import { getPlanSnapshot, getUsageTierStatus } from '@/lib/entitlements';
import { selectionForPlan } from '@/lib/strategyRegistry';
import { aiCoinAllowed, normalizeCoinId } from '@/lib/signalCoinGate';
import { isFeatureEnabled } from '@/lib/featureFlags';
import { AI_LIMITS, GATED_TFS, isGatedTf, type UsageTier } from '@/lib/limits';
import { incrementUsageColumn, rateLimitMessage, refundUsageColumn, refundUsageOutcome, todayUtc } from '@/lib/aiUsage';
import { apiError } from '@/lib/apiError';
import { getUserCompat, getUserCompatForBilledCall } from '@/lib/authUser';
import { anonServerClient, userClient } from '@/lib/supabase-user';
import { logDeep502 } from '@/lib/deep502Log';
import { engineFor, type Engine } from '@/lib/aiEngine';
import { callClaude, claudeConfigured } from '@/lib/aiProvider';
import { extractReadInputs } from '@/lib/readSanity';
import { getLabels } from '@/lib/labelsServer';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped, MAX_API_BODY_BYTES } from '@/lib/requestBody';

// Keys / limits (limits: single source of truth in lib/limits.ts)
const GROK_KEY = process.env.GROK_API_KEY ?? '';

/** #1651 item 1: the days of X posts a Deep read may draw on, today included. */
const DEEP_X_DAYS = 2;

/** #1651 item 3: ask once more for a verdict the answer did not state readably. A plain chat call - no search, no market data, the
 *  answer itself is the input - logged as its own call type so its cost is counted. null on any failure: the caller then refuses. */
async function restateVerdict(answer: string, userId: string, engine: Engine = 'grok') {
  try {
    /* THE REPAIR RUNS ON THE ENGINE THAT PRODUCED THE ANSWER (lib/aiEngine.ts: `verdict_repair` inherits its call's engine). A failure here returns null,
       exactly as the xAI path does, so the caller refuses and refunds. */
    if (engine !== 'grok') {
      const c = await callClaude({ model: engine, user: buildVerdictRepairPrompt(answer), maxTokens: 200 });
      await recordAiCall({ userId, callType: 'verdict_repair', model: c.model, usage: c.usage });
      return parseVerdict(c.text);
    }
    const r = await xaiFetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROK_KEY}` },
      body: JSON.stringify({ model: 'grok-4.3', messages: [{ role: 'user', content: buildVerdictRepairPrompt(answer) }], max_tokens: 200 }),
    });
    if (!r.ok) {
      console.error(`[grok] restate transport failed: HTTP ${r.status}`);
      return null;
    }
    const d = await r.json();
    await recordAiCall({ userId, callType: 'verdict_repair', model: d.model ?? 'grok-4.3', usage: d.usage });
    const repaired = answerText(d, false);
    const parsed = parseVerdict(repaired);
    /* #1721: `restated=true` on the refusal line says the repair RAN, not what it RETURNED - and those are different questions.
       On 2026-10-23 the primary answer came back as prose with no SIGNAL line; this says whether the repair, which asks for
       exactly two lines and nothing else, produced the contract or more prose. One field, no extra call. Same flattening as the
       other log heads so a crafted answer cannot forge a line. */
    if (!parsed) {
      const head = repaired.replace(/\s*[\r\n]+\s*/g, ' | ').replace(/[^\x20-\x7E]/g, '').slice(0, 160);
      console.error(`[grok] restate produced no verdict chars=${repaired.trim().length} head=${JSON.stringify(head)}`);
    }
    return parsed;
  } catch (e) {
    console.error('[grok] restate threw:', e instanceof Error ? e.message : e);
    return null;
  }
}

/** The server-added notes (ARENA_READ_NOTE_*) and the verdict words (ARENA_VERDICT_*) in the reader's language, from the label table.
 *  English uses the code's own copy (equal to the label defaults), so an English read makes no label read at all. Any key missing, or a
 *  failed read, falls back to English per key: a note is never dropped for want of a translation. Never throws. */
async function readNotesFor(locale: ReadLocale): Promise<ReadNotes> {
  if (locale === 'en') return ENGLISH_READ_NOTES;
  try {
    const { data } = await getLabels(locale);
    const pick = (k: string, en: string) => (typeof data[k] === 'string' && data[k] ? data[k] : en);
    const verdict: NonNullable<ReadNotes['verdict']> = {};
    const names = { BULLISH: 'ARENA_VERDICT_LONG', 'LEAN BULLISH': 'ARENA_VERDICT_LEAN_LONG', FLAT: 'ARENA_VERDICT_WAIT', 'LEAN BEARISH': 'ARENA_VERDICT_LEAN_SHORT', BEARISH: 'ARENA_VERDICT_SHORT' } as const;
    for (const [tier, key] of Object.entries(names) as [keyof typeof names, string][]) if (data[key]) verdict[tier] = data[key];
    return {
      tierUnchecked: pick('ARENA_READ_NOTE_TIER_UNCHECKED', ENGLISH_READ_NOTES.tierUnchecked),
      tierCounted: pick('ARENA_READ_NOTE_TIER_COUNTED', ENGLISH_READ_NOTES.tierCounted),
      spotMissing: pick('ARENA_READ_NOTE_SPOT_MISSING', ENGLISH_READ_NOTES.spotMissing),
      verdict,
    };
  } catch {
    return ENGLISH_READ_NOTES;
  }
}

function sb(token?: string) {
  return token ? userClient(token) : anonServerClient();
}

/* A FAILED USAGE READ IS UNKNOWN, NOT ZERO (PM route audit, 2026-11-20): `strict` makes a database error throw, so the usage GET answers 503 instead of 200 with every count at 0, which showed a user with no uses spent a full allowance and (for a user at the cap) a false zero. Only the GET asks for it; the POST paths keep reading the row as before. */
async function getUsageRow(token: string, userId: string, today: string, strict = false) {
  const { data, error } = await sb(token).from(T.grok_usage)
    .select('deep_count, quick_count, chat_count, chat_search_count, briefing_count, tool_pool_count')
    .eq('user_id', userId)
    .eq('date', today)
    .maybeSingle();
  if (strict && error) throw new Error(`usage read failed: ${error.message}`);
  return {
    deepUsed:     data?.deep_count        ?? 0,
    quickUsed:    data?.quick_count       ?? 0,
    chatUsed:     data?.chat_count        ?? 0,
    searchUsed:   data?.chat_search_count ?? 0,
    briefingUsed: data?.briefing_count    ?? 0,
    toolPoolUsed: data?.tool_pool_count   ?? 0,
  };
}

// The shared one-shot-tool budget (lib/limits.ts AI_LIMITS[role].toolPool) is
// Pro-only - free stays on per-tool caps, so there is no single number to show
// a free user. 0 means "no pool", and UsageRings skips the ring entirely
// rather than rendering a meaningless 0/0.
function toolPoolLimitFor(role: UsageTier): number {
  return AI_LIMITS[role].toolPool ?? 0;
}

// ── GET - return today's usage without running an analysis ──────────────────
export async function GET(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ usage: null });

  const { data } = await getUserCompat(token);
  const userId = data.user?.id ?? null;
  if (!userId) return NextResponse.json({ usage: null });

  const today = todayUtc();
  let usageRead: Awaited<ReturnType<typeof getUsageRow>>, plan: Awaited<ReturnType<typeof getUsageTierStatus>>;
  try {
    [usageRead, plan] = await Promise.all([
      getUsageRow(token, userId, today, true),
      getUsageTierStatus(token, userId),
    ]);
  } catch (e) {
    console.error('/api/grok GET usage unavailable:', e instanceof Error ? e.message : String(e));
    return NextResponse.json({ usage: null, error: 'USAGE_UNAVAILABLE' }, { status: 503 });
  }
  const { deepUsed, quickUsed, chatUsed, searchUsed, briefingUsed, toolPoolUsed } = usageRead;
  /* U7: the usage DISPLAY for an account whose plan could not be read shows the Pro numbers, not the Free ones: it used to read as Free, so a Pro user saw 5/3 and the Arena buttons disabled at used >= 5 until a reload. */
  const role: UsageTier = plan.failed ? 'pro' : plan.tier;
  const deepLimit     = AI_LIMITS[role].deep;
  const quickLimit    = AI_LIMITS[role].quick;
  const chatLimit     = AI_LIMITS[role].chat;
  const searchLimit   = AI_LIMITS[role].search;
  const briefingLimit = AI_LIMITS[role].briefing;

  return NextResponse.json({
    usage: {
      deep_used:      deepUsed,     deep_limit:      deepLimit,
      quick_used:     quickUsed,    quick_limit:     quickLimit,
      chat_used:      chatUsed,     chat_limit:      chatLimit,
      search_used:    searchUsed,   search_limit:    searchLimit,
      briefing_used:  briefingUsed, briefing_limit:  briefingLimit,
      tool_pool_used: toolPoolUsed, tool_pool_limit: toolPoolLimitFor(role),
    },
  });
}

// ── POST - run an analysis ──────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const t0 = Date.now(); // for the Deep-path 502 line (lib/deep502Log.ts)
  /* The flag read and the body parse are independent, so they run together; the flag is still answered first (a disabled feature is 503 whatever the body is). */
  const [featureOn, body] = await Promise.all([
    isFeatureEnabled('grok'),
    readJsonCapped(req, MAX_API_BODY_BYTES).then(r => r.value as Record<string, unknown> | null, () => null),
  ]);
  if (!featureOn) {
    return NextResponse.json({ error: 'AI Arena is temporarily unavailable.', code: 'FEATURE_DISABLED' }, { status: 503 });
  }
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'INVALID_INPUT', message: 'Send a JSON body.' }, { status: 400 });

  /* ── THE REQUEST CARRIES DATA, NOT A PROMPT (#1631 item 5) ────────────────
   *
   * This route used to take a finished `prompt` built in the browser, with `coin` and `tf` sent beside it
   * as labels. The two gates below could only check those labels, which both of their comments said: a
   * hand-made request could declare `coin=btc` and ask about anything, or declare `tf=1h` and ask for
   * 5-minute candles. The gate read the label, xAI read the text, and nothing compared them.
   *
   * The old shape is REFUSED rather than accepted alongside the new one. A dual-accept transition is a
   * deliberate temporary allowance with nothing watching its date, and this file is not the place to find
   * out again that a written expiry condition does not fire - it would be a security gate held open by
   * design. The cost is that a browser tab holding cached JS breaks, so it is answered with its own code
   * and the page turns it into "reload", not into a generic failure. */
  if ('prompt' in body) {
    return NextResponse.json(
      { error: 'This page is out of date. Reload and try again.', code: 'STALE_CLIENT' },
      { status: 400 },
    );
  }

  const type: 'quick' | 'deep' = body.type === 'deep' ? 'deep' : 'quick';
  /* The reader's language for the free text of the read. One of the five label languages, else English - never refused, since an
     older tab sends none. Only selects a fixed sentence in lib/grok.ts; the client's string never reaches the prompt. */
  const locale = resolveReadLocale(body.locale);
  const parsedCtx      = parseArenaContext(body.context);
  const parsedChart     = parseArenaChart(body.chart);
  const parsedSelection = parseSelection(body.selection);
  /* The picked strategy, as an id only. Any other field the body carries about a strategy (a verdict, levels, a reason) is never read: the
     call is computed below from the server's own candles. */
  const parsedStrategy  = parseArenaStrategy(body.strategy);

  /* The reason names a field, which is exactly what a 400 must not hand to someone probing the shape, so
     it is logged and the caller gets one flat message - with ONE exception, documented on
     COIN_NOT_TRACKED: a coin the user chose is not a shape detail, the tracked list already ships in
     the client bundle, and without a name the page shows this untranslated to someone who picked a
     coin out of our own selector. */
  for (const p of [parsedCtx, parsedChart, parsedSelection, parsedStrategy]) {
    if (!p.ok) {
      console.warn(`[grok] refused request body: ${p.reason}`);
      return p.reason === COIN_NOT_TRACKED
        ? NextResponse.json({ error: 'Invalid request.', code: 'COIN_NOT_TRACKED' }, { status: 400 })
        : NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }
  }
  const ctx       = (parsedCtx as { ok: true; value: GrokContext }).value;
  const chart     = (parsedChart as { ok: true; value: ChartData }).value;
  const selection = (parsedSelection as { ok: true; value: string[] }).value;
  const strategyId = (parsedStrategy as { ok: true; value: string | null }).value;

  /* ONE SOURCE FOR EACH OF THESE. They are read out of the validated objects the prompt is built from,
     never from separate top-level fields, because a second place to say "which coin" is the whole defect.
     A request can no longer declare one thing and ask another - there is only the one thing.

     `coin` goes through arenaContextCoinId rather than reading ctx.coin directly: that field is a DISPLAY
     pair ("BTC/USDT") and the ladder compares ids, so the raw value would refuse every Free account on
     the three coins it is allowed. The helper documents why. A value naming no tracked coin comes back
     null, which the gate below answers with COIN_REQUIRED exactly as it did when the field was optional. */
  const coin    = arenaContextCoinId(ctx);
  const session = ctx.session;
  const tf      = chart.tf;

  /* THE BOUND RUNS TWICE NOW, AND BOTH RUNS HAVE A JOB.
     This first one measures the prompt as the CLIENT's context would build it, and it sits here -
     before auth - on purpose: it is the guard against an oversized body, which is attacker-controlled
     and must be refused without any upstream work. The second run is after the server's own numbers
     have been merged in, below.

     The 64,000-character bound is the one this route already applied, now measured against the text that
     actually goes to xAI rather than against a string the client assembled. The daily cap counts CALLS,
     not tokens, so without a bound one allowed call can cost an arbitrary amount upstream. A real read
     measures about 26,000 characters, so this is roughly 2.4x headroom; anything larger is not the app
     talking. Kept as a check rather than dropped because the per-field caps bound each of 61 fields, and
     61 fields at their individual ceilings still add up. */
  const clientPrompt = withReadLanguage(buildArenaPrompt(ctx, chart, type, selection), locale);
  if (clientPrompt.length > 64_000) {
    console.warn(`[grok] refused request body: assembled prompt ${clientPrompt.length} chars`);
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const token = bearerToken(req.headers);

  // Auth required for both Quick and Deep - prevents unauthenticated API burn
  let userId: string | null = null;
  if (token) {
    const { data } = await getUserCompatForBilledCall(token);
    userId = data.user?.id ?? null;
  }

  if (!userId) {
    return NextResponse.json(
      { error: 'Sign in required to use AI Arena', code: 'AUTH_REQUIRED' },
      { status: 401 }
    );
  }

  /* THE WAITS THAT NEED ONLY THE USER RUN TOGETHER (#1651). This route used to wait for the subscription row three times (the fast-timeframe gate, the coin ladder, the usage limit), then for the usage row, and
     only then began the server's market numbers: five round trips in sequence before the AI call. Now the plan is read ONCE (getPlanSnapshot), and the plan read and today's usage row start at the same
     moment; each gate below awaits what it needs, in the SAME order. The market numbers start after the gates and the usage check (below). */
  const todayForUsage = todayUtc();
  const planP = getPlanSnapshot(token!, userId);
  const usageRowP = getUsageRow(token!, userId, todayForUsage);
  usageRowP.catch(() => {}); // awaited below; this only stops a refusal that returns early from leaving an unhandled rejection
  const plan = await planP;
  // ── Fast timeframes are Pro (#1263) ───────────────────────────────────────
  // Arena only clamps 1m/5m/15m in the browser, so before this a free token
  // could POST tf=5m directly and get a fast-timeframe read. Checked before the
  // usage reservation below so a refused request costs no quota and no xAI.
  //
  // UNKNOWN IS NOT NO (PM, #2412). Only a CONFIRMED free account is refused (403). A plan read that FAILED (thrown or returned an error) is neither
  // Free nor Pro: a fast timeframe is Pro-only, so it is answered 503 PLAN_UNKNOWN (retry) with no AI call and no quota charge, never decided on a guess
  // (#1119: a paying Pro user must not be told they are Free because a read errored).
  //
  // This gates the timeframe the request DECLARES. The prompt is ASSEMBLED here
  // now, but `chart` still arrives from the browser, so a hand-made request can
  // still describe fast candles under tf=1h. #1631 step 2 closed this for every
  // field in SERVER_SOURCED_FIELDS, and the candle data is the remaining half.
  if (isGatedTf(tf) && plan.failed) {
    return NextResponse.json({ error: 'Could not check your plan. Try again in a moment.', code: 'PLAN_UNKNOWN' }, { status: 503 });
  }
  if (isGatedTf(tf) && plan.status === 'not_entitled') {
    return NextResponse.json(
      { error: 'PRO_REQUIRED', message: `Fast timeframes (${GATED_TFS.join(', ')}) are a Pro feature.` },
      { status: 403 }
    );
  }

  // ── Coin ladder (#1596) ───────────────────────────────────────────────────
  // Free AND free trial (anyone who has not PAID) get Quick and Deep on BTC, ETH and SOL only; paid Pro gets every coin. This is enforced
  // here and not only by a disabled button, because a page check can be bypassed and every call costs money at xAI. It runs BEFORE the usage
  // reservation below, so a refused request counts against no quota and makes no xAI request.
  //
  // The coin is the one the request DECLARES. The prompt is assembled on the server and, since #1631 step 2, its numeric fields are read
  // here too - so a hand-made request can no longer describe another coin's PRICES under coin=btc. What it can still describe is the candle
  // array in `chart` and the non-numeric context fields, which is the remaining half of that limit. Names, spacing and
  // case do not matter: ' XRP ' and 'Xrp' are the locked coin 'xrp'. A request that names no coin is refused for anyone who has not paid.
  //
  // A plan read that FAILED is neither Free nor Pro: for a coin on the Free list it goes through as it always did, and for any other coin it is
  // answered 503 PLAN_UNKNOWN (retry), never PRO_REQUIRED-style "you are not Pro" and never an AI call - a paying user is not told they are
  // Free, and a locked coin does not run on a guess.
  const coinPlan = { tier: plan.tier, failed: plan.failed };
  if (!aiCoinAllowed(coinPlan.tier, coin)) {
    if (coinPlan.failed) {
      return NextResponse.json({ error: 'Could not check your plan. Try again in a moment.', code: 'PLAN_UNKNOWN' }, { status: 503 });
    }
    if (normalizeCoinId(coin) === null) {
      return NextResponse.json({ error: 'Reload the page and try again.', code: 'COIN_REQUIRED' }, { status: 400 });
    }
    return NextResponse.json({ error: 'This coin is Pro only.', code: 'COIN_LOCKED' }, { status: 403 });
  }

  /* Anything from the request body is attacker-controlled text before it is a log field: a coin of "btc
[grok] BAD_ANSWER ..."
     writes a second line that reads like ours and forges whatever it likes into the record we debug from. Flagged by the automated
     security review. Stripped to the characters a coin id or a timeframe can legitimately contain, and truncated.

     MOVED UP from the reservation block below, because the gather's own log lines use it and a
     `const` is not hoisted - calling it earlier would have been a TDZ ReferenceError on exactly the
     failure paths nobody exercises by hand. */
  const logTag = (v: unknown) => String(v ?? 'unknown').replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 24) || 'unknown';

  // ── The numbers come from HERE, not from the browser (#1631 item 5, step 2) ──
  //
  // Placed AFTER auth, the fast-timeframe gate and the coin ladder, and BEFORE the usage
  // reservation below. Both halves of that matter:
  //   - after the gates, so an unauthenticated or refused request makes no upstream market call.
  //     The gates are already ordered this way for xAI spend; the same reasoning covers Binance.
  //   - before the reservation, so a feed outage costs the user no quota and makes no AI call. The
  //     coin-ladder block above answers an unreadable plan with 503 PLAN_UNKNOWN for exactly this
  //     reason: a read we cannot do safely is retried, never guessed at, and never billed.
  //
  // Both feeds are cached and shared with the polling market routes, so this usually adds no
  // upstream traffic at all.
  /* `coin` IS `string | null` AND THE NULL IS REFUSED, NOT ASSERTED AWAY.
     `parseArenaContext` already requires `ctx.coin` to be a tracked `X/USDT` pair and rebuilds it
     from the matched id, so `arenaContextCoinId` returning null here should be unreachable. But
     "should be unreachable" is the argument for a `!`, and a `!` on a value that encodes a real
     state is how an unreachable branch becomes a null flowing into a cache key. The ladder above
     answers the same condition with COIN_REQUIRED for unpaid accounts; this answers it for
     everyone, because `aiCoinAllowed` lets a paid tier through without looking at the id. */
  if (!coin) {
    console.warn('[grok] refused request body: context.coin yielded no tracked id');
    return NextResponse.json({ error: 'Reload the page and try again.', code: 'COIN_REQUIRED' }, { status: 400 });
  }

  /* THE USAGE CHECK COMES BEFORE ANY OTHER WORK OF THE READ. Today's count against the plan's cap for this read; at the cap the read is refused here, as the
     reservation below refuses it. The reservation stays where it is. A row that cannot be read refuses nothing here: the reservation decides, as it does
     today (a read error gives zeros; a failed read is awaited again below, as before). */
  const usageNow = await usageRowP.catch(() => null);
  if (usageNow) {
    const tierNow: UsageTier = plan.failed ? 'pro' : plan.tier;
    const capNow = type === 'deep' ? AI_LIMITS[tierNow].deep : AI_LIMITS[tierNow].quick;
    if ((type === 'deep' ? usageNow.deepUsed : usageNow.quickUsed) >= capNow) {
      return NextResponse.json({
        error: rateLimitMessage('user', capNow, type === 'deep' ? 'deep analyses' : 'quick analyses'),
        usage: {
          deep_used: usageNow.deepUsed, deep_limit: AI_LIMITS[tierNow].deep, quick_used: usageNow.quickUsed, quick_limit: AI_LIMITS[tierNow].quick,
          chat_used: usageNow.chatUsed, chat_limit: AI_LIMITS[tierNow].chat, search_used: usageNow.searchUsed, search_limit: AI_LIMITS[tierNow].search,
          briefing_used: usageNow.briefingUsed, briefing_limit: AI_LIMITS[tierNow].briefing, tool_pool_used: usageNow.toolPoolUsed, tool_pool_limit: toolPoolLimitFor(tierNow),
        },
        code: 'RATE_LIMIT',
      }, { status: 429, headers: { 'x-ai-reason': 'user' } });
    }
  }
  const numbersP = arenaServerNumbers(coin).catch((e): { ok: false; reason: unknown } => ({ ok: false, reason: e }));

  /* The indicators come from the request body, so the server applies the plan's limit itself: its own plan read says NOT ENTITLED -> only the first indicator (Free is one at a time). Unknown/failed read: as sent (#1119). */
  const planSelection = selectionForPlan(selection, plan.status === 'not_entitled') as string[];
  /* THE PICKED STRATEGY'S CALL, COMPUTED HERE (owner order 2026-11-19). Started after every gate (a refused request reads no candles) and alongside
     the market numbers, so it adds no wait of its own on a warm cache. Closed candles of the declared coin and timeframe, the Arena's own detector;
     it never throws, a failed read is a "no reading" line in the prompt. "Let the read choose" (no strategy, no indicators) reads every strategy. */
  /* ROW 388: the reader's own stricter-signals switch (Settings), read here and not taken from the request, so the AI read states the same EMA-strategy call as
     the reader's chart. A failed read is the default rule, the one every alert baseline and the signal log use. */
  const strictSwitchP: Promise<boolean> = token && userId
    ? Promise.resolve(sb(token).from(T.user_settings).select('anti_chop_enabled').eq('user_id', userId).maybeSingle()).then(({ data }) => (data as { anti_chop_enabled?: unknown } | null)?.anti_chop_enabled === true, () => false)
    : Promise.resolve(false);
  const strategyReadP = strictSwitchP.then(strict => serverStrategyRead(coin, tf, strategyId, planSelection, strict));

  const gathered = await numbersP;
  if (!gathered.ok) {
    console.warn(`[grok] market data unavailable for ${logTag(coin)}: ${String(gathered.reason).slice(0, 200)}`);
    return NextResponse.json(
      { error: 'Live market data is unavailable right now. Try again in a moment.', code: 'MARKET_UNAVAILABLE' },
      { status: 503 },
    );
  }

  /* SOME COINS ARE NOT COVERED AND IT IS LOGGED RATHER THAN HIDDEN. For those `fields` is empty
     and the browser's numbers stand - today's behaviour for every coin, kept for the uncovered
     ones. lib/arenaServerNumbers.ts argues the choice; this line makes it visible in the logs,
     because a carve-out nobody can see is how it becomes permanent.

     THIS SAID "ONE COIN" AND NAMED hype UNTIL 2026-11-06. It is four - hype, pepe, bonk and xau -
     measured on prod: the snapshot carries 46 of the 50 tracked coins. The code never cared, since
     `coinOutsideCoverage` is set by the ticker having no entry for the coin rather than by a list,
     so the behaviour was right the whole time. But the stale count read as a 3-coin regression from
     outside and cost a release-blocker investigation, which is why the number is gone rather than
     updated: this branch covers whatever is missing, and the count is the part that rots. */
  if (gathered.coinOutsideCoverage) {
    console.warn(`[grok] ${logTag(coin)} is outside server market coverage - prompt keeps client numbers`);
  }
  if (gathered.partial.length) {
    console.warn(`[grok] market snapshot partial for ${logTag(coin)}: ${gathered.partial.map(logTag).join(',')}`);
  }

  /* THE PROMPT THE MODEL ACTUALLY SEES. The client's context with the server's numbers spread over
     it - so for every covered coin, each field in SERVER_SOURCED_FIELDS is a value this server
     read, and the client cannot influence it. The spread order is what enforces that: server last.

     NO COUNT IN THIS SENTENCE, DELIBERATELY. It said "the twelve fields" and went stale within the
     hour, when `longShortRatio` was sourced and the list became thirteen - the same count-is-a-copy
     mistake #1889 fixed in three signpost comments. Naming the list cannot drift from it. */
  /* THE CANDLES THE MODEL SEES, READ BY THE SERVER (#1605). ON BY DEFAULT SINCE 2026-12-09 (owner: yes, with the next release, #1263 item 41); `GROK_SERVER_CHART=0` turns it off again
     without a deploy of code, and the browser's `chart` is then used exactly as before. The chart half is rebuilt from the
     exchange's candles for the DECLARED coin and timeframe (lib/arenaChartServer.ts mirrors the browser's maths), so a hand-made request can no longer
     describe candles of its own. It FAILS OPEN to the browser's chart (any fetch error, a timeframe the shared fetch does not cover, too few candles):
     a read the user paid for is not refused because the exchange was slow, and the fixed log line says which path ran. */
  let promptChart = chart;
  if (process.env.GROK_SERVER_CHART !== '0' && coin && (EMA_SIGNAL_TFS as readonly string[]).includes(tf)) {
    try {
      // Fresh, and from the chart's own market (lib/ribbonCandles.ts fetchChartCandles): the cached series holds an old forming candle.
      const built = chartFromCandles(tf, inArenaUnit(coin, await fetchChartCandles(coin, tf as EMASignalTF)));   // T3: in the chart's price
      if (built) promptChart = built; else console.warn(`[grok] server chart: too few candles for ${logTag(coin)}/${tf}, keeping the browser's`);
    } catch {
      console.warn(`[grok] server chart: candle fetch failed for ${logTag(coin)}/${tf}, keeping the browser's`);
    }
  }
  const strategyRead = await strategyReadP;
  if (strategyRead) {
    // Server-computed ids and fixed words only: nothing from the request body reaches this line.
    console.log(`[grok] strategy-read mode=${strategyRead.mode} ${strategyRead.mode === 'picked' ? strategyRead.readings.map(s => `id=${s.id} ${s.status === 'ok' ? `verdict=${s.verdict}` : 'no-reading'}`).join(' ') : `with-reading=${strategyRead.readings.filter(s => s.status === 'ok').length}/${strategyRead.readings.length}`}`);
  }
  /* A tokenized stock outside the US cash session (lib/marketHours.ts) is told to the model with its last close, so it does not read an overnight perpetual price as a live move. */
  const stockClosed = coinKind(coin) === 'stock' && !usCashOpen(Date.now());
  /* THE LEVELS THE READ QUOTES ARE THE SERVER'S (lib/readLevels.ts): the nearest support and resistance of the closed candles and one taker threshold, identical for Quick and Deep and for every read until a candle closes. A failed fetch or too little
     history leaves the prompt as it was. */
  let levels: ReturnType<typeof readLevels> = null;
  let range: ReturnType<typeof candleRange> = null;
  if (coin && (EMA_SIGNAL_TFS as readonly string[]).includes(tf) && TF_MS[tf]) {
    try {
      // T3: the levels and the range in the price the chart and the model's read are in (a 1000x contract's price), not per token.
      const u = arenaPriceUnit(coin);
      const candles = (await fetchRibbonCandles(coin, tf as EMASignalTF, Date.now(), 400, 'visitor')).map(c => (u === 1 ? c : { ...c, open: c.open * u, high: c.high * u, low: c.low * u, close: c.close * u }));
      levels = readLevels(candles, TF_MS[tf], Date.now());
      range = candleRange(candles, TF_MS[tf], Date.now());
    } catch { levels = null; range = null; }
  }
    const prompt = withReadLanguage(withMarketClosedNote(withReadLevels(withStrategyRead(buildArenaPrompt({ ...ctx, ...gathered.fields }, promptChart, type, planSelection), strategyRead), levels, READ_TAKER_CONFIRM_PCT), stockClosed, coin, String(({ ...ctx, ...gathered.fields }).price)), locale);

  /* The second bound. The server's fields are short formatted strings, so this cannot realistically
     fire once the first bound passed - which is why it is worth having: if it ever does, the gather
     is producing something it should not, and that is a thing to find here rather than at xAI. */
  if (prompt.length > 64_000) {
    console.error(`[grok] server-merged prompt exceeded the bound: ${prompt.length} chars`);
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  // ── Rate limit check ──────────────────────────────────────────────────────
  /* Both were started above: the usage row with the plan read, the tier is the plan read's own answer. */
  const { deepUsed, quickUsed, chatUsed, searchUsed, briefingUsed, toolPoolUsed } = await usageRowP;
  /* ON AN UNKNOWN PLAN, THE MORE GENEROUS CAP (PM, #2412). A request every plan may make (a Free-list coin on a free timeframe) is not refused because the plan read failed: it goes through and is
     counted, but checked against the Pro limits, since the Free cap would be a guess that can shut a paying account out. Everything that is Pro-only was already answered 503 PLAN_UNKNOWN above. The DOLLAR cap on this path
     fails CLOSED (the last argument below): if the ledger cannot be read the call is refused with a retryable 503, never run uncapped on an unconfirmed account. */
  const role: UsageTier = plan.failed ? 'pro' : plan.tier;
  const deepLimit     = AI_LIMITS[role].deep;
  const quickLimit    = AI_LIMITS[role].quick;
  const chatLimit     = AI_LIMITS[role].chat;
  const searchLimit   = AI_LIMITS[role].search;
  const briefingLimit = AI_LIMITS[role].briefing;

  const allUsage = () => ({
    deep_used:      deepUsed,     deep_limit:      deepLimit,
    quick_used:     quickUsed,    quick_limit:     quickLimit,
    chat_used:      chatUsed,     chat_limit:      chatLimit,
    search_used:    searchUsed,   search_limit:    searchLimit,
    briefing_used:  briefingUsed, briefing_limit:  briefingLimit,
    tool_pool_used: toolPoolUsed, tool_pool_limit: toolPoolLimitFor(role),
  });

  // Atomic check-and-increment (reserve before spending on xAI) - closes the
  // TOCTOU race the old read-then-upsert pattern had between concurrent requests.
  const column = type === 'deep' ? 'deep_count' : 'quick_count';
  const limit  = type === 'deep' ? deepLimit : quickLimit;
  /* The date the reservation is written under, captured HERE and reused for any refund - a Deep call can cross UTC midnight,
     and recomputing the date at refund time would credit a row that never paid. */
  const reservedOn = todayUtc();
  /* The HEAD of an unparseable answer, one line, 160 characters. Without it the log says a verdict could not be read and not what
     arrived instead, which is the difference between knowing and guessing - QA's candidate for #1721 is that the model now bolds the
     VALUE ("SIGNAL: **BULLISH**"), a shape these regexes reject while accepting every other markdown variant. This line settles that
     on the next failure at no cost. Newlines become a marker so a crafted answer cannot forge a second log line. */
  const logHead = (v: string) => v.replace(/\s*[\r\n]+\s*/g, ' | ').replace(/[^\x20-\x7E]/g, '').slice(0, 160);
  const usageResult = await incrementUsageColumn(userId, role, column, limit, null, plan.failed, reservedOn);
  if (usageResult.blocked) {
    const label = type === 'deep' ? 'deep analyses' : 'quick analyses';
    /* A BLOCK THAT IS OUR STATE IS NOT A RATE LIMIT, AND 429 TOLD THE USER A LIE.
     *
     * Three of the reasons are not the user's quota at all: `error` is a DB failure in
     * `increment_ai_usage`, `not_enabled` is a migration we have not applied, and `disabled` is the
     * admin kill switch. All three were answered `429 RATE_LIMIT`, and `rateLimitMessage`'s own
     * copy for a limit says when it resets - so a database outage told a paying user they had used
     * up their analyses and named a reset time for a cap they had not reached.
     *
     * The MESSAGES were already right for these three; only the status and the code were wrong. 503
     * so a client's retry-after-reset heuristic does not wait until tomorrow for something that may
     * work in a second, which is the same reasoning as draw-structure's NOT_ENABLED. */
    /* TWO EXPLICIT RETURNS, NOT A TERNARY ON `code`, and that is a test contract rather than style.
       __tests__/deepVerdictMonitorClassification D5 scans this file with
       /code:\s*'([A-Z][A-Z_]+)'/g to check that every code the route can return is one
       qa/tools/regress/deep-verdict-classify.mjs knows about. A ternary puts an identifier after
       `code:` instead of a literal, so the scan saw NEITHER code - it found 6 where 7 were
       expected and reported RATE_LIMIT as no longer returned. The cell caught it; writing the two
       literals plainly keeps that check able to see them. */
    const ourFault = usageResult.reason === 'error'
      || usageResult.reason === 'not_enabled'
      || usageResult.reason === 'disabled';
    const blockedBody = { error: rateLimitMessage(usageResult.reason, limit, label), usage: allUsage() };
    if (ourFault) {
      // `charged: false`: refused before the reservation (our own state: the spend ledger unreadable, AI switched off), so no read was taken (next batch I).
      return NextResponse.json({ ...blockedBody, code: 'UNAVAILABLE', charged: false }, { status: 503, headers: { 'x-ai-reason': usageResult.reason } });
    }
    // F4: which cap was hit, as blockedResponse sends it, so the page can tell a monthly cap from a daily one.
    return NextResponse.json({ ...blockedBody, code: 'RATE_LIMIT' }, { status: 429, headers: { 'x-ai-reason': usageResult.reason } });
  }

  /* The notes the server may add to the reasoning, in the reader's language. Started here so the (cached) label read overlaps the AI call. */
  const notesP = readNotesFor(locale);

  // ── Call xAI ──────────────────────────────────────────────────────────────
  let text: string;
  let citations: string[] = [];
  /* WHICH ENGINE ANSWERED (#1631). Grok unless the quick read is flagged to a Claude model AND the server holds a key AND the Claude call succeeded. */
  let usedEngine: Engine = 'grok';
  /* THE ANSWER WAS STOPPED AT THE OUTPUT LIMIT (Grok: status incomplete / finish_reason length; Claude: stop_reason max_tokens). Such a read is refused and handed back below, never shown as a finished one. */
  let cutOff = false;
  /* HAS xAI BEEN PAID YET? A box rather than a plain `let` for the reason #1965 records: TS
   * control-flow analysis does not follow an assignment made inside a nested closure, and this is
   * read in the `catch` below. Set the moment a 2xx is confirmed, in BOTH branches. */
  const spent = { current: false };
  /* ONE DEADLINE FOR THE WHOLE READ, UNDER THE CLIENT'S (lib/grok.ts: Quick 90 s, Deep 200 s), plus the client's own disconnect. The client used to give up at 90 s while this route let the upstream call run to 180 s,
     so a slow Quick read showed "took too long" while we finished it, billed the reservation and threw the answer away. Aborting here lands in the catch below, which refunds (nothing is billed until a 2xx). */
  const readSignal = AbortSignal.any([req.signal, AbortSignal.timeout(type === 'deep' ? GROK_SERVER_DEEP_MS : GROK_SERVER_QUICK_MS)]);
  try {
    if (type === 'deep') {
      // Responses API with live web + X search. #1651 item 1: X is searched over yesterday and today only - Deep asks why the coin is
      // moving TODAY, and an older post is not today's catalyst.
      const xWindow = searchWindow(DEEP_X_DAYS);
      const r = await xaiFetch('https://api.x.ai/v1/responses', {
        signal: readSignal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROK_KEY}` },
        body: JSON.stringify({
          model: 'grok-4.3',
          input: [{ role: 'user', content: prompt }],
          tools: searchTools(xWindow),
          // Deep is the expensive path (frontier model + web and X search).
          /* This comment used to end "and was the only xAI call in the app with no output bound at all".
             That was true when it was written and false by the time anyone read it: /api/grok-chat's search
             branch and /api/onchain had none either, and a reader checking whether a path was covered would
             have taken this sentence as saying they were. Both are capped now (#1631 item 4), and the claim
             is removed rather than re-scoped - counting the other call sites is what rotted. */
          max_output_tokens: readOutputCap('deep', 'grok', locale),
        }),
      });
      if (!r.ok) {
        const e = await r.json().catch(() => ({})) as { error?: string };
        throw new Error(`xAI ${r.status}: ${e.error ?? r.statusText}`);
      }
      const d = await r.json();   // BEFORE `spent`: a 2xx whose body cannot be read gave the customer nothing, so it is handed back by the catch (as /api/grok-chat and /api/briefing do)
      spent.current = true; // 2xx, readable: the tokens are billed from here
      cutOff = answerWasCutOff(d);
      await recordAiCall({ userId, callType: 'deep', model: d.model ?? 'grok-4.3', usage: d.usage });
      text = answerText(d, true);
      // #1631 A: the sources the search returned are kept - they used to be dropped here with everything but the text.
      // #1651 item 2: an X post dated outside the window by its own ID is dropped.
      citations = searchCitations(d, xWindow);
    } else {
      /* THE PER-FEATURE ENGINE SWITCH, QUICK READ ONLY (#1631, owner decision 2026-11-13). `engineFor('quick')` is 'grok' unless an `app_config.ai_engines` row names an
         allowlisted Claude model for it, and it fails open to Grok. The key must exist too. If the Claude call FAILS (any transport or API error), this read is made on
         Grok instead, once. The legal strings name xAI only, so no row may name a Claude model until the privacy policy names Anthropic too (lib/aiEngine.ts). Deep is never switchable (it needs X). */
      let claudeText: string | null = null;
      if (claudeConfigured()) {
        const engine = await engineFor('quick');
        if (engine !== 'grok') {
          try {
            /* 1,600, not the 800 Grok is given: Claude writes longer, and at 800 Haiku and Sonnet were cut off 46 of 50 and 49 of 49 times; at 1,600 Haiku was cut off 1 of 30 (bake-off follow-up, run 43411132215). */
            const c = await callClaude({ model: engine, user: prompt, maxTokens: readOutputCap('quick', 'claude', locale) });
            spent.current = true; // 2xx: the tokens are billed from here
            await recordAiCall({ userId, callType: 'quick', model: c.model, usage: c.usage });
            claudeText = c.text;
            cutOff = c.stopReason === 'max_tokens';
            usedEngine = engine;
          } catch (e) {
            // Fixed text only: nothing from the request or the error body is written to the log.
            console.error(`[grok] claude quick read failed, falling back to grok (model ${engine}, ${e instanceof Error ? e.name : 'error'})`);
          }
        }
      }
      if (claudeText !== null) {
        text = claudeText;
      } else {
      // chat/completions - no search tools, cheaper
      const r = await xaiFetch('https://api.x.ai/v1/chat/completions', {
        signal: readSignal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROK_KEY}` },
        body: JSON.stringify({
          model: 'grok-4.3',
          messages: [{ role: 'user', content: prompt }],
          max_tokens: readOutputCap('quick', 'grok', locale),
        }),
      });
      if (!r.ok) {
        const e = await r.json().catch(() => ({})) as { error?: string };
        throw new Error(`xAI ${r.status}: ${e.error ?? r.statusText}`);
      }
      const d = await r.json();   // BEFORE `spent`, as for Deep
      spent.current = true; // 2xx, readable: the tokens are billed from here
      cutOff = answerWasCutOff(d);
      await recordAiCall({ userId, callType: 'quick', model: d.model ?? 'grok-4.3', usage: d.usage });
      text = answerText(d, false);
      }
    }
  } catch (e: unknown) {
    /* THE READ GOES BACK IF WE NEVER PAID FOR IT. `incrementUsageColumn` reserved it above, so a
     * network error to xAI, a non-2xx, or a body that would not parse left the user one analysis
     * down with nothing to show. That is the same position draw-structure and smc-snapshot refund
     * for (#1965, #1978).
     *
     * `!spent.current` is the whole condition: after a 2xx the tokens are billed, so a later
     * failure - a malformed body, `recordAiCall` throwing, `answerText` finding no verdict - must
     * NOT hand the read back. Those are our bugs and upstream format changes, and refunding them
     * gives away quota for money already spent. `reservedOn` is the date the reservation was
     * written under, not today's, so a Deep call that crossed UTC midnight credits the row that
     * actually paid. */
    let handedBack: number | null = null;
    let refundState: 'given' | 'queued' | 'refused' = 'refused';   // row 215: after a 2xx nothing is handed back, which is a refusal for the page's sentence
    if (!spent.current) {
      const refundOut = await refundUsageOutcome(userId, column, reservedOn);
      refundState = refundOut.state;
      handedBack = refundOut.state === 'given' ? refundOut.count : null;
    }
    /* THE CLIENT IS TOLD, in the same shape as the other refusals: a code the page turns into a translated line, whether the use went back, and the corrected counter (the chip used to keep the reserved count and the page
       showed this route's English sentence). `usageResult.count` is the reserved count when the refund did not land. */
    const nowCount = handedBack ?? usageResult.count;
    return apiError('grok', e, 500, 'AI service error', {
      code: 'READ_FAILED', refunded: handedBack !== null, refundState,
      usage: {
        deep_used:     type === 'deep'  ? nowCount : deepUsed,  deep_limit:     deepLimit,
        quick_used:    type === 'quick' ? nowCount : quickUsed, quick_limit:    quickLimit,
        chat_used:     chatUsed,     chat_limit:     chatLimit,
        search_used:   searchUsed,   search_limit:   searchLimit,
        briefing_used: briefingUsed, briefing_limit: briefingLimit,
      },
    });
  }

  const newDeep  = type === 'deep'  ? usageResult.count : deepUsed;
  const newQuick = type === 'quick' ? usageResult.count : quickUsed;
  const usage = {
    deep_used:     newDeep,      deep_limit:     deepLimit,
    quick_used:    newQuick,     quick_limit:    quickLimit,
    chat_used:     chatUsed,     chat_limit:     chatLimit,
    search_used:   searchUsed,   search_limit:   searchLimit,
    briefing_used: briefingUsed, briefing_limit: briefingLimit,
  };

  /* The refused response must report the count the user actually has left, not the one that was reserved and given back - otherwise
     the counter on screen says they spent a read they did not. `refunded` is null when the refund did not land (migration 20261023a
     not applied yet), and then the honest number is the reserved one. */
  /* `refunded` IS SENT TO THE CLIENT because the page's wording depends on it and the page cannot
     work it out. `refundUsageColumn` returns null when the refund did not land, and QA's review of
     #2065 established that is NOT only the migration-missing case - lib/aiUsage.ts returns null on a
     catch and on any non-PGRST202 error too. So a page that says "this read was not counted"
     unconditionally is telling the customer something about their money that the server knows to be
     false whenever a refund errors. One boolean makes the sentence true by construction instead of
     true by deployment state. */
  const usageAfterRefund = (refunded: number | null) =>
    refunded === null ? usage : { ...usage, [type === 'deep' ? 'deep_used' : 'quick_used']: refunded };

  /* #1651 item 3: the verdict must be one of the five signals with a 0-100 confidence. An answer without them used to be parsed as FLAT
     at 0% and shown as a "Wait" the model never said. One retry asks for the verdict again; if that is unreadable too, the read is
     refused with a plain message (the client's existing BAD_ANSWER path).

     THE USE IS REFUNDED. This comment used to say "no refund, as for any failed xAI call" and that was wrong in the one case that
     matters: the customer paid a Deep read and saw nothing. PM measured it on 2026-10-22 - two refusals took deep_used 1 -> 2 with
     no answer either time. The reservation stays before the call (it closes a TOCTOU race); it is handed back here instead. */
  /* A CUT-OFF ANSWER IS NEVER SHOWN AS A FINISHED ONE (#1651 AI read hunt; PM 2026-12-10). The verdict lines come first, so a read stopped at the limit used to parse, show its verdict and end mid-sentence with its levels
     and "wait for" missing, and the use stayed counted. It is refused and handed back; the log line says how often it happens. */
  if (cutOff) {
    console.error(`[grok] CUT_SHORT type=${logTag(type)} coin=${logTag(coin)} tf=${logTag(tf)} engine=${usedEngine} chars=${text.trim().length}`);
    const refundOut = await refundUsageOutcome(userId, column, reservedOn); const refunded = refundOut.state === 'given' ? refundOut.count : null;   // row 215: given / queued / refused
    return NextResponse.json({ error: GROK_CUT_SHORT_MESSAGE, code: 'CUT_SHORT', refunded: refunded !== null, refundState: refundOut.state, usage: usageAfterRefund(refunded) }, { status: 502 });
  }
  let restated = false;
  if (!parseVerdict(text)) {
    // Nothing to restate: an empty answer is refused as empty, without paying for a second call on it.
    if (!text.trim()) {
      /* LOGS, because a refusal that writes nothing is unmeasurable (#1631, QA). PM searched production for this failure and found
         silence - which meant nothing, since these two paths were plain NextResponse.json with no apiError, no console, no health
         report. Without a line here the eventual FIX is also unverifiable on prod: we would ship it and have no way to know. */
      logDeep502({ route: '/api/grok', kind: 'grok-empty', upstream: usedEngine === 'grok' ? 'xai' : 'anthropic', upstreamStatus: null, coin: String(coin), ms: Date.now() - t0 });
      console.error(`[grok] BAD_ANSWER empty-text type=${logTag(type)} coin=${logTag(coin)} tf=${logTag(tf)} restated=false`);
      const refundOut = await refundUsageOutcome(userId, column, reservedOn); const refunded = refundOut.state === 'given' ? refundOut.count : null;   // row 215: given / queued / refused
      return NextResponse.json({ error: GROK_EMPTY_ANSWER_MESSAGE, code: 'BAD_ANSWER', refunded: refunded !== null, refundState: refundOut.state, usage: usageAfterRefund(refunded) }, { status: 502 });
    }
    const v = await restateVerdict(text, userId, usedEngine);
    if (!v) {
      /* restated=true: the restatement attempt RAN and still produced no verdict - a different fault from an answer that arrived
         empty, and the distinction is the first thing anyone debugging this will want. */
      logDeep502({ route: '/api/grok', kind: 'grok-unreadable', upstream: usedEngine === 'grok' ? 'xai' : 'anthropic', upstreamStatus: null, coin: String(coin), ms: Date.now() - t0 });
      console.error(`[grok] BAD_ANSWER unreadable-verdict type=${logTag(type)} coin=${logTag(coin)} tf=${logTag(tf)} restated=true chars=${text.trim().length} head=${JSON.stringify(logHead(text.trim()))}`);
      const refundOut = await refundUsageOutcome(userId, column, reservedOn); const refunded = refundOut.state === 'given' ? refundOut.count : null;   // row 215: given / queued / refused
      return NextResponse.json({ error: GROK_UNREADABLE_ANSWER_MESSAGE, code: 'BAD_ANSWER', refunded: refunded !== null, refundState: refundOut.state, usage: usageAfterRefund(refunded) }, { status: 502 });
    }
    text = `SIGNAL: ${v.signal}\nCONFIDENCE: ${v.confidence}\n${text}`;
    restated = true;
  }

  /* #1631 B and D: the rules the answer can be checked against are applied here, where the prompt is known - a full tier the model's own
     count does not support, a raid with no cluster data to aim at (both XRP runs invented a "long flush" target), and a missing
     "perps-vs-spot unavailable" disclosure. See applyResultChecks in lib/grok.ts. */
  /* parseCombinedRead, not parseCombinedResponse: the second answers FLAT at 0% for an answer that states no verdict, and until now
     the only thing stopping that reaching a user was the check twelve lines above - a guard in this file protecting a default in
     another one. Unreachable today precisely because that guard is there, which is the point: the refusal is now local and typed,
     so it survives someone editing, moving or short-circuiting the restate block. */
  const parsed = parseCombinedRead(text, tf, session);
  if (!parsed) {
    /* The same two calls as both siblings above, and QA was right to insist (#1727 review): a path whose entire purpose is to
       survive someone editing the restate block must not behave WORSE than the code it is backstopping. Without these it would
       charge the user for a read it refused (the defect #1724 fixed) and write nothing to the log (the silence PM searched
       production for). `restated=${restated}` is the field that tells the two causes apart: false means the guard above let an
       answer through that this one rejected, which should be impossible and is the first thing worth knowing. */
    logDeep502({ route: '/api/grok', kind: 'grok-strict-refused', upstream: usedEngine === 'grok' ? 'xai' : 'anthropic', upstreamStatus: null, coin: String(coin), ms: Date.now() - t0 });
    console.error(`[grok] BAD_ANSWER strict-read-refused type=${logTag(type)} coin=${logTag(coin)} tf=${logTag(tf)} restated=${restated} chars=${text.trim().length} head=${JSON.stringify(logHead(text.trim()))}`);
    const refundOut = await refundUsageOutcome(userId, column, reservedOn); const refunded = refundOut.state === 'given' ? refundOut.count : null;   // row 215: given / queued / refused
    return NextResponse.json({ error: GROK_UNREADABLE_ANSWER_MESSAGE, code: 'BAD_ANSWER', refunded: refunded !== null, refundState: refundOut.state, usage: usageAfterRefund(refunded) }, { status: 502 });
  }
  const result = applyPriceSupport(applyResultChecks({ ...parsed, citations }, prompt, await notesP), prompt, range);
  /* EVERY SENTENCE OF THE REASONING CONTRADICTED THE MARKET DATA: the guard removed all of it, and the read is not shown (it used to put the original back). The use is handed back. */
  if (result.checks?.includes(READ_MISMATCH_CHECK)) {
    console.error(`[grok] READ_MISMATCH type=${logTag(type)} coin=${logTag(coin)} tf=${logTag(tf)} engine=${usedEngine}`);
    const refundOut = await refundUsageOutcome(userId, column, reservedOn); const refunded = refundOut.state === 'given' ? refundOut.count : null;   // row 215: given / queued / refused
    return NextResponse.json({ error: GROK_MISMATCH_MESSAGE, code: 'READ_MISMATCH', refunded: refunded !== null, refundState: refundOut.state, usage: usageAfterRefund(refunded) }, { status: 502 });
  }
  /* THE INPUTS THIS READ WAS GIVEN, one line each (PM audit: a read contradicted its own EMA9/VWAP and there was no way to tell what it had been handed). Numbers only: no user, no prompt text. */
  {
    const inp = extractReadInputs(prompt);
    console.log(`[grok] read-inputs type=${logTag(type)} coin=${logTag(coin)} tf=${logTag(tf)} close=${inp.close ?? 'na'} ema9=${inp.ema9 ?? 'na'} vwap=${inp.vwapSide ?? 'na'} clausesDropped=${(result.checks ?? []).filter(c => c.startsWith('prose fixed or dropped')).length}`);
  }
  // The string is VERDICT_RESTATED_CHECK in lib/grok.ts rather than a literal here: the Deep canary
  // keys its DEGRADED state off this entry, and the response carries no `restated` flag for it to read
  // instead. One definition, so rewording it cannot silently stop the canary noticing.
  if (restated) (result.checks ??= []).push(VERDICT_RESTATED_CHECK);

  /* The server's fixed watch levels travel with the read (lib/readLevels.ts): the headline under a directional verdict falls back to them when the read's own LEVELS hold no usable support or resistance (PM 2026-11-20). */
  result.fixedLevels = levels ? { above: levels.above, below: levels.below } : null;
  /* THE MODEL'S OWN LEVELS STAY INSIDE THE CHART (#1651): one outside the candles' high and low is dropped, so the headline never says to
     watch a price the chart has not reached; the server's fixed levels then fill an empty side. */
  const inside = levelsInside(result.levels ?? [], range);
  if (inside.length !== (result.levels ?? []).length) {
    (result.checks ??= []).push(`level dropped: outside the candles' range (${result.levels.filter(l => !inside.includes(l)).map(l => `${l.type} ${l.price}`).join(', ')})`);
    result.levels = inside;
  }
  // 142qc1: the caller has gone (their connection dropped), so this answer reaches nobody and the read is given back.
  if (req.signal.aborted) await refundUsageColumn(userId, column, reservedOn);
  return NextResponse.json({ result, usage });
}
