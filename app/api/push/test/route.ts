import { NextRequest, NextResponse } from 'next/server';
import webpush from 'web-push';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { validPushEndpoint, PUSH_SEND_TIMEOUT_MS } from '@/lib/pushEndpoint';
import { hasProFeatures } from '@/lib/entitlements';
import { fetchAuthUser } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';
import { rateLimit } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

async function getUser(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return null;
  try {
    // #1397 review: this route WRITES with the service role on the strength of the token alone, so it asks Auth (fetchAuthUser): a signed-out,
    // banned or deleted account is refused at once, not when its token expires. A deliberate user action, so the round trip is cheap.
    return await fetchAuthUser(token);
  } catch { return null; }
}

export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!rateLimit(`push-test:${user.id}`, 5, 60_000)) return NextResponse.json({ error: 'Too many requests' }, { status: 429 });

  // Signal push notifications are Pro-only (see dispatchPush in the alert
  // cron). Without this, a free user could send themselves a successful test
  // push - "push is working" - and then never receive a single real alert.
  if (!token || !(await hasProFeatures(token, user.id))) {
    return NextResponse.json({ error: 'PRO_REQUIRED', message: 'Push notifications are a Pro feature.' }, { status: 403 });
  }

  const pubKey  = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privKey = process.env.VAPID_PRIVATE_KEY;
  const email   = process.env.VAPID_EMAIL;
  if (!pubKey || !privKey || !email) {
    return NextResponse.json({ error: 'VAPID not configured' }, { status: 503 });
  }

  const admin = getSupabaseAdmin();
  const { data: subs } = await admin
    .from(T.push_subscriptions)
    .select('*')
    .eq('user_id', user.id);

  if (!subs?.length) {
    return NextResponse.json({ error: 'No subscriptions found for this user' }, { status: 404 });
  }

  webpush.setVapidDetails(email, pubKey, privKey);

  const payload = JSON.stringify({
    title: 'LiquidityHQ',
    body:  'Push notifications are working.',
    tag:   'lhq-test',
    url:   '/settings',
  });

  const expired: string[] = [];
  let delivered = 0;
  await Promise.allSettled(
    subs.map(async (sub: { endpoint: string; p256dh: string; auth: string }) => {
      /* Re-checked at SEND time, not only at subscribe time (security audit #1413): a row written before the allowlist existed, or by any other path, must still never make the server call an arbitrary URL. */
      const endpoint = validPushEndpoint(sub.endpoint);
      if (!endpoint) return;
      try {
        await webpush.sendNotification(
          { endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { timeout: PUSH_SEND_TIMEOUT_MS }
        );
        delivered++;
      } catch (err: unknown) {
        if ((err as { statusCode?: number }).statusCode === 410) expired.push(sub.endpoint);
      }
    })
  );

  if (expired.length > 0) {
    await admin.from(T.push_subscriptions).delete().in('endpoint', expired);
  }

  // 142ch: "sent" used to be answered even when no push service took the message.
  if (delivered === 0) return NextResponse.json({ ok: false, error: 'NOT_DELIVERED' }, { status: 502 });
  return NextResponse.json({ ok: true, sent: delivered });
}
