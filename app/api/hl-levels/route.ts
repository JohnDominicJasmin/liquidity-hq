import { NextResponse } from 'next/server';
import { hlSnapshot } from '@/lib/hlSweep';
import { bucketHlBands, hlTfParams } from '@/lib/hlLevels';
import { hlMultiplier } from '@/lib/hyperliquid';
import { HL_SYMS } from '@/lib/coins';
import { getClientIp, rateLimit } from '@/lib/rateLimit';

/* The liquidation bands for one coin, from the Hyperliquid positions we track (lib/hlSweep.ts). `bands` is empty and `ready` false until the
   first sweep has finished; the chart then says the layer is not available. Prices are per token. */
export const dynamic = 'force-dynamic';

/* Levels from a sweep older than this are not shown as current: a sweep that keeps failing leaves the last good one in memory (lib/hlSweep.ts), and it must not stand in for ever. */
const STALE_MS = 45 * 60 * 1000;   /* a sweep of 3,000 accounts takes about 12.5 minutes and starts when the data is 22 minutes old (and up to 5 minutes later, at the next check of the job that keeps it warm), so a good snapshot is up to about 40 minutes old when the next one lands; 45 leaves a late check room instead of blanking the layer */

/* A request can start a background sweep (hlSnapshot), so this route carries its own small per-address limit on top of the global one (security review of the release, #1632). The chart asks once a minute per coin. */
const PER_MINUTE_PER_IP = 60;

export async function GET(req: Request) {
  if (!rateLimit(`hl-levels:${getClientIp(req)}`, PER_MINUTE_PER_IP, 60_000)) return NextResponse.json({ ready: false, bands: [] }, { status: 429 });
  const coin = (new URL(req.url).searchParams.get('coin') ?? '').toUpperCase();
  if (!/^[A-Z0-9]{2,12}$/.test(coin)) return NextResponse.json({ ready: false, bands: [] }, { status: 400 });
  /* THE CHART'S TIMEFRAME sets the window, the bucket and how many bands (lib/hlLevels.ts hlTfParams); none or an unknown one keeps the old single setting. */
  const tf = new URL(req.url).searchParams.get('tf');
  const prm = hlTfParams(tf);
  /* HYPERLIQUID'S OWN NAME (PM's review, 2026-12-25): PEPE and BONK trade there as kPEPE and kBONK, priced per 1,000 tokens, so they were looked up under a name it does not use and were always
     "not available". The mark, the multiplier and the positions are read under Hyperliquid's name, and every price is divided by the multiplier, so the answer is per token, as the chart draws. */
  const hlName = HL_SYMS[coin.toLowerCase()] ?? coin;
  const mult = hlMultiplier(hlName);
  const snap = hlSnapshot();
  const hlMark = snap?.marks.get(hlName);
  const mark = hlMark && mult ? hlMark / mult : 0;
  if (!snap || Date.now() - snap.at > STALE_MS || mult === null || !mark) return NextResponse.json({ ready: false, bands: [] });
  const bands = bucketHlBands(snap.positions.filter(p => p.coin === hlName).map(p => ({ ...p, coin, liq: p.liq / mult })), coin, mark, prm.windowPct, prm.max, prm.stepPct);
  return NextResponse.json({ ready: true, at: snap.at, mark, bands }, { headers: { 'cache-control': 'public, s-maxage=30' } });
}
