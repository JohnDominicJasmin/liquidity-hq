import { NextRequest, NextResponse } from 'next/server';
import { xaiFetch } from '@/lib/xai';
import { answerWasCutOff, searchTools, searchWindow } from '@/lib/xaiAnswer';
import { recordAiCall } from '@/lib/aiCallLog';
import { apiError } from '@/lib/apiError';
import { cached, cachedOwn } from '@/lib/apiCache';
import { requireProPlan } from '@/lib/entitlements';
import { marketSnapshotData } from '@/lib/marketSnapshotData';
import { incrementToolUsage, rateLimitMessage, blockedResponse, type UsageBlockReason, refundToolUsage, todayUtc } from '@/lib/aiUsage';
import { getUserCompatForBilledCall } from '@/lib/authUser';
import { userClient } from '@/lib/supabase-user';
import { scoreOnchain, dropStaleMetrics } from '@/lib/onchainScore';
import { bearerToken } from '@/lib/bearerToken';
import { resolveToolLocale, withToolLanguage } from '@/lib/toolLanguage';

const GROK_KEY = process.env.GROK_API_KEY ?? '';
// On-chain metrics (MVRV/SOPR/NVT/exchange flow) don't move within minutes, and
// this is an expensive Grok web_search+x_search call - cache it across visitors.
const CACHE_TTL = 10 * 60_000;

class RateLimitError extends Error {
  constructor(public limit: number, public reason: UsageBlockReason, public blockedUserId?: string) {
    super(rateLimitMessage(reason, limit, 'on-chain score checks'));
  }
}

function sb(token: string) {
  return userClient(token);
}

interface BlockchainStats {
  n_unique_addresses?: number;
  total_btc_sent?: number;
  n_blocks_today?: number;
  hash_rate?: number;
}

async function fetchBlockchainStats(): Promise<BlockchainStats | null> {
  try {
    const res = await fetch('https://blockchain.info/stats?format=json', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LiquidityHQ/1.0)' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return await res.json() as BlockchainStats;
  } catch {
    return null;
  }
}

function buildOnChainPrompt(stats: BlockchainStats | null, btcPrice: number): string {
  const addrLine = stats?.n_unique_addresses
    ? `Active addresses (last 24h): ${stats.n_unique_addresses.toLocaleString()}`
    : 'Active addresses: unavailable from blockchain.info';
  const btcSent = stats?.total_btc_sent
    ? `BTC transacted (24h): ${(stats.total_btc_sent / 1e8).toFixed(0)} BTC`
    : 'Transaction volume: unavailable';

  return [
    'You are an on-chain Bitcoin analyst. Use your web_search and x_search tools to find the CURRENT values of key on-chain metrics, then produce a weighted composite score.',
    '',
    '=== REAL-TIME BLOCKCHAIN DATA ===',
    addrLine,
    btcSent,
    btcPrice > 0 ? `BTC Price: $${btcPrice.toLocaleString()}` : '',
    '',
    '=== STEP 1 - SEARCH FOR CURRENT VALUES ===',
    'Search for the latest published values (from Glassnode, CryptoQuant, IntoTheBlock, X/Twitter analytics accounts, or any public source) of:',
    '1. MVRV Ratio - if found, note the exact value and source',
    '2. SOPR (ideally adjusted SOPR) - if found, note value and source',
    '3. NVT Ratio (or NVT Signal) - if found, note value and source',
    '4. Exchange Net Flow direction for BTC - are whales sending coins TO exchanges (bearish) or withdrawing (bullish)?',
    '',
    '=== STEP 2 - SCORE EACH DIMENSION ===',
    '',
    'VALUATION SCORE (uses MVRV + SOPR + NVT, weight 30%):',
    '  MVRV:  <0.8=100, 0.8-1.5=80, 1.5-2.5=55, 2.5-3.5=25, >3.5=5',
    '  SOPR:  <0.97=95, 0.97-1.00=75, 1.00-1.02=55, 1.02-1.06=30, >1.06=10',
    '  NVT:   <50=90, 50-75=70, 75-110=50, 110-150=25, >150=5',
    '  Average the three sub-scores for valuation_score.',
    '  If a metric is unavailable, return null for it. Never substitute a number for a metric you did not find.',
    '  Every figure needs the date it was published. A figure with no date, or one more than 3 days old, is dropped by the app and counted as unavailable: return null for it rather than an old number.',
    '',
    'ACTIVITY SCORE (active addresses, weight 25%):',
    '  >1.0M=95, 800k-1M=75, 600-800k=55, 400-600k=35, <400k=15',
    '',
    'CAPITAL FLOW SCORE (exchange net flow, weight 25%):',
    '  Net outflow from exchanges=70, near zero=50, net inflow into exchanges=30 (the app scores these three bands, whatever the size)',
    '',
    'WHALE SCORE (large-tx behavior, weight 20%):',
    '  This one is YOUR ESTIMATE, not a measured figure: base it only on whale data you found in this search (exchange deposits, large-transaction counts), name its source and date, and return null if you found none.',
    '  Bullish whale behavior (accumulation, low exchange deposits)=70-95',
    '  Neutral=50, Bearish whale behavior (distribution, high exchange deposits)=5-35',
    '',
    '=== STEP 3 - COMPOSITE ===',
    'composite_score = round(valuation_score*0.30 + activity_score*0.25 + capital_flow_score*0.25 + whale_score*0.20)',
    'verdict: composite>=65 → "BULLISH", composite<=40 → "BEARISH", else → "NEUTRAL"',
    '',
    '=== OUTPUT - respond in EXACTLY this JSON, no markdown, no preamble ===',
    '{',
    '  "mvrv": <number or null>,',
    '  "mvrv_source": "<site/account name>",',
    '  "mvrv_date": "<YYYY-MM-DD the value was published, or null>",',
    '  "sopr": <number or null>,',
    '  "sopr_source": "<site/account name>",',
    '  "sopr_date": "<YYYY-MM-DD the value was published, or null>",',
    '  "nvt": <number or null>,',
    '  "nvt_source": "<site/account name>",',
    '  "nvt_date": "<YYYY-MM-DD the value was published, or null>",',
    '  "exchange_flow": "INFLOW" | "OUTFLOW" | "NEUTRAL",',
    '  "exchange_flow_note": "<one sentence>",',
    '  "exchange_flow_date": "<YYYY-MM-DD the flow figure is for, or null>",',
    '  "active_addresses": <number or null>,',
    '  "valuation_score": <0-100>,',
    '  "activity_score": <0-100>,',
    '  "capital_flow_score": <0-100>,',
    '  "whale_score": <0-100>,',
    '  "composite_score": <0-100>,',
    '  "verdict": "BULLISH" | "NEUTRAL" | "BEARISH",',
    '  "verdict_reasoning": "<2-3 sentences explaining the composite picture>"',
    '}',
  ].filter(Boolean).join('\n');
}

export async function GET(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: authData } = await getUserCompatForBilledCall(token);
  if (!authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Pro-only feature - checked server-side so the paid Grok call can't be
  // reached by skipping the client gate. Trial users count as Pro here: the
  // route is cached across all visitors (CACHE_TTL), so granting it during the
  // trial adds ~no marginal cost while showing off a headline Pro feature.
  /* The plan row is read ONCE (it used to be read again for the usage tier inside the cache miss). */
  const plan = await requireProPlan(token, authData.user.id, 'On-chain score is a Pro feature.');
  if (!plan.ok) return plan.response;

  if (!GROK_KEY) return NextResponse.json({ error: 'AI service not configured' }, { status: 503 });
  /* The reply language, from ?locale= (a fixed list; the cache is per language so one language's text is never served to another). */
  const toolLocale = resolveToolLocale(req.nextUrl.searchParams.get('locale'));

  /* THE ON-CHAIN READ USES THE SERVER'S OWN PRICE. The BTC price in the prompt used to come from the request's ?price= (range-checked only), and the result is cached for every visitor under one key, so one caller's number was what
     everyone's analysis was written around for the cache lifetime. The query parameter is now ignored; the price is read from the server's market snapshot (itself cached) inside the cache miss. */

  try {
    const result = await cachedOwn(authData.user.id, `onchain:${toolLocale}`, CACHE_TTL, async () => {
      // Only the cache-miss path actually spends on xAI, so only it needs the
      // daily cap - a cache hit stays free for everyone (same pattern as
      // token-unlock/smc-snapshot).
      const role = plan.tier;
      /* The usage check and the chain-stats read run AT THE SAME TIME; the stats are cached on their own for 5 minutes so an AI failure's retry does not refetch them. */
      const reservedOn = todayUtc();
      const [usageResult, stats] = await Promise.all([
        incrementToolUsage(authData.user.id, 'onchain', role, reservedOn),
        /* A null (the read failed) must NOT be cached for five minutes: it throws so `cached` stores nothing, and the caller carries on without stats exactly as before. */
        cached('onchain-stats', 5 * 60_000, async () => { const v = await fetchBlockchainStats(); if (!v) throw new Error('no blockchain stats'); return v; }).catch(() => null),
      ]);
      if (usageResult.blocked) {
        throw new RateLimitError(usageResult.limit, usageResult.reason, authData.user.id);
      }
      const snap = await marketSnapshotData().catch(() => null);
      const serverPrice = snap && snap.ok ? snap.data.ticker.btc?.price : undefined;
      const btcPrice = typeof serverPrice === 'number' && Number.isFinite(serverPrice) && serverPrice > 0 ? serverPrice : 0;
      /* A reserved use is given back when no answer reached the user (xAI refused, the call threw, the answer was unusable), as /api/grok does; not after a billed 2xx with a usable answer. (U4) */
      const giveBack = () => refundToolUsage(authData.user.id, 'onchain', reservedOn);
      const prompt = buildOnChainPrompt(stats, btcPrice);

      const r = await xaiFetch('https://api.x.ai/v1/responses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROK_KEY}` },
        body: JSON.stringify({
          model: 'grok-4.3',
          input: [{ role: 'user', content: withToolLanguage(prompt, toolLocale) }],
          // #1651 item 1: X posts from the last 3 days only - the prompt asks for CURRENT on-chain values.
          tools: searchTools(searchWindow(3)),
          /* This was the last xAI call in the app with no output bound of any kind - 13 of the 14 capped
             between 200 and 2000 tokens and this one did not. Same figure as app/api/grok/route.ts:258,
             the app's other search-tool /v1/responses call. */
          max_output_tokens: 2000,
        }),
        signal: AbortSignal.timeout(45000),
      }).catch(async (e: unknown) => { await giveBack(); throw e; });
      if (!r.ok) {
        await giveBack();
        const e = await r.json().catch(() => ({})) as { error?: string };
        throw new Error(e.error ?? 'AI error');
      }
      /* A 2xx WHOSE BODY IS NOT JSON is a failed answer: the use is given back, as for the other failures here (DATA-1). */
      const d = await r.json().catch(async (e: unknown) => { await giveBack(); throw e; });
      /* Not awaited: accounting only; recordAiCall swallows and reports its own errors. */
      void recordAiCall({ userId: authData.user.id, callType: 'onchain', model: d.model ?? 'grok-4.3', usage: d.usage });
      const msg = (d.output as Array<{ type: string; content?: Array<{ text: string }> }>)
        ?.find(o => o.type === 'message');
      const raw = msg?.content?.[0]?.text ?? '';

      let parsed: Record<string, unknown> | null = null;
      const m = raw.match(/\{[\s\S]*\}/);
      if (m) { try { parsed = JSON.parse(m[0]) as Record<string, unknown>; } catch { /* fall through */ } }
      /* A cut-off answer is named as one (#1631): the cap, not the model, is what to fix. */
      if (!parsed) { await giveBack(); throw new Error(answerWasCutOff(d) ? 'AI answer cut off at the output cap (status incomplete)' : 'Could not parse AI response'); }

      /* The scores and the verdict are computed from the metrics in code (lib/onchainScore.ts); the model's own arithmetic is not used. */
      const fresh = dropStaleMetrics(parsed, Date.now());
      return { ...fresh, ...scoreOnchain(fresh), blockchain_stats: stats ?? undefined, timestamp: new Date().toISOString() };
    });
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof RateLimitError) {
      return blockedResponse(e.reason, e.message);
    }
    return apiError('onchain', e, 502, 'Request failed');
  }
}
