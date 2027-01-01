/* DRAW STRUCTURE: our own rules on the chart's own candles. No AI call, no daily use taken, nothing to give back (PM, 1 Jan 2027).
 *
 * Signed in and Pro, as before, and the ban check of the paid routes stays: the tool is still a Pro feature. A plain per-account limit
 * (lib/rateLimit.ts, the in-memory limiter the account routes use) stops a script hammering it; the finder costs only server time.
 *
 * THE CANDLES COME FROM THE CLIENT, and that is for correctness: the chart may be on Bybit bars, rescaled, when Binance fails, and a route
 * that fetched its own klines would draw lines through candles the trader is not looking at. So the window is untrusted input, validated
 * below, and every point goes back as a timestamp of the array read here, never as an index.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireProPlan } from '@/lib/entitlements';
import { apiError } from '@/lib/apiError';
import { getUserCompatForBilledCall } from '@/lib/authUser';
import { rateLimit } from '@/lib/rateLimit';
import { COINS, type CoinId } from '@/lib/coins';
import { drawStructureAvailable, drawStructureBarOpen, toDrawnShape, type DrawnShape } from '@/lib/drawStructure';
import { findPatterns } from '@/lib/chartPatterns';
import type { StructureCandle } from '@/lib/chartStructures';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped, MAX_API_BODY_BYTES } from '@/lib/requestBody';

/* The finder reads at most its longest span plus the finished and recent windows back from the last candle; 500 closed candles hold that on
 * every timeframe. A caller may send more; only the last WINDOW closed ones are read. */
const WINDOW = 500;
const MAX_CANDLES = 1500;
/* Per account: a person clicking the button never comes near this; a script does. */
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;

interface ClientCandle { timestamp?: unknown; open?: unknown; high?: unknown; low?: unknown; close?: unknown }

/**
 * Accepts the window or says exactly why not. `high < low` and out-of-order timestamps are refused rather than repaired: a window like that
 * comes from somewhere we do not understand, and a shape fitted to it would look right and mean nothing. The forming candle (at or after
 * `barOpen`) is dropped: its high and low are not facts yet.
 */
function parseWindow(raw: unknown, barOpen: number): { candles: StructureCandle[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: 'candles must be an array' };
  if (raw.length > MAX_CANDLES) return { error: `at most ${MAX_CANDLES} candles` };
  const out: StructureCandle[] = [];
  let prevTs = -Infinity;
  for (let i = 0; i < raw.length; i++) {
    const c = (raw[i] ?? {}) as ClientCandle;
    const ts = Number(c.timestamp);
    const open = Number(c.open), high = Number(c.high), low = Number(c.low), close = Number(c.close);
    if (![ts, open, high, low, close].every(Number.isFinite)) return { error: `candle ${i} has a non-numeric field` };
    if (!Number.isInteger(ts) || ts <= 0) return { error: `candle ${i} has a bad timestamp` };
    if (ts <= prevTs) return { error: `candle ${i} is not after the one before it` };
    if (high < low) return { error: `candle ${i} has high below low` };
    prevTs = ts;
    out.push({ timestamp: ts, open, high, low, close });
  }
  return { candles: out.filter(c => c.timestamp < barOpen).slice(-WINDOW) };
}

export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: authData } = await getUserCompatForBilledCall(token);
  if (!authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  /* Pro-only, server-side: the button is Pro-gated in the UI too, but a UI gate is not a gate. */
  const plan = await requireProPlan(token, authData.user.id, 'Draw Structure is a Pro feature.');
  if (!plan.ok) return plan.response;

  if (!rateLimit(`draw-structure:${authData.user.id}`, RATE_LIMIT, RATE_WINDOW_MS)) {
    return NextResponse.json({ error: 'rate_limited', code: 'RATE_LIMIT' }, { status: 429 });
  }

  const body = ((await readJsonCapped(req, MAX_API_BODY_BYTES)).value ?? {}) as { coin?: string; tf?: string; candles?: unknown };
  const coin = String(body.coin ?? '').toLowerCase().trim() as CoinId;
  const tf = String(body.tf ?? '').trim();

  if (!(COINS as readonly string[]).includes(coin)) return NextResponse.json({ error: 'Unknown coin' }, { status: 400 });
  if (!drawStructureAvailable(tf)) return NextResponse.json({ error: 'Invalid timeframe' }, { status: 400 });
  const barOpen = drawStructureBarOpen(tf, Date.now());
  if (barOpen == null) return NextResponse.json({ error: 'Invalid timeframe' }, { status: 400 });

  const parsed = parseWindow(body.candles, barOpen);
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const read = findPatterns(parsed.candles, tf);
    /* TOO FEW CLOSED CANDLES IS AN ANSWER, not an error: the chart says so in its own words and nothing was spent. */
    if (read.tooFew) return NextResponse.json({ shapes: [], tooFew: true, coin, tf });
    const shapes = read.patterns
      .map(p => toDrawnShape(p, parsed.candles))
      .filter((s): s is DrawnShape => s !== null);
    return NextResponse.json({ shapes, tooFew: false, coin, tf });
  } catch (e) {
    return apiError('draw-structure', e, 500, 'Request failed');
  }
}
