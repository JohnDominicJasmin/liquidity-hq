import { writeAdminAudit } from '@/lib/adminAudit';
import { NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { withOwner } from '@/lib/admin-auth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { readJsonCapped } from '@/lib/requestBody';

export const dynamic = 'force-dynamic';

type ConfigKey = 'maintenance_mode' | 'announcement_banner' | 'feature_flags';
const VALID_KEYS: ConfigKey[] = ['maintenance_mode', 'announcement_banner', 'feature_flags'];

// GET /api/ops/config - current values for the /ops/config form, plus the last
// 10 banner saves (from admin_audit_log) so the page can show which banner is
// live vs a past/replaced one. There's nothing admin-only in the values
// themselves, only in who may change them (see PATCH below).
export const GET = withOwner(async () => {
  const admin = getSupabaseAdmin();
  const [configRes, historyRes] = await Promise.all([
    admin.from(T.app_config).select('key, value').in('key', VALID_KEYS),
    admin.from(T.admin_audit_log)
      .select('actor_email, detail, created_at')
      .eq('action', 'config_announcement_banner')
      .order('created_at', { ascending: false })
      .limit(10),
  ]);
  if (configRes.error) return NextResponse.json({ error: configRes.error.message }, { status: 500 });

  const byKey = Object.fromEntries((configRes.data ?? []).map(r => [r.key, r.value]));
  return NextResponse.json({
    maintenance_mode: byKey.maintenance_mode ?? { enabled: false },
    announcement_banner: byKey.announcement_banner ?? { text: '', link: null, expiresAt: null },
    // Merged rather than substituted: the stored row predates newer flags, so
    // `?? defaults` only helped when the row was missing entirely and left any
    // flag added later undefined in the UI. Defaults mirror lib/featureFlags.ts
    // exactly - the pre-existing kill switches default ON, structure_alerts
    // defaults OFF because it turns a feature on rather than killing one.
    feature_flags: {
      grok: true, telegram: true, signups: true, structure_alerts: false,
      ...(byKey.feature_flags ?? {}),
    },
    banner_history: (historyRes.data ?? []).map(r => ({
      value: r.detail?.value ?? {},
      actor_email: r.actor_email,
      created_at: r.created_at,
    })),
  });
});

// PATCH /api/ops/config - owner-only. Body: { key, value }. Upserts a single
// app_config row. Public /api/config picks it up within its 15s cache TTL -
// a few seconds of staleness is fine for maintenance mode / a banner, not
// worth a cross-route cache-invalidation mechanism for this.
export const PATCH = withOwner(async (req, { user }) => {
  const body = ((await readJsonCapped(req, 65_536)).value ?? {}) as Record<string, unknown>;
  const key = body.key as ConfigKey;
  if (!VALID_KEYS.includes(key)) {
    return NextResponse.json({ error: 'Unknown config key.' }, { status: 400 });
  }
  const value = body.value;
  if (typeof value !== 'object' || value === null) {
    return NextResponse.json({ error: 'value must be an object.' }, { status: 400 });
  }
  // feature_flags is read back by a Postgres function, not just by app code:
  // hook_restrict_signup_velocity casts value->>'signups' to boolean on every
  // single signup. A non-boolean here ("yes", 1) makes that cast raise, the
  // Before-User-Created hook errors, and account creation stops dead for
  // everyone until someone thinks to look at this row. Reject the wrong shape
  // at the boundary rather than storing a value that breaks signups.
  if (key === 'feature_flags') {
    const bad = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => typeof v !== 'boolean')
      .map(([k]) => k);
    if (bad.length) {
      return NextResponse.json(
        { error: `Feature flags must be true or false. Not valid: ${bad.join(', ')}.` },
        { status: 400 },
      );
    }
  }

  const admin = getSupabaseAdmin();
  const { data: prev } = await admin.from(T.app_config).select('value').eq('key', key).maybeSingle();
  const { error } = await admin.from(T.app_config).upsert(
    { key, value, updated_by: user.email, updated_at: new Date().toISOString() },
    { onConflict: 'key' },
  );
  if (error) return apiError('ops/config', error);

  const logged = await writeAdminAudit(admin, { actor_email: user.email, action: `config_${key}`, detail: { value, previous: prev?.value ?? null } });

  return NextResponse.json({ ok: true, auditLogged: logged });
});
