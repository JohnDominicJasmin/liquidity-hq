/* QA (31 Dec): #3760 in the browser, on the runner's LOCAL database (merged dev): an account whose plan is cancelled sees the SAME end date in Settings as the account's own plan read (/api/subscription) gives, and the plan ends at that
 * date with no 48 h after it; the same account NOT cancelled keeps its 48 h. Four states, each a fresh test account (made through the auth admin API and psql on the runner's own database, dropped after):
 *   A  cancelled (membership link says so, mark true), paid to 3 days ahead: still Pro; Settings and the plan read show the same end date
 *   B  cancelled, paid to 1 hour AGO: Free at once (no grace)
 *   C  NOT cancelled (mark false), paid to 1 hour ago: still Pro (the 48 h grace)
 *   D  two memberships, one cancelled, one renewing (mark false), paid to 1 hour ago: still Pro (the 48 h grace)
 * Pictures of Settings for A, B, C. Nothing touches dev or production: the spec stops unless the app points at the local database. */
import { test, expect } from '@playwright/test';
import { createHash, randomBytes } from 'node:crypto';
import { signedInContext, SUPABASE_URL } from './_auth';
import { KEY, LOCAL, P, psql, signIn } from './_pay3583';
import { dropOwnAccount, type OwnAccount } from './_ownAccount';
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
let BASE = '';   /* the full address of the app under test: the project's baseURL (set per test) */
async function account(label: string, endMs: number, links: boolean[]): Promise<OwnAccount> {
  if (!LOCAL || !KEY) throw new Error('local database only');
  const stamp = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`; const email = `qa-cm-${label}-${stamp}@example.test`; const password = `Cm-${randomBytes(12).toString('hex')}!7`;
  const r = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, email_confirm: true }) });
  const j = (await r.json().catch(() => ({}))) as { id?: string }; if (!r.ok || !j.id) throw new Error(`account ${r.status}`);
  await new Promise((res) => setTimeout(res, 1500));
  expect(psql(`insert into ${P}user_onboarding (user_id, profile_complete, tour_seen) values ('${j.id}', true, true) on conflict (user_id) do update set profile_complete = true, tour_seen = true`).ok).toBe(true);
  /* the runner database is a snapshot of dev from before 20261230p: the column the PR adds is added here, on the runner database only (the same statement the migration holds) */
  const col = psql(`alter table ${P}user_subscriptions add column if not exists cancel_at_period_end boolean not null default false`); if (!col.ok) throw new Error(`column: ${col.err.slice(0, 200)}`);
  const allCancelled = links.length > 0 && links.every(Boolean);
  const up = psql(`update ${P}user_subscriptions set role = 'pro', trial_ends_at = null, current_period_end = '${new Date(endMs).toISOString()}', billing_provider = 'whop', plan = 'standard_monthly', cancel_at_period_end = ${allCancelled} where user_id = '${j.id}'`); if (!up.ok) throw new Error(`plan row: ${up.err.slice(0, 200)}`);
  links.forEach((cancelled, i) => { const id = `mem_QA${label}${i}${stamp}`; const hash = createHash('sha256').update(`membership:${id}`).digest('hex');
    expect(psql(`insert into ${P}whop_webhook_events (payload_hash, event, resource_id, body) values ('${hash}', 'lhq.membership', '${id}', '{"account_id":"${j.id}","plan":"standard_monthly","cancel_at_period_end":${cancelled},"canceled_at":${cancelled ? `"${new Date().toISOString()}"` : 'null'}}'::jsonb)`).ok).toBe(true); });
  return { id: j.id, email, password };
}
const plan = async (acc: OwnAccount) => { const t = await signIn(acc.email, acc.password); const r = await fetch(`${BASE}/api/subscription`, { headers: { Authorization: `Bearer ${t.access_token}` } }); return { status: r.status, body: (await r.json()) as Record<string, unknown> }; };
const HOUR = 3_600_000, DAY = 24 * HOUR;
const cases: Array<{ id: string; label: string; end: () => number; links: boolean[]; role: 'pro' | 'free'; cancelled: boolean }> = [
  { id: 'A', label: 'cancelled, paid 3 days ahead', end: () => Date.now() + 3 * DAY, links: [true], role: 'pro', cancelled: true },
  { id: 'B', label: 'cancelled, paid until 1 hour ago', end: () => Date.now() - HOUR, links: [true], role: 'free', cancelled: true },
  { id: 'C', label: 'not cancelled, paid until 1 hour ago', end: () => Date.now() - HOUR, links: [false], role: 'pro', cancelled: false },
  { id: 'D', label: 'two memberships, one cancelled, paid until 1 hour ago', end: () => Date.now() - HOUR, links: [true, false], role: 'pro', cancelled: false },
];
for (const c of cases) test(`${c.id}. ${c.label}`, async ({ browser }, ti) => {
  BASE = String(ti.project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3100').replace(/\/$/, '');
  const endMs = c.end(); const acc = await account(c.id, endMs, c.links);
  try {
    const p = await plan(acc); console.log(`[CM3760] ${c.id}: /api/subscription ${p.status} role=${String(p.body.role)} cancelAtPeriodEnd=${String(p.body.cancelAtPeriodEnd)} currentPeriodEnd=${String(p.body.currentPeriodEnd)}`);
    expect(p.status).toBe(200); expect(p.body.role, 'the plan read gives the wrong plan').toBe(c.role); expect(new Date(String(p.body.currentPeriodEnd)).getTime(), 'the end date was changed').toBe(endMs);
    if (c.id !== 'D') expect(p.body.cancelAtPeriodEnd === true, 'the cancel state of the plan read').toBe(c.cancelled);
    const ctx = await signedInContext(browser, { email: acc.email, password: acc.password }, { viewport: { width: 1280, height: 900 }, theme: 'dark', context: { locale: 'en-US', timezoneId: 'UTC' } });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
    const page = await ctx.newPage();
    try {
      await page.goto('/settings', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(8000);
      const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
      const d = new Date(endMs); const month = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }); const dayNum = String(d.getUTCDate());
      const sees = new RegExp(`${month}[a-z]*\\.? ${dayNum}\\b|${dayNum} ${month}`, 'i').test(text);
      const around = (text.match(/.{0,90}(Pro|Free|Cancel|cancel|ends|until|renew).{0,120}/g) ?? []).slice(0, 6);
      console.log(`[CM3760] ${c.id}: Settings shows the end date (${month} ${dayNum}): ${sees}; plan words: ${JSON.stringify(around)}`);
      await ti.attach(`settings-${c.id}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      if (c.id === 'A') expect(sees, 'Settings does not show the end date the plan read gives').toBe(true);
    } finally { await ctx.close().catch(() => undefined); }
  } finally { await dropOwnAccount(acc).catch(() => undefined); }
});
