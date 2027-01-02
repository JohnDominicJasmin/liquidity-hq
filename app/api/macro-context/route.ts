import { NextRequest, NextResponse } from 'next/server';
import { xaiFetch } from '@/lib/xai';
import { recordAiCall } from '@/lib/aiCallLog';
import { apiError } from '@/lib/apiError';
import { cached, cachedOwn } from '@/lib/apiCache';
import { requireProPlan } from '@/lib/entitlements';
import { incrementToolUsage, rateLimitMessage, refundToolUsage, todayUtc, type UsageBlockReason, blockedResponse } from '@/lib/aiUsage';
import { pctChange, buildMacroPrompt } from '@/lib/macroContext';
import { previousSessionClose } from '@/lib/macroPrevClose';
import { getUserCompatForBilledCall } from '@/lib/authUser';
import { userClient } from '@/lib/supabase-user';
import { bearerToken } from '@/lib/bearerToken';
import { resolveToolLocale, withToolLanguage } from '@/lib/toolLanguage';
import { answerWasCutOff } from '@/lib/xaiAnswer';

const GROK_KEY = process.env.GROK_API_KEY ?? '';
// DXY/VIX/gold/oil/10Y don't meaningfully shift within a few minutes - cache
// across visitors instead of hitting Yahoo Finance + Grok on every page load.
const CACHE_TTL = 5 * 60_000;

class RateLimitError extends Error {
  constructor(public limit: number, public reason: UsageBlockReason, public blockedUserId?: string) {
    super(rateLimitMessage(reason, limit, 'macro context checks'));
  }
}

function sb(token: string) {
  return userClient(token);
}

/* `previousClose` IS OPTIONAL, because Yahoo's `range=2d&interval=1d` response does not always
   carry it - which is how "NaN%" reached a paid AI call. It was typed as a required number, so
   nothing made the caller handle its absence. */
interface YFMeta { regularMarketPrice: number; previousClose?: number; regularMarketChangePercent?: number; shortName?: string; /** Unix SECONDS of the quote's own last trade. */ regularMarketTime?: number }

/** The daily bars the same response carries, used when `meta.previousClose` is missing. */
interface YFQuote { close?: Array<number | null> }

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// Was silently swallowing every failure into a bare `null`, with no record
// of WHY - found live on Render (both prod and dev) that DXY always
// succeeds while VIX/Gold/Oil/10Y consistently fail for hours at a time,
// even though every one of these symbols returns 200 fine when hit
// directly (not from Render). All 5 firing as one Promise.all burst is the
// likely cause - Yahoo's undocumented chart endpoint reads that as
// bot-like from a single server IP. One retry after a short random delay
// gives a throttled request a second, staggered chance; logging the real
// status/error means the NEXT occurrence is diagnosable (via Render logs
// and now GlitchTip - see lib/apiError.ts) instead of just "could not fetch".
// `symbol` arrives ALREADY percent-encoded from the call site below
// ('%5EVIX', 'GC%3DF', etc.) - do not encodeURIComponent() it again here.
// That double-encoding (%5E -> %255E) is the actual root cause found live:
// Yahoo correctly 404s "may be delisted" for a symbol name that doesn't
// exist, which %255EVIX isn't. DX-Y.NYB has no special characters, so
// double-encoding was a no-op for it alone - exactly why it was the only
// one of the 5 that ever worked.
async function fetchYFOnce(symbol: string): Promise<{ price: number; prev: number | null; asOf: number | null; ycp: number | null } | null> {
  /* 5 days, not 2: a holiday or a weekend still leaves the session before the quote's own in the answer (PM, 2 Jan 2027). */
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?range=5d&interval=1d`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept': 'application/json',
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`YF ${symbol}: HTTP ${res.status} - ${body.slice(0, 200)}`);
  }
  const data = await res.json() as {
    chart?: { result?: Array<{ meta?: YFMeta; timestamp?: Array<number | null>; indicators?: { quote?: YFQuote[] } }> };
  };
  const result = data.chart?.result?.[0];
  const meta = result?.meta;
  if (!meta?.regularMarketPrice) throw new Error(`YF ${symbol}: no regularMarketPrice in response`);

  /* THE PRIOR BAR, WHEN `meta.previousClose` IS ABSENT - and `null` when neither exists.
   *
   * The request asks for `range=2d&interval=1d`, so the response carries two daily closes even
   * when the meta block omits `previousClose`. The older of the two IS the previous close, so
   * reading it recovers the figure rather than giving up on it.
   *
   * `?? null` and never a guess: a price whose prior close we cannot establish has an UNKNOWN
   * change, and `pctChange` now returns null for it. The old code passed `undefined` into a
   * division and produced NaN, which `?? null` does not catch, so "NaN%" went into the prompt a
   * paid Pro call reasons from and the card rendered +0.00%. */
  /* The quote's OWN time (ms), so the card can say "Thu close" for a value from an earlier session (#1651). Null when Yahoo sent none. */
  const asOf = typeof meta.regularMarketTime === 'number' && meta.regularMarketTime > 0 ? meta.regularMarketTime * 1000 : null;
  /* THE SAME RULE AS /api/macro (PM, 2 Jan 2027, #1665): the close of the session strictly before the quote's own (lib/macroPrevClose.ts), then Yahoo's previousClose,
     then its own change; with none of them the change is unknown. The bar before the last was the same session on a holiday (VIX -0.00% for a +5.2% day). */
  const closes = result?.indicators?.quote?.[0]?.close ?? [];
  const strict = previousSessionClose(result?.timestamp, closes, asOf);
  const prev = strict ?? (typeof meta.previousClose === 'number' && meta.previousClose > 0 ? meta.previousClose : null);
  const ycp = typeof meta.regularMarketChangePercent === 'number' && Number.isFinite(meta.regularMarketChangePercent) ? meta.regularMarketChangePercent : null;
  return { price: meta.regularMarketPrice, prev, asOf, ycp };
}

async function fetchYF(symbol: string, initialDelayMs = 0): Promise<{ price: number; prev: number | null; asOf: number | null; ycp: number | null } | null> {
  if (initialDelayMs > 0) await sleep(initialDelayMs);
  try {
    return await fetchYFOnce(symbol);
  } catch (e1) {
    console.error(`[macro-context] first attempt failed: ${e1 instanceof Error ? e1.message : String(e1)}`);
    await sleep(400 + Math.random() * 400);
    try {
      return await fetchYFOnce(symbol);
    } catch (e2) {
      console.error(`[macro-context] retry also failed: ${e2 instanceof Error ? e2.message : String(e2)}`);
      return null;
    }
  }
}

/* The five Yahoo inputs, cached on their own for 3 minutes and fetched WITHOUT the AI call, so a retry after an AI failure (a failure is never cached) does not re-hit Yahoo, and so the fetch can run at the same time as the usage check. Throws when three or more are missing, which `cached` never stores. */
type YFResult = { price: number; prev: number | null; asOf: number | null; ycp: number | null } | null;
async function fetchMacroInputs(): Promise<{ dxyData: YFResult; vixData: YFResult; goldData: YFResult; oilData: YFResult; tnxData: YFResult; missing: string[] }> {
  // Staggered, not a single Promise.all burst - see fetchYF's comment.
  const [dxyData, vixData, goldData, oilData, tnxData] = await Promise.all([
    fetchYF('DX-Y.NYB',   0),
    fetchYF('%5EVIX',   120),
    fetchYF('GC%3DF',   240),
    fetchYF('CL%3DF',   360),
    fetchYF('%5ETNX',   480),
  ]);
  const missing = [
    !dxyData && 'DXY',
    !vixData && 'VIX',
    !goldData && 'Gold',
    !oilData && 'Oil',
    !tnxData && '10Y Treasury',
  ].filter(Boolean) as string[];
  if (missing.length >= 3) {
    throw new Error(`Could not fetch macro data (${missing.join(', ')})`);
  }
  return { dxyData, vixData, goldData, oilData, tnxData, missing };
}

export async function GET(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: authData } = await getUserCompatForBilledCall(token);
  if (!authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Pro-only feature - checked server-side so the paid Grok call can't be
  // reached by skipping the client gate. Trial users count as Pro here: the
  // route is cached across all visitors, so granting it during the trial adds
  // ~no marginal cost while showcasing a headline Pro feature.
  /* The plan row is read ONCE (it used to be read again for the usage tier inside the cache miss). */
  const plan = await requireProPlan(token, authData.user.id, 'Global macro context is a Pro feature.');
  if (!plan.ok) return plan.response;

  if (!GROK_KEY) return NextResponse.json({ error: 'AI service not configured' }, { status: 503 });
  /* The reply language, from ?locale= (a fixed list; the cache is per language). */
  const toolLocale = resolveToolLocale(req.nextUrl.searchParams.get('locale'));

  try {
    const result = await cachedOwn(authData.user.id, `macro-context:${toolLocale}`, CACHE_TTL, async () => {
      // Only the cache-miss path actually spends on xAI, so only it needs the
      // daily cap - a cache hit stays free for everyone (same pattern as
      // token-unlock/smc-snapshot).
      const role = plan.tier;
      /* The usage check and the Yahoo read run AT THE SAME TIME. A blocked caller wastes one cheap, cached Yahoo read; an allowed one no longer waits for the usage round trip first. */
      const reservedOn = todayUtc();
      const [usageResult, inputs] = await Promise.all([
        incrementToolUsage(authData.user.id, 'macroContext', role, reservedOn),
        cached('macro-yahoo', 3 * 60_000, fetchMacroInputs).catch((e: unknown) => e),
      ]);
      if (usageResult.blocked) {
        throw new RateLimitError(usageResult.limit, usageResult.reason, authData.user.id);
      }
      /* U3: the reservation is given back when no AI answer is billed (the market inputs failed, xAI refused, or the call threw). A reserved use is given back when nothing reached the user (a failed or unusable xAI answer, a thrown call, an empty answer), exactly as /api/grok does; nothing is given back once xAI answered 2xx (the tokens are billed). */
      const giveBack = () => refundToolUsage(authData.user.id, 'macroContext', reservedOn);
      if (inputs instanceof Error) { await giveBack(); throw inputs; }
      const { dxyData, vixData, goldData, oilData, tnxData, missing } = inputs as Awaited<ReturnType<typeof fetchMacroInputs>>;

      // #1309 item 11: no fallback stand-ins - a metric that failed to fetch
      // stays null all the way through (prompt and response both), instead
      // of being replaced with a plausible-looking made-up number.
      const dxy  = dxyData  && { price: dxyData.price,  chg: pctChange(dxyData.price,  dxyData.prev) ?? dxyData.ycp, asOf: dxyData.asOf };
      const vix  = vixData  && { price: vixData.price,  chg: pctChange(vixData.price,  vixData.prev) ?? vixData.ycp, asOf: vixData.asOf };
      const gold = goldData && { price: goldData.price, chg: pctChange(goldData.price, goldData.prev) ?? goldData.ycp, asOf: goldData.asOf };
      const oil  = oilData  && { price: oilData.price,  chg: pctChange(oilData.price,  oilData.prev) ?? oilData.ycp, asOf: oilData.asOf };
      const tnx  = tnxData  && { price: tnxData.price,  chg: pctChange(tnxData.price,  tnxData.prev) ?? tnxData.ycp, asOf: tnxData.asOf };
      const goldOilRatio = gold && oil ? gold.price / oil.price : null;

      const payload = {
        dxy:  dxy?.price  ?? null, dxyChg:  dxy?.chg  ?? null,
        vix:  vix?.price  ?? null, vixChg:  vix?.chg  ?? null,
        gold: gold?.price ?? null, goldChg: gold?.chg ?? null,
        oil:  oil?.price  ?? null, oilChg:  oil?.chg  ?? null,
        tnx:  tnx?.price  ?? null, tnxChg:  tnx?.chg  ?? null,
        goldOilRatio,
        asOf: { dxy: dxyData?.asOf ?? null, vix: vixData?.asOf ?? null, gold: goldData?.asOf ?? null, oil: oilData?.asOf ?? null, tnx: tnxData?.asOf ?? null },
      };

      const prompt = buildMacroPrompt({ dxy, vix, gold, oil, tnx, goldOilRatio });

      let aiRes: Response;
      try {
        aiRes = await xaiFetch('https://api.x.ai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROK_KEY}` },
          body: JSON.stringify({
            model: 'grok-4.3',
            messages: [{ role: 'user', content: withToolLanguage(prompt, toolLocale) }],
            max_tokens: 600,
          }),
        });
      } catch (e) { await giveBack(); throw e; }

      if (!aiRes.ok) {
        await giveBack();
        const err = await aiRes.json().catch(() => ({})) as { error?: string };
        throw new Error(err.error ?? 'AI error');
      }

      /* A 2xx that is not JSON, or an EMPTY analysis, is a failed answer (PM route audit, 2026-11-20): the use is given back and nothing is cached. It used to throw unhandled with the use spent, or return the blank text as a 200 that was then held for 5 minutes. */
      const aiData = await aiRes.json().catch(() => null);
      if (!aiData) { await giveBack(); throw new Error('unreadable AI answer'); }
      /* Not awaited: the log is for accounting, never for the answer, and recordAiCall swallows its own errors (and reports them to the health table). */
      void recordAiCall({ userId: authData.user.id, callType: 'macro_context', model: aiData.model ?? 'grok-4.3', usage: aiData.usage });
      /* F6 (PM's review, 2026-12-25): an answer stopped at the output limit is not a finished one: the use goes back and the throw keeps it out of the cache. */
      if (answerWasCutOff(aiData)) { await giveBack(); throw new Error('AI analysis cut short'); }
      const analysis: string = aiData.choices?.[0]?.message?.content ?? '';
      if (!analysis.trim()) { await giveBack(); throw new Error('empty AI analysis'); }

      return { ...payload, analysis, missingData: missing };
    });
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof RateLimitError) {
      return blockedResponse(e.reason, e.message);
    }
    return apiError('macro-context', e, 502, 'Request failed');
  }
}
