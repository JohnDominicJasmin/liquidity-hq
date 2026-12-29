import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isTypeMuteCallback, parseTypeMuteCallback, typeMuteConfirmation } from '@/lib/alertTypeMute';
import { localizeTelegram, tgText, tgDateLocale, typeMuteConfirmationIn, type TgLocale } from '@/lib/telegramI18n';
import { isLinkCodeShape } from '@/lib/telegramLinkCode';
import { chatLocale, userLocale, tgLabelsFor } from '@/lib/telegramLabels';
import { applyTypeMuteTap } from '@/lib/telegramTypeMute';
import { rateLimit } from '@/lib/rateLimit';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { isQuietHour } from '@/lib/alertQuiet';
import { planKindOfRow } from '@/lib/paidPeriod';
import { noteChatRevoked, noteChatLinked } from '@/lib/telegramRestore';
import { BOT_HELP, BOT_NOT_LINKED, BOT_PAUSED, BOT_RESUMED, BOT_RESUMED_NO_PLAN, BOT_SAVE_FAILED, BOT_READ_FAILED, BOT_PLAN_FREE, botStatusText } from '@/lib/telegramBotText';
import { readJsonCapped, MAX_API_BODY_BYTES } from '@/lib/requestBody';
import { seedAlertDefaults } from '@/lib/alertDefaults';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return NextResponse.json({ ok: true });

  // Telegram echoes this header on every webhook call when a secret_token was
  // set via setWebhook - verifying it stops anyone who finds this URL from
  // POSTing fake updates that make the bot DM arbitrary chat_ids on our behalf.
  // Fails CLOSED when the secret is unset, matching lib/cronAuth.ts. It used
  // to skip verification entirely in that case and fall back to a rate limit,
  // which meant one missing env var quietly turned this into an open endpoint
  // anyone could POST fake Telegram updates to - and nothing would look wrong.
  // The secret is set on prod and dev (see docs/INFRASTRUCTURE.md), so this
  // changes nothing in normal operation; it only removes the silent open
  // state after a bad deploy or a rebuilt environment.
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error('[telegram/webhook] TELEGRAM_WEBHOOK_SECRET unset - refusing all updates');
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const provided = req.headers.get('x-telegram-bot-api-secret-token') ?? '';
  // Constant-time compare on attacker-influenced input, same as checkCronAuth.
  const a = Buffer.from(provided);
  const b = Buffer.from(webhookSecret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  /* A malformed body is not a reason for a 500: Telegram redelivers on any non-2xx. */
  let update: TgUpdate;
  const { value } = await readJsonCapped(req, MAX_API_BODY_BYTES);
  if (!value) return NextResponse.json({ ok: true });
  update = value as TgUpdate;

  /* The limit is per chat, after the secret check: every update arrives from the same Telegram servers, so a limit per caller address was one shared bucket for all users. Kept even with a verified secret so
     one chat cannot flood the bot with /start traffic; an update with no chat falls into one shared bucket. */
  const limitKey = update.message?.chat?.id ?? update.callback_query?.message?.chat?.id ?? update.my_chat_member?.chat?.id ?? 'none';
  /* Over the limit the update is dropped with a 200, never an error: Telegram redelivers on any non-2xx, so a 429 would bring the same flood back later. */
  if (!rateLimit(`telegram-webhook:${limitKey}`, 30, 60_000)) {
    return NextResponse.json({ ok: true });
  }

  /* NEVER ANSWER A REDELIVERY WITH AN ERROR (PM audit C4). The code used to be burned and then the reply sent with no guard; a timeout threw,
     Telegram redelivered, and the second pass told a successfully linked user the link had "expired". Every send below is guarded and the
     route always answers 200. */
  try {
    /* "Mute 1 h" / "Mute 4 h" on an alert (lib/alertTypeMute.ts) go to their own handler and never reach the link flow below. */
    if (update.callback_query && isTypeMuteCallback(update.callback_query.data)) await handleTypeMute(token, update.callback_query);
    else if (update.callback_query) await handleConfirm(token, update.callback_query);
    else if (update.my_chat_member?.chat) await handleMyChatMember(token, update.my_chat_member);
    else if (update.message?.chat) await handleMessage(token, update.message);
  } catch (e) {
    console.error('[telegram/webhook] handler failed', e instanceof Error ? e.message : 'unknown');
  }
  return NextResponse.json({ ok: true });
}

type TgChat = { id: number; type?: string; first_name?: string; username?: string };
/** `language_code` is the language the person's Telegram app is set to: the only language signal for a chat that is not linked yet. */
type TgFrom = { language_code?: string };
type TgUpdate = {
  message?: { chat: TgChat; text?: string; from?: TgFrom };
  callback_query?: { id: string; data?: string; from?: TgFrom; message?: { chat: TgChat; message_id: number } };
  /** The bot's own status in a chat changed. In a private chat Telegram sends this only when the person blocks ("kicked") or unblocks ("member") the bot. */
  my_chat_member?: { chat: TgChat; from?: TgFrom; old_chat_member?: { status?: string }; new_chat_member?: { status?: string } };
};

const tgCall = (token: string, method: string, body: Record<string, unknown>) =>
  fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 142aw: a reply that sends the person to a page of the app carries the way there. The button reads as the address, so it needs no translation. Telegram refuses a whole message over a bad URL,
 *  so there is no button unless the site's address is a real https one. */
function pageButton(path: '/alerts' | '/upgrade'): Record<string, unknown> {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '');
  if (!base.startsWith('https://')) return {};
  const url = `${base}${path}`;
  return { reply_markup: { inline_keyboard: [[{ text: url.slice('https://'.length), url }]] } };
}

/** "mi***@gmail.com": enough for the account's owner to recognise it, not enough to identify it to anyone else. */
function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes('@')) return 'a LiquidityHQ account';
  const [local, domain] = email.split('@');
  return `${local.slice(0, 2)}***@${domain}`;
}

/** A reply in the language of the account linked to the chat (#1651): read BEFORE anything below can unlink it. English when the chat is not linked. */
async function speaker(lang: TgLocale) {
  const labels = await tgLabelsFor(lang);
  return { labels, tr: (s: string) => localizeTelegram(s, lang, labels) };
}

async function handleMessage(token: string, message: NonNullable<TgUpdate['message']>) {
  const chat = message.chat;
  const text = (message.text ?? '').trim();
  let lang = await chatLocale(chat.id, message.from?.language_code);
  let L = await speaker(lang);
  const say = (reply: string, extra: Record<string, unknown> = {}) =>
    tgCall(token, 'sendMessage', { chat_id: chat.id, parse_mode: 'HTML', text: L.tr(reply), ...extra });

  /* /stop UNLINKS THIS CHAT FROM WHATEVER ACCOUNT HOLDS IT (PM audit C3). A chat that was linked to someone else's account by a forwarded link
     had no way out except to ask that account's owner. Only the chat itself can say /stop, and it only ever clears its own id. */
  if (/^\/stop(@\w+)?$/i.test(text)) {
    noteChatRevoked(chat.id);   // BEFORE the clear: an Undo of a disconnect made before this /stop cannot bring the chat back (#3622); either this clear sees a restored row or the restore sees this note
    const { error: stopErr } = await getSupabaseAdmin().from(T.user_settings)
      .update({ telegram_chat_id: null, updated_at: new Date().toISOString() })
      .eq('telegram_chat_id', String(chat.id));
    // A failed write is said so: "Disconnected" while alerts keep arriving was a false reply (PM's review, 2026-12-25, S2).
    if (stopErr) { console.error('[telegram/webhook] /stop could not save', stopErr.message); await say(BOT_SAVE_FAILED); return; }
    noteChatRevoked(chat.id);   // AND after: a disconnect that started while the clear was in flight is dated after the first note, not after this one (#3622)
    await say('Disconnected. This chat will not receive LiquidityHQ alerts. Open Alerts in the app and press Connect Telegram to link it again.', pageButton('/alerts'));
    return;
  }

  /* /status, /pause, /resume, /help (owner sweep 2026-11-18). Anything else in a private chat gets the /help list instead of silence; in a group
     only a command is answered, so the bot never replies to ordinary conversation. Each acts only on the account linked to THIS chat. */
  const cmd = /^\/([a-z]+)(@\w+)?(\s|$)/i.exec(text)?.[1]?.toLowerCase() ?? null;
  if (cmd === 'status' || cmd === 'pause' || cmd === 'resume') {
    const answer = await chatControl(cmd, String(chat.id), lang);
    // A failed command is put under the reply, where Telegram makes it a tap: nothing to retype (142bl). A Free account gets the plan page (142bj).
    const failed = answer === BOT_SAVE_FAILED || answer === BOT_READ_FAILED;
    const needsPro = answer === BOT_RESUMED_NO_PLAN || answer.endsWith(BOT_PLAN_FREE);
    await say(failed ? `${answer}
/${cmd}` : answer, answer === BOT_NOT_LINKED ? pageButton('/alerts') : needsPro ? pageButton('/upgrade') : {});
    return;
  }
  if (cmd !== 'start') {
    if (cmd || chat.type === 'private' || !chat.type) await say(BOT_HELP);
    return;
  }

  // `/start CODE` is the account-linking path. This is the ONLY way a telegram_chat_id gets written: the value comes from Telegram's own
  // update for a chat the sender demonstrably controls, never from a client that could name someone else's. See migration 20260807j.
  /* "/start@LiquidityHQ_bot CODE" is how a command arrives from a group or a menu: the @bot suffix is dropped before the code is read (PM audit C9). */
  /* Only text shaped like a link code is a code: "/start hello" or a referral tag after /start is a plain /start (the welcome), not an "expired link" error. */
  const typed = text.replace(/^\/start(@\w+)?/i, '').trim().toUpperCase();
  const code = isLinkCodeShape(typed) ? typed : '';
  /* Only a private chat is linked: a group id would send one account's alerts to everyone in the group. */
  if (code && chat.type && chat.type !== 'private') {
    await say('Open a private chat with this bot to connect your account.');
    return;
  }
  if (!code) {
    await say(
      `👋 Welcome to <b>LiquidityHQ</b>!\n\n` +
      `To connect this chat, open Alerts in the app and press Connect Telegram. ` +
      `It gives you a link that finishes the setup.`, pageButton('/alerts'));
    return;
  }

  /* THE LINK NO LONGER BINDS BY ITSELF (PM audit C3). The deep link is shareable, so whoever tapped Start used to have their chat bound to
     the account that generated it - a link forwarded to a stranger linked the stranger's chat to someone else's account, with a reply that
     said "your account". Now the code is only LOOKED UP here (not spent); the chat is told which account it would join and must press
     Confirm. Same message for wrong, expired and used, so this cannot probe which codes exist. */
  const admin = getSupabaseAdmin();
  const { data: row, error: rowErr } = await admin.from(T.telegram_link_codes)
    .select('user_id')
    .eq('code', code)
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();
  // A failed read is not an expired link (PM's review, 2026-12-25, S3): the person is told to try again, not to start over.
  if (rowErr) { console.error('[telegram/webhook] link lookup failed', rowErr.message); await say(BOT_READ_FAILED); return; }

  if (!row?.user_id) {
    await say('⚠️ That link has expired or was already used. Press Connect Telegram in the app for a new one.', pageButton('/alerts'));
    return;
  }
  let email: string | null = null;
  try { email = (await admin.auth.admin.getUserById(row.user_id)).data.user?.email ?? null; } catch { /* name it generically */ }
  // The chat is not linked yet: the question is in the language of the account the code belongs to.
  if (lang === 'en') { lang = await userLocale(row.user_id); if (lang !== 'en') L = await speaker(lang); }
  /* A chat that another account holds is said so BEFORE the tap: confirming moves the chat here and that account stops receiving alerts (it is not told, so the person confirming has to know). */
  let heldByAnother = false;
  try {
    const { data: held } = await admin.from(T.user_settings).select('user_id').eq('telegram_chat_id', String(chat.id)).neq('user_id', row.user_id).limit(1);
    heldByAnother = !!held?.length;
  } catch { /* no warning rather than no question */ }
  await say(
    `Connect this chat to <b>${esc(maskEmail(email))}</b>?\n\n` +
    (heldByAnother ? `This chat is linked to another LiquidityHQ account. If you confirm, that account stops receiving alerts here.\n\n` : '') +
    `Only confirm if that is your LiquidityHQ account. If someone else sent you this link, ignore it. ` +
    `You can send /stop at any time to disconnect.`,
    { reply_markup: { inline_keyboard: [[{ text: tgText('TG_WH_CONFIRM', L.labels), callback_data: `link:${code}` }]] } },
  );
}

/** The bot was blocked, kicked or unblocked in a chat. A private chat that blocks the bot is unlinked AT ONCE (the alert job used to find out at the next failed send, days later, and the app said Connected
 *  meanwhile); the person who unblocks it is told the chat is not connected and how to connect it again. Only private chats: a group is never linked. Anything else changes nothing. */
async function handleMyChatMember(token: string, m: NonNullable<TgUpdate['my_chat_member']>) {
  const chat = m.chat;
  if (chat.type && chat.type !== 'private') return;
  const status = m.new_chat_member?.status;
  const was = m.old_chat_member?.status;
  const admin = getSupabaseAdmin();
  if (status === 'kicked' || status === 'left') {
    noteChatRevoked(chat.id);   // a blocked bot is not re-linked by an Undo either (#3622)
    await admin.from(T.user_settings)
      .update({ telegram_chat_id: null, updated_at: new Date().toISOString() })
      .eq('telegram_chat_id', String(chat.id));
    noteChatRevoked(chat.id);   // and after the write, as for /stop
    return;
  }
  if (status === 'member' && (was === 'kicked' || was === 'left')) {
    /* Still linked (the unlink above failed, or they linked again at once): nothing to say. */
    const { data: linked } = await admin.from(T.user_settings).select('user_id').eq('telegram_chat_id', String(chat.id)).limit(1);
    if (linked?.length) return;
    const L = await speaker(await chatLocale(chat.id, m.from?.language_code));
    await tgCall(token, 'sendMessage', { chat_id: chat.id, parse_mode: 'HTML', text: L.tr('Welcome back. This chat is not connected, so no alerts will arrive. Open Alerts in the app and press Connect Telegram to connect it again.'), ...pageButton('/alerts') });
  }
}

/** The reply to /status, /pause or /resume for the account linked to `chatId`. The bot is English-only for now (lib/telegramBotText.ts). */
async function chatControl(cmd: 'status' | 'pause' | 'resume', chatId: string, lang: TgLocale = 'en'): Promise<string> {
  const admin = getSupabaseAdmin();
  if (cmd === 'pause' || cmd === 'resume') {
    // /resume turns everything back on, the 1 h / 4 h mutes from an alert's buttons included: it was the one thing nothing could undo (142bk).
    const patch = cmd === 'pause' ? { alert_paused: true } : { alert_paused: false, alert_snooze_until: null, alert_type_mutes: null };
    const { data, error } = await admin.from(T.user_settings)
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('telegram_chat_id', chatId)
      .select('user_id');
    if (error) return BOT_SAVE_FAILED;
    if (!data?.length) return BOT_NOT_LINKED;
    if (cmd === 'pause') return BOT_PAUSED;
    /* A Free (lapsed) account is not told "on": the cron sends it nothing. A failed plan read falls back to the plain reply. */
    const { data: sub, error: subErr } = await admin.from(T.user_subscriptions)
      .select('role, trial_ends_at, current_period_end')
      .eq('user_id', data[0].user_id)
      .maybeSingle();
    return !subErr && planKindOfRow(sub, Date.now()) === 'free' ? BOT_RESUMED_NO_PLAN : BOT_RESUMED;
  }

  const { data: s, error } = await admin.from(T.user_settings)
    .select('user_id, timezone, alert_paused, alert_snooze_until, alert_quiet_start, alert_quiet_end')
    .eq('telegram_chat_id', chatId)
    .limit(1)
    .maybeSingle();
  if (error) return BOT_READ_FAILED;
  if (!s?.user_id) return BOT_NOT_LINKED;
  const { data: sub, error: subErr } = await admin.from(T.user_subscriptions)
    .select('role, trial_ends_at, current_period_end')
    .eq('user_id', s.user_id)
    .maybeSingle();
  if (subErr) return BOT_READ_FAILED;

  const zone = typeof s.timezone === 'string' && s.timezone ? s.timezone : 'UTC';
  const now = Date.now();
  const until = s.alert_snooze_until ? Date.parse(String(s.alert_snooze_until)) : NaN;
  const snoozed = Number.isFinite(until) && now < until;
  let snoozeUntil: string | null = null;
  if (snoozed) {
    try { snoozeUntil = `${new Date(until).toLocaleString(tgDateLocale(lang), { timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })} (${zone})`; }
    catch { snoozeUntil = `${new Date(until).toISOString().slice(0, 16).replace('T', ' ')} UTC`; }
  }
  const start = s.alert_quiet_start, end = s.alert_quiet_end;
  return botStatusText({
    plan: planKindOfRow(sub, now),
    alerts: s.alert_paused === true ? 'paused' : snoozed ? 'snoozed' : 'on',
    snoozeUntil: snoozeUntil && esc(snoozeUntil),
    quiet: isQuietHour(start) && isQuietHour(end) && start !== end ? { start, end, timeZone: esc(zone) } : null,
  });
}

/** What the chat is told once it is connected. A Free account (no Pro, no trial) is not told "alerts will arrive": the alert job sends it nothing, so it gets the no-plan line and the way to the plans page.
 *  A failed plan read gives the plain line (the old reply), never a false "no plan". `withStop` adds the "/stop" hint to the plain line only. */
async function connectedReply(admin: ReturnType<typeof getSupabaseAdmin>, userId: string, withStop: boolean): Promise<{ text: string; extra: Record<string, unknown> }> {
  try {
    const { data: sub, error } = await admin.from(T.user_subscriptions).select('role, trial_ends_at, current_period_end').eq('user_id', userId).maybeSingle();
    if (!error && planKindOfRow(sub, Date.now()) === 'free') {
      return { text: '✅ Connected. Your plan does not include Telegram alerts, so none will arrive until you upgrade to Pro.', extra: pageButton('/upgrade') };
    }
  } catch { /* fall through to the plain reply */ }
  return { text: withStop ? '✅ Connected. Alerts for your LiquidityHQ account will arrive here. Send /stop to disconnect.' : '✅ Connected. Alerts for your LiquidityHQ account will arrive here.', extra: {} };
}

async function handleConfirm(token: string, cb: NonNullable<TgUpdate['callback_query']>) {
  const chat = cb.message?.chat;
  let L = await speaker(await chatLocale(chat?.id, cb.from?.language_code));
  const answer = (text?: string) => tgCall(token, 'answerCallbackQuery', { callback_query_id: cb.id, ...(text ? { text } : {}) });
  const finish = (reply: string, extra: Record<string, unknown> = {}) => chat
    ? tgCall(token, 'sendMessage', { chat_id: chat.id, parse_mode: 'HTML', text: L.tr(reply), ...extra })
    : Promise.resolve(undefined);
  if (!chat || !cb.data?.startsWith('link:')) { await answer(); return; }

  const code = cb.data.slice('link:'.length).toUpperCase();
  const admin = getSupabaseAdmin();

  // Claim atomically: used_at goes non-null only once, so a code that leaks after redemption is inert, and two racing taps cannot both bind.
  // Expiry is checked in the same statement.
  const { data: claimed, error: claimErr } = await admin.from(T.telegram_link_codes)
    .update({ used_at: new Date().toISOString() })
    .eq('code', code)
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .select('user_id')
    .maybeSingle();
  /* A failed claim is not an expired link (S3): Confirm can be pressed again. */
  if (claimErr) {
    console.error('[telegram/webhook] link claim failed', claimErr.message);
    await answer(L.tr('Could not finish connecting. Try again.'));
    return;
  }

  if (!claimed?.user_id) {
    /* A redelivered or double-tapped Confirm lands here too. It is "Connected" only when THIS chat is linked to the account the code belongs to: a chat linked to some other account, tapping a dead
       code, is not connected to the account that asked, so it gets the "expired" reply. (The code row stays after use, so its account can still be read.) */
    const { data: codeRow, error: codeErr } = await admin.from(T.telegram_link_codes).select('user_id').eq('code', code).maybeSingle();
    if (codeErr) { console.error('[telegram/webhook] link re-read failed', codeErr.message); await answer(L.tr('Could not finish connecting. Try again.')); return; }
    let already = false;
    if (codeRow?.user_id) {
      const { data: linked } = await admin.from(T.user_settings).select('user_id').eq('telegram_chat_id', String(chat.id)).eq('user_id', codeRow.user_id).limit(1);
      already = !!linked?.length;
    }
    await answer();
    if (already && codeRow?.user_id) { const r = await connectedReply(admin, codeRow.user_id, false); await finish(r.text, r.extra); }
    else await finish('⚠️ That link has expired or was already used. Press Connect Telegram in the app for a new one.', pageButton('/alerts'));
    return;
  }

  L = await speaker(await userLocale(claimed.user_id)); // the claiming account's language from here on (#1651)
  /* The chat this account was linked to BEFORE, so it can be told it was replaced (C8). A failed read just means nobody is told; it never blocks the link. */
  const { data: before } = await admin.from(T.user_settings).select('telegram_chat_id').eq('user_id', claimed.user_id).maybeSingle();
  const previousChat = typeof before?.telegram_chat_id === 'string' ? before.telegram_chat_id.trim() : '';
  noteChatRevoked(chat.id);   // this chat now belongs to the claiming account: an Undo made earlier by any account cannot take it back (#3622, one chat one account)
  const { error } = await admin.from(T.user_settings).upsert(
    /* A DIFFERENT chat clears the pause record (X3): an "alerts are on again" line goes only to the chat that got the pause message. */
    { user_id: claimed.user_id, telegram_chat_id: String(chat.id), updated_at: new Date().toISOString(), ...(previousChat !== String(chat.id) ? { telegram_lapse_notified_at: null } : {}) },
    { onConflict: 'user_id' },
  );
  noteChatRevoked(chat.id);   // and after the write, as for /stop (#3622)
  if (error) {
    // Do not leave the user with a burned code and no link: put the code back so Confirm can be pressed again.
    await admin.from(T.telegram_link_codes).update({ used_at: null }).eq('code', code);
    await answer(L.tr('Could not finish connecting. Try again.'));
    await finish('⚠️ Could not finish connecting. Press Confirm again, or start again from the app.', pageButton('/alerts'));
    return;
  }
  /* ONE CHAT, ONE ACCOUNT (C2). Two accounts linked to the same chat made the alert run skip the second one (it keeps the first chat id it sees), so the second account's signals were dropped and the first account's mutes
     decided for both. Confirming here proves control of THIS chat, so any OTHER account holding it loses the link (the same move as a re-link). Done after the new link is written, so a failed write never strips anyone;
     a failure here is logged and the link stays (the old behaviour for that edge). */
  let displaced = 0;
  try {
    const { data: others, error: othersErr } = await admin.from(T.user_settings)
      .update({ telegram_chat_id: null }).eq('telegram_chat_id', String(chat.id)).neq('user_id', claimed.user_id).select('user_id');
    if (othersErr) throw new Error(othersErr.message);
    displaced = others?.length ?? 0;
  } catch (e) { console.error('[telegram/webhook] could not clear another account from this chat', e instanceof Error ? e.message : 'unknown'); }
  finally { noteChatRevoked(chat.id); noteChatLinked(chat.id, claimed.user_id); }   // after the displacement too, whatever its result (#3622); the link is the bot's, for the Undo's take-back
  /* The default mutes (lib/alertDefaults.ts) before the first alert run can reach this chat; a failure leaves them to the next subscribe or the /alerts page. */
  if (!(await seedAlertDefaults(claimed.user_id)).ok) console.error('[telegram/webhook] default alert mutes not written; the /alerts page writes them');
  await answer(tgText('TG_WH_CONNECTED_SHORT', L.labels));
  const done = await connectedReply(admin, claimed.user_id, true);
  await finish(done.text + (displaced > 0 ? '\n\nThis chat was linked to another LiquidityHQ account, which no longer receives alerts here.' : ''), done.extra);
  /* A RE-LINK FROM A NEW CHAT USED TO REPLACE THE OLD ONE SILENTLY: the old chat just stopped receiving alerts with no word. Now it is told. Guarded like every other send here (a failure never turns a finished link into an error). */
  if (previousChat && previousChat !== String(chat.id)) {
    try { await tgCall(token, 'sendMessage', { chat_id: previousChat, text: L.tr('This chat was disconnected: your LiquidityHQ account is now linked to a different chat, so alerts will no longer arrive here.') }); } catch { /* the old chat may be gone */ }
  }
}

/** A tap on "Mute 1 h" / "Mute 4 h" under an alert. Only the chat the button sits in is ever affected (lib/telegramTypeMute.ts); data outside the allowlist,
 *  or a chat linked to no account, writes nothing. The callback is always answered so the button stops spinning; the answer carries text only when a mute was saved (or failed to save). */
async function handleTypeMute(token: string, cb: NonNullable<TgUpdate['callback_query']>) {
  const chatId = cb.message?.chat?.id;
  let reply: string | null = null;
  try { reply = await applyTypeMuteTap(chatId == null ? null : String(chatId), cb.data); }
  catch (e) { console.error('[telegram/webhook] type mute failed', e instanceof Error ? e.message : 'unknown'); }
  /* In the chat's language (#1651): the confirmation is rebuilt from the button's own data, anything else goes through the phrase table. */
  if (reply) {
    const L = await speaker(await chatLocale(chatId, cb.from?.language_code));
    const want = parseTypeMuteCallback(cb.data);
    reply = want && reply === typeMuteConfirmation(want.ruleKey, want.hours) ? typeMuteConfirmationIn(want.ruleKey, want.hours, L.labels) : L.tr(reply);
  }
  await tgCall(token, 'answerCallbackQuery', { callback_query_id: cb.id, ...(reply ? { text: reply } : {}) });
}
