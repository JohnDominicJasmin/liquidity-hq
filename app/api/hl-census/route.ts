import { NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';

/* Replaces the list of tracked Hyperliquid accounts. Called once a day by .github/workflows/hl-census.yml with the x-cron-secret header.
   Upsert first, then remove the accounts that were not in this list, so a failed run leaves the last good list in place. */
export const dynamic = 'force-dynamic';

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const MIN = 100;
const MAX = 3000;

export async function POST(req: Request) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { accounts?: Array<{ address?: unknown; balance?: unknown }> } | null;
  const rows = (body?.accounts ?? [])
    .filter(a => typeof a.address === 'string' && ADDRESS.test(a.address) && typeof a.balance === 'number' && Number.isFinite(a.balance))
    .map(a => ({ address: (a.address as string).toLowerCase(), balance_usd: a.balance as number }));
  if (rows.length < MIN || rows.length > MAX) return NextResponse.json({ error: `expected ${MIN} to ${MAX} accounts, got ${rows.length}` }, { status: 400 });
  const db = getSupabaseAdmin();
  const startedAt = new Date().toISOString();
  const up = await db.from(T.hl_census).upsert(rows.map(r => ({ ...r, updated_at: startedAt })), { onConflict: 'address' });
  if (up.error) return NextResponse.json({ error: up.error.message }, { status: 500 });
  const del = await db.from(T.hl_census).delete().lt('updated_at', startedAt);
  if (del.error) return NextResponse.json({ error: del.error.message }, { status: 500 });
  return NextResponse.json({ ok: true, accounts: rows.length });
}
