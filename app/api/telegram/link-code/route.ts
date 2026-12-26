import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { rateLimit } from '@/lib/rateLimit';
import { T } from '@/lib/tables';
import { makeLinkCode } from '@/lib/telegramLinkCode';
import { fetchAuthUser } from '@/lib/authUser';
import { bearerToken } from '@/lib/bearerToken';
import { readJsonCapped, BODY_CAPS } from '@/lib/requestBody';
import { getEntitlementStatus } from '@/lib/entitlements';
import { sealRestore, openRestore, chatRevokedSince, chatLinkedToSince, spendRestore } from '@/lib/telegramRestore';

export const dynamic = 'force-dynamic';

// Issues a one-time code the user sends to the bot to prove they control a
// Telegram chat. See supabase/migrations/20260807j for why this exists: the
// chat ID used to be accepted from a client PATCH, so anyone could point their
// alerts at a stranger's phone. Code generation lives in lib/telegramLinkCode.ts.
const TTL_MS = 10 * 60_000;

// Resolved from Telegram rather than read from an env var. TELEGRAM_BOT_USERNAME
// is not set on any environment, so requiring it would have meant the one-tap
// deep link silently never appeared and every user fell back to typing a code -
// a config step nobody would know was missing. getMe already returns it, and
// the token is right here. Cached for the process lifetime because a bot's
// username effectively never changes, and this sits on a user-facing click.
let cachedUsername: string | null = null;
async function getBotUsername(): Promise<string> {
  if (cachedUsername !== null) return cachedUsername;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return (cachedUsername = '');
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
      cache: 'no-store', signal: AbortSignal.timeout(7_000),
    });
    const d = await r.json() as { ok: boolean; result?: { username?: string } };
    // Don't cache a failure - a transient Telegram blip should not disable the
    // deep link until the next deploy.
    if (!d.ok || !d.result?.username) return '';
    return (cachedUsername = d.result.username);
  } catch {
    return '';
  }
}

export async function POST(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // #1397 review: this route WRITES with the service role on the strength of the token alone, so it asks Auth (fetchAuthUser): a signed-out,
  // banned or deleted account is refused at once, not when its token expires. A deliberate user action, so the round trip is cheap.
  const auth = { user: await fetchAuthUser(token) };
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Per-user, not per-IP: the expensive thing to protect is the codes table,
  // and the caller is always authenticated here.
  if (!rateLimit(`tg-link-code:${auth.user.id}`, 5, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  /* TELEGRAM ALERTS ARE PRO (path 18): the page locks Connect Telegram for Free, and the server says the same. Before this a Free account could be linked by a direct call (nothing was
     ever sent to it: the alert cron sends to Pro only), so the lock was the only gate. A trial counts as Pro here, as everywhere else for features. */
  const plan = await getEntitlementStatus(token, auth.user.id);
  /* A plan read that FAILED is not "not Pro": a paying account on a transient error is told to try again (retryable 503), never that Telegram is a Pro feature. */
  if (plan === 'unknown') return NextResponse.json({ error: 'PLAN_UNAVAILABLE' }, { status: 503 });
  if (plan !== 'entitled') {
    return NextResponse.json({ error: 'PRO_REQUIRED', message: 'Telegram alerts are a Pro feature.' }, { status: 403 });
  }

  const botUsername = await getBotUsername();

  try {
    const admin = getSupabaseAdmin();

    // Burn any outstanding codes first, so "get a new code" cannot leave
    // several live at once - each extra live code is another chance for one to
    // leak and still work.
    await admin.from(T.telegram_link_codes)
      .update({ used_at: new Date().toISOString() })
      .eq('user_id', auth.user.id)
      .is('used_at', null);

    const code = makeLinkCode();
    const { error } = await admin.from(T.telegram_link_codes).insert({
      code,
      user_id: auth.user.id,
      expires_at: new Date(Date.now() + TTL_MS).toISOString(),
    });
    if (error) return apiError('telegram/link-code', error);

    return NextResponse.json({
      code,
      expires_in_seconds: TTL_MS / 1000,
      // Deep link so the common path is one tap and no typing. Null when the
      // bot username isn't configured - the UI then shows the code and asks
      // the user to send it manually, which works identically.
      deep_link: botUsername ? `https://t.me/${botUsername}?start=${code}` : null,
    });
  } catch (e) {
    return apiError('telegram/link-code', e);
  }
}

// Disconnect. /api/settings no longer accepts telegram_chat_id at all, so
// without this there would be no way to unlink a chat once connected - the
// user would be stuck receiving alerts with no off switch, which is the same
// complaint the hijack itself caused.
//
// Safe to expose: it only ever clears the CALLER's own row, and clearing is
// not a privileged action - worst case someone stops their own alerts.
export async function DELETE(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // #1397 review: this route WRITES with the service role on the strength of the token alone, so it asks Auth (fetchAuthUser): a signed-out,
  // banned or deleted account is refused at once, not when its token expires. A deliberate user action, so the round trip is cheap.
  const auth = { user: await fetchAuthUser(token) };
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const startedAt = Date.now();   // the value's issue time is the START of the disconnect: a /stop or a new link from then on refuses the Undo
  try {
    const admin = getSupabaseAdmin();
    /* ROW 116 (PM, 2026-12-26): the page sends this AT THE CONFIRM, and its Undo puts the link back through PATCH below. So the chat being removed is read first, the clear only
       happens while the row still holds that chat (a link made in between is never cleared by a stale read), and the answer carries a sealed `restore` value (lib/telegramRestore.ts)
       naming that chat and the updated_at this write leaves. The chat id itself is never in the answer in readable form. */
    const { data: before, error: readError } = await admin.from(T.user_settings).select('telegram_chat_id').eq('user_id', auth.user.id).maybeSingle();
    if (readError) return apiError('telegram/link-code', readError);
    const chatBefore = typeof before?.telegram_chat_id === 'string' ? before.telegram_chat_id : '';
    let clear = admin.from(T.user_settings)
      .update({ telegram_chat_id: '', updated_at: new Date().toISOString() })
      .eq('user_id', auth.user.id);
    if (chatBefore) clear = clear.eq('telegram_chat_id', chatBefore);
    const { data: cleared, error } = await clear.select('updated_at');
    if (error) return apiError('telegram/link-code', error);
    const clearedAt = Array.isArray(cleared) && typeof cleared[0]?.updated_at === 'string' ? cleared[0].updated_at : null;
    /* No row changed although a chat was read: the row moved between the read and the write (a new link). Nothing was cleared, so say so rather than report a disconnect. */
    if (chatBefore && !clearedAt) return NextResponse.json({ ok: false, error: 'CHANGED' }, { status: 409 });
    /* Also burn any outstanding codes, so disconnecting cannot be undone by a
       code that was still in flight.

       ── `used_at` MEANS "SPENT", NOT "REDEEMED", AND THAT IS A MEASUREMENT TRAP (#1113) ──────────
       This stamp and the bot's successful redemption (app/api/telegram/webhook/route.ts) write the
       SAME column, so a disconnect is indistinguishable from a completed link once it has happened.
       `count(used_at)` therefore counts spent codes, NOT people who connected Telegram, and it
       reads exactly like a completion metric.
       It has already misled once: dev shows 9 codes with 9 `used_at` across 3 users, which was
       nearly reported as "9 successful links, so the write downstream must be failing". It supports
       no such thing - any mix of redemptions and disconnects produces it.
       Nothing distinguishes them in what we keep: `telegram_chat_id` has no history and
       `lhq_alert_fires` has no `user_id`. If adoption ever needs measuring, that needs a new signal
       (a `burned_at`, or a reason on this row) rather than a cleverer query - deliberately NOT added
       now, because it is new schema for a metric nobody is reading yet (PM/DevOps, 2026-11-08).
       The one thing that IS reliable today: a non-empty `telegram_chat_id` means linked right now,
       which is what the onboarding checklist derives its Telegram tick from. */
    await admin.from(T.telegram_link_codes)
      .update({ used_at: new Date().toISOString() })
      .eq('user_id', auth.user.id)
      .is('used_at', null);
    const restore = chatBefore && clearedAt ? sealRestore({ userId: auth.user.id, chatId: chatBefore, updatedAt: clearedAt }, process.env, startedAt) : null;
    return NextResponse.json({ ok: true, restore });
  } catch (e) {
    return apiError('telegram/link-code', e);
  }
}

/* THE UNDO OF A DISCONNECT (row 116). Puts back the chat the DELETE removed, only when ALL hold: the sealed value opens with our key and has not expired (60 s), it names the account
   that asks, and, in the same UPDATE, the row's telegram_chat_id is still empty and its updated_at is still the one the DELETE left (so it works once, and never over a newer state).
   Anything else is 409 and the link stays off; the page then says it could not undo. The link codes the DELETE burned stay burned. */
export async function PATCH(req: NextRequest) {
  const token = bearerToken(req.headers);
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const auth = { user: await fetchAuthUser(token) };
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!rateLimit(`tg-restore:${auth.user.id}`, 10, 60_000)) return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });

  const capped = await readJsonCapped(req, BODY_CAPS.telegramRestore);
  if (capped.tooLarge) return NextResponse.json({ error: 'Request body too large' }, { status: 413 });
  const body = (capped.value ?? {}) as { restore?: unknown };
  const claim = openRestore(body.restore);
  if (!claim || claim.userId !== auth.user.id.toLowerCase()) return NextResponse.json({ ok: false, error: 'NOT_RESTORABLE' }, { status: 409 });
  /* the chat said /stop, blocked the bot or can no longer receive since the value was made: it is not brought back */
  if (chatRevokedSince(claim.chatId, claim.issuedAt)) return NextResponse.json({ ok: false, error: 'NOT_RESTORABLE' }, { status: 409 });

  try {
    const admin = getSupabaseAdmin();
    /* the chat is linked to ANOTHER account now (its owner confirmed a code there): never two accounts on one chat by an Undo */
    const { data: others, error: othersError } = await admin.from(T.user_settings).select('user_id').eq('telegram_chat_id', claim.chatId).neq('user_id', auth.user.id).limit(1);
    if (othersError) return NextResponse.json({ ok: false, error: 'NOT_RESTORABLE' }, { status: 409 });   // not known = not restored (PM)
    if (Array.isArray(others) && others.length > 0) return NextResponse.json({ ok: false, error: 'NOT_RESTORABLE' }, { status: 409 });
    /* once: the value's nonce is spent here (the row's timestamp alone is not a once-only guard) */
    if (!spendRestore(claim)) return NextResponse.json({ ok: false, error: 'NOT_RESTORABLE' }, { status: 409 });
    const { data, error } = await admin.from(T.user_settings)
      .update({ telegram_chat_id: claim.chatId, updated_at: new Date().toISOString() })
      .eq('user_id', auth.user.id)
      .eq('telegram_chat_id', '')
      .eq('updated_at', claim.updatedAt)
      .select('user_id, updated_at');
    if (error) return apiError('telegram/link-code', error);
    if (!Array.isArray(data) || data.length !== 1) return NextResponse.json({ ok: false, error: 'NOT_RESTORABLE' }, { status: 409 });
    const restoredAt = typeof data[0]?.updated_at === 'string' ? data[0].updated_at : null;
    /* AFTER THE WRITE, once more: a /stop or a new link that arrived while this ran is not overruled. The webhook notes the chat before its own write, so either its clear saw
       this row, or this check sees its note; then the restore is taken back here. */
    if (chatRevokedSince(claim.chatId, claim.issuedAt)) {
      /* Only what THIS Undo wrote is taken back: the row must still carry this write's own updated_at, so a link the same account made again a moment later is never wiped (PM). */
      const callerId = auth.user.id;
      /* No row matched by this write's updated_at: either the bot really linked the chat to this account again (kept), or the timestamp was moved by the browser (the row's
         timestamp alone is not a guard), so the chat is cleared by account and chat. The bot's own note of a confirmed link decides, never the timestamp. */
      const takeBack = async (): Promise<{ error: unknown }> => {
        if (restoredAt) {
          const { data: hit, error: e } = await admin.from(T.user_settings).update({ telegram_chat_id: '', updated_at: new Date().toISOString() })
            .eq('user_id', callerId).eq('telegram_chat_id', claim.chatId).eq('updated_at', restoredAt).select('user_id');
          if (e) return { error: e };
          if (Array.isArray(hit) && hit.length > 0) return { error: null };
        }
        if (chatLinkedToSince(claim.chatId, callerId, claim.issuedAt)) return { error: null };   // a real new link by the bot: kept
        const { error: e2 } = await admin.from(T.user_settings).update({ telegram_chat_id: '', updated_at: new Date().toISOString() })
          .eq('user_id', callerId).eq('telegram_chat_id', claim.chatId);
        return { error: e2 };
      };
      /* A failed take-back is not silent: tried once more, then logged and answered as a server error, never as a plain "not restorable" while the chat stays linked (PM). */
      let tb = await takeBack();
      if (tb.error) tb = await takeBack();
      if (tb.error) {
        console.error('[telegram/link-code] restore take-back failed twice', tb.error instanceof Error ? tb.error.message : String((tb.error as { message?: unknown }).message ?? tb.error));
        return apiError('telegram/link-code', tb.error);
      }
      return NextResponse.json({ ok: false, error: 'NOT_RESTORABLE' }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError('telegram/link-code', e);
  }
}
