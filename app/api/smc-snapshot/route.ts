import { NextRequest, NextResponse } from 'next/server';
import { xaiFetch } from '@/lib/xai';
import { recordAiCall } from '@/lib/aiCallLog';
import { cached, cachedOwn } from '@/lib/apiCache';
import { incrementToolUsage, refundToolUsage, todayUtc, rateLimitMessage, type UsageBlockReason, blockedResponse } from '@/lib/aiUsage';
import { requireProPlan, hasProFeatures } from '@/lib/entitlements';
import { apiError } from '@/lib/apiError';
import { getUserCompatForBilledCall } from '@/lib/authUser';
import { userClient } from '@/lib/supabase-user';
import { exchangeFetch } from '@/lib/exchangeGuard';
import { BINANCE_SPOT_SYMS } from '@/lib/coins';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped } from '@/lib/requestBody';
import { answerWasCutOff } from '@/lib/xaiAnswer';
import { dropUnsupportedPricesByLine, priceSupportFromPrompt } from '@/lib/readSanity';
import { resolveToolLocale, withToolLanguage } from '@/lib/toolLanguage';

const GROK_KEY = process.env.GROK_API_KEY ?? '';
// Every visitor requesting the same asset+timeframe within this window gets
// the same candles and the same Grok read - cache per (asset, tf).
const CACHE_TTL = 2 * 60_000;

/** The answer arrived empty, cut off, or with nothing left after the price check: the read is handed back and nothing is cached. */
class IncompleteError extends Error {}
class RateLimitError extends Error {
  constructor(public limit: number, public reason: UsageBlockReason, public blockedUserId?: string) {
    super(rateLimitMessage(reason, limit, 'SMC snapshots'));
  }
}

const VALID_TFS = new Set([
  '1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h',
  '1d', '3d', '1w', '1M',
]);

const SYMBOL_MAP: Record<string, string> = {
  BTC: 'BTCUSDT', ETH: 'ETHUSDT', SOL: 'SOLUSDT', XRP: 'XRPUSDT',
  BNB: 'BNBUSDT', ADA: 'ADAUSDT', DOGE: 'DOGEUSDT', MATIC: 'MATICUSDT',
  DOT: 'DOTUSDT', LINK: 'LINKUSDT', AVAX: 'AVAXUSDT', UNI: 'UNIUSDT',
  LTC: 'LTCUSDT', BCH: 'BCHUSDT', ATOM: 'ATOMUSDT', NEAR: 'NEARUSDT',
  OP: 'OPUSDT', ARB: 'ARBUSDT', SUI: 'SUIUSDT', TON: 'TONUSDT',
  PEPE: 'PEPEUSDT', WIF: 'WIFUSDT', BONK: 'BONKUSDT', FTM: 'FTMUSDT',
};

/* THE SYMBOLS THIS ROUTE MAY ASK BINANCE SPOT FOR, checked BEFORE any quota is reserved.
 *
 * `asset` is a charset check, not an allowlist - any `[A-Z0-9]{1,10}` became `<asset>USDT` and went
 * straight to spot. That let a CALLER CHOOSE A GUARANTEED FAILURE, which matters because the
 * failure path refunds: `FOO`, `SPX`, `MATIC` all 400 at Binance. Refusing here means the only
 * refundable failures are ones the caller cannot pick.
 *
 * `BINANCE_SPOT_SYMS` PLUS PEPE AND BONK, and the two extras are the point. Both are real Binance
 * spot pairs - measured against `api/v3/exchangeInfo` - but `BINANCE_HOLD` keeps them out of
 * `BINANCE_SYMS` because Bybit and Binance disagree about 1000x quoting on FUTURES, and
 * `BINANCE_SPOT_SYMS` inherits that futures-specific exclusion. A plain `BINANCE_SPOT_SYMS` check
 * would have REJECTED two working assets; measured, 2 of the 5 `SYMBOL_MAP` entries it excludes
 * work today. So `BINANCE_SPOT_SYMS` is "BINANCE_SYMS minus spot-unlisted", NOT "everything spot
 * lists", and it is the wrong allowlist on its own.
 *
 * MATIC, TON and FTM are in `SYMBOL_MAP` and are NOT spot-listed today, so they are refused here.
 * They already failed - with a 502 and a charge - so this is strictly better for them. */
const SMC_CHARTABLE = new Set<string>([
  ...Object.values(BINANCE_SPOT_SYMS),
  'PEPEUSDT',
  'BONKUSDT',
]);

function sb(token: string) {
  return userClient(token);
}

interface Candle {
  open: number; high: number; low: number; close: number; volume: number;
  /** Binance's own close time of the candle (ms): a candle whose close time is still ahead is the one FORMING. */
  closeTime: number;
}

async function fetchCandles(symbol: string, interval: string, limit: number): Promise<Candle[]> {
  const res = await exchangeFetch(
    `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`,
  );
  if (!res.ok) throw new Error(`Binance ${res.status} for ${symbol}`);
  const raw = (await res.json()) as [number, string, string, string, string, string, number][];
  return raw.map(c => ({
    open: parseFloat(c[1]), high: parseFloat(c[2]),
    low:  parseFloat(c[3]), close: parseFloat(c[4]),
    volume: parseFloat(c[5]),
    closeTime: Number(c[6]),
  }));
}

/* A PRICE WITH ITS SIGNIFICANT DIGITS (owner sweep 2026-11-18): toFixed(2) printed every sub-cent coin as 0.00, so the model read 20 identical
   candles. Two decimals from $100, four from $1, otherwise four significant digits. */
function px(n: number): string {
  if (!Number.isFinite(n)) return 'n/a';
  const a = Math.abs(n);
  return a >= 100 ? n.toFixed(2) : a >= 1 ? n.toFixed(4) : n.toPrecision(4);
}

function buildSMCPrompt(asset: string, tf: string, candles: Candle[], priceNow: number): string {
  /* `candles` are CLOSED candles only (the one still forming is dropped by the caller, as on the Arena and the alerts); `priceNow` is the forming candle's last price and is never part of the structure. */
  const last20 = candles.slice(-20);
  const ohlcv  = last20.map(c =>
    `O:${px(c.open)} H:${px(c.high)} L:${px(c.low)} C:${px(c.close)} V:${Math.round(c.volume)}`,
  ).join('\n');

  const cur   = priceNow;
  const hi50  = Math.max(...candles.map(c => c.high));
  const lo50  = Math.min(...candles.map(c => c.low));

  return [
    `You are a Smart Money Concepts (SMC) analyst. Describe the SMC structures the ${tf} price data for ${asset}USDT shows. Describe; do not forecast or advise.`,
    '',
    `Price now: $${px(cur)} (the candle still forming is not in the list below)`,
    `Range of the closed candles read: $${px(lo50)} to $${px(hi50)}`,
    '',
    'LAST 20 CLOSED CANDLES (OHLCV):',
    ohlcv,
    '',
    'Output using EXACTLY these headers (no markdown bold, no extra text before each header):',
    'MARKET_STRUCTURE:',
    '[Bullish or bearish structure. Most recent BoS or ChoCH price level and what it means]',
    'FAIR_VALUE_GAPS:',
    '[1-3 significant FVGs: direction, price range, and where price is now relative to each]',
    'ORDER_BLOCKS:',
    '[Most relevant demand and supply OB zones with price ranges and validity]',
    'LIQUIDITY_ZONES:',
    '[Equal highs and equal lows in these candles, with their prices, and where price is relative to them. The data has no orders or sessions: name none.]',
    'BIAS:',
    '[BULLISH / BEARISH / NEUTRAL - what the structure shows now, in one sentence; a reading, not a forecast]',
    'KEY_LEVELS:',
    '[2-3 price levels from these candles that the structure rests on, each with what it is]',
  ].join('\n');
}

export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: authData } = await getUserCompatForBilledCall(token);
  if (!authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Pro-only. This tool is reachable in-product only from /backtest, which
  // is fully paywalled in the UI - so without a server-side check the paid
  // xAI call was still callable directly with a free account token. Trial
  // users pass (hasProFeatures covers isTrial).
  const plan = await requireProPlan(token, authData.user.id, 'Smart-money snapshot is a Pro feature.');
  if (!plan.ok) return plan.response;

  if (!GROK_KEY) return NextResponse.json({ error: 'AI service not configured' }, { status: 503 });

  const body = ((await readJsonCapped(req, 4_096)).value ?? {}) as { asset?: string; tf?: string; locale?: string };
  const toolLocale = resolveToolLocale(body.locale);
  const asset  = String(body.asset ?? 'BTC').toUpperCase().replace(/USDT$/i, '').trim();
  const tf     = body.tf ?? '1h';

  // Strict charset/allowlist (not just a default) - previously any string was
  // accepted into the cache key below, letting callers defeat it with
  // arbitrary noise and force unlimited fresh xAI calls. See pendings/PENDING.md
  // finding #3 (same class of bug as token-unlock).
  if (!/^[A-Z0-9]{1,10}$/.test(asset)) {
    return NextResponse.json({ error: 'Invalid asset symbol' }, { status: 400 });
  }
  if (!VALID_TFS.has(tf)) {
    return NextResponse.json({ error: 'Invalid timeframe' }, { status: 400 });
  }

  const symbol = SYMBOL_MAP[asset] ?? `${asset}USDT`;

  /* A FAILURE THAT PRODUCED NOTHING GIVES THE READ BACK. Same fix as #1965 on draw-structure, and
   * this route needed it more, because one of its failures was CERTAIN rather than occasional.
   *
   * `asset` is a charset check, not an allowlist: any `[A-Z0-9]{1,10}` becomes `<asset>USDT` and
   * goes straight to Binance SPOT. `fetchCandles` throws on a non-2xx, and it runs INSIDE
   * `cached()` AFTER `incrementToolUsage` has reserved a read - so the request consumed one of the
   * user's daily SMC snapshots and answered `502 Request failed`. Two ways in:
   *
   *   - `SPX`: `SPXUSDT` is listed on Binance FUTURES and not on spot, so it was every time.
   *   - any typo inside the charset (`FOO`, `BTCC`): a 400 from Binance.
   *
   * A REFUND RATHER THAN AN ALLOWLIST, and the first draft of this fix got that wrong. Checking
   * `symbol` against `BINANCE_SPOT_SYMS` before reserving looks tidier and **would have broken
   * PEPE and BONK**: both are real Binance spot pairs, but `BINANCE_HOLD` keeps them out of
   * `BINANCE_SYMS` because Bybit and Binance disagree about 1000x quoting on FUTURES - a
   * futures-specific exclusion that `BINANCE_SPOT_SYMS` inherits. Measured: of 24 `SYMBOL_MAP`
   * entries the allowlist would have rejected 5, and 2 of those 5 work today.
   *
   * So the refund is the honest shape here: it does not require this route to predict which
   * symbols a venue lists, and it covers a genuine transient upstream failure as well as the two
   * causes above. The box is a one-field object rather than a plain `let` for the reason #1965
   * records - TS control-flow analysis does not follow an assignment made inside the nested async
   * closure, and narrows a plain `if (reserved)` to `never`. */
  if (!SMC_CHARTABLE.has(symbol)) {
    return NextResponse.json(
      { error: `'${asset}' is not an asset this app can chart on Binance spot` },
      { status: 400 },
    );
  }

  const reserved: { current: { userId: string; on: string } | null } = { current: null };

  try {
    const result = await cachedOwn(authData.user.id, `smc-snapshot:${asset}:${tf}:${toolLocale}`, CACHE_TTL, async () => {
      // Only the cache-miss path spends on xAI, so only it needs the daily
      // cap - a cache hit within the 2min TTL stays free for everyone.
      const role = plan.tier;
      /* The day is fixed BEFORE the reservation and the same day is written and refunded (#1631 U12). */
      const on = todayUtc();
      const usageResult = await incrementToolUsage(authData.user.id, 'smcSnapshot', role, on);
      if (usageResult.blocked) {
        throw new RateLimitError(usageResult.limit, usageResult.reason, authData.user.id);
      }
      reserved.current = { userId: authData.user.id, on };

      const all = await fetchCandles(symbol, tf, 51);
      /* CLOSED CANDLES ONLY: the last one Binance returns is the candle still forming. */
      const nowMs = Date.now();
      const candles = all.filter(c => c.closeTime <= nowMs);
      const priceNow = all.length ? all[all.length - 1].close : 0;
      if (candles.length < 20 || !(priceNow > 0)) throw new Error('Not enough candle data - try a different timeframe');
      const prompt = buildSMCPrompt(asset, tf, candles, priceNow);

      const aiRes = await xaiFetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROK_KEY}` },
        body: JSON.stringify({
          model: 'grok-4.3',
          messages: [{ role: 'user', content: withToolLanguage(prompt, toolLocale) }],
          max_tokens: 900,
        }),
      });

      if (!aiRes.ok) {
        const err = await aiRes.json().catch(() => ({})) as { error?: string };
        throw new Error(err.error ?? 'AI error');
      }

      /* THE REFUND WINDOW CLOSES HERE, AND THIS LINE IS THE WHOLE POINT.
       *
       * xAI answered 2xx, so the tokens are billed and the money is gone. Everything after this -
       * `aiRes.json()` throwing on a malformed body, `recordAiCall` failing, an empty `choices`
       * array - would otherwise reach the catch and hand the user their read back for a call we
       * PAID FOR. That is a real cap defeat, not a theoretical one: the response body is upstream
       * data we do not control, so a caller cannot force it, but a bad deploy or an xAI format
       * change would quietly start giving reads away.
       *
       * Before this line a refund is correct - a network error or a non-2xx from xAI bills nothing
       * and leaves the user with no answer. After it, the charge stands. */
      reserved.current = null;
      const aiData = await aiRes.json();
      await recordAiCall({ userId: authData.user.id, callType: 'smc_snapshot', model: aiData.model ?? 'grok-4.3', usage: aiData.usage });
      const raw: string = aiData.choices?.[0]?.message?.content ?? '';
      /* THE LEVELS MUST SIT NEAR A PRICE THE READ WAS GIVEN (path 10 hunt; lib/readSanity.ts, the check the Arena and the chat use): a line that names a price nothing supports is dropped. */
      const support = priceSupportFromPrompt(prompt, { low: Math.min(...candles.map(c => c.low)), high: Math.max(...candles.map(c => c.high)) }, { close: priceNow, ema9: null, sma200: null, vwapSide: null });
      support.sent.push(priceNow);
      const analysis = dropUnsupportedPricesByLine(raw, support).text;
      /* AN EMPTY OR CUT-OFF ANSWER, OR ONE WITH NOTHING LEFT AFTER THE CHECK, IS NOT A READ: it is handed back (the reservation is opened again for the catch below) and, because the cache stores only what the function returns, it is never cached. */
      if (!analysis.trim() || answerWasCutOff(aiData)) {
        reserved.current = { userId: authData.user.id, on };
        throw new IncompleteError('smc: empty or cut-off answer');
      }
      return { analysis, asset, tf };
    });
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof RateLimitError) {
      /* NO REFUND, AND THAT IS CORRECT RATHER THAN AN OMISSION. `incrementToolUsage` throws this
       * when `usage.blocked`, which is BEFORE `reserved.current` is assigned - there is nothing to
       * give back. The guard below would skip it anyway; saying so stops the next reader
       * "fixing" it into a double credit. */
      return blockedResponse(e.reason, e.message);
    }

    /* `reserved.current` is null on a cache hit and on any refusal before the reservation, so this
     * cannot credit a read nobody paid for. It carries the reservation DATE as well as the user id
     * because refunding against today's date after a call crossed UTC midnight would credit a row
     * that never paid. */
    /* #1631 U9: whether the use came back is said in the body (`refunded`), as /api/grok does. The refund allows 20 per user per
     * UTC day and returns null after that; this route used to ignore the result, so the use stayed spent with no signal. */
    let refund: { refunded?: boolean } = {};
    if (reserved.current) {
      const n = await refundToolUsage(reserved.current.userId, 'smcSnapshot', reserved.current.on);
      if (n === null) console.warn('[smc-snapshot] the reserved use was NOT given back (daily refund limit reached, or the refund failed)');
      refund = { refunded: n !== null };
    }
    if (e instanceof IncompleteError) {
      return NextResponse.json({ error: refund.refunded ? 'The AI answer was incomplete. Nothing was charged. Try again.' : 'The AI answer was incomplete. Try again.', code: 'AI_INCOMPLETE', refunded: refund.refunded === true }, { status: 502 });
    }
    return apiError('smc-snapshot', e, 502, 'Request failed', refund);
  }
}
