import { NextRequest, NextResponse } from 'next/server';
import { T } from '@/lib/tables';
import { hasProFeatures } from '@/lib/entitlements';
import { rateLimit } from '@/lib/rateLimit';
import { getUserCompat } from '@/lib/authUser';
import { userClient } from '@/lib/supabase-user';
import { bearerToken } from '@/lib/bearerToken';
import { localizeTelegram, tgLocaleOf, tgDateLocale } from '@/lib/telegramI18n';
import { tgLabelsFor } from '@/lib/telegramLabels';

export const dynamic = 'force-dynamic';

function makeSb(token: string) {
  return userClient(token);
}

export async function GET(req: NextRequest) {
  // The server-config check used to live HERE, above the auth check, and
  // answered 200. So on any environment without TELEGRAM_BOT_TOKEN this route
  // was both unauthenticated and successful-looking, and an anonymous caller
  // could learn whether the server had a bot configured. It now sits below the
  // entitlement gate - see there.
  //
  // Production has the variable set, so it never fired there. It fired on CI
  // and on staging until 2026-08-08 - the environments we test on, behaving
  // differently from the one we ship.

  // Previously an anonymous caller (no Authorization header at all) fell
  // through to the global TELEGRAM_CHAT_ID env var below with no auth check
  // and no rate limit - anyone could spam the owner's real Telegram chat on
  // demand. Auth is now mandatory before any send can happen.
  const userToken = bearerToken(req.headers);
  if (!userToken) return NextResponse.json({ ok: false, error: 'Sign in required' }, { status: 401 });

  const sb = makeSb(userToken);
  const { data: { user } } = await getUserCompat(userToken); // #1397: verified locally
  if (!user) return NextResponse.json({ ok: false, error: 'Sign in required' }, { status: 401 });

  if (!rateLimit(`telegram-test:${user.id}`, 5, 60_000)) {
    return NextResponse.json({ ok: false, error: 'Rate limit exceeded' }, { status: 429 });
  }

  // Telegram alerts are Pro-only - don't send a reassuring "connected!"
  // message to a free user whose real alerts will never arrive.
  // Uses hasProFeatures, not getUserRole: a trial user has role='free' but IS
  // entitled to Pro features, and the old `role !== 'pro'` check locked them
  // out of testing a connection the alert cron would then happily deliver to.
  // Also returns a real 403 - it used to answer 200 with an error body, so any
  // caller checking res.ok read the rejection as success.
  if (!(await hasProFeatures(userToken, user.id))) {
    return NextResponse.json(
      { ok: false, error: 'PRO_REQUIRED', message: 'Telegram alerts are a Pro feature.' },
      { status: 403 },
    );
  }

  // Entitlement outranks server state: a free user is told they are not
  // entitled, not what this server does or does not have configured.
  // 503 matches push/test:34, which does the same thing for missing VAPID keys.
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    return NextResponse.json(
      { ok: false, error: 'Bot not configured on server' },
      { status: 503 },
    );
  }

  const { data: settingsData } = await sb
    .from(T.user_settings)
    .select('telegram_chat_id, language, timezone')
    .eq('user_id', user.id)
    .maybeSingle();
  const lang = tgLocaleOf(settingsData?.language as string | null | undefined);
  /* NO FALLBACK TO A GLOBAL CHAT (security audit #1413, S5). This used to fall back to TELEGRAM_CHAT_ID, the owner's own chat, for a Pro user who had not linked Telegram: their
     test message landed in the owner's chat. Not linked is the 409 below, never someone else's chat. */
  const chatId = settingsData?.telegram_chat_id?.trim() || null;

  // 409, not 400: the request is well-formed and authorised. What is not ready
  // is the caller's own account state - they have not connected Telegram yet -
  // and 400 would tell them they sent something wrong when they did not.
  if (!chatId) {
    return NextResponse.json(
      { ok: false, error: 'No Chat ID configured. Connect Telegram first.' },
      { status: 409 },
    );
  }

  /* THE READER'S OWN ZONE (path 15): this stamped UTC for everyone; the test alert already used the saved zone. UTC, said so, when none is saved or the stored name is bad. */
  const zone = (settingsData?.timezone as string | null | undefined) || null;
  const fmtAt = (timeZone: string) => new Date().toLocaleString(tgDateLocale(lang), { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', day: 'numeric', month: 'short', timeZoneName: 'short' });
  let now: string;
  try { now = zone ? fmtAt(zone) : `${fmtAt('UTC').replace(/ UTC$/, '')} UTC`; } catch { now = `${fmtAt('UTC').replace(/ UTC$/, '')} UTC`; }

  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      parse_mode: 'HTML',
      text: localizeTelegram(
        `✅ <b>LiquidityHQ connected!</b>\n\n` +
        `Telegram alerts are working. What reaches you depends on the switches on your Alerts page.\n\n` +
        `<i>⏰ ${now}</i>`,
        lang, await tgLabelsFor(lang)),   // in the reader's saved language (English when none or unreadable), like the test alert
    }),
    signal: AbortSignal.timeout(10_000),
  });

  const data = await res.json();
  // 502: Telegram rejected the send. Nothing the caller did and nothing they
  // can fix, so it must not read as success to anything checking the status.
  if (!data.ok) {
    return NextResponse.json({ ok: false, error: data.description }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
