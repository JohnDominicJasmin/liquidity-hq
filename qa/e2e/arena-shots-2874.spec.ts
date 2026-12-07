/* #2874 (QA): the redesigned Arena on a build of dev plus the branch. /arena at 390, 768, 1280, light and dark, signed out and as the Pro test account. Every write from the
 * page is answered by the test (settings route and tables included) and the account's rows must be unchanged. No AI read is run here. Prints [AR] lines and saves pictures. */
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { signedInContext, FIXTURES, SUPABASE_URL, SUPABASE_ANON, AUTH_READY } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 300_000, retries: 0 });

async function rows() {
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON);
  const { error } = await sb.auth.signInWithPassword({ email: FIXTURES.aEmail, password: FIXTURES.aPassword });
  if (error) throw new Error('fixture sign-in failed');
  const settings = await sb.from('lhq_dev_user_settings').select('*');
  const onboarding = await sb.from('lhq_dev_user_onboarding').select('*');
  return { settings: settings.data, onboarding: onboarding.data };
}

for (const who of ['out', 'pro'] as const) for (const width of [390, 768, 1280] as const) for (const theme of ['dark', 'light'] as const) {
  test(`AR ${who} ${width} ${theme}`, async ({ browser }) => {
    test.skip(who === 'pro' && !AUTH_READY, 'no fixture');
    const before = who === 'pro' ? await rows() : null;
    const viewport = { width, height: width < 500 ? 844 : 900 };
    const ctx = who === 'pro' ? await signedInContext(browser, 'a', { viewport, theme }) : await browser.newContext({ viewport });
    await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('blocked by the test')); } catch { /* private */ } }, theme);
    await ctx.route(/\/(rest\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
    try {
      await page.goto('/arena', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(15_000);
      const measure = () => page.evaluate(() => ({ sideways: document.documentElement.scrollWidth - window.innerWidth, chart: !!document.querySelector('.klc-canvas canvas'), height: document.documentElement.scrollHeight, off: Array.from(document.querySelectorAll<HTMLElement>('.arena-hm button, .arena-hm a, .arena-hm select')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1) && !e.closest('[class*="scroll"]'); }).slice(0, 3).map((e) => (e.innerText || e.getAttribute('aria-label') || e.tagName).slice(0, 30)) }));
      const closed = await measure();
      await page.screenshot({ path: `qa/.shots/ar-${who}-${width}-${theme}.png`, fullPage: true });
      const more = page.getByTestId('arena-more-details').locator('summary').first(); /* a details/summary, not a button */
      let opened: unknown = 'no More details button';
      if (await more.isVisible().catch(() => false)) {
        await more.click(); await page.waitForTimeout(2_500);
        const text = await page.evaluate(() => (document.querySelector('.arena-hm') as HTMLElement | null)?.innerText ?? document.body.innerText);
        opened = { ...(await measure()), has: { ema: /ema ribbon/i.test(text), timeframes: /(multi.?timeframe|alignment)/i.test(text), confluence: /confluence/i.test(text), snapshot: /(market snapshot|vwap)/i.test(text) } };
        await page.screenshot({ path: `qa/.shots/ar-${who}-${width}-${theme}-more.png`, fullPage: true });
      }
      console.log(`[AR] ${who} ${width} ${theme}: ${JSON.stringify({ closed, opened, errors: errors.slice(0, 3) })}`);
      expect.soft(closed.sideways).toBe(0); expect.soft(errors).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
    if (before) expect(await rows(), 'the test account was changed').toEqual(before);
  });
}
