/* WHO MAY RE-POINT THE BOT (PM, 2026-12-11). A Telegram bot has ONE webhook, so registering it from a service that shares the bot's token takes the bot away from the service that owns it: qa carries copies of
 * dev's bot token, and it holds CRON_SECRET, which unlocks /api/telegram/setup-webhook. So that route acts only on the production host, or on a host that has said it owns its own bot.
 *
 * `base` is the service's own configured address (NEXT_PUBLIC_APP_URL), never the request's Host header. A host that owns its own bot sets TELEGRAM_BOT_OWN=1 on purpose: unset (or anything else) means the bot is shared. */
const PRODUCTION_HOSTS = ['liquidity-hq.com', 'www.liquidity-hq.com'];

export function mayRegisterTelegramBot(base: string, ownBot: string | undefined): boolean {
  if (ownBot === '1') return true;
  try { return PRODUCTION_HOSTS.includes(new URL(base).hostname.toLowerCase()); } catch { return false; }
}
