import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { loadMacroChatPrefs, eventTimeIn } from '@/lib/macroAlertPrefs';
import { T } from '@/lib/tables';
import { checkCronAuth } from '@/lib/cronAuth';
import { isFeatureEnabled } from '@/lib/featureFlags';
import { selectAllRows } from '@/lib/selectAllRows';
import { planKindOfRow } from '@/lib/paidPeriod';
import { loadHeldUserIds } from '@/lib/telegramAlertHolds';
import { loadSent, saveSent, pendingChats, pruneSent, type SentMap } from '@/lib/macroAlertSent';
import { reportHealth } from '@/lib/apiHealth';
import { tgLocaleOf, tgText, type TgLocale } from '@/lib/telegramI18n';
import { tgLabelsForAll } from '@/lib/telegramLabels';

export const dynamic = 'force-dynamic';

// Impact emoji map
const IMPACT_EMOJI: Record<string, string> = {
  FOMC:   '🏦',
  NFP:    '👷',
  CPI:    '📊',
  PPI:    '🏭',
  PCE:    '💳',
  GDP:    '📈',
  RETAIL: '🛒',
  FED:    '🎙',
  MACRO:  '🌐',
};

/* WHO WAS SENT WHICH EVENT is kept in the database (lib/macroAlertSent.ts), so a restart or a deploy inside an event's window does not resend it to everyone. This
   in-memory copy is only the fallback for a run where that record could not be read: it is what this route used before, and it never resends more than that did. */
const memSent: SentMap = {};
/* SENDS ARE BATCHED AND TIMED (hunt D7). One chat at a time with no limit passed Render's 30 s at a few hundred chats and the run was killed before it marked anything.
   Five chats at once like the main alert route; no new batch starts after the deadline (each send has its own 8 s timeout), and a chat not reached is released
   so a later run inside the window sends it. */
const SEND_BATCH = 5;
const SEND_DEADLINE_MS = 18_000;

function telegramText(value: unknown): string {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function dedupKey(type: string, isoDate: string): string {
  return `${type}_${isoDate}`;
}

// The event time is printed in each reader's saved timezone, UTC when none is saved (lib/macroAlertPrefs.ts eventTimeIn).

type CalEvent = {
  name: string; type: string; isoDate: string; impact: string;
  previous?: string; estimate?: string; actual?: string;
};

async function fetchUpcomingEvents(): Promise<CalEvent[]> {
  try {
    /* This app is hosted on Render, so VERCEL_URL used to sit here and never
       resolved. Worse than dead: Vercel sets it as a bare hostname with no
       scheme, so had it ever been present the template below would have built
       `myapp.vercel.app/api/econ-calendar` and thrown on fetch. */
    const base = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
    const url = `${base}/api/econ-calendar`;
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return [];
    const data = await res.json() as { events?: CalEvent[] };
    return data.events ?? [];
  } catch { return []; }
}

async function sendTelegram(token: string, chatId: string, text: string): Promise<boolean> {
  // Same send-only kill switch as app/api/telegram/alert/route.ts's tg() -
  // this cron has its own independent send helper (not shared code), so it
  // needs its own check to stay covered by the same /ops/config switch.
  if (!(await isFeatureEnabled('telegram'))) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
      signal: AbortSignal.timeout(8_000),
    });
    return (await res.json()).ok === true;
  } catch { return false; }
}

/* A HEARTBEAT AT EVERY RUN (lib/scheduledJobs.json): ok = the run did its work, also when there was nothing to send (no recipients, all muted, no event due); not ok only when it answered 5xx. /api/health reports the age of the last ok run. */
export async function GET(req: Request) {
  const res = await run(req);
  if (res.status !== 401) reportHealth('macro-alert', 'market', res.status < 500, `HTTP ${res.status}`);
  return res;
}

async function run(req: Request): Promise<NextResponse> {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return NextResponse.json({ error: 'TELEGRAM_BOT_TOKEN not set' }, { status: 503 });

  // Telegram alerts are Pro-only - resolve entitled users (paid Pro OR active
  // trial, matching lib/entitlements.ts) before collecting recipients (same
  // gate as app/api/telegram/alert/route.ts - see that file's comment for why
  // role === 'pro' alone silently drops trial users for the whole 14 days).
  const proUserIds = new Set<string>();
  try {
    const admin = getSupabaseAdmin();
    // Paged (#1397) - a plain read stops at 1000 rows, and a Pro user past
    // that point was treated as free and never sent a macro alert.
    const { data } = await selectAllRows('macro-alert:user_subscriptions', 'user_id', () =>
      admin.from(T.user_subscriptions).select('user_id, role, trial_ends_at, current_period_end'));
    const now = Date.now();
    for (const row of data ?? []) {
      // #1630 GO-LIVE 1: paid Pro ends with the paid time (period end + 48 h), not only in the AI routes. One shared rule, lib/paidPeriod.ts.
      if (planKindOfRow(row, now) !== 'free') proUserIds.add(row.user_id as string);
    }
  } catch { /* admin not configured - chatIds falls back to the env var below */ }

  // Collect Pro users' Telegram chat IDs. Paused, snoozed or in quiet hours (lib/alertQuiet.ts) gets no macro alert either, same as the main alert cron.
  const held = await loadHeldUserIds(Date.now());
  const chatIds: string[] = [];
  try {
    const admin = getSupabaseAdmin();
    // Paged (#1397) - a plain read stops at 1000 connected chats.
    const { data } = await selectAllRows('macro-alert:recipients', 'user_id', () => admin
      .from(T.user_settings)
      .select('user_id, telegram_chat_id')
      .not('telegram_chat_id', 'is', null)
      .neq('telegram_chat_id', ''));
    for (const row of data ?? []) {
      if (!proUserIds.has(row.user_id as string) || held.has(row.user_id as string)) continue;
      const id = (row.telegram_chat_id as string)?.trim();
      if (id && !chatIds.includes(id)) chatIds.push(id);
    }
  } catch { /* admin not configured */ }

  const envId = process.env.TELEGRAM_CHAT_ID;
  if (envId && !chatIds.includes(envId)) chatIds.push(envId);

  if (chatIds.length === 0) {
    return NextResponse.json({ skipped: true, reason: 'No Telegram recipients' });
  }

  /* The "Macro headlines" switch (muted_alerts `macro_news`) and each reader's timezone (#1651). An unreadable mute list sends nothing
     this run and marks nothing, so the next run inside the 55-85 min window tries again. */
  const prefs = await loadMacroChatPrefs();
  if (!prefs) return NextResponse.json({ skipped: true, reason: 'prefs_unreadable' });
  const recipients = chatIds.filter(id => !prefs.mutedChats.has(id));
  if (recipients.length === 0) {
    return NextResponse.json({ skipped: true, reason: 'All recipients muted macro alerts' });
  }
  /* EACH CHAT IN ITS OWNER'S LANGUAGE (PM's review, 2026-12-25: this message was always English), through the same label tables as the main alerts. A failed read leaves English. */
  const localeOf = (chatId: string): TgLocale => tgLocaleOf(prefs.langByChat.get(chatId) ?? null);
  let labelsByLocale = new Map<TgLocale, Record<string, string> | null>();
  try { labelsByLocale = await tgLabelsForAll(new Set(recipients.map(localeOf))); } catch { /* English */ }

  // Fetch upcoming events
  const events = await fetchUpcomingEvents();
  const now = Date.now();
  const startedAt = now;
  const fired: string[] = [];
  let cutShort = false;

  /* The record of who was already sent what: from the database when it can be read, else the in-memory copy (see memSent). */
  const stored = await loadSent(now);
  const sent: SentMap = stored ?? pruneSent(memSent, now);
  const persist = async () => {
    for (const k of Object.keys(memSent)) delete memSent[k];
    Object.assign(memSent, sent);
    await saveSent(sent, Date.now());
  };

  for (const event of events) {
    const eventMs = new Date(event.isoDate).getTime();
    const minsAway = (eventMs - now) / 60_000;

    // Only alert for events 55-85 min away (one 30-min cron window)
    if (minsAway < 55 || minsAway > 85) continue;

    const key = dedupKey(event.type, event.isoDate);
    const todo = pendingChats(sent[key], recipients);
    if (todo.length === 0) continue;

    const emoji = IMPACT_EMOJI[event.type] ?? '📌';
    const minsStr = Math.round(minsAway);

    const msgIn = (timeZone: string | null, locale: TgLocale) => {
      const labels = labelsByLocale.get(locale) ?? null;
      let msg = `${emoji} ${tgText('TG_MACRO_EVENT_SOON', labels, { mins: minsStr })}\n\n`;
      // The calendar's text goes into an HTML message, so it is escaped: a stray < or & makes Telegram refuse the whole message.
      msg += `<b>${telegramText(event.name)}</b>\n`;
      msg += `🕐 ${eventTimeIn(event.isoDate, timeZone)}\n`;
      /* THE PARTS THAT EXIST, JOINED (off-site failing-text sweep, PM 2026-11-20): a previous value without an estimate no longer starts the line with a separator. */
      const figures = [event.estimate ? tgText('TG_MACRO_ESTIMATE', labels, { value: telegramText(event.estimate) }) : '', event.previous ? tgText('TG_MACRO_PREV', labels, { value: telegramText(event.previous) }) : ''].filter(Boolean);
      if (figures.length) msg += figures.join('  |  ') + '\n';
      /* ONLY WHAT OUR CALENDAR MARKS HIGH SAYS SO (PM, item L 3): PPI, PCE, GDP, retail sales and Fed speakers are medium there, and every reminder ended "High-impact release". */
      if (event.impact === 'high') msg += `\n${tgText('TG_MACRO_HIGH_IMPACT', labels)}`;
      return msg;
    };

    /* CLAIM THEN SEND: the chats are written into the record BEFORE any message goes out, so a second run (a restart, an overlapping trigger) sees them as reached.
       Those that fail or are not reached are released again below so a later run inside the window retries them. */
    const entry = (sent[key] ??= { at: now, chats: [] });
    entry.chats.push(...todo);
    await persist();

    const failed: string[] = [];
    let ok = 0;
    let i = 0;
    for (; i < todo.length; i += SEND_BATCH) {
      if (Date.now() - startedAt > SEND_DEADLINE_MS) { cutShort = true; break; }
      const part = todo.slice(i, i + SEND_BATCH);
      const results = await Promise.all(part.map(chatId => sendTelegram(token, chatId, msgIn(prefs.tzByChat.get(chatId) ?? null, localeOf(chatId)))));
      results.forEach((good, j) => { if (good) ok++; else failed.push(part[j]); });
    }
    const release = new Set([...failed, ...todo.slice(i)]);
    if (release.size > 0) entry.chats = entry.chats.filter(c => !release.has(c));
    if (entry.chats.length === 0) delete sent[key];
    await persist();

    if (ok > 0) fired.push(event.name);
    if (cutShort) break;
  }

  return NextResponse.json({ ok: true, fired, checked: events.length, ...(cutShort ? { note: 'time guard: some chats not reached, left for the next run in the window' } : {}) });
}
