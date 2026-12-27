/* #2962, boxes 142y and 142ae: THE PROOF, on the runner's local stack only (PM, 27 Dec). A practice Whop webhook SIGNED the way Whop signs (Standard Webhooks, HMAC-SHA256 with the runner's practice secret) goes to the real route /api/whop/webhook of the runner build;
 * the mail sender (Brevo) is a stand-in that writes every message it is asked to send to qa/.mail-log.jsonl (qa/server-intercept.mjs, QA_MAIL_STANDIN); the database is the throwaway local one. No real payment, no real mail, nothing on the live site.
 *   142y  a payer who pays with an email that has no account: ONE mail, to that payer, with the one thing to do; a replay of the same delivery and a second delivery of the same payment send NO second mail; the payer's email never unlocks Pro for anyone (the free fixture account stays free)
 *   142ae a renewal that fails: the account's own email gets ONE mail (once per paid period), a replay and a second failure notice in the same period send none; the account is still Pro (a failed renewal changes no access) and the banner is on the screen
 * Prints "[W2962] ..." lines; the banner pictures are attached. Rows it writes on the local database are put back at the end. Skips unless the app points at the runner's local stack and holds its service key. */
import { test, expect } from '@playwright/test';
import { createHmac } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON, FIXTURES } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { KEY, LOCAL, LOCAL_ONLY_REASON, P, psql, tokenOf } from './_pay3583';
import { holdPlacesLock } from './_placesLock';
holdPlacesLock();   /* one writer of the shared rows (founding places, account B) at a time: see _placesLock.ts */

const say = (s: string) => console.log(`[W2962] ${s}`);
const SECRET = 'ws_qa_practice_secret_not_real';
const PLAN_MONTHLY = 'plan_QA_MONTHLY';
const MAIL_LOG = process.env.QA_MAIL_LOG || 'qa/.mail-log.jsonl';
/* A SKIP ON A PAYMENT TEST MUST BE SEEN (PM, 27 Dec): the ::warning:: line shows in the run summary of the workflow, so a run that skipped this proof cannot read as a run that passed it. */
if (!AUTH_READY || !LOCAL || !KEY) console.log(`::warning title=payment test skipped::whop-2962-proof did not run: ${!AUTH_READY ? AUTH_SKIP_REASON : LOCAL_ONLY_REASON}`);
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });

type Mail = { at: number; to: string[]; subject: string | null; text: string };
const mails = (): Mail[] => (existsSync(MAIL_LOG) ? readFileSync(MAIL_LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Mail) : []);
const mailTo = (email: string, since: number) => mails().filter((m) => m.at >= since && m.to.includes(email));
const stamp = Date.now().toString(36);

function event(type: 'payment.succeeded' | 'payment.failed', o: { id: string; payId: string; email: string; memId: string }) {
  const failed = type === 'payment.failed';
  return JSON.stringify({ id: o.id, type, api_version: 'v1', timestamp: new Date().toISOString(), account_id: 'biz_ours', data: { id: o.payId, status: failed ? 'failed' : 'paid', substatus: failed ? 'failed' : 'succeeded', total: 49, usd_total: 49, currency: 'usd', user: { id: `user_${stamp}`, email: o.email }, plan: { id: PLAN_MONTHLY }, company: { id: 'biz_ours' }, membership: { id: o.memId }, paid_at: new Date().toISOString() } });
}
function headers(body: string, id: string) { const ts = String(Math.floor(Date.now() / 1000)); const sig = 'v1,' + createHmac('sha256', Buffer.from(SECRET, 'utf8')).update(`${id}.${ts}.${body}`).digest('base64'); return { 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': sig, 'content-type': 'application/json' }; }

test('142y and 142ae: signed practice webhooks, a stood-in mail sender, once and not twice, and the banner', async ({ browser, request }) => {
  /* THE PREMISE, NAMED: the practice webhook is signed with the runner's practice secret and the mail goes to the stand-in sender; a runner without them used to give "0 mails" and read like a product fault. */
  expect(process.env.QA_MAIL_STANDIN, 'premise: the runner build must be started with QA_MAIL_STANDIN=1 (ci.yml / local-db-e2e.yml set it)').toBe('1');
  expect(process.env.WHOP_WEBHOOK_SECRET, 'premise: the runner build must hold the practice webhook secret').toBe(SECRET);
  expect(process.env.BREVO_API_KEY, 'premise: the runner build must hold a mail key (the stand-in answers instead of Brevo only when a key is set)').toBeTruthy();
  const ids = { payY: `pay_QA_142y_${stamp}`, memY: `mem_QA_142y_${stamp}`, payA1: `pay_QA_142ae_1_${stamp}`, payA2: `pay_QA_142ae_2_${stamp}`, memA: `mem_QA_142ae_${stamp}` };
  const t0 = Date.now() - 1000;
  const send = async (body: string, id: string) => { const r = await request.post('/api/whop/webhook', { headers: headers(body, id), data: body }); return { status: r.status(), json: (await r.json().catch(() => ({}))) as Record<string, unknown> }; };
  const A = FIXTURES.aId, B = FIXTURES.bId;
  const subRow = (u: string) => psql(`select coalesce(role,'-')||'|'||coalesce(current_period_end::text,'-')||'|'||coalesce(billing_provider,'-') from ${P}user_subscriptions where user_id = '${u}'`).out;
  const savedB = psql(`select row_to_json(s) from ${P}user_subscriptions s where user_id = '${B}'`).out; const rowsB0 = subRow(B); const rowsA0 = subRow(A);
  try {
    /* control: the route checks the signature (an unsigned delivery is refused) */
    const unsigned = await request.post('/api/whop/webhook', { headers: { 'content-type': 'application/json' }, data: '{}' });
    say(`CONTROL: an unsigned delivery is answered ${unsigned.status()} (the signature is checked)`); expect(unsigned.status(), 'CONTROL: unsigned is refused').toBe(401);

    /* ---------- 142y: a payer with an email that has no account ---------- */
    const payer = `other-payer-${stamp}@example.test`; const bEmail = FIXTURES.bEmail;
    expect(payer.toLowerCase() === bEmail.toLowerCase() || payer.toLowerCase() === FIXTURES.aEmail.toLowerCase(), 'the payer email is neither fixture email').toBe(false);
    const y1 = event('payment.succeeded', { id: `msg_y1_${stamp}`, payId: ids.payY, email: payer, memId: ids.memY }); const m0 = mails().length;
    const r1 = await send(y1, `msg_y1_${stamp}`); const mm1 = mailTo(payer, t0);
    say(`142y first delivery (payment ${ids.payY}, payer email with no account): the route answered ${r1.status} ${JSON.stringify(r1.json)}; mail to the payer: ${mm1.length}; mails sent in all by this step ${mails().length - m0}`);
    for (const m of mm1) say(`142y mail: to ${JSON.stringify(m.to)}; subject ${JSON.stringify(m.subject)}; begins ${JSON.stringify(m.text.slice(0, 200))}`);
    expect(mm1.length, '142y: ONE mail goes to the payer').toBe(1); expect(mails().length - m0, '142y: nobody else gets mail').toBe(1);
    const r2 = await send(y1, `msg_y1_${stamp}`); say(`142y the SAME delivery again (a Whop retry): answered ${r2.status} ${JSON.stringify(r2.json)}; mail to the payer now ${mailTo(payer, t0).length}`); expect(mailTo(payer, t0).length, '142y: a replay sends no second mail').toBe(1);
    const y2 = event('payment.succeeded', { id: `msg_y2_${stamp}`, payId: ids.payY, email: payer, memId: ids.memY }); const r3 = await send(y2, `msg_y2_${stamp}`);
    say(`142y the same payment in a NEW delivery (new webhook id and bytes): answered ${r3.status} ${JSON.stringify(r3.json)}; mail to the payer now ${mailTo(payer, t0).length}`); expect(mailTo(payer, t0).length, '142y: a second delivery of the same payment sends no second mail').toBe(1);
    const bNow = subRow(B); const aNow = subRow(A); const payerRow = psql(`select count(*) from ${P}user_subscriptions where user_id in (select id from auth.users where lower(email) = '${payer.toLowerCase()}')`).out;
    say(`142y a different email never unlocks Pro: free fixture account B before "${rowsB0}" and after "${bNow}"; account A before "${rowsA0}" and after "${aNow}"; subscription rows for the payer's email: ${payerRow}`);
    expect(bNow, '142y: the free account stays as it was').toBe(rowsB0); expect(aNow, '142y: the Pro account stays as it was').toBe(rowsA0); expect(payerRow, '142y: no row for the payer email').toBe('0');

    /* ---------- 142ae: a failed renewal ---------- */
    const aEmail = FIXTURES.bEmail; const t1 = Date.now() - 1000;
    const s1 = event('payment.succeeded', { id: `msg_s1_${stamp}`, payId: ids.payA1, email: aEmail, memId: ids.memA }); const rs = await send(s1, `msg_s1_${stamp}`);
    say(`142ae setup: a practice payment for the free fixture account B's own email (account A holds an admin grant, which a payment never replaces): answered ${rs.status} ${JSON.stringify(rs.json)}; account B now "${subRow(B)}"; mails to A so far ${mailTo(aEmail, t1).length}`); expect(rs.json.granted, '142ae setup: the payment is applied').toBeTruthy();
    const end = psql(`update ${P}user_subscriptions set current_period_end = now() - interval '2 hours' where user_id = '${B}' returning current_period_end`); expect(end.ok, 'the paid period is set to have ended 2 hours ago').toBe(true);
    const tf = Date.now() - 1000; const f1 = event('payment.failed', { id: `msg_f1_${stamp}`, payId: ids.payA1, email: aEmail, memId: ids.memA }); const rf1 = await send(f1, `msg_f1_${stamp}`);
    const mf1 = mailTo(aEmail, tf); say(`142ae the failed renewal (first delivery): answered ${rf1.status} ${JSON.stringify(rf1.json)}; mail to the account's email: ${mf1.length}`);
    for (const m of mf1) say(`142ae mail: to ${JSON.stringify(m.to)} (the account's own email); subject ${JSON.stringify(m.subject)}; begins ${JSON.stringify(m.text.slice(0, 220))}`);
    expect(mf1.length, '142ae: ONE mail goes to the customer').toBe(1);
    const rf2 = await send(f1, `msg_f1_${stamp}`); say(`142ae the SAME failure again (a Whop retry): answered ${rf2.status} ${JSON.stringify(rf2.json)}; mail now ${mailTo(aEmail, tf).length}`); expect(mailTo(aEmail, tf).length, '142ae: a replay sends no second mail').toBe(1);
    const f2 = event('payment.failed', { id: `msg_f2_${stamp}`, payId: ids.payA2, email: aEmail, memId: ids.memA }); const rf3 = await send(f2, `msg_f2_${stamp}`);
    say(`142ae a SECOND failure notice for the same unpaid period (new payment id): answered ${rf3.status} ${JSON.stringify(rf3.json)}; mail now ${mailTo(aEmail, tf).length}`); expect(mailTo(aEmail, tf).length, '142ae: one mail per paid period').toBe(1);
    const tok = await tokenOf('b'); const subRes = await request.get('/api/subscription', { headers: { Authorization: `Bearer ${tok.access_token}` } }); const sub = (await subRes.json()) as { role?: string; paymentFailed?: boolean };
    say(`142ae account B's own subscription read: role ${sub.role}, paymentFailed ${sub.paymentFailed} (a failed renewal changes no access)`); expect(sub.paymentFailed, '142ae: the failure is recorded').toBe(true); expect(sub.role, '142ae: access is not removed').toBe('pro');
    for (const [w, h] of [[1280, 900], [390, 844]] as const) {
      const ctx = await signedInContext(browser, 'b', { viewport: { width: w, height: h }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
      const page = await ctx.newPage(); await installPaidAiFence(page);
      try { await gotoSignedIn(page, '/dashboard'); const banner = page.locator('[data-testid="payment-failed-banner"]').first(); await banner.waitFor({ state: 'visible', timeout: 30_000 }).catch(() => undefined); const shown = await banner.isVisible().catch(() => false); const text = shown ? ((await banner.innerText()).replace(/\s+/g, ' ').trim()) : '';
        const link = shown ? await banner.locator('a').first().getAttribute('href') : null; say(`142ae the banner on screen at ${w}: ${shown ? `visible, "${text}", link ${link}` : 'NOT shown'}`);
        const shot = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: Math.min(h, 360) } }).catch(() => null); if (shot) await test.info().attach(`banner-${w}`, { body: shot, contentType: 'image/png' }); expect(shown, `142ae: the banner is shown at ${w}`).toBe(true);
      } finally { await ctx.close().catch(() => {}); }
    }
  } finally {
    /* put the rows back */
    if (savedB) psql(`update ${P}user_subscriptions u set role = s.role, current_period_end = s.current_period_end, billing_provider = s.billing_provider, plan = s.plan from json_populate_record(null::${P}user_subscriptions, '${savedB.replace(/'/g, "''")}'::json) s where u.user_id = '${B}'`); else psql(`delete from ${P}user_subscriptions where user_id = '${B}'`);
    psql(`delete from ${P}whop_webhook_events where resource_id in ('${ids.payY}','${ids.payA1}','${ids.payA2}','${ids.memY}','${ids.memA}')`);
    say(`rows put back (account B is the one the 142ae steps change): account A now "${subRow(A)}" (was "${rowsA0}"); account B "${subRow(B)}" (was "${rowsB0}")`);
  }
});
