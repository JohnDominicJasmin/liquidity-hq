import { NextRequest, NextResponse } from 'next/server';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { isFingerprint, setOptedOut } from '@/lib/emailOptOut';

export const dynamic = 'force-dynamic';

/* The link in our emails. GET only SHOWS the choice: mail scanners and link previews open links, and an opening must not unsubscribe anybody.
 * POST records it: the button on that page, or the one-click request mail apps send for the List-Unsubscribe header (RFC 8058). The fingerprint in
 * the link is the whole credential (lib/emailOptOut.ts). Plain English, no account needed. */

const PAGE = (body: string) => new NextResponse(
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Email preferences</title>
<style>:root{color-scheme:light dark}body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:12vh auto;padding:0 16px;line-height:1.5}button{font:inherit;padding:10px 16px;min-height:44px;cursor:pointer}</style></head><body>${body}</body></html>`,
  { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

const form = (fp: string, label: string, resubscribe = false) =>
  `<form method="post" action="/api/email/unsubscribe?f=${fp}${resubscribe ? '&resubscribe=1' : ''}"><button type="submit">${label}</button></form>`;

export async function GET(req: NextRequest) {
  const fp = req.nextUrl.searchParams.get('f');
  if (!isFingerprint(fp)) return PAGE('<h1>This link is not valid</h1><p>Open the link in our email again. You can also turn product emails off in Settings.</p>');
  return PAGE(`<h1>Unsubscribe from product emails?</h1><p>You will stop getting our welcome and trial emails. Emails about your payment or account are still sent.</p>${form(fp, 'Unsubscribe')}`);
}

export async function POST(req: NextRequest) {
  if (!rateLimit(`unsubscribe:${getClientIp(req)}`, 30, 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  const fp = req.nextUrl.searchParams.get('f');
  if (!isFingerprint(fp)) return NextResponse.json({ error: 'bad_link' }, { status: 400 });
  const resubscribe = req.nextUrl.searchParams.get('resubscribe') === '1';
  let ok = false;
  try { ok = await setOptedOut(fp, !resubscribe); } catch { ok = false; }
  if (!ok) return PAGE('<h1>We could not save that</h1><p>Try again in a moment.</p>');
  return PAGE(resubscribe
    ? `<h1>You are subscribed again</h1><p>You will get our product emails.</p>`
    : `<h1>You are unsubscribed</h1><p>You will not get our product emails. Emails about your payment or account are still sent.</p>${form(fp, 'Subscribe again', true)}`);
}
