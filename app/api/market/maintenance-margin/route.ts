import { NextRequest, NextResponse } from 'next/server';
import { cached } from '@/lib/apiCache';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { exchangeFetch } from '@/lib/exchangeGuard';
import { venueSymbols } from '@/lib/coins';
import { apiError } from '@/lib/apiError';

export const dynamic = 'force-dynamic';

/* The maintenance margin rate a coin starts at in the liquidation calculator (142w, PM: option A).
 *
 * WHAT IT IS: Bybit's own first risk-limit tier for the coin's USDT perpetual (the smallest positions, the lowest rate), from its public
 * `GET /v5/market/risk-limit`, which needs no key. It is NOT every exchange's number and not the tier a large position falls in; the page says "Bybit, first tier".
 * Binance publishes its brackets only behind a signed call, so there is no Binance value here.
 *
 * UNITS ARE CHECKED, NOT ASSUMED: the tier carries `initialMargin` and `maxLeverage`, and initial margin is 1 / max leverage. If the tier's own numbers do not agree
 * with a fraction (or with a percent) it is refused, rather than guessing which and putting a wrong liquidation price on a customer's screen.
 *
 * One upstream read per coin per hour for everybody (cached), through the shared exchange guard. */

const TTL_MS = 60 * 60_000;

interface Tier { riskLimitValue?: string; maintenanceMargin?: string | number; initialMargin?: string | number; maxLeverage?: string | number; isLowestRisk?: number | string }

/** A percent (0.5 means 0.5 %), or null when the tier cannot be read with confidence. */
export function tierMaintenancePct(tier: Tier): number | null {
  const mm = Number(tier.maintenanceMargin);
  const im = Number(tier.initialMargin);
  const lev = Number(tier.maxLeverage);
  if (![mm, im, lev].every(Number.isFinite) || mm <= 0 || im <= 0 || lev <= 0) return null;
  const asFraction = Math.abs(im * lev - 1) < 0.05;
  const asPercent = Math.abs(im * lev - 100) < 5;
  const pct = asFraction ? mm * 100 : asPercent ? mm : null;
  return pct != null && pct > 0 && pct < 20 ? Number(pct.toPrecision(4)) : null;
}

export async function GET(req: NextRequest) {
  if (!rateLimit(`maintenance-margin:${getClientIp(req)}`, 60, 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  const coin = (req.nextUrl.searchParams.get('coin') ?? '').toLowerCase();
  if (!/^[a-z0-9]{1,15}$/.test(coin)) return NextResponse.json({ error: 'bad_coin' }, { status: 400 });
  const symbol = venueSymbols(coin).bybit;
  if (!symbol) return NextResponse.json({ error: 'not_listed' }, { status: 404 });
  try {
    const pct = await cached(`maintenance-margin:${symbol}`, TTL_MS, async () => {
      const res = await exchangeFetch(`https://api.bybit.com/v5/market/risk-limit?category=linear&symbol=${encodeURIComponent(symbol)}`);
      if (!res.ok) throw new Error(`bybit risk-limit ${res.status}`);
      const body = (await res.json()) as { retCode?: number; result?: { list?: Tier[] } };
      const list = body.retCode === 0 ? (body.result?.list ?? []) : [];
      const first = list.find((t) => Number(t.isLowestRisk) === 1) ?? [...list].sort((a, b) => Number(a.riskLimitValue) - Number(b.riskLimitValue))[0];
      const value = first ? tierMaintenancePct(first) : null;
      if (value == null) throw new Error('bybit risk-limit: tier not readable');
      return value;
    }, { failTtlMs: 60_000 });
    return NextResponse.json({ pct, source: 'bybit', tier: 'first' }, { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=600' } });
  } catch (e) {
    return apiError('maintenance-margin', e, 502, 'Maintenance margin unavailable');
  }
}
