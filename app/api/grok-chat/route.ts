/**
 * Server-side proxy for the free-form Grok Chat component.
 * Requires valid Supabase session token - keeps GROK_API_KEY off the client.
 *
 * POST /api/grok-chat
 *   { mode: 'chat',   context, messages, minimal?, max_tokens? }  → /v1/chat/completions (no tools)
 *   { mode: 'search', context, messages, minimal? }               → /v1/responses        (live web + X search)
 *   → { text, followUps, citations, _usage }   (#1631 E: the answer only, never xAI's raw JSON)
 *
 * `context` is market DATA for one tracked coin and `messages` the user/assistant turns; the system prompt is built here from them
 * (lib/chatPrompt.ts). Model, tools and the token ceiling are pinned server-side.
 *
 * Daily limits live in lib/limits.ts (AI_LIMITS[role].chat / .search) - the
 * enforced source of truth. Deliberately not restated here: this docblock
 * used to hardcode them and silently went stale across two separate
 * repricings before anyone noticed.
 */

import { NextRequest, NextResponse } from 'next/server';
import { chatProductFacts } from '@/lib/chatProductFacts';
import { xaiFetch } from '@/lib/xai';
import { recordAiCall } from '@/lib/aiCallLog';
import { T } from '@/lib/tables';
import { getUsageTierStatus, getPlanSnapshot } from '@/lib/entitlements';
import { isFeatureEnabled } from '@/lib/featureFlags';
import { AI_LIMITS, type UsageTier } from '@/lib/limits';
import { incrementUsageColumn, rateLimitMessage, refundUsageColumn, refundUsageOutcome, todayUtc, blockedResponse } from '@/lib/aiUsage';
import { apiError } from '@/lib/apiError';
import { clampMaxTokens } from '@/lib/grokTokenClamp';
import { GROK_SERVER_CHAT_MS, GROK_SERVER_CHAT_SEARCH_MS } from '@/lib/grokDeadlines';
import { getUserCompat, getUserCompatForBilledCall } from '@/lib/authUser';
import { userClient } from '@/lib/supabase-user';
import { buildChatSystemPrompt, capChatSelection, parseChatContext, parseChatHistory, resolveChatLocale, splitFollowUps, withChatLanguage } from '@/lib/chatPrompt';
import { dropUnsupportedPricesByLine, priceSupportFromPrompt } from '@/lib/readSanity';
import { answerText, answerWasCutOff, searchCitations, searchTools, searchWindow } from '@/lib/xaiAnswer';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped, MAX_API_BODY_BYTES } from '@/lib/requestBody';

const GROK_KEY = process.env.GROK_API_KEY ?? '';

// Pinned server-side, never taken from the client. `...payload` used to go
// straight into the xAI request body, so an authenticated caller within their
// own daily call COUNT could still pick an arbitrary model or max_tokens - the
// cap here counts requests, not tokens or dollars, so one allowed call had no
// real ceiling on what it could cost. The real client (components/GrokChat.tsx)
// only ever sends this exact model and max_tokens of 100 or 600, so nothing
// legitimate changes.
const MODEL = 'grok-4.3';
// The only tools the product's search mode ever offers - pinned rather than
// forwarded, so a caller cannot substitute a pricier or unintended tool.
// #1651 item 1: X is searched over the last 7 days, today included. Wider than
// Deep's 2 because a chat question can be about the week ("why did ETH dump
// on Monday?"); still bounded, so a months-old post cannot pass as news.
const CHAT_X_DAYS = 7;

function sb(token: string) {
  return userClient(token);
}

/* A FAILED USAGE READ IS UNKNOWN, NOT ZERO (PM route audit, 2026-11-20): `strict` makes a database error throw, so the usage GET answers 503 instead of 200 with every count at 0, which showed a user with no uses spent a full allowance and (for a user at the cap) a false zero. Only the GET asks for it; the POST paths keep reading the row as before. */
async function getUsageRow(token: string, userId: string, today: string, strict = false) {
  const { data, error } = await sb(token).from(T.grok_usage)
    .select('chat_count, chat_search_count')
    .eq('user_id', userId)
    .eq('date', today)
    .maybeSingle();
  if (strict && error) throw new Error(`usage read failed: ${error.message}`);
  return { chatUsed: data?.chat_count ?? 0, searchUsed: data?.chat_search_count ?? 0 };
}

export async function GET(req: NextRequest) {
  if (!GROK_KEY) return NextResponse.json({ error: 'Not configured' }, { status: 503 });
  if (!(await isFeatureEnabled('grok'))) return NextResponse.json({ error: 'LiquidityAI is temporarily unavailable.', code: 'FEATURE_DISABLED' }, { status: 503 });
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Auth required' }, { status: 401 });
  const { data: userData } = await getUserCompat(token);
  if (!userData.user) return NextResponse.json({ error: 'Auth required' }, { status: 401 });
  const userId = userData.user.id;
  const today = todayUtc();
  let usageRead: Awaited<ReturnType<typeof getUsageRow>>, plan: Awaited<ReturnType<typeof getUsageTierStatus>>;
  try {
    [usageRead, plan] = await Promise.all([
      getUsageRow(token, userId, today, true),
      getUsageTierStatus(token, userId),
    ]);
  } catch (e) {
    console.error('/api/grok-chat GET usage unavailable:', e instanceof Error ? e.message : String(e));
    return NextResponse.json({ error: 'USAGE_UNAVAILABLE' }, { status: 503 });
  }
  const { chatUsed, searchUsed } = usageRead;
  /* U7: an UNKNOWN plan is never billed against the Free cap. Every plan may chat, so it proceeds against the Pro count cap with the dollar cap failing closed, exactly as POST /api/grok does (#2412). */
  const role: UsageTier = plan.failed ? 'pro' : plan.tier;
  const chatLimit   = AI_LIMITS[role].chat;
  const searchLimit = AI_LIMITS[role].search;
  return NextResponse.json({ chat_used: chatUsed, chat_limit: chatLimit, search_used: searchUsed, search_limit: searchLimit });
}

export async function POST(req: NextRequest) {
  if (!GROK_KEY) {
    return NextResponse.json({ error: 'AI is not configured' }, { status: 503 });
  }
  if (!(await isFeatureEnabled('grok'))) {
    return NextResponse.json({ error: 'LiquidityAI is temporarily unavailable.', code: 'FEATURE_DISABLED' }, { status: 503 });
  }

  /* ── Auth check ── */
  const token = bearerToken(req.headers);
  if (!token) {
    return NextResponse.json({ error: 'Sign in required', code: 'AUTH_REQUIRED' }, { status: 401 });
  }
  const { data: userData } = await getUserCompatForBilledCall(token);
  if (!userData.user) {
    return NextResponse.json({ error: 'Sign in required', code: 'AUTH_REQUIRED' }, { status: 401 });
  }
  const userId = userData.user.id;

  /* ── Parse body ── */
  let body: Record<string, unknown>;
  try {
    body = (await readJsonCapped(req, MAX_API_BODY_BYTES)).value as Record<string, unknown>;
    if (!body) throw new Error('empty');
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  /* #1631 E: the browser sends DATA (context) and the conversation; the system prompt is written HERE (lib/chatPrompt.ts). A system turn
     from the caller is never forwarded, and the coin is checked against the coins this app tracks. */
  const mode = body.mode;
  if (mode !== 'chat' && mode !== 'search') return NextResponse.json({ error: `Unknown mode: ${String(mode)}` }, { status: 400 });
  const isSearch = mode === 'search';
  const ctx = parseChatContext(body.context);
  if (!ctx) return NextResponse.json({ error: 'context.coin must be a coin this app tracks' }, { status: 400 });
  const history = parseChatHistory(body.messages);
  if (!history) return NextResponse.json({ error: 'messages must end with the trader\'s question' }, { status: 400 });

  /* ── Rate limit check ── */
  const today = todayUtc();
  const [{ chatUsed, searchUsed }, plan] = await Promise.all([
    getUsageRow(token, userId, today),
    getPlanSnapshot(token, userId),
  ]);
  /* U7: an UNKNOWN plan is never billed against the Free cap. Every plan may chat, so it proceeds against the Pro count cap with the dollar cap failing closed, exactly as POST /api/grok does (#2412). */
  const role: UsageTier = plan.failed ? 'pro' : plan.tier;

  const chatLimit   = AI_LIMITS[role].chat;
  const searchLimit = AI_LIMITS[role].search;

  /* The system prompt is written AFTER the plan read: the indicators the trader "is weighing" come from the browser, so a plan the server KNOWS is not entitled names only the first one (Free is one at a time).
     An unknown or failed plan read leaves it as sent. */
  const messages = [{ role: 'system', content: withChatLanguage(buildChatSystemPrompt({ ...ctx, selection: capChatSelection(ctx.selection, plan.status === 'not_entitled') }, { search: isSearch, minimal: body.minimal === true }) + chatProductFacts(ctx.strategy, ctx.arena?.tf), resolveChatLocale(body.locale)) }, ...history];

  // Atomic check-and-increment (reserve before spending on xAI) - closes the
  // TOCTOU race the old read-then-upsert pattern had between concurrent requests.
  const column = isSearch ? 'chat_search_count' : 'chat_count';
  const limit  = isSearch ? searchLimit : chatLimit;
  /* the same UTC day as the refund below (giveBack), as /api/grok and /api/briefing pass theirs: a chat that straddles 00:00 UTC refunded a day row it never reserved on (code review, PM 2 Jan 2027, #1631 U12) */
  const usageResult = await incrementUsageColumn(userId, role, column, limit, null, plan.failed, today);
  if (usageResult.blocked) {
    const label = isSearch ? 'live search messages' : 'chat messages';
    return blockedResponse(usageResult.reason, rateLimitMessage(usageResult.reason, limit, label), {
      usage: { chat_used: chatUsed, chat_limit: chatLimit, search_used: searchUsed, search_limit: searchLimit },
    });
  }

  /* ── Call xAI ── */
  /* A reserved use is given back when nothing reached the user (a failed or unusable xAI answer, a thrown call, an empty answer), exactly as /api/grok does; nothing is given back once xAI answered 2xx (the tokens are billed). (U1: this route charged on every failure path and refunded none.) `today` was captured BEFORE the reservation, so a refund credits the row that paid. */
  let billed = false;
  const giveBack = () => refundUsageColumn(userId, column, today);
  const xWindow = searchWindow(CHAT_X_DAYS);
  /* ONE DEADLINE FOR THE WHOLE CALL, UNDER THE CLIENT'S (lib/grokDeadlines.ts), plus the client's own disconnect. The page gives up at 90 s (200 s for live search) while this route used to run to xaiFetch's 180 s floor: a slow
     answer was billed, thrown away, and the use stayed counted. Aborting lands in the catch below, which hands the use back (nothing is billed before a 2xx), the same rule as /api/grok. */
  const callSignal = AbortSignal.any([req.signal, AbortSignal.timeout(isSearch ? GROK_SERVER_CHAT_SEARCH_MS : GROK_SERVER_CHAT_MS)]);
  try {
    let data: unknown;
    let status: number;

    if (isSearch) {
      // The conversation is the only caller input - model and tools are pinned above.
      const r = await xaiFetch('https://api.x.ai/v1/responses', {
        signal:  callSignal,
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROK_KEY}` },
        /* max_output_tokens for the same reason the chat branch below clamps max_tokens, and it was missing
           on the MORE expensive of the two: this is the branch that carries web and X search. Same figure as
           app/api/grok/route.ts:258, the app's other /v1/responses call. */
        body:    JSON.stringify({ model: MODEL, input: messages, tools: searchTools(xWindow), max_output_tokens: 2000 }),
      });
      data   = await r.json();
      status = r.status;
    } else {
      // Model pinned; max_tokens clamped rather than trusted, so a modified client can shrink it but never raise it past the ceiling.
      const maxTokens = clampMaxTokens(body.max_tokens);
      const r = await xaiFetch('https://api.x.ai/v1/chat/completions', {
        signal:  callSignal,
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROK_KEY}` },
        body:    JSON.stringify({ model: MODEL, messages, max_tokens: maxTokens }),
      });
      data   = await r.json();
      status = r.status;
    }

    if (status >= 200 && status < 300) {
      billed = true;   // 2xx: the tokens are billed from here
      const raw = data as { usage?: unknown; model?: string } | null;
      await recordAiCall({ userId, callType: isSearch ? 'chat_search' : 'chat', model: raw?.model ?? MODEL, usage: raw?.usage });
      let reservedCount = usageResult.count;
      /* #1631 E: only the answer, its follow-up questions, any search citations and the usage reach the browser - not xAI's raw JSON
         (reasoning_content, model name, system_fingerprint, cost ticks). */
      const { text: rawText, followUps } = splitFollowUps(answerText(data, isSearch));
      /* EVERY PRICE IN THE ANSWER MUST SIT NEAR A PRICE THE CHAT WAS GIVEN (#1651 AI read hunt, PM 2026-12-10; lib/readSanity.ts). A line that names one nothing supports is dropped; nothing left is an error with the use handed back.
         NOT for a live-search answer (its figures can come from a headline) or a short educational one (it may use an example price). */
      let text = rawText;
      let mismatch = false;
      if (!isSearch && body.minimal !== true && ctx.price != null) {
        const support = priceSupportFromPrompt(messages.map((m) => String(m.content)).join('\n'), ctx.high != null && ctx.low != null && ctx.low > 0 && ctx.high >= ctx.low ? { low: ctx.low, high: ctx.high } : null, { close: ctx.price, ema9: null, sma200: null, vwapSide: null });
        for (const v of [ctx.price, ctx.high, ctx.low]) if (typeof v === 'number' && v > 0) support.sent.push(v);   // the raw numbers, not only the rounded text the prompt printed
        const cleaned = dropUnsupportedPricesByLine(rawText, support);
        if (cleaned.dropped.length) {
          console.error(`[grok-chat] prices dropped lines=${cleaned.dropped.length}`);
          text = cleaned.text;
          mismatch = !cleaned.text.trim();
        }
      }
      /* An EMPTY answer delivered nothing: the use goes back (the grok route treats an empty answer the same way). */
      /* AN EMPTY ANSWER IS AN ERROR, NOT A 200 (#1651 AI read hunt): the page turns the code into a translated line; the use goes back. A CUT-OFF ANSWER WITH TEXT IS SHOWN, with a line saying so (PM 2026-12-10): the
         customer got content, so it counts as a use. Cut-offs are logged so the rate is known. */
      const cutOff = answerWasCutOff(data);
      if (cutOff) console.error(`[grok-chat] CUT_SHORT mode=${isSearch ? 'search' : 'chat'} chars=${text.length}`);
      if (!text) {
        /* Row 215: whether the use really came back, said as the other two replies say it, so the page promises it only when it did. */
        const refundOut = await refundUsageOutcome(userId, column, today);
        const refunded = refundOut.state === 'given' ? refundOut.count : null;
        if (refunded !== null) reservedCount = refunded;
        return NextResponse.json({
          error: cutOff ? 'This answer was cut short.' : mismatch ? "This answer didn't match the market data." : 'The AI sent no answer.',
          code: cutOff ? 'CUT_SHORT' : mismatch ? 'READ_MISMATCH' : 'EMPTY_ANSWER',
          refunded: refunded !== null, refundState: refundOut.state,
          usage: { chat_used: isSearch ? chatUsed : reservedCount, chat_limit: chatLimit, search_used: isSearch ? reservedCount : searchUsed, search_limit: searchLimit },
        }, { status: 502 });
      }
      const newChat   = isSearch ? chatUsed   : reservedCount;
      const newSearch = isSearch ? reservedCount : searchUsed;
      return NextResponse.json({
        text,
        ...(cutOff ? { cutShort: true } : {}),
        followUps,
        citations: isSearch ? searchCitations(data, xWindow) : [],
        _usage: { chat_used: newChat, chat_limit: chatLimit, search_used: newSearch, search_limit: searchLimit },
      }, { status });
    }

    // xAI refused: the use goes back, and the answer says so generically. Its error body is not passed through.
    /* Row 214: `refunded` says whether the use really came back (refundUsageColumn gives null when it could not), the same field the catch below
       sends, so the page says "nothing was charged" only when it is true. */
    const back = await giveBack();
    return apiError('grok-chat', new Error(`xAI answered ${status}`), 502, 'AI service error', { code: 'UPSTREAM_FAILED', refunded: back !== null });
  } catch (e) {
    const back = billed ? null : await giveBack();   // a throw before the 2xx (network error, the deadline, a non-JSON body)
    const fixed = back ?? usageResult.count;
    return apiError('grok-chat', e, 500, 'AI service error', {
      code: 'UPSTREAM_FAILED', refunded: back !== null,
      usage: { chat_used: isSearch ? chatUsed : fixed, chat_limit: chatLimit, search_used: isSearch ? fixed : searchUsed, search_limit: searchLimit },
    });
  }
}
