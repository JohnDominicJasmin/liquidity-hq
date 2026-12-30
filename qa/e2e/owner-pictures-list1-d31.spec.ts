/* QA (31 Dec): the owner's picture set for list 1, English, dark, 1280 and 390, taken on the runner's build; run once on the build BEFORE (dev = the live release) and once AFTER (list 1's head) so each picture has its pair.
 * TAG below is the only difference between the two copies. Pictures are named NN-name-WIDTH-TAG. Accounts are made on the runner's local database (auth admin API + psql); price reads are stubbed; nothing is sent anywhere.
 *   01 Settings time-zone row  02 sign out in set-up  03 News events table with Previous  04 the notice that a paid Pro ended  06 delete-account dialog with paid time left  07 Correlation words  08 visitor sign-up sheet from a locked feature  09 the tour with the Buy label  11 liquidation labels on the chart
 * A step that cannot be done prints why and the next one runs. No assertion. */
import { test, type Page, type TestInfo } from '@playwright/test';
import { signedInContext, SUPABASE_URL } from './_auth';
import { KEY, LOCAL, P, psql } from './_pay3583';
import { dropOwnAccount, type OwnAccount } from './_ownAccount';
import { randomBytes } from 'node:crypto';
const TAG = 'before';
const say = (s: string) => console.log(`[PICS] ${TAG}: ${s}`);
test.describe.configure({ retries: 0, timeout: 1_500_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewport is set here'); });
const init = ([l]: [string]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } };
type State = 'fresh' | 'done' | 'paid-ended' | 'paid-left';
async function make(state: State): Promise<OwnAccount> {
  if (!LOCAL || !KEY) throw new Error('local database only');
  const stamp = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`; const email = `qa-pic-${state}-${stamp}@example.test`; const password = `Pic-${randomBytes(12).toString('hex')}!7`;
  const r = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, email_confirm: true }) });
  const j = (await r.json().catch(() => ({}))) as { id?: string; msg?: string }; if (!r.ok || !j.id) throw new Error(`account: ${r.status} ${j.msg ?? ''}`);
  await new Promise((res) => setTimeout(res, 1500)); const id = j.id;
  /* the onboarding row is made by the page on the first load, so it is UPSERTED here (an update alone matched no row and the set-up opened in front of every page) */
  if (state !== 'fresh') psql(`insert into ${P}user_onboarding (user_id, profile_complete, tour_seen) values ('${id}', true, true) on conflict (user_id) do update set profile_complete = true, tour_seen = true`);
  if (state === 'done' || state === 'paid-ended' || state === 'paid-left') psql(`update ${P}user_subscriptions set trial_ends_at = null where user_id = '${id}'`);
  if (state === 'paid-ended') psql(`update ${P}user_subscriptions set role = 'pro', trial_ends_at = null, current_period_end = now() - interval '3 days', billing_provider = 'whop' where user_id = '${id}'`);
  if (state === 'paid-left') psql(`update ${P}user_subscriptions set role = 'pro', trial_ends_at = null, current_period_end = now() + interval '20 days', billing_provider = 'whop' where user_id = '${id}'`);
  return { id, email, password };
}
const stubKlines = (page: Page) => page.route('**/api/market/klines**', (r) => { const q = new URL(r.request().url()).searchParams; const ms = ({ '1m': 6e4, '5m': 3e5, '15m': 9e5, '30m': 18e5, '1h': 36e5, '4h': 144e5, '1d': 864e5 } as Record<string, number>)[q.get('interval') ?? '1h'] ?? 36e5; const now = Date.now(); const rows = Array.from({ length: 300 }, (_, i) => { const t = now - (300 - i) * ms; const o = 64000 + Math.sin(i / 9) * 400 + i; return [t, `${o}`, `${o + 60}`, `${o - 60}`, `${o + 15}`, '120', t + ms - 1, '7000000', 500, '60', '3500000', '0']; }); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }); });
const pic = async (page: Page, ti: TestInfo, name: string, w: number, full = false) => { await page.waitForTimeout(700); await ti.attach(`pic-${name}-${w}-${TAG}`, { body: await page.screenshot({ fullPage: full }), contentType: 'image/png' }); };
async function step(label: string, fn: () => Promise<void>) { try { await fn(); } catch (e) { say(`step "${label}" could not be done: ${String(e).slice(0, 160)}`); } }
const ctxOf = async (browser: import('@playwright/test').Browser, w: number, acc?: OwnAccount) => {
  const vp = { width: w, height: w < 500 ? 844 : 900 }; const mobile = w < 500 ? { hasTouch: true, isMobile: true } : {};
  const c = acc ? await signedInContext(browser, { email: acc.email, password: acc.password }, { viewport: vp, theme: 'dark', context: { ...mobile, locale: 'en-US' } }) : await browser.newContext({ viewport: vp, colorScheme: 'dark', locale: 'en-US', ...mobile });
  await c.addInitScript(init, ['en'] as [string]); return c;
};

for (const w of [1280, 390]) test(`pictures ${w}`, async ({ browser }, ti) => {
  const made: OwnAccount[] = [];
  try {
    /* 02 and 09: a fresh customer: the set-up, then the tour */
    const fresh = await make('fresh'); made.push(fresh); { const ctx = await ctxOf(browser, w, fresh); const page = await ctx.newPage(); await stubKlines(page);
      await step('02 set-up', async () => { await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(7000); await pic(page, ti, '02-signout-in-setup-step1', w, true); });
      await step('09 tour', async () => { const range = page.locator('button').filter({ hasText: /^\$1k/ }).first(); if (await range.count()) await range.click(); await page.locator('.obw-btn-next').first().click(); await page.waitForTimeout(1200); const row = page.locator('.obw-row, button[class*="obw-row"]').first(); if (await row.count()) await row.click(); await page.locator('.obw-btn-next').first().click(); await page.waitForTimeout(3500);
        for (let i = 1; i <= 3; i++) { const tour = page.locator('div[style*="backdrop-filter"]').first(); if (!(await tour.count())) break; await pic(page, ti, `09-tour-step${i}`, w); await tour.locator('button').last().click({ timeout: 5000 }); await page.waitForTimeout(1000); } });
      await ctx.close().catch(() => undefined); }
    /* 01, 03, 07, 11: a finished account */
    const done = await make('done'); made.push(done); { const ctx = await ctxOf(browser, w, done); const page = await ctx.newPage(); await stubKlines(page);
      await step('01 time zone', async () => { await page.goto('/settings', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000); await pic(page, ti, '01-time-zone-row-settings-top', w); const row = page.locator('[data-testid="settings-timezone"]').first(); if (await row.count()) { await row.scrollIntoViewIfNeeded(); await pic(page, ti, '01-time-zone-row', w); } else { say('no time-zone row on this build (expected before)'); await page.evaluate(() => window.scrollBy(0, 600)); await pic(page, ti, '01-time-zone-row-where-it-would-be', w); } });
      await step('03 news events', async () => { await page.goto('/news', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(5000); const tab = page.getByRole('tab', { name: /events/i }).first(); if (await tab.count()) await tab.click(); else await page.getByText(/^Events$/i).first().click({ timeout: 4000 }).catch(() => undefined); await page.waitForTimeout(3500); await pic(page, ti, '03-news-events-table', w, true); });
      await step('07 correlation', async () => { await page.goto('/correlation', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(12000); await pic(page, ti, '07-correlation-words', w); await page.evaluate(() => window.scrollBy(0, 700)); await pic(page, ti, '07-correlation-words-down', w); });
      await step('11 liquidation labels', async () => { await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); const liq = page.getByText('Liq', { exact: true }).first(); if (await liq.count()) { await liq.click(); await page.waitForTimeout(2500); } else say('no Liq button by name'); await pic(page, ti, '11-liquidation-labels-chart', w); });
      await ctx.close().catch(() => undefined); }
    /* 04: paid Pro ended */
    const ended = await make('paid-ended'); made.push(ended); { const ctx = await ctxOf(browser, w, ended); const page = await ctx.newPage(); await stubKlines(page);
      await step('04 paid ended', async () => { await page.goto('/dashboard', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(8000); await pic(page, ti, '04-paid-plan-ended-notice', w); });
      await ctx.close().catch(() => undefined); }
    /* 06: delete dialog with paid time left */
    const left = await make('paid-left'); made.push(left); { const ctx = await ctxOf(browser, w, left); const page = await ctx.newPage(); await stubKlines(page);
      await step('06 delete dialog', async () => { await page.goto('/settings', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000); const del = page.locator('button, a, [role="button"]').filter({ hasText: /delete (my )?account/i }).first(); await del.scrollIntoViewIfNeeded(); await del.click({ timeout: 6000 }); await page.waitForTimeout(1500); await pic(page, ti, '06-delete-account-dialog-paid-time-left', w); });
      await ctx.close().catch(() => undefined); }
    /* 08: the visitor's sign-up sheet from a locked feature (signed out) */
    { const ctx = await ctxOf(browser, w); const page = await ctx.newPage(); await stubKlines(page);
      await step('08 sign-up sheet', async () => { await page.goto('/arena?coin=sol&tf=1h', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); await page.locator('button.klc-tf-btn, .klc-tf-btn').filter({ hasText: /^5m$/ }).first().click({ timeout: 6000 }); await page.waitForTimeout(1500); await pic(page, ti, '08-visitor-signup-sheet-locked-5m', w); });
      await ctx.close().catch(() => undefined); }
  } finally { for (const a of made) await dropOwnAccount(a).catch(() => undefined); }
});
