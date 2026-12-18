import { NextResponse } from 'next/server';
import { hlSnapshot } from '@/lib/hlSweep';
import { bucketHlBands } from '@/lib/hlLevels';
import { hlMultiplier } from '@/lib/hyperliquid';

/* The liquidation bands for one coin, from the Hyperliquid positions we track (lib/hlSweep.ts). `bands` is empty and `ready` false until the
   first sweep has finished; the chart then says the layer is not available. Prices are per token. */
export const dynamic = 'force-dynamic';

/* Levels from a sweep older than this are not shown as current: a sweep that keeps failing leaves the last good one in memory (lib/hlSweep.ts), and it must not stand in for ever. */
const STALE_MS = 30 * 60 * 1000;

export async function GET(req: Request) {
  const coin = (new URL(req.url).searchParams.get('coin') ?? '').toUpperCase();
  if (!/^[A-Z0-9]{2,12}$/.test(coin)) return NextResponse.json({ ready: false, bands: [] }, { status: 400 });
  const mult = hlMultiplier(coin);
  const snap = hlSnapshot();
  const mark = snap?.marks.get(coin);
  if (!snap || Date.now() - snap.at > STALE_MS || mult === null || !mark) return NextResponse.json({ ready: false, bands: [] });
  const bands = bucketHlBands(snap.positions.map(p => ({ ...p, liq: p.liq / mult })), coin, mark);
  return NextResponse.json({ ready: true, at: snap.at, mark, bands }, { headers: { 'cache-control': 'public, s-maxage=30' } });
}
