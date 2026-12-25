import { NextRequest, NextResponse } from 'next/server';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { telegramCall, readStoredBot, storeBotIfDue, storesBotInfo, BOT_STATUS_MAX_MS, BOT_NAME_MAX_MS, type StoredBot } from '@/lib/telegramBotInfo';

export const dynamic = 'force-dynamic';

/* webhook_ok: true = checked and right, false = checked and wrong (the page warns), null = not checked (a name restored from the store; the page does not warn). */
type BotInfo = { ok: boolean; username: string | null; first_name: string | null; webhook_ok: boolean | null };

/* R4 (#1640): a Telegram call that timed out, failed to connect or answered something that is not JSON used to throw out of GET as a 500,
   intermittently, on /alerts loads. Every failure now answers the same 503 shape as a host with no bot token, and the page says the
   Telegram status is unavailable instead of saying nothing.

   webhook_ok is null (not checked) on a failure, as for the missing token: the page turns webhook_ok: false into "the bot is
   not responding" - a claim about the webhook that a failed read cannot support. The username is kept when getMe answered and only the
   webhook read failed, so the "Open @bot" link still works.

   Both calls run on every /alerts load, so the answer is cached in this process: 5 minutes when it succeeded, 10 seconds when it failed (a
   Telegram outage then costs one 7 s wait per 10 s, not one per page load; it was 1 minute, which kept a one-off cold-start failure on the page for a
   minute after Telegram had recovered - QA saw two 503s in a row, then 200). */
const OK_TTL_MS = 5 * 60_000;
const FAIL_TTL_MS = 10_000;
let cached: { at: number; ttl: number; info: BotInfo } | null = null;
/* THE LAST GOOD ANSWER IS SERVED ON A FAILURE (owner sweep 2026-11-18). Prod logged getMe/getWebhookInfo "failed: TypeError" (network
   to api.telegram.org, transient) and signed-in users saw "Telegram status unavailable" on /alerts although nothing had changed. A
   failure now retries once and then answers the last good info if it is under 24 h old; only a process that never read it answers 503. */
const LAST_GOOD_MAX_MS = 24 * 60 * 60_000;
let lastGood: { at: number; info: BotInfo } | null = null;

/* THE STORED ANSWER (lib/telegramBotInfo.ts): a server with no good answer in memory (it has just started) and a Telegram that is not answering looks the bot up in the store, once a minute at most. Production only. */
let storedName: StoredBot | null = null;
let storeReadAt = 0;
async function restoreFromStore(): Promise<void> {
  if (!storesBotInfo() || Date.now() - storeReadAt < 60_000) return;
  storeReadAt = Date.now();
  const st = await readStoredBot();
  if (st === 'error' || st === null) return;
  /* ONLY A NEWER ROW REPLACES WHAT THIS PROCESS HOLDS: the market ingest stores a fresh name once a day without touching the in-memory answer, so an in-memory answer can be the older of the two. */
  if (lastGood && st.at <= lastGood.at) return;
  /* The status is a claim about the webhook, so it keeps the 24 hours; the name alone (only ever used to build the link) is good for 7 days.
     webhook_ok is null, NOT true: the stored row holds the name only (getMe), nobody checked the webhook. The Alerts page shows its warning only on false, so null neither raises a false alarm nor claims a check that did not happen. */
  if (Date.now() - st.at < BOT_STATUS_MAX_MS) lastGood = { at: st.at, info: { ok: true, username: st.username, first_name: st.firstName, webhook_ok: null } };
  else storedName = st;
}

export async function GET(req: NextRequest) {
  if (!rateLimit(`telegram-bot-info:${getClientIp(req)}`, 20, 60_000)) {
    return NextResponse.json({ ok: false, error: 'Rate limit exceeded' }, { status: 429 });
  }

  // Public on purpose - /alerts calls this before sign-in - so this stays
  // unauthenticated. It only gains a status: `ok: false` with 200 read as
  // success to anything checking res.ok.
  //
  // The BODY says webhook_ok: null (not checked), never true. The UI
  // surfaces webhook_ok: false as a warning banner, and an environment with no
  // bot has no webhook to be wrong about - flipping it would raise a fault
  // where there is none.
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return NextResponse.json(
      { ok: false, username: null, first_name: null, webhook_ok: null },
      { status: 503 },
    );
  }

  if (cached && Date.now() - cached.at < cached.ttl) {
    return NextResponse.json(cached.info, { status: cached.info.ok ? 200 : 503 });
  }

  let [me, webhookInfo] = await Promise.all([telegramCall(token, 'getMe'), telegramCall(token, 'getWebhookInfo')]);
  if (!me || !webhookInfo) {
    await new Promise(r => setTimeout(r, 1_000));
    [me, webhookInfo] = await Promise.all([me ?? telegramCall(token, 'getMe'), webhookInfo ?? telegramCall(token, 'getWebhookInfo')]);
  }
  const username  = typeof me?.result?.username === 'string' ? me.result.username : null;
  const firstName = typeof me?.result?.first_name === 'string' ? me.result.first_name : null;

  if (!me || !webhookInfo) {
    /* The store is asked when this process has no answer it may serve: none at all, or one older than the 24 hours (the store may hold a newer one). */
    if (!lastGood || Date.now() - lastGood.at >= LAST_GOOD_MAX_MS) await restoreFromStore();
    if (lastGood && Date.now() - lastGood.at < LAST_GOOD_MAX_MS) {
      cached = { at: Date.now(), info: lastGood.info, ttl: FAIL_TTL_MS };
      return NextResponse.json(lastGood.info, { headers: { 'x-data-stale': '1', 'x-data-age-ms': String(Date.now() - lastGood.at) } });
    }
    /* No good status to give: the answer stays a 503, but a name from the store (up to 7 days old) still reaches the page, which builds the one-tap link from it. */
    /* THE NEWEST KNOWN NAME WINS (QA X1/X2): the stored name and the in-memory answer are compared by their own times, each good for 7 days; webhook_ok is null here, nothing checked it in this answer. */
    const known = [storedName && { at: storedName.at, username: storedName.username, first_name: storedName.firstName }, lastGood && { at: lastGood.at, username: lastGood.info.username, first_name: lastGood.info.first_name }]
      .filter((k): k is { at: number; username: string | null; first_name: string | null } => !!k && !!k.username && Date.now() - k.at < BOT_NAME_MAX_MS)
      .sort((a, b) => b.at - a.at)[0];
    const info: BotInfo = { ok: false, username: username ?? known?.username ?? null, first_name: username ? firstName : (known?.first_name ?? null), webhook_ok: null };
    cached = { at: Date.now(), ttl: FAIL_TTL_MS, info };
    return NextResponse.json(info, { status: 503 });
  }

  // READ-ONLY on purpose. This used to call setWebhook whenever the registered
  // URL did not match its own, which made an unauthenticated GET - one that
  // fires on every /alerts page load - able to repoint where Telegram delivers
  // bot updates.
  //
  // Dev and prod share one bot (LiquidityHQ_bot) and Telegram allows exactly
  // one webhook per bot, so that turned every visit to dev's /alerts into a
  // silent hijack of prod's webhook. Real users' /start would then land on dev,
  // where their prod link code does not exist, and connecting would fail with
  // "That link has expired or was already used" until somebody happened to
  // load prod's /alerts and flip it back. Outbound alerts kept working, so
  // nothing looked broken. Confirmed live on 2026-08-03 by calling this route
  // against prod then dev and watching the webhook follow the second call.
  //
  // Registration belongs to /api/telegram/setup-webhook, which is gated behind
  // CRON_SECRET precisely because it "mutates where Telegram sends bot updates".
  // Duplicating it here without the gate defeated that. Now this route only
  // REPORTS the mismatch; the UI surfaces webhook_ok: false and the fix is a
  // deliberate call to the secured route.
  const appUrl  = process.env.NEXT_PUBLIC_APP_URL ?? '';
  const isLocal = !appUrl || appUrl.includes('localhost') || appUrl.includes('127.0.0.1');

  // Local has no publicly reachable URL to register, so a mismatch there is
  // expected rather than a fault - keep reporting OK as before.
  let webhookOk = true;

  if (!isLocal) {
    const expectedUrl = `${appUrl.replace(/\/$/, '')}/api/telegram/webhook`;
    const currentUrl  = typeof webhookInfo.result?.url === 'string' ? webhookInfo.result.url : '';
    webhookOk = currentUrl === expectedUrl;
  }

  const info: BotInfo = { ok: true, username, first_name: firstName, webhook_ok: webhookOk };
  cached = { at: Date.now(), ttl: OK_TTL_MS, info };
  lastGood = { at: Date.now(), info };
  storedName = null;   /* a live success is the newest name; an older stored one must not shadow it later */
  if (storesBotInfo() && username) storeBotIfDue(username, firstName);
  return NextResponse.json(info);
}
