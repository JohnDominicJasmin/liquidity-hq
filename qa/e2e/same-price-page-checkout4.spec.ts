/* OPEN CHECK 4 (box c8065214925): the price on the page and at the checkout are the same in the two states that still had no browser cell. LOCAL DATABASE ONLY (it writes to the runner's own database and puts everything back); nothing paid.
 *   C  CONTROL: fewer than 50 places taken, Free account B: page (/api/pricing) and checkout (/api/checkout/plan with B's sign-in) both say founding, same dollars; the button carries that price and a press opens the panel
 *   A  RETURN AFTER THE END: 50 places taken, B was a founding member whose paid time ended 3 days ago (plan founding_monthly, period end in the past): page and checkout both say standard, same dollars; the button carries it; a press opens the panel (no price-changed alert)
 *   U  COUNT UNREADABLE: the places table cannot be read (renamed for the cell): page and checkout both say standard, same dollars; the button carries it; a press opens the panel
 * Prints "[SAME4] ..." lines. Dispatch-only, local stack only. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { KEY, LOCAL, LOCAL_ONLY_REASON, P, psql, rest, tokenOf } from './_pay3583';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
test.describe.configure({ retries: 0, timeout: 300_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const say = (s: string) => console.log(`[SAME4] ${s}`);
const PLACES = `${P}founding_places`; const SUBS = `${P}user_subscriptions`;

async function cell(browser: import('@playwright/test').Browser, id: string, expectTier: 'founding' | 'standard') {
  const tok = await tokenOf('b');
  const pricing = await (await fetch(`${process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000'}/api/pricing`)).json().catch(() => null) as { monthly: { tier: string; usd: number } | null } | null;
  const ctx = await signedInContext(browser, 'b', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  try {
    const pr = await page.request.get('/api/pricing'); const pj = await pr.json() as { monthly: { tier: string; usd: number } | null };
    const cr = await page.request.get('/api/checkout/plan?period=monthly', { headers: { Authorization: `Bearer ${tok.access_token}` } }); const cj = await cr.json() as { tier?: string; usd?: number; plan?: string };
    say(`${id}: page says ${JSON.stringify(pj.monthly)}; checkout answers ${cr.status()} ${JSON.stringify({ tier: cj.tier, usd: cj.usd, plan: cj.plan })}`);
    await gotoSignedIn(page, '/upgrade'); const buy = page.getByTestId('upgrade-buy'); await expect(buy).toBeVisible({ timeout: 40_000 }); await page.waitForTimeout(4000);
    const label = (await buy.innerText()).replace(/\s+/g, ' ').trim();
    await buy.click(); await page.waitForTimeout(5000);
    const opened = await page.getByTestId('checkout-method-panel').isVisible().catch(() => false);
    const alerts = (await page.locator('[role="alert"], [role="status"], .uo-alert').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => /price is now/i.test(t));
    say(`${id}: button "${label}"; panel opened ${opened}; price-changed alert ${JSON.stringify(alerts)}`);
    const shot = await page.screenshot().catch(() => null); if (shot) await test.info().attach(`same4-${id}`, { body: shot, contentType: 'image/png' });
    expect(pj.monthly?.tier, `${id}: page tier`).toBe(expectTier); expect(cj.tier, `${id}: checkout tier`).toBe(expectTier);
    expect(cj.usd, `${id}: same dollars on the page and at the checkout`).toBe(pj.monthly?.usd);
    expect(label, `${id}: the button carries that price`).toContain(`$${pj.monthly?.usd}`);
    expect(opened, `${id}: a press opens the panel`).toBe(true); expect(alerts, `${id}: no price-changed alert`).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
}

test.describe('same price on the page and at the checkout', () => {
  let userId = ''; let savedSub = ''; let savedKeys = ''; let keysKnown = false;
  test.beforeAll(async () => {
    userId = (await tokenOf('b')).user.id;
    savedSub = psql(`select coalesce(role,'') || '|' || coalesce(plan,'') || '|' || coalesce(current_period_end::text,'') from ${SUBS} where user_id = '${userId}'`).out;
    const k = psql(`select coalesce(string_agg(place_key, ','), '') from ${PLACES}`); keysKnown = k.ok; savedKeys = k.out;
    say(`saved: subscription row "${savedSub}"; places rows ${savedKeys ? savedKeys.split(',').length : 0} (read ok ${keysKnown})`);
    expect(keysKnown, 'the places table can be read and restored').toBe(true);
  });
  test.afterAll(async () => {
    const [role, plan, end] = savedSub.split('|');
    psql(`update ${SUBS} set role = ${role ? `'${role}'` : 'null'}, plan = ${plan ? `'${plan}'` : 'null'}, current_period_end = ${end ? `'${end}'` : 'null'} where user_id = '${userId}'`);
    psql(`alter table if exists ${PLACES}_qa_hidden rename to ${PLACES.split('.').pop()}`);
    psql(savedKeys ? `delete from ${PLACES} where place_key <> all (string_to_array('${savedKeys}', ','))` : `delete from ${PLACES}`);
    say(`restored: subscription "${psql(`select coalesce(role,'') || '|' || coalesce(plan,'') || '|' || coalesce(current_period_end::text,'') from ${SUBS} where user_id = '${userId}'`).out}"; places rows ${psql(`select count(*) from ${PLACES}`).out}`);
  });
  const fill = (n: number) => { psql(savedKeys ? `delete from ${PLACES} where place_key <> all (string_to_array('${savedKeys}', ','))` : `delete from ${PLACES}`); const r = psql(`insert into ${PLACES} (place_key, excluded) select encode(sha256(convert_to('qa-same4-' || g, 'UTF8')), 'hex'), false from generate_series(1, ${n}) g`); expect(r.ok, `fill ${n} places: ${r.err}`).toBe(true); };
  const free = () => { const r = psql(`update ${SUBS} set role = 'free', plan = null, current_period_end = null where user_id = '${userId}'`); expect(r.ok, r.err).toBe(true); };

  test('C control: places free, Free account: founding on both', async ({ browser }) => { free(); fill(3); say(`places not excluded: ${psql(`select count(*) from ${PLACES} where not excluded`).out}`); await cell(browser, 'C', 'founding'); });
  test('A return after the end, places full: standard on both', async ({ browser }) => {
    fill(50); const r = psql(`update ${SUBS} set role = 'pro', plan = 'founding_monthly', current_period_end = now() - interval '3 days' where user_id = '${userId}'`); expect(r.ok, r.err).toBe(true);
    say(`places not excluded: ${psql(`select count(*) from ${PLACES} where not excluded`).out}; subscription: ${psql(`select role || '|' || plan || '|' || current_period_end::text from ${SUBS} where user_id = '${userId}'`).out}`);
    await cell(browser, 'A', 'standard');
  });
  test('U count unreadable: standard on both', async ({ browser }) => {
    free(); fill(3); const table = PLACES.split('.').pop() as string; const h = psql(`alter table ${table} rename to ${table}_qa_hidden`); expect(h.ok, h.err).toBe(true);
    try { await cell(browser, 'U', 'standard'); } finally { psql(`alter table ${table}_qa_hidden rename to ${table}`); }
  });
});
