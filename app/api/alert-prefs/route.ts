import { readJsonCapped, BODY_CAPS } from '@/lib/requestBody';
import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { fetchAuthUser, getUserCompat } from '@/lib/authUser';
import { activeTypeMuteKeys, isTypeMuteRuleKey, readTypeMutes } from '@/lib/alertTypeMute';
import { bearerToken } from '@/lib/bearerToken';

async function getAuthedUserId(req: NextRequest | Request, askAuth = false): Promise<string | null> {
  const token = bearerToken(req.headers);
  if (!token) return null;
  // #1397: reads are verified locally (lib/authUser.ts). The save (askAuth) writes with the service role on the strength of the token alone,
  // so it asks Auth: a signed-out, banned or deleted account is refused at once, not when its token expires.
  if (askAuth) return (await fetchAuthUser(token))?.id ?? null;
  const { data } = await getUserCompat(token);
  return data.user?.id ?? null;
}

export const dynamic = 'force-dynamic';

/* Muted Telegram alert groups - one row per (user_id, key). Was a single
   global config table with no per-user ownership until 2026-07-17 (see
   supabase/migrations/20260717_muted_alerts_per_user.sql) - any user muting
   a coin/rule silenced it for every Pro user's Telegram feed. Now scoped:
   every read/write is filtered to the authenticated user's own rows. Uses
   the service-role client (not the user's own token) because the cron route
   (app/api/telegram/alert/route.ts) also needs bulk cross-user reads - the
   user_id filter here is what actually enforces the boundary, not RLS.

   The CRON's OWN read (fetchMutedKeysByUser in telegram/alert/route.ts)
   queries this table directly, not through this GET, and stays fail-open
   there on purpose: if Supabase is unreachable, nothing is muted, so a DB
   hiccup never silences an alert someone was expecting.

   THIS route's GET has the opposite correct behavior (#1309 item 10): it is
   the only reader used by the browser (app/alerts/page.tsx), which decides
   whether to re-seed default mutes based on the response - so failing open
   here (answering as if the user had zero mutes) would make the page
   overwrite a real user's choices. It fails CLOSED instead: an error status,
   not a plausible-looking empty result. */

export async function GET(req: NextRequest) {
  const userId = await getAuthedUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db.from(T.muted_alerts).select('key').eq('user_id', userId);
    // #1309 item 10: a DB failure used to answer {muted: []} with a 200, which
    // the page couldn't tell apart from "this user genuinely has zero mutes" -
    // so it re-seeded the default mute set on top of whatever the user had
    // actually chosen. An error status lets the page treat "unknown" as
    // unknown instead of as "brand new user".
    if (error) { console.error('[alert-prefs] GET:', error.message); return NextResponse.json({ error: 'Failed to load' }, { status: 503 }); }
    /* Types muted for 1 h / 4 h from a Telegram alert's buttons (lib/alertTypeMute.ts), only the ones still running, so /alerts can say so.
       Not part of the fail-closed rule above: these never decide re-seeding, so a failed read (or the column not there yet) answers with none. */
    const typeMutes: Record<string, string> = {};
    try {
      const { data: s, error: sErr } = await db.from(T.user_settings).select('alert_type_mutes').eq('user_id', userId).maybeSingle();
      if (!sErr) {
        const all = readTypeMutes(s?.alert_type_mutes);
        for (const k of activeTypeMuteKeys(all, Date.now())) typeMutes[k] = all[k];
      }
    } catch { /* none shown */ }
    return NextResponse.json({ muted: (data ?? []).map(r => String(r.key)), typeMutes });
  } catch (e) {
    console.error('[alert-prefs] GET exception:', e instanceof Error ? e.message : String(e));
    return NextResponse.json({ error: 'Failed to load' }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const userId = await getAuthedUserId(req, true);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  let body: { key?: string; muted?: boolean; clearTypeMute?: boolean };
  const capped = await readJsonCapped(req, BODY_CAPS.alertPrefs);
  if (capped.tooLarge) return NextResponse.json({ error: 'Request body too large' }, { status: 413 });
  if (!capped.value || typeof capped.value !== 'object') return NextResponse.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
  body = capped.value as { key?: string; muted?: boolean; clearTypeMute?: boolean };
  const { key, muted, clearTypeMute } = body;
  if (!key || typeof key !== 'string' || key.length > 64) {
    return NextResponse.json({ ok: false, error: 'key required' }, { status: 400 });
  }
  try {
    const db = getSupabaseAdmin();
    /* Ending a 1 h / 4 h mute set from a Telegram alert (lib/alertTypeMute.ts). Only this user's row, only that type; the others keep their time. */
    if (clearTypeMute === true) {
      if (!isTypeMuteRuleKey(key)) return NextResponse.json({ ok: false, error: 'key required' }, { status: 400 });
      const { data: s, error: readErr } = await db.from(T.user_settings).select('alert_type_mutes').eq('user_id', userId).maybeSingle();
      if (readErr) { console.error('[alert-prefs] POST:', readErr.message); return NextResponse.json({ ok: false, error: 'Failed to update' }, { status: 500 }); }
      const left = readTypeMutes(s?.alert_type_mutes);
      delete left[key];
      const { error: writeErr } = await db.from(T.user_settings).update({ alert_type_mutes: Object.keys(left).length > 0 ? left : null }).eq('user_id', userId);
      if (writeErr) { console.error('[alert-prefs] POST:', writeErr.message); return NextResponse.json({ ok: false, error: 'Failed to update' }, { status: 500 }); }
      return NextResponse.json({ ok: true });
    }
    const res = muted
      ? await db.from(T.muted_alerts).upsert({ user_id: userId, key })
      : await db.from(T.muted_alerts).delete().eq('user_id', userId).eq('key', key);
    if (res.error) { console.error('[alert-prefs] POST:', res.error.message); return NextResponse.json({ ok: false, error: 'Failed to update' }, { status: 500 }); }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('[alert-prefs] POST exception:', e instanceof Error ? e.message : String(e));
    return NextResponse.json({ ok: false, error: 'Request failed' }, { status: 503 });
  }
}
