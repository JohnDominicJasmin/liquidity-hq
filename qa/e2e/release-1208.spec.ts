/* RELEASE CHECK on the qa site (QA, release after v2026.11.28, non-visual batch): #2869 #2872 #2880 #2881 #2882 #2893 and the kept session fix. Read-only apart from the test
 * accounts' own sign-in; every other write from a page is answered by the test. Prints [REL] lines. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { FIXTURES, SUPABASE_URL, SUPABASE_ANON, AUTH_READY } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: -f base_url=<qa site>');
test.describe.configure({ timeout: 300_000, retries: 0 });

async function open(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  await ctx.route(/\/(rest\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}
const inPage = (page: Page, path: string) => page.evaluate(async (p) => { const r = await fetch(p, { cache: 'no-store' }); return { status: r.status, text: await r.text() }; }, path);

test('REL version, health, search tags, sitemap, footers, pass-through, redirects, changelog', async ({ browser }) => {
  const { ctx, page } = await open(browser);
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
  try {
    await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 180_000 });
    const version = (await inPage(page, '/api/version')).text;
    const health = JSON.parse((await inPage(page, '/api/health')).text) as Record<string, unknown>;
    console.log(`[REL] version ${version}; health ok=${health.ok} keys=${Object.keys(health).join(',')}`);
    expect.soft(health.ok).toBe(true); expect.soft(health).toHaveProperty('data_age'); expect.soft(health).not.toHaveProperty('originAuthConfigured');
    const map = (await inPage(page, '/sitemap.xml')).text;
    const html = (await inPage(page, '/arena?coin=eth&tf=1h')).text;
    const robots = html.match(/<meta name="robots" content="([^"]*)"/)?.[1]; const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
    console.log(`[REL] arena robots=${robots} canonical=${canonical} sitemap=${/\/arena<\/loc>/.test(map)}`);
    expect.soft(robots).toBe('index, follow'); expect.soft(canonical).toMatch(/\/arena$/); expect.soft(map).toMatch(/\/arena<\/loc>/);
    const script = await page.evaluate(async () => { const r = await fetch('/ingest/static/array.js', { cache: 'no-store' }); return { status: r.status, bytes: (await r.text()).length }; });
    console.log(`[REL] /ingest script ${JSON.stringify(script)}`); expect.soft(script.status).toBe(200); expect.soft(script.bytes).toBeGreaterThan(50_000);
    for (const path of ['/ko', '/zh', '/ru', '/about']) {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(8_000);
      const footers = await page.locator('footer').count(); console.log(`[REL] ${path} footers ${footers}`); expect.soft(footers, path).toBe(1);
    }
    const res = await page.goto('/about/', { waitUntil: 'domcontentloaded' });
    console.log(`[REL] /about/ lands ${new URL(page.url()).pathname} (${res?.status()})`); expect.soft(new URL(page.url()).pathname).toBe('/about');
    await page.goto('/changelog', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(5_000);
    const first = await page.evaluate(() => (document.querySelector('main ul, main ol')?.querySelector('li') as HTMLElement | null)?.innerText ?? '');
    const lines = first.split('\n').map((x) => x.trim()).filter(Boolean);
    console.log(`[REL] changelog ${JSON.stringify(lines)}`); expect.soft(lines.length - 1).toBe(3);
    console.log(`[REL] page errors ${JSON.stringify(errors.slice(0, 3))}`); expect.soft(errors).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});

test('REL a session past the idle window is ended, and an active one is not (no notice: that screen change was reverted)', async ({ browser }) => {
  test.skip(!AUTH_READY, 'no fixture');
  for (const [activeDaysAgo, signedInDaysAgo, stays] of [[8, 9, false], [6, 30, true]] as const) {
    const { ctx, page } = await open(browser);
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: SUPABASE_ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: FIXTURES.bEmail, password: FIXTURES.bPassword }) });
      if (!res.ok) throw new Error(`test sign-in answered ${res.status}`);
      const session = (await res.json()) as { expires_in: number; user: { last_sign_in_at: string } };
      await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(2_000);
      await page.evaluate(([ref, s, a, since]) => {
        const v = JSON.parse(s) as { expires_in: number; user: { last_sign_in_at: string } };
        v.user.last_sign_in_at = new Date(Date.now() - Number(since) * 86_400_000).toISOString();
        localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify({ ...v, expires_at: Math.floor(Date.now() / 1000) + v.expires_in, token_type: 'bearer' }));
        localStorage.setItem('lhq_last_active', String(Date.now() - Number(a) * 86_400_000));
      }, [new URL(SUPABASE_URL).hostname.split('.')[0], JSON.stringify(session), activeDaysAgo, signedInDaysAgo] as const);
      await page.goto('/journal', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(10_000);
      const state = await page.evaluate(() => ({ signedIn: Object.keys(localStorage).some((k) => k.startsWith('sb-') && k.endsWith('-auth-token')), notice: !!document.querySelector('[data-testid="idle-signout-notice"]') }));
      console.log(`[REL] idle ${activeDaysAgo} days: ${JSON.stringify(state)}`);
      expect.soft(state.signedIn).toBe(stays); expect.soft(state.notice).toBe(false);
    } finally { await ctx.close().catch(() => {}); }
  }
});
