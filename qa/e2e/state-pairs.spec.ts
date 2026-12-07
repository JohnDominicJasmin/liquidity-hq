/* UI-STATE DRAFTS, pictures for the owner (QA). The same failure is made on production (before) and on this pull request's runner build (after). Signed-in states exist only on
 * the build (no production login). Light theme, 1280x800 and 390x844. Every write is answered by the test; no AI call leaves. Which state: qa/e2e/state-which.json. */
import { test, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, FIXTURES, SUPABASE_URL, SUPABASE_ANON, AUTH_READY } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
const { which } = JSON.parse(readFileSync('qa/e2e/state-which.json', 'utf8')) as { which: 'error' | 'retry' | 'feed' | 'idle' };
test.describe.configure({ timeout: 400_000, retries: 0 });
const size = (width: number) => ({ width, height: width === 390 ? 844 : 800 });
const json = { 'content-type': 'application/json', 'access-control-allow-origin': '*' };

async function prepare(page: Page) {
  await page.addInitScript(() => { try { localStorage.setItem('theme', 'light'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('blocked')); } catch { /* private */ } });
  await page.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); if (/\/auth\/v1\//.test(route.request().url())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  await installPaidAiFence(page);
}
async function signedOut(browser: Browser, width: number, side: 'before' | 'after') {
  const ctx = await browser.newContext({ viewport: size(width), colorScheme: 'light', serviceWorkers: 'block', ...(side === 'before' ? { baseURL: PROD } : {}) });
  const page = await ctx.newPage(); await prepare(page);
  return { ctx, page };
}
const shot = async (page: Page, name: string) => { await page.screenshot({ path: `qa/.shots/${name}.png` }); const text = await page.evaluate(() => ((document.querySelector('main') ?? document.body) as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 160)); console.log(`[ST] ${name}: ${text}`); };

for (const width of [1280, 390] as const) {
  for (const side of ['before', 'after'] as const) {
    test(`${which} ${side} ${width}`, async ({ browser }) => {
      test.skip(which === 'idle', 'idle is a signed-in state: build only');
      const { ctx, page } = await signedOut(browser, width, side);
      try {
        if (which === 'error') {
          /* a story with a level the page does not know makes the News page fail while drawing */
          await page.route(/\/rest\/v1\/lhq_(dev_)?news\b/, (route) => route.fulfill({ status: 200, headers: json, body: JSON.stringify([{ dedup_key: 'qa-err', headline: 'Bitcoin ETF inflows jump to a monthly record', source: 'Reuters', published_at: new Date(Date.now() - 60_000).toISOString(), severity: 'qa-unknown-level', cat: 'crypto', link: 'https://example.test/a', image: null }]) }));
          await page.goto('/news', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(15_000);
          console.log(`[ST] error screen present: ${await page.getByRole('alert').filter({ hasText: /didn.t load/i }).count()} app error text: ${await page.getByText(/something went wrong|didn.t load/i).count()}`); await shot(page, `error-news-${width}-${side}`);
        }
        if (which === 'retry') {
          await page.route(/\/rest\/v1\/lhq_(dev_)?news\b/, (route) => route.fulfill({ status: 500, headers: json, body: '{"message":"blocked by the test"}' }));
          await page.goto('/news', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(18_000);
          await shot(page, `retry-news-${width}-${side}`);
        }
        if (which === 'feed') {
          await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
          const own = side === 'before' ? 'liquidity-hq.com' : 'localhost';
          await page.route('**/*', (route) => { const u = new URL(route.request().url()); if (u.hostname === own && (!u.pathname.startsWith('/api/') || /^\/api\/(labels|version)/.test(u.pathname))) return route.fallback(); if (u.hostname.endsWith('supabase.co')) return route.fallback(); return route.abort(); });
          for (const path of ['/markets', '/scanner']) { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(25_000); await shot(page, `feed-${path.slice(1)}-${width}-${side}`); }
        }
      } finally { await ctx.close().catch(() => {}); }
    });
  }
}

for (const width of [1280, 390] as const) {
  test(`arena retry, signed in, build only ${width}`, async ({ browser }) => {
    test.skip(which !== 'retry' || !AUTH_READY, 'retry draft only');
    const ctx = await signedInContext(browser, 'a', { viewport: size(width), theme: 'light' });
    const page = await ctx.newPage(); await prepare(page);
    try {
      await page.route(/\/api\/grok\b/, (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 500, headers: json, body: '{"error":"The AI service did not answer. Try again."}' }) : route.fallback()));
      await page.goto('/arena', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(12_000);
      await page.getByRole('button', { name: /quick research/i }).first().click({ timeout: 30_000 }).catch(() => {});
      await page.waitForTimeout(20_000);
      await page.getByTestId('arena-read-retry').first().scrollIntoViewIfNeeded().catch(() => {});
      console.log(`[ST] arena retry button shown: ${await page.getByTestId('arena-read-retry').count()}`);
      await shot(page, `retry-arena-${width}-after`);
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`idle notice, signed in, build only ${width}`, async ({ browser }) => {
    test.skip(which !== 'idle' || !AUTH_READY, 'idle draft only');
    const { ctx, page } = await signedOut(browser, width, 'after');
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: SUPABASE_ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: FIXTURES.bEmail, password: FIXTURES.bPassword }) });
      if (!res.ok) throw new Error(`test sign-in answered ${res.status}`);
      const session = (await res.json()) as { expires_in: number; user: { last_sign_in_at: string } };
      await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(2_000);
      await page.evaluate(([ref, s]) => { const v = JSON.parse(s) as { expires_in: number; user: { last_sign_in_at: string } }; v.user.last_sign_in_at = new Date(Date.now() - 9 * 86_400_000).toISOString(); localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify({ ...v, expires_at: Math.floor(Date.now() / 1000) + v.expires_in, token_type: 'bearer' })); localStorage.setItem('lhq_last_active', String(Date.now() - 8 * 86_400_000)); }, [new URL(SUPABASE_URL).hostname.split('.')[0], JSON.stringify(session)] as const);
      await page.goto('/dashboard', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(15_000);
      console.log(`[ST] idle notice shown: ${await page.getByTestId('idle-signout-notice').count()}`);
      await shot(page, `idle-notice-${width}-after`);
    } finally { await ctx.close().catch(() => {}); }
  });
}
