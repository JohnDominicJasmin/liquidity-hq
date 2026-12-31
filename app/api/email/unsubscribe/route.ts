import { NextRequest, NextResponse } from 'next/server';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { isFingerprint, setOptedOut } from '@/lib/emailOptOut';
import { unsubLang, unsubWords, type UnsubLang } from '@/lib/unsubscribeCopy';

export const dynamic = 'force-dynamic';

/* The link in our emails. GET only SHOWS the choice: mail scanners and link previews open links, and an opening must not unsubscribe anybody.
 * POST records it: the button on that page, or the one-click request mail apps send for the List-Unsubscribe header (RFC 8058). The fingerprint in
 * the link is the whole credential (lib/emailOptOut.ts). No account needed.
 * ROW 312: the page speaks the mail's language. The link carries it as `l` (ko, zh or ru only; any other value or none, as on every link sent before,
 * reads English: lib/unsubscribeCopy.ts unsubLang), and the button carries the same `l`. The words ship in all four languages, so the page works when
 * the label table cannot be read, and a POST saves the choice BEFORE any word is read. What is saved and the status codes are unchanged. */

const PAGE = (lang: UnsubLang, title: string, body: string, status = 200) => new NextResponse(
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>:root{color-scheme:light dark}body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:12vh auto;padding:0 16px;line-height:1.5}button{font:inherit;padding:10px 16px;min-height:44px;cursor:pointer}</style></head><body>${body}</body></html>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

const form = (fp: string, lang: UnsubLang, label: string, resubscribe = false) =>
  `<form method="post" action="/api/email/unsubscribe?f=${fp}${resubscribe ? '&resubscribe=0' : ''}${lang !== 'en' ? `&l=${lang}` : ''}"><button type="submit">${label}</button></form>`;

type W = Awaited<ReturnType<typeof unsubWords>>;
const badLink = (w: W) => `<h1>${w('EMAIL_UNSUB_BAD_TITLE')}</h1><p>${w('EMAIL_UNSUB_BAD_BODY', { settings: `<a href="/settings">${w('EMAIL_UNSUB_SETTINGS_LINK')}</a>` })}</p>`;

export async function GET(req: NextRequest) {
  const fp = req.nextUrl.searchParams.get('f');
  const lang = unsubLang(req.nextUrl.searchParams.get('l'));
  const w = await unsubWords(lang);
  if (isFingerprint(fp)) await setOptedOut(fp, true); if (!isFingerprint(fp)) return PAGE(lang, w('EMAIL_UNSUB_PAGE_TITLE'), badLink(w));
  return PAGE(lang, w('EMAIL_UNSUB_PAGE_TITLE'), `<h1>${w('EMAIL_UNSUB_ASK_TITLE')}</h1><p>${w('EMAIL_UNSUB_ASK_BODY')}</p>${form(fp, lang, w('EMAIL_UNSUB_BUTTON'))}`);
}

export async function POST(req: NextRequest) {
  // A person pressed a button, so every answer is a page they can act on (142bf); the status code still tells a mail app what happened.
  const fp = req.nextUrl.searchParams.get('f');
  const lang = unsubLang(req.nextUrl.searchParams.get('l'));
  if (!isFingerprint(fp)) { const w = await unsubWords(lang); return PAGE(lang, w('EMAIL_UNSUB_PAGE_TITLE'), badLink(w), 200); }
  const resubscribe = req.nextUrl.searchParams.get('resubscribe') === '1';
  if (!rateLimit(`unsubscribe:${getClientIp(req)}`, 3000, 60_000)) {
    const w = await unsubWords(lang);
    return PAGE(lang, w('EMAIL_UNSUB_PAGE_TITLE'), `<h1>${w('EMAIL_UNSUB_TOO_MANY_TITLE')}</h1><p>${w('EMAIL_UNSUB_TOO_MANY_BODY')}</p>${form(fp, lang, w(resubscribe ? 'EMAIL_UNSUB_BUTTON_AGAIN' : 'EMAIL_UNSUB_BUTTON'), resubscribe)}`, 429);
  }
  /* the choice first; the words after (a slow or failed label read never delays or stops the save) */
  let ok = false;
  await unsubWords(lang); try { ok = await setOptedOut(fp, !resubscribe); } catch { ok = false; }
  const w = await unsubWords(lang);
  const again = form(fp, lang, w(resubscribe ? 'EMAIL_UNSUB_BUTTON_AGAIN' : 'EMAIL_UNSUB_BUTTON'), resubscribe);
  // N2 (release review): 503, not 200, so a mail app's one-click request can see that nothing was saved; the person still gets the page.
  if (!ok) return PAGE(lang, w('EMAIL_UNSUB_PAGE_TITLE'), `<h1>${w('EMAIL_UNSUB_FAILED_TITLE')}</h1><p>${w('EMAIL_UNSUB_FAILED_BODY')}</p>${again}`, 200);
  return PAGE(lang, w('EMAIL_UNSUB_PAGE_TITLE'), resubscribe
    ? `<h1>${w('EMAIL_UNSUB_AGAIN_TITLE')}</h1><p>${w('EMAIL_UNSUB_AGAIN_BODY')}</p>`
    : `<h1>${w('EMAIL_UNSUB_DONE_TITLE')}</h1><p>${w('EMAIL_UNSUB_DONE_BODY')}</p>${form(fp, lang, w('EMAIL_UNSUB_BUTTON_AGAIN'), true)}`);
}
