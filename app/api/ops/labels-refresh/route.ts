import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/admin-auth';
import { clearLabelsCache } from '@/lib/labelsServer';

export const dynamic = 'force-dynamic';

/* Admin only. Makes this server read the screen text again on the next request, instead of waiting out the 10-minute cache (lib/labelsServer.ts). For right after a label migration or an edit,
 * so a change shows at once on this site. It reads nothing and writes nothing itself; the visitors' browsers and the edge still hold a copy for up to a minute. */
export const POST = withAdmin(async () => {
  clearLabelsCache();
  return NextResponse.json({ ok: true });
});
