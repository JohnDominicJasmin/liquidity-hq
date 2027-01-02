import { readJsonCapped, BODY_CAPS } from '@/lib/requestBody';
import { AI_TOOL_LIMITS } from '@/lib/aiInputLimits';
import { NextRequest, NextResponse } from 'next/server';
import { xaiFetch } from '@/lib/xai';
import { recordAiCall } from '@/lib/aiCallLog';
import { incrementToolUsage, rateLimitMessage, refundToolUsage, todayUtc, blockedResponse } from '@/lib/aiUsage';
import { requireProPlan, hasProFeatures } from '@/lib/entitlements';
import { apiError } from '@/lib/apiError';
import { getUserCompatForBilledCall } from '@/lib/authUser';
import { userClient } from '@/lib/supabase-user';
import { answerWasCutOff } from '@/lib/xaiAnswer';
import { bearerToken } from '@/lib/bearerToken';
import { COINS } from '@/lib/coins';
import { fetchRibbonCandles } from '@/lib/ribbonCandles';
import { thesisMarketBlock, withoutScoreWhenNothingJudged } from '@/lib/thesisData';
import { resolveToolLocale, withToolLanguage } from '@/lib/toolLanguage';

const GROK_KEY = process.env.GROK_API_KEY ?? '';

function sb(token: string) {
  return userClient(token);
}

function buildThesisPrompt(
  symbol: string,
  direction: string,
  entryDate: string,
  thesisText: string,
  assumptions: string[],
  marketBlock: string,
): string {
  const today = new Date().toISOString().slice(0, 10);
  const assumptionList = assumptions
    .map((a, i) => `Assumption ${i + 1}: ${a}`)
    .join('\n');

  return [
    `You are a crypto trading analyst and thesis validator. A trader has an open ${direction} position on ${symbol} entered on ${entryDate}. Today is ${today}.`,
    '',
    'TRADE THESIS:',
    thesisText,
    '',
    'MEASURABLE ASSUMPTIONS:',
    assumptionList,
    '',
    '=== MARKET DATA (read by the server just now, daily candles, UTC) ===',
    marketBlock,
    '',
    '=== THESIS HEALTH CHECK ===',
    '',
    'Judge each assumption ONLY against the market data above. Do not use your memory of prices: your knowledge is out of date and the figures above are the only ones that count. If an assumption is about something this data does not show (on-chain data, funding, news, a date in the future, a level the data does not reach), answer CANNOT TELL for it: that is a correct answer, not a failure. Do not tell the trader to hold, reduce or exit: describe what the data shows and leave the decision to them.',
    '',
    'Output using EXACTLY these headers (no markdown bold, no extra text):',
    'ASSUMPTION_CHECK:',
    '[For each assumption: state "HOLDS", "WEAKENED", "INVALIDATED" or "CANNOT TELL" followed by a colon and one sentence that cites a figure from the market data. One assumption per line.]',
    'THESIS_HEALTH:',
    '[Overall 1-10 score, from the assumptions you could judge only. Format: "Score: X/10 - [one sentence justification]". 8-10 = thesis intact, 5-7 = concerns emerging, 1-4 = thesis breaking down. If every assumption is CANNOT TELL, write "Score: n/a - none of the assumptions could be judged from price data."]',
    'KEY_RISK:',
    '[The single biggest threat to this thesis that the market data above shows, in one sentence]',
  ].join('\n');
}

export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: authData } = await getUserCompatForBilledCall(token);
  if (!authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Pro-only. /upgrade sells the one-shot AI tools as a Pro feature
  // (UPGRADE_PRO_FEATURE_TOOL_POOL); this route is one of them. Without this
  // check a free account could still spend real xAI budget here, which is
  // what the pricing page says it cannot. Trial users pass - hasProFeatures
  // covers isTrial.
  const plan = await requireProPlan(token, authData.user.id, 'Thesis Check is a Pro feature.');
  if (!plan.ok) return plan.response;

  if (!GROK_KEY) return NextResponse.json({ error: 'AI service not configured' }, { status: 503 });

  /* VALIDATE BEFORE CHARGING (#1413, PM): an input that is refused with a 400 must not cost the user one of their daily uses, so the checks run first and the usage is counted after. */
  const capped = await readJsonCapped(req, BODY_CAPS.aiThesis);
  if (capped.tooLarge) return NextResponse.json({ error: 'Request body too large' }, { status: 413 });
  const body = (capped.value ?? {}) as {
    symbol?: string; direction?: string; entryDate?: string;
    thesisText?: string; assumptions?: string[]; locale?: string;
  };

  const { symbol, direction, entryDate, thesisText, assumptions } = body;

  if (!symbol || !direction || !thesisText || !assumptions?.length) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }
  /* Every field goes into the AI prompt, so each is a bounded string (#1413). */
  if (typeof symbol !== 'string' || symbol.length > AI_TOOL_LIMITS.symbol || typeof direction !== 'string' || direction.length > AI_TOOL_LIMITS.shortField
      || typeof thesisText !== 'string' || thesisText.length > AI_TOOL_LIMITS.text
      || (entryDate != null && (typeof entryDate !== 'string' || entryDate.length > AI_TOOL_LIMITS.shortField))
      || !Array.isArray(assumptions) || assumptions.length > AI_TOOL_LIMITS.assumptions
      || assumptions.some(a => typeof a !== 'string' || a.length > AI_TOOL_LIMITS.assumption)) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: 'One of the fields is the wrong type or too long.' }, { status: 400 });
  }

  /* The direction goes into the first line of the prompt, so it is one of two words and not free text; a whitespace-only thesis or an assumption list
     that is empty once blanks are removed is refused before it can cost a use (PM audit B12). */
  const directionWord = direction.trim().toUpperCase();
  const cleanAssumptions = assumptions.map(a => a.trim()).filter(Boolean);
  if ((directionWord !== 'LONG' && directionWord !== 'SHORT') || !thesisText.trim() || cleanAssumptions.length === 0) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: 'Direction must be LONG or SHORT, and the thesis and at least one assumption must have text.' }, { status: 400 });
  }

  /* THE DATA FIRST, THEN THE CHARGE: a coin the app does not track, or a price read that fails, is refused before it can cost a use (nothing is judged without data). */
  const coinId = symbol.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(usdt|usd|perp)$/, '');
  if (!(COINS as readonly string[]).includes(coinId)) {
    return NextResponse.json({ error: 'COIN_NOT_TRACKED', message: 'This coin is not one the app has price data for.' }, { status: 400 });
  }
  let marketBlock: string | null = null;
  try { marketBlock = thesisMarketBlock(await fetchRibbonCandles(coinId, '1d', Date.now(), 400, 'visitor'), entryDate ?? null, Date.now()); } catch { marketBlock = null; }
  if (!marketBlock) {
    return NextResponse.json({ error: 'Price data is unavailable right now. Try again in a moment.', code: 'DATA_UNAVAILABLE' }, { status: 503 });
  }
  const role = plan.tier;
  /* A reserved use is given back when no answer reached the user (xAI refused, the call threw, the answer was unusable), as /api/grok does; not after a billed 2xx with a usable answer. (U4) */
  const reservedOn = todayUtc();
  const usageResult = await incrementToolUsage(authData.user.id, 'thesisCheck', role, reservedOn);
  if (usageResult.blocked) {
    return blockedResponse(usageResult.reason, rateLimitMessage(usageResult.reason, usageResult.limit, 'thesis checks'));
  }

  const prompt = buildThesisPrompt(
    symbol.toUpperCase(),
    directionWord,
    entryDate ?? new Date().toISOString().slice(0, 10),
    thesisText.trim(),
    cleanAssumptions,
    marketBlock,
  );

  const res = await xaiFetch('https://api.x.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROK_KEY}` },
    body: JSON.stringify({
      model: 'grok-4.3',
      messages: [{ role: 'user', content: withToolLanguage(prompt, resolveToolLocale(body.locale)) }],
      max_tokens: 800,
    }),
  }).catch((e: unknown) => e instanceof Error ? e : new Error(String(e)));

  /* A NETWORK THROW IS GIVEN BACK AND ANSWERED AS JSON (PM route audit, 2026-11-20): it used to refund and then rethrow, so the page got a bare non-JSON 500; now it answers like a non-2xx, as behavioral-bias and shadow-account already did. */
  if (res instanceof Error) {
    await refundToolUsage(authData.user.id, 'thesisCheck', reservedOn);
    return apiError('thesis-check', res, 502, 'AI service error');
  }
  if (!res.ok) {
    await refundToolUsage(authData.user.id, 'thesisCheck', reservedOn);
    const err = await res.json().catch(() => ({})) as { error?: string };
    return apiError('thesis-check', err.error ?? 'upstream AI error', 502, 'AI service error');
  }

  /* A 2xx WHOSE BODY IS NOT JSON is a failed answer: the use is given back and the page gets JSON (PM route audit, 2026-11-20); it used to throw unhandled after the use was spent. */
  const data = await res.json().catch(() => null);
  if (!data) {
    await refundToolUsage(authData.user.id, 'thesisCheck', reservedOn);
    return apiError('thesis-check', 'unreadable AI answer', 502, 'AI service error');
  }
  await recordAiCall({ userId: authData.user.id, callType: 'thesis_check', model: data.model ?? 'grok-4.3', usage: data.usage });
  const analysis: string = data.choices?.[0]?.message?.content ?? '';
  /* AN EMPTY OR CUT-OFF ANSWER IS NOT AN ANSWER (owner sweep 2026-11-18): it used to return 200 with a blank or half text and the use
     was spent. Now the use is given back and the page is told the answer was incomplete. */
  if (!analysis.trim() || answerWasCutOff(data)) {
    /* "Nothing was charged" only when the refund landed: it allows 20 a day and answers null after that (QA review of #2586, U9). */
    const refunded = (await refundToolUsage(authData.user.id, 'thesisCheck', reservedOn)) !== null;
    if (!refunded) return NextResponse.json({ error: 'The AI answer was incomplete. Try again.', code: 'AI_INCOMPLETE', refunded }, { status: 502 });
    return NextResponse.json({ error: 'The AI answer was incomplete. Nothing was charged. Try again.', code: 'AI_INCOMPLETE', refunded }, { status: 502 });
  }

  /* THE SCORE IS KEPT ONLY WHEN SOMETHING WAS JUDGED: if every assumption is CANNOT TELL the health line becomes a plain "n/a", whatever the model wrote (lib/thesisData.ts). */
  return NextResponse.json({ analysis: withoutScoreWhenNothingJudged(analysis) });
}
