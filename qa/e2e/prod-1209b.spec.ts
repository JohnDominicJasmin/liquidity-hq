/* v2026.12.09.2 on production (QA), from #3014's How to test: the steps that need no account. Nothing typed or signed in; writes answered by the test. Prints [P92] lines. */
import { test, expect } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 600_000, retries: 0 });

test('changelog, expired link, Arena switched-off chips, console errors', async ({ browser }) => {
  for (const [width, theme] of [[1280, 'dark'], [390, 'light']] as const) {
    const ctx = await browser.newContext({ baseURL: PROD, viewport: { width, height: width < 500 ? 844 : 900 }, serviceWorkers: 'block' });
    await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }, theme);
    await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    const errors: string[] = []; const consoleErrors: string[] = [];
    page.on('pageerror', (e) => errors.push(`${new URL(page.url()).pathname}: ${e.message.slice(0, 100)}`));
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`${new URL(page.url()).pathname}: ${m.text().slice(0, 130)}`); });
    const go = async (path: string, wait = 8_000) => { const r = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(wait); return r?.status(); };
    const body = () => page.evaluate(() => ((document.querySelector('.login-card') ?? document.querySelector('main') ?? document.body) as HTMLElement).innerText.replace(/\s+/g, ' '));
    if (width === 1280) {
      await go('/changelog');
      console.log(`[P92] changelog: ${(await body()).slice(0, 420)}`);
      console.log(`[P92] version ${await page.evaluate(async () => (await fetch('/api/version', { cache: 'no-store' })).text())}`);
    }
    await go('/auth/callback#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', 6_000);
    const link = await body(); const button = await page.locator('.login-card a, .login-card button, a[href="/login"]').allInnerTexts().catch(() => []);
    console.log(`[P92] ${width} expired link: ${link.slice(0, 200)} | actions ${JSON.stringify(button.slice(0, 3))}`);
    expect.soft(link).not.toContain('Sign-in failed:');
    await go('/arena', 12_000);
    const chips = await page.evaluate(() => {
      const all = Array.from(document.querySelectorAll<HTMLButtonElement>('.strat-panel button.strat-ind-chip, .strat-panel button.strat-layer-chip'));
      const natural = all.filter((b) => b.disabled).length; const pick = all[1]; if (!pick) return { drawn: all.length };
      pick.disabled = true; const s = getComputedStyle(pick); return { drawn: all.length, switchedOffNow: natural, colour: s.color, opacity: s.opacity, cursor: s.cursor };
    });
    console.log(`[P92] ${width} ${theme} Arena chips (one switched off by the test): ${JSON.stringify(chips)}`);
    if (chips.drawn) expect.soft((chips as { cursor?: string }).cursor).toBe('not-allowed');
    for (const path of ['/', '/dashboard', '/briefing', '/alerts']) await go(path);
    console.log(`[P92] ${width} page errors ${JSON.stringify(errors.slice(0, 4))}`);
    console.log(`[P92] ${width} console errors (${consoleErrors.length}) ${JSON.stringify(Array.from(new Set(consoleErrors)).slice(0, 6))}`);
    expect.soft(errors).toEqual([]);
    await ctx.close();
  }
});
