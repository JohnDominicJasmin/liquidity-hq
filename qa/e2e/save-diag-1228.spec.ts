/* "COULDN'T SAVE" ON PICKING A STRATEGY (QA, 28 Dec; PM's question): a red "Couldn't save" toast appeared in a picture after a strategy was picked as the Pro fixture. This spec picks the same strategy on a fresh page and prints every Supabase REST request that answers 400 or more (method, table, status and the first 160 characters of the error: a database error text, no row data), and whether the column strategy_chips exists in the runner's database (a read of that column). Run on Dev's head and on the Set A head to tell the runner from the product. Read-only except the pick (the account's saved strategy is put back). Dispatch-only, local build. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { clearSavedStrategyOfA } from './_accountState';
import { installPaidAiFence } from './_no-paid-ai';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';
test.skip(!AUTH_READY, AUTH_SKIP_REASON); test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 300_000 });
test('picking a strategy: which save requests fail', async ({ browser }) => {
  await clearSavedStrategyOfA(); const uid = (await tokenOf('a')).user.id;
  const col = await rest(`${P}user_settings?user_id=eq.${uid}&select=strategy_chips`).then(async (r) => `${r.status} ${(await r.text()).slice(0, 140)}`).catch((e) => `error ${String(e).slice(0, 80)}`);
  console.log(`[SAVEDIAG] read of the column strategy_chips: ${col}`);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const bad: string[] = [];
  page.on('response', async (r) => { try { const u = new URL(r.url()); if (r.status() >= 400 && (/\/rest\/v1\//.test(u.pathname) || /^\/api\//.test(u.pathname))) bad.push(`${r.request().method()} ${u.pathname.replace('/rest/v1/', '')} -> ${r.status()} ${(await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160)}`); } catch { /* ignore */ } });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(8000);
    if ((await enabledStrategyIds(page)).includes('ema_stack')) await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(8000);
    const toast = ((await page.locator('body').innerText().catch(() => '')) ?? '').includes("Couldn't save");
    console.log(`[SAVEDIAG] the toast "Couldn't save" is on the page: ${toast}; requests (REST or /api) that failed: ${bad.length}${bad.length ? ' :: ' + [...new Set(bad)].slice(0, 6).join(' || ') : ''}`);
    expect(true).toBe(true);
  } finally { await ctx.close().catch(() => undefined); await clearSavedStrategyOfA().catch(() => undefined); }
});
