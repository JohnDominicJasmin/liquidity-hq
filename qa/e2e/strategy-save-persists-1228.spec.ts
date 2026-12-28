/* PICKING A STRATEGY SAVES, AND THE CHOICE SURVIVES A RELOAD (QA, 28 Dec; PM: the settings save now writes the new column strategy_chips, and a missing column shows "Couldn't save" on every pick). On the local database, with the column migration applied (qa/localdb/apply-column-migrations.mjs): the Pro fixture picks one strategy on the Arena; (1) no "Couldn't save" appears and no /api request answers 400 or more; (2) the account's saved row names the strategy; (3) after a reload the chart still reports that strategy. The fixture's saved strategy is put back afterwards. Dispatch-only, local build, no AI. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { clearSavedStrategyOfA } from './_accountState';
import { installPaidAiFence } from './_no-paid-ai';
import { LOCAL, KEY, P, LOCAL_ONLY_REASON, rest, tokenOf } from './_pay3583';
test.skip(!AUTH_READY, AUTH_SKIP_REASON); test.skip(!(LOCAL && KEY), LOCAL_ONLY_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 300_000 });
for (const [vw, vh] of [[1280, 900], [390, 844]] as const) test(`picking a strategy saves and survives a reload at ${vw}`, async ({ browser }) => {
  await clearSavedStrategyOfA(); const uid = (await tokenOf('a')).user.id;
  const col = await rest(`${P}user_settings?user_id=eq.${uid}&select=strategy_chips`); expect(col.status, 'CONTROL: the column strategy_chips exists in this database (the column migration was applied)').toBe(200);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vw, height: vh }, theme: 'dark', context: vw < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const bad: string[] = [];
  page.on('response', async (r) => { try { const u = new URL(r.url()); if (r.status() >= 400 && (/\/rest\/v1\//.test(u.pathname) || /^\/api\//.test(u.pathname))) bad.push(`${r.request().method()} ${u.pathname} -> ${r.status()} ${(await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160)}`); } catch { /* ignore */ } });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(8000);
    const id = 'ema_stack'; expect(await enabledStrategyIds(page), 'CONTROL: the strategy is offered').toContain(id);
    await pickStrategy(page, id); await page.waitForTimeout(8000);
    console.log(`[SAVEPERSIST] ${vw}: failed requests ${bad.length}${bad.length ? ' :: ' + [...new Set(bad)].slice(0, 5).join(' || ') : ''}`);
    expect(await page.getByText("Couldn't save").count(), 'the save toast is on the page').toBe(0);
    expect(bad.filter((b) => /\/api\/settings|\/rest\/v1\/lhq_dev_user_settings/.test(b)), 'a settings request failed').toEqual([]);   /* the other failed calls are the runner's missing upstreams (forex, CMC key, exchange ratios) */
    const row = await rest(`${P}user_settings?user_id=eq.${uid}&select=arena_strategy`).then((r) => r.json()) as Array<{ arena_strategy: string | null }>; expect(row[0]?.arena_strategy, 'the saved row names the strategy').toBe(id);
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(9000);
    const held = await page.locator('[data-arena-part="chart"]').first().getAttribute('data-strategy'); expect(held, 'after a reload the chart still reports the strategy').toBe(id);
  } finally { await ctx.close().catch(() => undefined); await clearSavedStrategyOfA().catch(() => undefined); }
});
