/* OWNER'S BEFORE AND AFTER (QA for PM). BEFORE = production, AFTER = the qa site (-f base_url=<qa>). Light theme, 1280x800 and 390x844, SIGNED OUT on both (no production
 * login exists for QA, and none of these pages needs one). The feed pill is hidden on both: it only shows because Binance refuses the runner. The test database has no recent
 * news, so the qa pages are given the very news, calendar and liquidation rows production answered with. After-only: error screen, data-failed line, idle notice. Every
 * write from a page is answered by the test. Files: <page>-<width>-before|after.png. */
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { FIXTURES, SUPABASE_URL, SUPABASE_ANON, AUTH_READY } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: -f base_url=<qa site>');
test.describe.configure({ timeout: 400_000, retries: 0, mode: 'serial' });

const recorded: Record<string, string> = {};
const size = (width: number) => ({ width, height: width === 390 ? 844 : 800 });

async function open(browser: Browser, width: number, side: 'before' | 'after') {
  const ctx: BrowserContext = await browser.newContext({ viewport: size(width), colorScheme: 'light', serviceWorkers: 'block', ...(side === 'before' ? { baseURL: PROD } : {}) });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('theme', 'light'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
    const add = () => { const s = document.createElement('style'); s.textContent = '.feed-status-region{display:none !important}'; (document.head ?? document.documentElement).appendChild(s); };
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add, { once: true });
  });
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => {
    const r = route.request();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method())) return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    const table = r.url().match(/\/rest\/v1\/lhq_(?:dev_)?(news|econ_snapshot|liq_events)\b/)?.[1];
    if (side === 'after' && table && recorded[table]) return route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: recorded[table] });
    return route.fallback();
  });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  if (side === 'before') page.on('response', async (res) => { const t = res.url().match(/\/rest\/v1\/lhq_(news|econ_snapshot|liq_events)\b/)?.[1]; if (t && res.request().method() === 'GET' && res.ok()) { const body = await res.text().catch(() => ''); if (body.length > 2) recorded[t] = body; } });
  return { ctx, page };
}

const settle = async (page: Page, path: string) => {
  await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 });
  await page.waitForTimeout(18_000);
};

for (const [name, path] of [['landing', '/'], ['dashboard', '/dashboard'], ['news', '/news'], ['scanner', '/scanner'], ['liq', '/liq']] as const) for (const width of [1280, 390] as const) {
  test(`BA ${name} ${width}`, async ({ browser }) => {
    for (const side of ['before', 'after'] as const) {
      const { ctx, page } = await open(browser, width, side);
      try {
        await settle(page, path);
        await page.screenshot({ path: `qa/.shots/${name}-${width}-${side}.png` });
        if (name === 'landing') await page.screenshot({ path: `qa/.shots/${name}-${width}-${side}-fullpage.png`, fullPage: true });
        const version = await page.evaluate(async () => (await fetch('/api/version', { cache: 'no-store' })).text()).catch(() => '?');
        console.log(`[BA] ${name}-${width}-${side}.png ${new URL(page.url()).host} ${version} replayed=${side === 'after' ? Object.keys(recorded).join(',') : '-'}`);
      } finally { await ctx.close().catch(() => {}); }
    }
  });
}

for (const width of [1280, 390] as const) {
  test(`AFTER only: error screen ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width, 'after');
    try {
      /* A story whose source is not text makes the News page itself fail while drawing, which is what the new screen is for. */
      await page.route(/\/rest\/v1\/lhq_(dev_)?news\b/, (route) => route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify([{ dedup_key: 'qa-err', headline: 'Bitcoin ETF inflows jump to a monthly record', source: 12345, published_at: new Date(Date.now() - 60_000).toISOString(), severity: 'red', cat: 'crypto', link: 'https://example.test/a', image: null }]) }));
      await settle(page, '/news');
      const shown = await page.getByRole('alert').filter({ hasText: /didn.t load/i }).count();
      await page.screenshot({ path: `qa/.shots/error-screen-${width}-after.png` });
      console.log(`[BA] error-screen-${width}-after.png shown=${shown > 0}`);
      expect.soft(shown, 'the error screen did not appear; the picture is not of it').toBeGreaterThan(0);
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`AFTER only: data failed line ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width, 'after');
    try {
      await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
      const own = new URL(process.env.E2E_BASE_URL!).host;
      await page.route('**/*', (route) => { const u = new URL(route.request().url()); if (u.host === own && (!u.pathname.startsWith('/api/') || /^\/api\/(labels|version)/.test(u.pathname))) return route.fallback(); if (u.hostname.endsWith('supabase.co')) return route.fallback(); return route.abort(); });
      await page.goto('/markets', { waitUntil: 'domcontentloaded', timeout: 150_000 });
      await page.getByTestId('feed-down-notice').first().waitFor({ state: 'visible', timeout: 90_000 }).catch(() => {});
      await page.waitForTimeout(2_000);
      const shown = await page.getByTestId('feed-down-notice').count();
      await page.screenshot({ path: `qa/.shots/data-failed-${width}-after.png` });
      console.log(`[BA] data-failed-${width}-after.png (Markets, every price source blocked by the test) shown=${shown > 0}`);
      expect.soft(shown).toBeGreaterThan(0);
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`AFTER only: idle sign-out notice ${width}`, async ({ browser }) => {
    test.skip(!AUTH_READY, 'no fixture');
    const { ctx, page } = await open(browser, width, 'after');
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: SUPABASE_ANON, 'content-type': 'application/json' }, body: JSON.stringify({ email: FIXTURES.bEmail, password: FIXTURES.bPassword }) });
      if (!res.ok) throw new Error(`test sign-in answered ${res.status}`);
      const session = (await res.json()) as { expires_in: number; user: { last_sign_in_at: string } };
      await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(2_000);
      await page.evaluate(([ref, s]) => {
        const v = JSON.parse(s) as { expires_in: number; user: { last_sign_in_at: string } };
        v.user.last_sign_in_at = new Date(Date.now() - 9 * 86_400_000).toISOString();
        localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify({ ...v, expires_at: Math.floor(Date.now() / 1000) + v.expires_in, token_type: 'bearer' }));
        localStorage.setItem('lhq_last_active', String(Date.now() - 8 * 86_400_000));
      }, [new URL(SUPABASE_URL).hostname.split('.')[0], JSON.stringify(session)] as const);
      await settle(page, '/dashboard');
      const shown = await page.getByTestId('idle-signout-notice').count();
      await page.screenshot({ path: `qa/.shots/idle-notice-${width}-after.png` });
      console.log(`[BA] idle-notice-${width}-after.png shown=${shown > 0}`);
      expect.soft(shown).toBeGreaterThan(0);
    } finally { await ctx.close().catch(() => {}); }
  });
}
