import { dropUnsupportedPricesByLine, priceSupportAnyNumber } from '@/lib/readSanity';
import { answerWasCutOff } from '@/lib/xaiAnswer';
import { NextRequest, NextResponse } from 'next/server';
import { xaiFetch } from '@/lib/xai';
import { recordAiCall } from '@/lib/aiCallLog';
import { T } from '@/lib/tables';
import { getUsageTierStatus } from '@/lib/entitlements';
import { isFeatureEnabled } from '@/lib/featureFlags';
import { AI_LIMITS, type UsageTier } from '@/lib/limits';
import { incrementUsageColumn, rateLimitMessage, refundUsageColumn, todayUtc, blockedResponse } from '@/lib/aiUsage';
import { apiError } from '@/lib/apiError';
import { getUserCompatForBilledCall } from '@/lib/authUser';
import { userClient } from '@/lib/supabase-user';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped, MAX_API_BODY_BYTES } from '@/lib/requestBody';
import { resolveToolLocale, withToolLanguage } from '@/lib/toolLanguage';
import { parseBriefingCoins, briefingSettingsLine, buildBriefingContext } from '@/lib/briefingContext';
import { readBriefingServerData } from '@/lib/briefingServerData';

export const dynamic = 'force-dynamic';

const GROK_KEY = process.env.GROK_API_KEY ?? '';

const SYSTEM = `You are a pre-session market briefing assistant for a crypto futures trader. You describe the market conditions in the data provided. You do not forecast price and you do not tell the reader what to do.

Write exactly 3 short paragraphs:
1. Overall conditions and sentiment right now, from the fear and greed, dominance, dollar, ETF flow and yen readings
2. What stands out in the coin data, stated as readings: use the NOTABLE SIGNALS and MOST CROWDED POSITIONING lists in the data (they are the same lists the reader sees on the page) and the cut-offs given there; crowded positioning is how one-sided positioning is, not a direction for price
3. The scheduled events and news in the data for the next hours; if the data says the calendar is unavailable, or lists no events, say that

Rules:
- Plain language; state only what the data shows, and attribute readings to the data
- Do not name a best setup, do not say what to buy, sell or avoid, and do not predict direction or price targets
- For a release that is over, state only the figures the data gives; where the data has no figure, say so and never fill one in
- A value of "-" means there is no reading: say it is missing, never estimate it
- No bullet points, no headers
- Max 60 words per paragraph`;

function sb(token: string) {
  return userClient(token);
}

async function getUsageRow(token: string, userId: string, today: string) {
  const { data } = await sb(token).from(T.grok_usage)
    .select('briefing_count')
    .eq('user_id', userId)
    .eq('date', today)
    .maybeSingle();
  return { briefingUsed: data?.briefing_count ?? 0 };
}

export async function POST(req: NextRequest) {
  if (!GROK_KEY) {
    return NextResponse.json({ error: 'AI is not configured' }, { status: 503 });
  }
  if (!(await isFeatureEnabled('grok'))) {
    return NextResponse.json({ error: 'Briefing is temporarily unavailable.', code: 'FEATURE_DISABLED' }, { status: 503 });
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

  /* THE PROMPT IS BUILT HERE, NOT IN THE BROWSER (PM, R row 3): the request carries the per-coin readings as numbers and known words (lib/briefingContext.ts
     parseBriefingCoins: known coins, numbers in range, the rest dropped as missing) and the trader's settings line in its fixed shape. Any other field, the old
     free-text `context` included (an open tab from before this change), is ignored. With no usable coin reading there is nothing to brief: no AI call, no use. */
  let rawLocale: unknown;
  let parsed: ReturnType<typeof parseBriefingCoins>;
  let settingsLine: string | undefined;
  try {
    const body = (await readJsonCapped(req, MAX_API_BODY_BYTES)).value as { coins?: unknown; settings?: unknown; locale?: unknown };
    rawLocale = body?.locale;
    parsed = parseBriefingCoins(body?.coins);
    settingsLine = briefingSettingsLine(body?.settings);
    if (parsed.usable === 0) throw new Error('no readings');
  } catch {
    return NextResponse.json({ error: 'context required' }, { status: 400 });
  }
  const receivedAt = Date.now();
  if (parsed.refused) console.warn(`[briefing] values refused=${parsed.refused}`);

  /* ── Rate limit check ── */
  const today = todayUtc();
  const [{ briefingUsed }, plan] = await Promise.all([
    getUsageRow(token, userId, today),
    getUsageTierStatus(token, userId),
  ]);
  /* U7: an UNKNOWN plan is never billed against the Free cap: Pro count cap, dollar cap fails closed (POST /api/grok's rule, #2412). */
  const role: UsageTier = plan.failed ? 'pro' : plan.tier;
  const briefingLimit = AI_LIMITS[role].briefing;

  // Atomic check-and-increment (reserve before spending on xAI) - closes the
  // TOCTOU race the old read-then-upsert pattern had between concurrent requests.
  /* A reserved use is given back when no answer reached the user (xAI refused, the call threw, the answer was unusable), as /api/grok does; not after a billed 2xx with a usable answer. (U4) */
  const reservedOn = todayUtc();
  let billed = false;
  const usageResult = await incrementUsageColumn(userId, role, 'briefing_count', briefingLimit, null, plan.failed, reservedOn);
  if (usageResult.blocked) {
    return blockedResponse(usageResult.reason, rateLimitMessage(usageResult.reason, briefingLimit, 'briefings'), {
      usage: { briefing_used: briefingUsed, briefing_limit: briefingLimit },
    });
  }

  try {
    /* The server's own figures (lib/briefingServerData.ts): in parallel under one short deadline; a source that fails or is late is written as missing. */
    const context = buildBriefingContext(parsed.coins, await readBriefingServerData(), receivedAt, settingsLine);
    const res = await xaiFetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${GROK_KEY}`,
      },
      body: JSON.stringify({
        model: 'grok-4.3',
        messages: [
          // F5 (PM's review, 2026-12-25): the briefing is written in the page's language; the locale only picks one of a fixed list of names.
          { role: 'system', content: withToolLanguage(SYSTEM, resolveToolLocale(rawLocale)) },
          { role: 'user',   content: context },
        ],
        /* 700, was 350 (F5): Korean, Chinese and Russian take about twice the tokens for the same text, and a cut briefing is refused. The prompt still sets the length. */
        max_tokens: 700,
      }),
      /* 40 SECONDS, NOT THE 180 s FLOOR (PM audit 2026-11-17: "Generating…" for up to three minutes). The browser gives up at 50; the server's own reads take
         up to 3 s before this call, so the server always answers (and gives the use back) before the browser stops waiting. */
      signal: AbortSignal.timeout(40_000),
    });

    if (!res.ok) {
      await refundUsageColumn(userId, 'briefing_count', reservedOn);
      const txt = await res.text();
      return apiError('briefing', txt, res.status, 'AI service error');
    }

    const data = await res.json();
    billed = true;   // 2xx: the tokens are billed from here
    await recordAiCall({ userId, callType: 'briefing', model: data.model ?? 'grok-4.3', usage: data.usage });
    /* A BRIEFING STOPPED AT THE OUTPUT LIMIT IS NOT SHOWN AS A FINISHED ONE (#1651 AI read hunt): the use goes back and the page says so. */
    if (answerWasCutOff(data)) {
      console.error('[briefing] CUT_SHORT');
      const back = await refundUsageColumn(userId, 'briefing_count', reservedOn);
      return NextResponse.json({ error: 'The briefing was cut short.', code: 'CUT_SHORT', refunded: back !== null }, { status: 502 });
    }
    let briefing = (data.choices?.[0]?.message?.content ?? '').trim();
    /* A PRICE IN THE BRIEFING MUST SIT NEAR A NUMBER THE DATA CARRIED (#1651 AI read hunt, PM 2026-12-10; lib/readSanity.ts): a line naming one nothing supports is dropped, paragraph breaks stay; nothing left is refused and the use goes back. */
    if (briefing) {
      const cleaned = dropUnsupportedPricesByLine(briefing, priceSupportAnyNumber(context));
      if (cleaned.dropped.length) {
        console.error(`[briefing] prices dropped lines=${cleaned.dropped.length}`);
        briefing = cleaned.text.trim();
        if (!briefing) {
          const back = await refundUsageColumn(userId, 'briefing_count', reservedOn);
          return NextResponse.json({ error: "The briefing didn't match the market data.", code: 'READ_MISMATCH', refunded: back !== null }, { status: 502 });
        }
      }
    }
    /* AN EMPTY REPLY IS A FAILED ANSWER, not a blank card: the quota is handed back as the Arena does. */
    if (!briefing) {
      const back = await refundUsageColumn(userId, 'briefing_count', reservedOn);
      return NextResponse.json({ error: 'The briefing came back empty. Try again in a moment.', refunded: back !== null }, { status: 502 });
    }

    return NextResponse.json({
      briefing,
      _usage: { briefing_used: usageResult.count, briefing_limit: briefingLimit },
    });
  } catch (e) {
    if (!billed) await refundUsageColumn(userId, 'briefing_count', reservedOn);
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      return NextResponse.json({ error: 'The briefing took too long. Try again in a moment.' }, { status: 504 });
    }
    return apiError('briefing', e, 500, 'Request failed');
  }
}
