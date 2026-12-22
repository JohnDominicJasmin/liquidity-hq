/* THROWAWAY probe (QA): paywall markers signed out on the new Arena, and what the Quick / Deep buttons carry in each auth state. Removed before any PR. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON, SUPABASE_URL } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
const btnInfo = (page: import('@playwright/test').Page) => page.evaluate(() => Array.from(document.querySelectorAll('button.arena-quick-btn, button.arena-quick-btn + button')).map((b) => ({ cls: String((b as HTMLElement).className).slice(0, 60), title: (b.getAttribute('title') ?? '').slice(0, 40), disabled: (b as HTMLButtonElement).disabled, svgs: Array.from(b.querySelectorAll('svg')).map((s) => ({ cls: String(s.getAttribute('class')).slice(0, 50), parent: String((s.parentElement as HTMLElement).className).slice(0, 30), vis: (s as unknown as SVGElement).getBoundingClientRect().width > 0 && getComputedStyle(s.parentElement as HTMLElement).display !== 'none' })) })));
for (const w of [390, 1280]) test(`zz paywall ${w}`, async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await page.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* */ } });
    await page.goto('/arena', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(14_000);
    const count = (sel: string) => page.locator(sel).count();
    const row = page.locator('[data-arena-part="verdict-row"] [data-verdict="confluence"]').first();
    const before = { locked: await count('[data-testid="locked-feature"]'), proCard: await count('[data-testid="pro-inline-card"]'), scale: await count('[data-testid="confluence-scale"]'), perp: await count('[data-testid="confluence-perp-line"]'), cell: (await row.innerText().catch(() => 'n/a')).replace(/\s+/g, ' ') };
    await row.click({ timeout: 8000 }).catch(() => {}); await page.waitForTimeout(1500);
    const after = { locked: await count('[data-testid="locked-feature"]'), proCard: await count('[data-testid="pro-inline-card"]'), proCardVisible: await page.locator('[data-testid="pro-inline-card"]').first().isVisible().catch(() => false), scale: await count('[data-testid="confluence-scale"]'), perp: await count('[data-testid="confluence-perp-line"]') };
    console.log(`[ZZPAY] signed-out ${w} before-tap ${JSON.stringify(before)} after-tap ${JSON.stringify(after)} buttons ${JSON.stringify(await btnInfo(page))}`);
  } finally { await ctx.close().catch(() => {}); }
  const ctx2 = await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 900 } });
  const p2 = await ctx2.newPage(); await installPaidAiFence(p2); await installSyntheticSocket(p2);
  try { await gotoSignedIn(p2, '/arena'); await p2.waitForTimeout(12_000); console.log(`[ZZPAY] signed-in ${w} buttons ${JSON.stringify(await btnInfo(p2))} confluenceScale ${await p2.locator('[data-testid="confluence-scale"]').count()}`); } finally { await ctx2.close().catch(() => {}); }
  const ctx3 = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 } });
  const p3 = await ctx3.newPage(); await installPaidAiFence(p3);
  try {
    const ref = new URL(SUPABASE_URL).hostname.split('.')[0]; const past = Math.floor(Date.now() / 1000) - 3600;
    await ctx3.addInitScript(([k, v]) => { localStorage.setItem(k, v); }, [`sb-${ref}-auth-token`, JSON.stringify({ access_token: 'qa.expired', refresh_token: 'qa-expired', expires_in: 3600, expires_at: past, token_type: 'bearer', user: { id: '00000000-0000-0000-0000-000000000000', aud: 'authenticated', role: 'authenticated', email: 'qa-expired@example.invalid', app_metadata: {}, user_metadata: {}, created_at: new Date(past * 1000).toISOString() } })] as [string, string]);
    const held: Array<import('@playwright/test').Route> = []; await p3.route('**/auth/v1/token**', (r) => { held.push(r); });
    await p3.goto('/arena', { waitUntil: 'domcontentloaded' }); await p3.waitForTimeout(3000);
    console.log(`[ZZPAY] resolving ${w} buttons ${JSON.stringify(await btnInfo(p3))}`);
    await p3.waitForTimeout(14_000); console.log(`[ZZPAY] resolved-signed-out ${w} buttons ${JSON.stringify(await btnInfo(p3))}`);
    await Promise.allSettled(held.map((r) => r.abort()));
  } finally { await ctx3.close().catch(() => {}); }
});
