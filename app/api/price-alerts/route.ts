import { readJsonCapped, BODY_CAPS } from '@/lib/requestBody';
import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { T } from '@/lib/tables';
import { hasProFeatures } from '@/lib/entitlements';
import { ACTIVE_ALERT_CAP, PRICE_ALERT_PRUNE_AT, PRICE_ALERT_PRUNE_TO, TEXT_LIMITS, limitRefusal } from '@/lib/ownRowLimits';
import { getUserCompat } from '@/lib/authUser';
import { userClient } from '@/lib/supabase-user';
import { COINS } from '@/lib/coins';
import { bearerToken } from '@/lib/bearerToken';

export const dynamic = 'force-dynamic';

function sb(token: string) {
  return userClient(token);
}

async function getUser(token: string) {
  const { data } = await getUserCompat(token);
  return data.user ?? null;
}

export async function GET(req: NextRequest) {
  /* 401, not an empty 200. This used to answer `{ alerts: [] }` to anyone,
     which exposed nothing - the list really was empty - but it was the only
     one of the three user-data routes to do so: /api/hypotheses and
     /api/settings both 401. An unauthenticated caller receiving 200 from a
     user-data endpoint stops being harmless the moment someone adds a default
     or a shared row, and the inconsistency is exactly what makes that easy to
     miss. Found by QA's BOLA suite. Callers already handle 401 from the two
     sibling routes, and the client only requests this when signed in. */
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = await getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  /* EVERY ACTIVE ALERT, NOT THE NEWEST 100 (#1152). This read used to stop at
     `.limit(100)` while creating alerts has no cap ("Unlimited price alerts"),
     so a Pro account with more than 100 could neither see nor delete the
     older ones, which kept firing. It now pages through in PAGE-row ranges
     (PostgREST answers at most 1000 rows per request, so one plain read cannot
     return more than that either), ordered by created_at then id so a page
     boundary never skips or repeats a row.
     MAX_ALERTS is a sanity bound on one response, not a product limit:
     10,000 is far past any real account (production has none today), and
     `truncated` says so if it is ever reached instead of silently cutting. */
  /* 142cd: the last few that fired, so a fired alert does not just vanish. A deleted one has no triggered_at and is not among them. */
  if (new URL(req.url).searchParams.get('fired') === '1') {
    const { data, error } = await sb(token).from(T.price_alerts)
      .select('id, coin, target_price, direction, label, triggered_at')
      .eq('user_id', user.id).eq('active', false).not('triggered_at', 'is', null)
      .order('triggered_at', { ascending: false }).limit(5);
    if (error) return apiError('price-alerts', error);
    return NextResponse.json({ fired: data ?? [] });
  }

  const PAGE = 1000;
  const MAX_ALERTS = 10_000;
  const alerts: unknown[] = [];
  for (let from = 0; from < MAX_ALERTS; from += PAGE) {
    const { data, error } = await sb(token)
      .from(T.price_alerts)
      .select('*')
      .eq('user_id', user.id)
      .eq('active', true)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) return apiError('price-alerts', error);
    alerts.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return NextResponse.json({ alerts, truncated: false });
  }
  return NextResponse.json({ alerts, truncated: true });
}

export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = await getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Price alerts are delivered over Telegram, which the alert cron only sends
  // to Pro/trial users (checkPriceAlerts filters on proUserIds). Creation used
  // to be ungated, so a free user's alert saved successfully and then silently
  // never fired - it read as a broken feature rather than a locked one. Gate
  // creation instead, so the paywall is honest and visible up front.
  if (!(await hasProFeatures(token, user.id))) {
    return NextResponse.json({ error: 'PRO_REQUIRED', message: 'Price alerts are a Pro feature.' }, { status: 403 });
  }

  const capped = await readJsonCapped(req, BODY_CAPS.priceAlerts);
  if (capped.tooLarge) return NextResponse.json({ error: 'Request body too large' }, { status: 413 });
  const body = capped.value as Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'INVALID_INPUT', message: 'Send a JSON body.' }, { status: 400 });
  const { coin, target_price, direction, label } = body;
  if (!coin || !target_price || !direction)
    return NextResponse.json({ error: 'coin, target_price, direction required' }, { status: 400 });
  /* AN ALERT ON A COIN THE CRON DOES NOT PRICE CAN NEVER FIRE. The alert cron reads prices from the curated maps
     (COINS: fetchSpotPrices and bybitMarketForCoin in app/api/telegram/alert/route.ts), so for any other coin the
     price is unknown and the alert sits armed forever. Creation used to accept any string, which let the Arena save
     one for a coin it offers but the cron never reads - a silent failure, the same shape as the free-tier case above.
     Refused here with the reason, and the Arena disables the button with the same sentence. EXACT membership: the
     cron looks the coin up by its id as stored, so a differently-cased id would also never fire. */
  if (typeof coin !== 'string' || !(COINS as string[]).includes(coin)) {
    return NextResponse.json({ error: 'COIN_NOT_COVERED', message: 'Price alerts cover the main coins only.' }, { status: 400 });
  }
  // #1632 M9: the same limits the database enforces (migration 20261021e), said first so the user gets a clear message.
  if (label != null && (typeof label !== 'string' || label.length > TEXT_LIMITS.alertLabel)) {
    return NextResponse.json({ error: 'TOO_LONG', message: `The note can be at most ${TEXT_LIMITS.alertLabel} characters.` }, { status: 400 });
  }
  /* direction is above | below and the price a positive number (#1413): anything else used to reach the insert, where NaN or a free string could be stored and never fire. */
  if (direction !== 'above' && direction !== 'below') return NextResponse.json({ error: 'INVALID_INPUT', message: 'direction must be above or below.' }, { status: 400 });
  const targetNum = typeof target_price === 'number' ? target_price : parseFloat(String(target_price));
  if (!Number.isFinite(targetNum) || targetNum <= 0) return NextResponse.json({ error: 'INVALID_INPUT', message: 'target_price must be a positive number.' }, { status: 400 });
  const { count: activeCount, error: countErr } = await sb(token).from(T.price_alerts)
    .select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('active', true);
  if (countErr) return apiError('price-alerts', countErr);
  if ((activeCount ?? 0) >= ACTIVE_ALERT_CAP) {
    return NextResponse.json({ error: 'ALERT_LIMIT', message: `You can have up to ${ACTIVE_ALERT_CAP} active price alerts. Delete one to add another.` }, { status: 400 });
  }
  // Old switched-off alerts are pruned before they can reach the database's total row cap (lib/ownRowLimits.ts). Best effort: a failure here
  // only means the prune waits for the next new alert.
  const { count: totalCount } = await sb(token).from(T.price_alerts)
    .select('id', { count: 'exact', head: true }).eq('user_id', user.id);
  if ((totalCount ?? 0) >= PRICE_ALERT_PRUNE_AT) {
    const { data: oldest } = await sb(token).from(T.price_alerts)
      .select('id').eq('user_id', user.id).eq('active', false)
      .order('created_at', { ascending: true }).limit((totalCount ?? 0) - PRICE_ALERT_PRUNE_TO);
    if (oldest?.length) await sb(token).from(T.price_alerts).delete().eq('user_id', user.id).in('id', oldest.map(r => r.id));
  }

  const { data, error } = await sb(token)
    .from(T.price_alerts)
    .insert({ coin, target_price: targetNum, direction, label: label ?? '', user_id: user.id })
    .select()
    .single();

  if (error) {
    const refusal = limitRefusal(error);
    if (refusal) return NextResponse.json({ error: refusal.error, message: refusal.message }, { status: refusal.status });
    return apiError('price-alerts', error);
  }
  return NextResponse.json({ alert: data });
}

export async function PATCH(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = await getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Same gate as POST: editing an alert is using the feature, so a free user
  // reactivating or re-pointing an old alert would otherwise walk straight
  // around the creation paywall. GET and DELETE stay open on purpose - reading
  // and removing your OWN rows is not the paid feature, and blocking DELETE
  // would trap a lapsed trial user with alerts they cannot clear.
  if (!(await hasProFeatures(token, user.id))) {
    return NextResponse.json({ error: 'PRO_REQUIRED', message: 'Price alerts are a Pro feature.' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const capped = await readJsonCapped(req, BODY_CAPS.priceAlerts);
  if (capped.tooLarge) return NextResponse.json({ error: 'Request body too large' }, { status: 413 });
  const body = capped.value as Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'INVALID_INPUT', message: 'Send a JSON body.' }, { status: 400 });
  /* THE UNDO OF A DELETE (PM, 2026-12-26). The page sends the delete at once (DELETE only marks the row inactive) and its Undo asks for the row back here: only the caller's own
     row, only one that was deleted (inactive) and never fired (a fired alert is history, not undone), and only under the active-alert cap, all in the same UPDATE. Anything else
     is 409 and the alert stays deleted. */
  if (body.restore === true) {
    const { count: activeNow, error: capErr } = await sb(token).from(T.price_alerts)
      .select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('active', true);
    if (capErr) return apiError('price-alerts', capErr);
    if ((activeNow ?? 0) >= ACTIVE_ALERT_CAP) return NextResponse.json({ ok: false, error: 'ALERT_LIMIT', message: `You can have up to ${ACTIVE_ALERT_CAP} active price alerts. Delete one to add another.` }, { status: 409 });
    /* ARMED AGAIN FROM THE UNDO, like an edit (B5): created_at moves to now, so a 1-minute wick that crossed the level while the alert was away does not fire it on the next run.
       A live price that is past the level when the run looks fires it, as it would a new alert set there. */
    const { data: back, error: backErr } = await sb(token).from(T.price_alerts)
      .update({ active: true, created_at: new Date().toISOString() })
      .eq('id', id).eq('user_id', user.id).eq('active', false).is('triggered_at', null)
      .in('coin', COINS as string[])   // a coin the alert run no longer covers was switched off by the run itself (active false, no triggered_at): not brought back (PM)
      .select('id');
    if (backErr) {
      const refusal = limitRefusal(backErr);
      if (refusal) return NextResponse.json({ ok: false, error: refusal.error, message: refusal.message }, { status: 409 });
      return apiError('price-alerts', backErr);
    }
    if (!back?.length) return NextResponse.json({ ok: false, error: 'NOT_RESTORABLE' }, { status: 409 });
    return NextResponse.json({ ok: true });
  }
  const patch: Record<string, unknown> = {};
  if (body.target_price !== undefined) {
    const n = typeof body.target_price === 'number' ? body.target_price : parseFloat(String(body.target_price));
    if (!Number.isFinite(n) || n <= 0) return NextResponse.json({ error: 'INVALID_INPUT', message: 'target_price must be a positive number.' }, { status: 400 });
    patch.target_price = n;
  }
  if (body.direction !== undefined) {
    if (body.direction !== 'above' && body.direction !== 'below') return NextResponse.json({ error: 'INVALID_INPUT', message: 'direction must be above or below.' }, { status: 400 });
    patch.direction = body.direction;
  }
  // The note can be edited too (142cc), under the same limit as at creation. A note alone does not re-arm the alert.
  if (body.label !== undefined) {
    if (typeof body.label !== 'string' || body.label.length > TEXT_LIMITS.alertLabel) return NextResponse.json({ error: 'TOO_LONG', message: `The note can be at most ${TEXT_LIMITS.alertLabel} characters.` }, { status: 400 });
    patch.label = body.label;
  }
  if (Object.keys(patch).length === 0) return NextResponse.json({ error: 'nothing to update' }, { status: 400 });
  /* AN EDITED ALERT IS ARMED AGAIN FROM THE EDIT (B5). The evaluator treats created_at as "set after": a wick from before the alert was set must not fire it. Editing the target or direction changes what the alert is, so a
     1-minute candle that touched the NEW level before the edit must not fire it either. */
  if (patch.target_price !== undefined || patch.direction !== undefined) patch.created_at = new Date().toISOString();
  /* AN ALERT THAT FIRED WHILE IT WAS BEING EDITED IS SET AGAIN AT ITS NEW LEVEL (code review, PM 2 Jan 2027). A new target or direction is a new alert, so a
     fired one (inactive, with a triggered_at) is armed again, under the same active-alert cap as a new one. It used to answer 200 and stay off, while the page
     and the chart showed it as set. A note alone does not re-arm it (it stays in what fired). */
  if (patch.created_at !== undefined) {
    const { data: row, error: rowErr } = await sb(token).from(T.price_alerts).select('active, triggered_at').eq('id', id).eq('user_id', user.id).maybeSingle();
    if (rowErr) return apiError('price-alerts', rowErr);
    if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (!row.active && row.triggered_at) {
      const { count: activeNow, error: capErr } = await sb(token).from(T.price_alerts)
        .select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('active', true);
      if (capErr) return apiError('price-alerts', capErr);
      if ((activeNow ?? 0) >= ACTIVE_ALERT_CAP) return NextResponse.json({ error: 'ALERT_LIMIT', message: `You can have up to ${ACTIVE_ALERT_CAP} active price alerts. Delete one to add another.` }, { status: 400 });
      patch.active = true;
      patch.triggered_at = null;
    }
  }

  /* maybeSingle, not single - see the same fix in app/api/hypotheses/[id].
     .eq('user_id') is the ownership filter, so patching someone else's alert
     matches zero rows, and single() reported that as PGRST116 which apiError
     turned into a 500. Authorization denials were indistinguishable from server
     faults in the logs. */
  const { data, error } = await sb(token)
    .from(T.price_alerts)
    .update(patch)
    .eq('id', id)
    .eq('user_id', user.id)
    .select()
    .maybeSingle();

  if (error) {
    const refusal = limitRefusal(error);   // the database's own cap, for an alert armed again at the same moment as another one
    if (refusal) return NextResponse.json({ error: refusal.error, message: refusal.message }, { status: refusal.status });
    return apiError('price-alerts', error);
  }
  // 404 rather than 403 so the response is not an existence oracle for ids.
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ alert: data });
}

export async function DELETE(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const user = await getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  /* .select() so we can tell "deactivated a row" from "matched nothing".
     Without it this answered `{ ok: true }` to a delete aimed at someone else's
     alert, having changed nothing - Supabase reports success for an UPDATE that
     matches zero rows. Never a security hole, and QA's suite proved the row
     survives, but "ok" for a no-op is the same ambiguity as the 500 above, just
     pointing the other way. Not flagged as a defect; fixed for consistency with
     PATCH so both say what actually happened. */
  const { data, error } = await sb(token)
    .from(T.price_alerts)
    .update({ active: false })
    .eq('id', id)
    .eq('user_id', user.id) // ownership check - prevents deleting other users' alerts
    .select('id');

  if (error) return apiError('price-alerts', error);
  if (!data?.length) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
