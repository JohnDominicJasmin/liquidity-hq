/* SETTINGS > SUBSCRIPTION FOR THE OTHER PLANS, AND WHAT "SWITCH TO YEARLY" ASKS (QA, 28 Dec; #1630 boxes "Settings > Subscription: price, renewal line and Switch to yearly ($190 for a founding member, $290 for others)",
 * "The two-week plan is gone from every page; a member already on it keeps the right words in Settings", "A founding member's ... switch to yearly"). Runner build, the throwaway local database, NO replaced answers:
 * a SIGNED practice Whop payment (Standard Webhooks, the runner's practice secret, practice plan ids) for each plan goes to the real /api/whop/webhook for the free fixture B; B is signed in and Settings read; "Switch to
 * yearly" is pressed and the sentence "You pay $N now." read. Nothing is bought. B's row and the practice rows are put back at the end. Prints "[SETGAPS] ...". Local stack only.
 *   S1  standard monthly, places taken (50): price line "$29 a month", the renewal line, Switch to yearly asks $290
 *   S2  standard yearly: "$290 a year", NO Switch to yearly
 *   S3  the old two-week plan: "$20 every two weeks" (the member keeps the right words), NO Switch to yearly, no old price anywhere but that line
 *   S4  founding monthly, places taken: "$19 a month", Switch to yearly asks $190 (a running founding member keeps the founding price)
 *   S5  the old monthly plan: places free -> asks $190 (any new purchase gets the founding price while places are free: PM, 28 Dec), places taken -> $290
 *   S6  standard monthly, places free: asks $190 (same rule)
 * The renewal line ("Renews <date>") is read on every card that has a monthly or yearly plan: Whop's own next charge date comes in the payment body (membership.renewal_period_end). */
import { test, expect } from '@playwright/test';
import { createHmac } from 'node:crypto';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON, FIXTURES } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { KEY, LOCAL, LOCAL_ONLY_REASON, P, psql, tokenOf } from './_pay3583';
import { holdPlacesLock } from './_placesLock';
holdPlacesLock();   /* it writes the founding-places rows and B's subscription: one writer at a time (see _placesLock.ts) */

const say = (s: string) => console.log(`[SETGAPS] ${s}`);
const SECRET = 'ws_qa_practice_secret_not_real';
const PLANS = { standard_monthly: 'plan_QASTANDM01', standard_annual: 'plan_QASTANDA01', fortnightly: 'plan_QA_FORTNIGHTLY', founding_monthly: 'plan_QAFOUNDM01', monthly: 'plan_QA_MONTHLY' } as const;
const TOTAL: Record<keyof typeof PLANS, number> = { standard_monthly: 29, standard_annual: 290, fortnightly: 20, founding_monthly: 19, monthly: 49 };
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
test.describe.configure({ mode: 'serial', retries: 0, timeout: 1_200_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
const stamp = Date.now().toString(36);
const INIT = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', 'dark'); } catch { /* private */ } };
const setPlaces = (state: 'open' | 'gone') => { psql(`delete from ${P}founding_places`); if (state === 'gone') psql(`insert into ${P}founding_places (place_key, excluded) select md5('qa-place-' || g::text) || md5('qa-key-' || g::text), false from generate_series(1, 50) g`); };
const renews = () => new Date(Date.now() + 30 * 86_400_000).toISOString();
const event = (o: { id: string; payId: string; email: string; memId: string; plan: string; total: number }) => JSON.stringify({ id: o.id, type: 'payment.succeeded', api_version: 'v1', timestamp: new Date().toISOString(), account_id: 'biz_ours', data: { id: o.payId, status: 'paid', substatus: 'succeeded', total: o.total, usd_total: o.total, currency: 'usd', user: { id: `user_${stamp}`, email: o.email }, plan: { id: o.plan }, company: { id: 'biz_ours' }, membership: { id: o.memId, renewal_period_end: renews() }, paid_at: new Date().toISOString() } });
const headers = (body: string, id: string) => { const ts = String(Math.floor(Date.now() / 1000)); const sig = 'v1,' + createHmac('sha256', Buffer.from(SECRET, 'utf8')).update(`${id}.${ts}.${body}`).digest('base64'); return { 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': sig, 'content-type': 'application/json' }; };

test('S1-S6: Settings > Subscription for the standard, two-week, founding and old monthly plans, and what Switch to yearly asks', async ({ browser, request }) => {
  const B = FIXTURES.bId; const savedB = psql(`select row_to_json(s) from ${P}user_subscriptions s where user_id = '${B}'`).out; const ids: string[] = []; const bad: string[] = [];
  const reset = () => { psql(`delete from ${P}whop_webhook_events where resource_id in (${ids.map((i) => `'${i}'`).join(',') || "''"})`); psql(`update ${P}user_subscriptions set role = 'free', plan = null, current_period_end = null, billing_provider = null where user_id = '${B}'`); };
  const scenario = async (name: string, plan: keyof typeof PLANS, places: 'open' | 'gone', want: { price: RegExp; switchAsks: number | null; shot?: boolean }) => {
    reset(); setPlaces('open'); const n = `${stamp}_${name}`; const pay = `pay_QA_g_${n}`, mem = `mem_QA_g_${n}`; ids.push(pay, mem);
    const body = event({ id: `msg_g_${n}`, payId: pay, email: FIXTURES.bEmail, memId: mem, plan: PLANS[plan], total: TOTAL[plan] });
    const r = await request.post('/api/whop/webhook', { headers: headers(body, `msg_g_${n}`), data: body }); const rj = await r.json().catch(() => ({})) as { granted?: string };
    say(`${name}: the signed payment for ${plan}: ${r.status()} granted ${rj.granted}`); if (r.status() !== 200 || rj.granted !== plan) bad.push(`${name}: the payment was not granted as ${plan} (${r.status()} ${JSON.stringify(rj)})`);
    setPlaces(places);
    const ctx = await signedInContext(browser, 'b', { viewport: { width: 390, height: 844 }, theme: 'dark' }); await ctx.addInitScript(INIT); const page = await ctx.newPage(); await installPaidAiFence(page);
    try {
      await gotoSignedIn(page, '/settings'); await page.waitForSelector('[data-testid="settings-sub-price"]', { timeout: 40_000 }); await page.waitForTimeout(2_500);
      const price = (await page.locator('[data-testid="settings-sub-price"]').first().innerText()).replace(/\s+/g, ' ').trim();
      /* the subscription card: climb from the price line to the smallest ancestor that also holds the renewal or paid-until line */
      const card = await page.evaluate(() => { const e = document.querySelector('[data-testid="settings-sub-price"]') as HTMLElement; let n: HTMLElement | null = e; for (let i = 0; i < 6 && n?.parentElement; i++) { if (/(Renews|Paid until) /.test(n.innerText)) break; n = n.parentElement; } return (n?.innerText ?? '').replace(/\s+/g, ' ').replace(/[\w.+-]+@[\w.-]+/g, '(address)').trim(); });
      const sw = page.getByRole('button', { name: /^switch to yearly/i }); const swCount = await sw.count();
      say(`${name}: price line "${price}"; card: ${card.slice(0, 260)}; Switch to yearly offered: ${swCount > 0}`);
      if (!want.price.test(price)) bad.push(`${name}: price line "${price}"`);
      if (/\$\s?(49|490|20)(?![\d,.])/.test(card.replace(price, '')) ) bad.push(`${name}: an old price in the card outside the price line`);
      if (plan !== 'fortnightly' && !/Renews\s+\S+/.test(card)) bad.push(`${name}: no renewal line ("Renews <date>") in the card: ${card.slice(0, 160)}`);
      if (want.switchAsks === null) { if (swCount > 0) bad.push(`${name}: Switch to yearly is offered`); }
      else if (swCount === 0) bad.push(`${name}: Switch to yearly is NOT offered`);
      else {
        await sw.first().click(); await page.waitForTimeout(3_000);
        const dlg = await page.getByText(/You pay \$\d+ now\./).first().innerText({ timeout: 10_000 }).then((s) => s.replace(/\s+/g, ' ').trim()).catch(() => '');
        const asked = Number(dlg.match(/You pay \$(\d+) now\./)?.[1] ?? NaN); say(`${name}: Switch to yearly asks "${dlg.slice(0, 120)}"`);
        if (asked !== want.switchAsks) bad.push(`${name}: Switch to yearly asks $${asked}, expected $${want.switchAsks}`);
        if (want.shot) { const png = await page.screenshot({ fullPage: false }).catch(() => null); if (png) await test.info().attach(`${name}-switch-dialog`, { body: png, contentType: 'image/png' }); }
      }
    } finally { await ctx.close().catch(() => undefined); }
  };
  try {
    void tokenOf;
    await scenario('S1 standard monthly, places taken', 'standard_monthly', 'gone', { price: /\$29 a month/, switchAsks: 290, shot: true });
    await scenario('S2 standard yearly', 'standard_annual', 'gone', { price: /\$290 a year/, switchAsks: null });
    await scenario('S3 two-week plan', 'fortnightly', 'gone', { price: /\$20 every two weeks/, switchAsks: null, shot: true });
    await scenario('S4 founding monthly, places taken', 'founding_monthly', 'gone', { price: /\$19 a month/, switchAsks: 190, shot: true });
    await scenario('S5a old monthly, places free', 'monthly', 'open', { price: /\$49 a month/, switchAsks: 190 });
    await scenario('S5b old monthly, places taken', 'monthly', 'gone', { price: /\$49 a month/, switchAsks: 290 });
    await scenario('S6 standard monthly, places free', 'standard_monthly', 'open', { price: /\$29 a month/, switchAsks: 190 });
  } finally {
    if (savedB) psql(`update ${P}user_subscriptions u set role = s.role, current_period_end = s.current_period_end, billing_provider = s.billing_provider, plan = s.plan from json_populate_record(null::${P}user_subscriptions, '${savedB.replace(/'/g, "''")}'::json) s where u.user_id = '${B}'`);
    psql(`delete from ${P}whop_webhook_events where resource_id in (${ids.map((i) => `'${i}'`).join(',') || "''"})`); psql(`delete from ${P}founding_places`);
    say(`B's row put back: ${psql(`select coalesce(role,'-')||'|'||coalesce(plan,'-') from ${P}user_subscriptions where user_id = '${B}'`).out}`);
  }
  say(`${bad.length} findings${bad.length ? ': ' + bad.join(' | ') : ''}`); expect(bad, 'settings findings').toEqual([]);
});
