import { NextRequest, NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { BOT_COMMANDS } from '@/lib/telegramBotText';
import { tgText, TG_LOCALES, type TgLocale } from '@/lib/telegramI18n';
import { tgLabelsFor } from '@/lib/telegramLabels';
import { mayRegisterTelegramBot } from '@/lib/telegramSetupGuard';

/* The updates the bot needs: messages, Confirm taps and Mute taps (callback_query), and my_chat_member (a person blocking or unblocking the bot). */
const ALLOWED_UPDATES = ['message', 'callback_query', 'my_chat_member'];

/* The "/" menu of the bot, from code: the command names are BOT_COMMANDS and the descriptions are the TG_CMD_* labels in each language. Telegram picks the list by the person's own language_code, so there is
   one list per language (two letters: pt-BR is "pt") and the default list, in English, for everyone else. A language whose labels have no row yet would repeat the English text, so it is skipped. */
const CMD_KEYS: Record<string, string> = { status: 'TG_CMD_STATUS', pause: 'TG_CMD_PAUSE', resume: 'TG_CMD_RESUME', stop: 'TG_CMD_STOP', help: 'TG_CMD_HELP' };
const telegramCode = (l: TgLocale) => (l === 'pt-BR' ? 'pt' : l);

async function setCommandMenus(token: string): Promise<Record<string, boolean>> {
  const done: Record<string, boolean> = {};
  const english = BOT_COMMANDS.map((c) => c.slice(1)).map((command) => ({ command, description: tgText(CMD_KEYS[command], null) }));
  for (const locale of TG_LOCALES) {
    const labels = locale === 'en' ? null : await tgLabelsFor(locale);
    const commands = BOT_COMMANDS.map((c) => c.slice(1)).map((command) => ({ command, description: tgText(CMD_KEYS[command], labels) }));
    if (locale !== 'en' && commands.every((c, i) => c.description === english[i].description)) continue;
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/setMyCommands`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(locale === 'en' ? { commands } : { commands, language_code: telegramCode(locale) }),
        signal: AbortSignal.timeout(10_000),
      });
      const data = await res.json() as { ok?: boolean };
      done[locale] = data.ok === true;
    } catch { done[locale] = false; }
  }
  return done;
}

export const dynamic = 'force-dynamic';

// GET /api/telegram/setup-webhook
// Registers the webhook URL with Telegram. Call this once after deploy.
// Protected by CRON_SECRET - this mutates where Telegram sends bot updates,
// so it must not be triggerable by an arbitrary caller (or Host-header spoof).
export async function GET(req: NextRequest) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return NextResponse.json({ ok: false, error: 'No TELEGRAM_BOT_TOKEN configured' }, { status: 500 });

  // Never trust the request's Host header for the URL we register with Telegram -
  // an attacker could spoof it and redirect all future bot updates to their own server.
  const base = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  /* This route re-points the bot and rewrites its command menu, and a bot has one webhook: a service that only shares the bot's token (qa, staging) must never run it. Production, or a host that set
     TELEGRAM_BOT_OWN=1 because it has its own bot. Checked before ANY call to Telegram, the read of the current webhook included. */
  if (!mayRegisterTelegramBot(base, process.env.TELEGRAM_BOT_OWN)) {
    return NextResponse.json({ ok: false, error: 'This host does not own the Telegram bot: setup-webhook only runs on the production host, or on a host with its own bot (TELEGRAM_BOT_OWN=1)' }, { status: 403 });
  }
  const webhookUrl = `${base.replace(/\/$/, '')}/api/telegram/webhook`;
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  /* A webhook registered WITHOUT a secret_token is answered 401 on every update by /api/telegram/webhook (it fails closed), so linking would
     silently never complete while this route reported ok. Refuse instead of registering a webhook that cannot work (PM audit C6). */
  if (!webhookSecret) {
    return NextResponse.json({ ok: false, error: 'TELEGRAM_WEBHOOK_SECRET is not set; the webhook would reject every update' }, { status: 500 });
  }

  // Check current webhook first
  const infoRes = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`,
    { signal: AbortSignal.timeout(10_000) });
  const info = await infoRes.json() as { ok: boolean; result?: { url?: string; allowed_updates?: string[] } };
  const currentUrl = info.result?.url ?? '';

  // Skipping when the URL already matches is an optimization that also skips
  // applying a newly-configured secret_token (getWebhookInfo doesn't expose
  // whether a secret is set). Pass ?force=1 to re-register unconditionally -
  // needed after setting TELEGRAM_WEBHOOK_SECRET on an already-registered URL.
  /* A webhook registered with a narrower list of updates would never deliver my_chat_member: re-register it when Telegram reports a list that lacks it. An unset list means all the default updates, which include it. */
  const listed = info.result?.allowed_updates;
  const missingUpdates = Array.isArray(listed) && listed.length > 0 && ALLOWED_UPDATES.some((u) => !listed.includes(u));
  const force = new URL(req.url).searchParams.get('force') === '1' || missingUpdates;
  if (!force && currentUrl === webhookUrl) {
    return NextResponse.json({ ok: true, already_set: true, webhook_url: webhookUrl, commands: await setCommandMenus(token) });
  }

  const setRes = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: webhookUrl, secret_token: webhookSecret, allowed_updates: ALLOWED_UPDATES }),
    signal: AbortSignal.timeout(10_000),
  });
  const setData = await setRes.json();

  return NextResponse.json({ ok: setData.ok, webhook_url: webhookUrl, result: setData, commands: await setCommandMenus(token) });
}
