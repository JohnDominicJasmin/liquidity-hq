/* The buttons a bot message carries to send the reader back to the app (OWNER-RULES 30: the app does the job, so a reply that says "open Alerts" has the way there). The button reads as the
 * address, so it needs no translation. Telegram refuses a whole message over a bad URL, so there is no button unless the site's address is a real https one. */
export type TgUrlButton = { text: string; url: string };

export function appButtonRows(paths: readonly string[], env: Record<string, string | undefined> = process.env): { inline_keyboard: TgUrlButton[][] } | undefined {
  const base = (env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '');
  if (!base.startsWith('https://')) return undefined;
  return { inline_keyboard: paths.map(path => { const url = `${base}${path}`; return [{ text: url.slice('https://'.length), url }]; }) };
}
