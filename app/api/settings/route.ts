import { readJsonCapped, BODY_CAPS } from '@/lib/requestBody';
import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { T } from '@/lib/tables';
import { shouldAcceptFieldWrite } from '@/lib/settingsFieldConcurrency';
import { getUserCompat } from '@/lib/authUser';
import { userClient } from '@/lib/supabase-user';
import { STRATEGY_IDS } from '@/lib/strategies';
import { clampThreshold, isThresholdField } from '@/lib/alertThresholdRanges';
import { invalidStrategyParams } from '@/lib/strategyParamRange';
import { isValidSummaryHour } from '@/lib/dailySummaryPrefs';
import { isValidSoundPrefs } from '@/lib/arenaSoundPrefs';
import { bearerToken } from '@/lib/bearerToken';

function sb(token: string) {
  return userClient(token);
}

async function getUser(token: string) {
  const { data } = await getUserCompat(token);
  return data.user ?? null;
}

// Ask Intl whether it recognises the zone - it throws RangeError on anything
// that isn't a real IANA name. Cheaper and more honest than maintaining a
// hardcoded list that would go stale as zones are added or renamed.
function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/* A snooze end: an ISO time with a zone, a REAL calendar time (2026-02-30 is refused, not rolled to 2 March by Date.parse; the timestamptz column
   would refuse it with a 500), and no more than SNOOZE_MAX_MS ahead. A past time is accepted and simply means not snoozed. */
const SNOOZE_MAX_MS = 7 * 24 * 60 * 60 * 1000;
function isSnoozeTime(v: unknown, nowMs: number): boolean {
  if (typeof v !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|([+-])(\d{2}):(\d{2}))$/.exec(v);
  if (!m) return false;
  const [y, mo, d, h, mi, sec] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? '0'].map(Number);
  const local = new Date(Date.UTC(y, mo - 1, d, h, mi, sec));
  if (local.getUTCFullYear() !== y || local.getUTCMonth() !== mo - 1 || local.getUTCDate() !== d || local.getUTCHours() !== h || local.getUTCMinutes() !== mi || local.getUTCSeconds() !== sec) return false;
  if (m[7] !== 'Z' && (Number(m[9]) > 14 || Number(m[10]) > 59)) return false;
  const t = Date.parse(v);
  return Number.isFinite(t) && t <= nowMs + SNOOZE_MAX_MS;
}

// GET - return current settings row (or null if not yet saved)
export async function GET(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const user = await getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data, error } = await sb(token)
    .from(T.user_settings)
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) return apiError('settings', error);
  return NextResponse.json({ settings: data });
}

// PATCH - upsert settings (only the fields sent)
export async function PATCH(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const user = await getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const capped = await readJsonCapped(req, BODY_CAPS.settings);
  if (capped.tooLarge) return NextResponse.json({ error: 'Request body too large' }, { status: 413 });
  if (!capped.value || typeof capped.value !== 'object' || Array.isArray(capped.value)) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  const body = capped.value as Record<string, unknown>;

  // Sanitize - only allow known fields through
  const ALLOWED = [
    'account_size', 'account_range', 'risk_pct', 'default_coin', 'default_tf',
    'fr_threshold', 'fng_fear', 'fng_greed', 'rsi_ob', 'rsi_os', 'squeeze_threshold',
    'anti_chop_enabled',

    'beginner_mode', 'trading_experience', 'trading_style', 'how_heard', 'watchlist',
    'display_name', 'country', 'trading_challenge', 'language',
    'timezone',
    'strategy_selection', 'strategy_params', 'arena_strategy', 'strategy_chips',
    'arena_sound',
    'alert_quiet_start', 'alert_quiet_end', 'alert_snooze_until', 'alert_paused',
    'daily_summary_hour',
    'arena_sound_prefs',
  ];
  const payload: Record<string, unknown> = {};
  for (const key of ALLOWED) {
    if (key in body) payload[key] = body[key];
  }
  /* A KEY THE ROUTE DOES NOT STORE IS SAID, NOT DROPPED (path 11 hunt): it used to vanish from the answer, so the page showed "Saved" for a field that was never written. Every key the body carries that is not on the
     list (and is not the request's own `knownAsOf`) is returned in `rejected`, and the page then reads it as a refused write. */
  const dropped = Object.keys(body).filter(k => k !== 'knownAsOf' && !ALLOWED.includes(k));
  // #1202: the client's own last-known server timestamp per field it's
  // writing - present only for a field this client has previously read a
  // confirmed value for. Absent (or missing an entry) means "I have never
  // synced this field," which the accept rule below treats as a real
  // conflict risk, not a free pass - see that rule's own comment for why.
  const knownAsOfRaw = body.knownAsOf;
  const knownAsOf: Record<string, string> = (knownAsOfRaw && typeof knownAsOfRaw === 'object' && !Array.isArray(knownAsOfRaw))
    ? Object.fromEntries(Object.entries(knownAsOfRaw as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string'))
    : {};

  // timezone is written automatically by components/TimezoneSync.tsx from
  // Intl, not typed by a user, but it still arrives over a PATCH a client
  // controls - and it is later handed to toLocaleString() as a timeZone in the
  // Telegram alert cron. Reject anything that isn't a real IANA zone rather
  // than storing a value that would throw (or silently degrade every alert for
  // that user) later, far from here.
  if ('timezone' in payload) {
    const tz = payload.timezone;
    if (tz === null || tz === '') {
      payload.timezone = null;
    } else if (typeof tz !== 'string' || !isValidTimeZone(tz)) {
      return NextResponse.json({ error: 'Invalid timezone' }, { status: 400 });
    }
  }

  // arena_sound is a tri-state (null = never asked): refuse anything else rather than store a string a client invented.
  if ('arena_sound' in payload && payload.arena_sound !== null && typeof payload.arena_sound !== 'boolean') {
    return NextResponse.json({ error: 'Invalid arena_sound' }, { status: 400 });
  }
  // The sound picker's object is checked field by field (lib/arenaSoundPrefs.ts): a known sound id, volume 0-1, three booleans, nothing else.
  if ('arena_sound_prefs' in payload && !isValidSoundPrefs(payload.arena_sound_prefs)) {
    return NextResponse.json({ error: 'Invalid arena_sound_prefs' }, { status: 400 });
  }

  // Telegram alert controls: hours are whole numbers 0-23 or null, snooze is an ISO time or null, paused is a boolean or null. Anything else is refused,
  // because the alert cron reads these to decide whether to send (lib/alertQuiet.ts).
  for (const k of ['alert_quiet_start', 'alert_quiet_end'] as const) {
    const v = payload[k];
    if (k in payload && v !== null && !(typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 23)) {
      return NextResponse.json({ error: `Invalid ${k}` }, { status: 400 });
    }
  }
  // Quiet hours are a pair: both set or both off, in the same request. One alone would be stored as a window the cron ignores.
  if ('alert_quiet_start' in payload || 'alert_quiet_end' in payload) {
    if (!('alert_quiet_start' in payload) || !('alert_quiet_end' in payload) || (payload.alert_quiet_start === null) !== (payload.alert_quiet_end === null)) {
      return NextResponse.json({ error: 'Invalid alert_quiet_start/alert_quiet_end: set both or neither' }, { status: 400 });
    }
  }
  if ('alert_snooze_until' in payload) {
    const v = payload.alert_snooze_until;
    if (v !== null && !isSnoozeTime(v, Date.now())) return NextResponse.json({ error: 'Invalid alert_snooze_until' }, { status: 400 });
  }
  if ('alert_paused' in payload && payload.alert_paused !== null && typeof payload.alert_paused !== 'boolean') {
    return NextResponse.json({ error: 'Invalid alert_paused' }, { status: 400 });
  }
  // daily_summary_hour: a whole hour 0-23, or null for the default (07:00). Anything else is refused.
  if ('daily_summary_hour' in payload && !isValidSummaryHour(payload.daily_summary_hour)) {
    return NextResponse.json({ error: 'Invalid daily_summary_hour' }, { status: 400 });
  }

  // strategy_selection/strategy_params are jsonb - reject anything that isn't
  // the shape app/arena/page.tsx actually produces, rather than storing
  // garbage that would later crash StrategyPanel/useEMAStrategy on read.
  if ('strategy_selection' in payload) {
    const sel = payload.strategy_selection;
    if (sel !== null && !(Array.isArray(sel) && sel.every(v => typeof v === 'string'))) {
      return NextResponse.json({ error: 'Invalid strategy_selection' }, { status: 400 });
    }
  }
  /* Row 243: null, or exactly { added: string[], replaced: string[] } (lib/strategyChips.ts) - the shape the Arena writes, nothing else stored. */
  if ('strategy_chips' in payload) {
    const v = payload.strategy_chips;
    const list = (x: unknown) => Array.isArray(x) && x.length <= 20 && x.every(s => typeof s === 'string' && s.length <= 40);
    const ok = v === null || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).every(k => k === 'added' || k === 'replaced')
      && list((v as Record<string, unknown>).added) && list((v as Record<string, unknown>).replaced));
    if (!ok) return NextResponse.json({ error: 'Invalid strategy_chips' }, { status: 400 });
  }
  if ('arena_strategy' in payload) {
    const a = payload.arena_strategy;
    if (a !== null && !(typeof a === 'string' && STRATEGY_IDS.has(a))) {
      return NextResponse.json({ error: 'Invalid arena_strategy' }, { status: 400 });
    }
  }
  if ('strategy_params' in payload) {
    const p = payload.strategy_params;
    const isPlainObject = (v: unknown): v is Record<string, unknown> =>
      typeof v === 'object' && v !== null && !Array.isArray(v);
    const valid = p === null || (isPlainObject(p) && Object.values(p).every(isPlainObject));
    if (!valid) {
      return NextResponse.json({ error: 'Invalid strategy_params' }, { status: 400 });
    }
    /* Every number the registry knows must be inside its range (lib/strategyParamRange.ts): SMA length 0, -5 or 4001, an empty field and a Bollinger std dev
       of 51 used to be saved as typed. Refused with the setting named, and nothing of strategy_params is written, so the last good values stay. The page
       itself only sends a value inside the range (the box holds a half-typed one back), so this refusal is for anything else that calls the route. */
    if (p !== null) {
      const bad = invalidStrategyParams(p as Record<string, unknown>);
      if (bad.length > 0) {
        return NextResponse.json({ error: 'Invalid strategy_params', rejected: bad.map(b => ({ key: `${b.indicator}.${b.key}`, reason: 'out_of_range', min: b.min, max: b.max })) }, { status: 400 });
      }
    }
  }

  /* Notification thresholds: brought inside the range the Settings field offers (lib/alertThresholdRanges.ts), so a stored value is always one
     the alert checks can reach; a squeeze threshold above 80 never fired. Clamped rather than refused: the page saves while the user types, and a
     refusal would keep a half-typed value unsaved and retried. Anything that is not a number is refused. */
  for (const key of Object.keys(payload)) {
    if (!isThresholdField(key)) continue;
    const v = clampThreshold(key, payload[key]);
    if (v === null) return NextResponse.json({ error: `Invalid ${key}` }, { status: 400 });
    payload[key] = v;
  }

  /* The account size range picked at setup (never a dollar figure): one of the four ranges, or null. */
  if ('account_range' in payload && payload.account_range !== null && !['1k5k', '5k25k', '25k100k', '100kplus'].includes(String(payload.account_range))) {
    return NextResponse.json({ error: 'Invalid account_range' }, { status: 400 });
  }

  const client = sb(token);

  /* #1202: per-field optimistic concurrency. Read-then-write, not a single
   * atomic UPDATE - a genuinely simultaneous write to the SAME field from two
   * devices in the same instant has a small residual race. Accepted trade,
   * named on the issue: this is personal settings, not financial data, and
   * the baseline before this existed was ZERO arbitration. Full serializable
   * correctness would need per-field row locking or a stored procedure -
   * only worth it if this race is shown to actually bite in practice.
   *
   * ACCEPT RULE lives in shouldAcceptFieldWrite (lib/settingsFieldConcurrency.ts)
   * - extracted so QA can test it directly (#1223) rather than only through
   * one live two-device pass. See that file's own comment for the rule
   * itself and the correction PM/DevOps made to my first draft. */
  const { data: existing, error: readError } = await client
    .from(T.user_settings)
    .select('field_updated_at')
    .eq('user_id', user.id)
    .maybeSingle();
  /* A FAILED READ IS NOT "NO TIMESTAMPS" (code review, PM 2 Jan 2027): taken as empty, every field was accepted, so an old device's value won
     over a newer one, and the write replaced field_updated_at with this request's fields alone, wiping the time of every other field. The save
     answers the same retryable error as a failed write; the client tries again and keeps the person's change (components/SettingsProvider.tsx). */
  if (readError) return apiError('settings', readError);
  const serverTimestamps = (existing?.field_updated_at ?? {}) as Record<string, string>;

  const accepted: string[] = [];
  const rejected: string[] = [];
  const nowIso = new Date().toISOString();
  const acceptedPayload: Record<string, unknown> = {};
  const newFieldTimestamps: Record<string, string> = { ...serverTimestamps };

  for (const key of Object.keys(payload)) {
    const accept = shouldAcceptFieldWrite(serverTimestamps[key], knownAsOf[key]);
    if (accept) {
      accepted.push(key);
      acceptedPayload[key] = payload[key];
      newFieldTimestamps[key] = nowIso;
    } else {
      rejected.push(key);
    }
  }

  if (accepted.length === 0) {
    // Nothing this request contributed was real - every field lost to a
    // fresher confirmed write elsewhere. Skip the write entirely (including
    // the whole-row updated_at) rather than touching the row for no reason.
    const { data } = await client.from(T.user_settings).select('*').eq('user_id', user.id).maybeSingle();
    return NextResponse.json({ ok: true, accepted, rejected: [...rejected, ...dropped], settings: data });
  }

  let { error } = await client
    .from(T.user_settings)
    .upsert(
      { user_id: user.id, updated_at: nowIso, field_updated_at: newFieldTimestamps, ...acceptedPayload },
      { onConflict: 'user_id' },
    );

  /* A deploy that lands before the column and its grant (migration 20261214t) loses only the range, never the save: the write is tried again without it, and if that fails too its error is the one reported. */
  /* ONLY FOR A MISSING COLUMN OR GRANT (code review, PM 2 Jan 2027): any failed write used to be tried again without the range, so an unrelated failure that passed on
     the second try saved everything but the range while the answer said it was saved. PGRST204 is PostgREST's "column not in the schema cache", 42703 Postgres's
     undefined column, 42501 a missing grant. A range left out is answered as not saved (rejected), never as accepted. */
  const rangeNotStorable = (e: { code?: string } | null) => !!e && (e.code === 'PGRST204' || e.code === '42703' || e.code === '42501');
  let rangeDropped = false;
  if (error && 'account_range' in acceptedPayload && rangeNotStorable(error)) {   // a missing column or a missing grant: either way the range is not worth failing the save for
    rangeDropped = true;
    const { account_range: _dropped, ...rest } = acceptedPayload;
    const { account_range: _ts, ...tsRest } = newFieldTimestamps;
    void _dropped; void _ts;
    ({ error } = await client.from(T.user_settings).upsert(
      { user_id: user.id, updated_at: nowIso, field_updated_at: tsRest, ...rest },
      { onConflict: 'user_id' },
    ));
  }

  if (error) return apiError('settings', error);

  const { data } = await client.from(T.user_settings).select('*').eq('user_id', user.id).maybeSingle();
  const acceptedNow = rangeDropped ? accepted.filter(k => k !== 'account_range') : accepted;
  return NextResponse.json({ ok: true, accepted: acceptedNow, rejected: [...rejected, ...(rangeDropped ? ['account_range'] : []), ...dropped], settings: data });
}
