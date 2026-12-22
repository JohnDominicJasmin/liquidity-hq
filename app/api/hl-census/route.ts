import { NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { startCensus } from '@/lib/hlCensus';

/* Rebuilds the list of tracked Hyperliquid accounts (lib/hlCensus.ts). Call it once a day with POST and the x-cron-secret header, like the other
   cron routes (docs/INFRASTRUCTURE.md §2). It answers at once and the work runs in the background (about two hours the first time with 3,000 accounts, minutes after that); a second call while one is
   running changes nothing. A run that fails writes nothing, so the last good list stays. */
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return NextResponse.json({ started: startCensus() }, { status: 202 });
}
