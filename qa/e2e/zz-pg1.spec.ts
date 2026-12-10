/* Throwaway (QA): #3204 payments group head. Settings money flows in every state, answered by the test (Pro fixture A, DEV project); phone Setup row and Ask AI circle. Prints [P] lines. */
import { test, expect, type Page, type Route, type BrowserContext } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.describe.configure({ timeout: 900_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const P = (s: string) => console.log('[P] ' + s);
const flat = (s: string, n = 900) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };
const END = new Date(Date.now() + 20 * 86_400_000).toISOString();

type Sub = Record<string, unknown>;
const PRO: Sub = { role: 'pro', lsStatus: 'active', currentPeriodEnd: END, hasSubscription: true, canCancel: true, provider: 'whop', cancelAtPeriodEnd: false, canceledAt: null, paymentFailed: false };
const states: Record<string, Sub> = {
  'pro-paid': PRO,
  'pro-cancelled': { ...PRO, cancelAtPeriodEnd: true, canCancel: false, canResume: true, canceledAt: new Date().toISOString() },
  'pro-payment-failed': { ...PRO, paymentFailed: true },
  'pro-managed': { role: 'pro', lsStatus: null, currentPeriodEnd: null, hasSubscription: false, canCancel: false, provider: null, cancelAtPeriodEnd: false, canceledAt: null, paymentFailed: false },
  'free': { role: 'free', lsStatus: null, currentPeriodEnd: null, hasSubscription: false, canCancel: false, provider: null, cancelAtPeriodEnd: false, canceledAt: null, paymentFailed: false },
};

async function world(browser: import('@playwright/test').Browser, width: number, theme: 'dark' | 'light', sub: Sub) {
  const ctx: BrowserContext = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('qa')); } catch { /* private */ } });
  await ctx.route(/whop\.com|posthog|sentry|\/(ingest|monitoring)(\/|\?|$)/, (r) => r.abort());
  const sent: string[] = [];
  await ctx.route(/\/(rest\/v1|auth\/v1|api)(\/|\?|$)/, async (route: Route) => {
    const rq = route.request(); const u = new URL(rq.url()); const m = rq.method(); const p = u.pathname;
    if (p.endsWith('/auth/v1/token')) return route.fallback();
    if (isPaidAiPath(p + u.search) && !(m === 'GET' && (p === '/api/grok' || p === '/api/grok-chat'))) return route.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{}' });
    if (p === '/api/subscription' && m === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(sub) });
    if (p === '/api/account/export' && m === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', headers: { ...CORS, 'content-disposition': 'attachment; filename="liquidityhq-data.json"' }, body: '{"qa":"stand-in"}' });
    if (['GET', 'HEAD'].includes(m) || /\/rpc\//.test(p)) return route.fallback();
    sent.push(`${m} ${p}`);
    return route.fulfill({ status: m === 'OPTIONS' ? 204 : 200, contentType: 'application/json', headers: CORS, body: m === 'OPTIONS' ? '' : JSON.stringify(p === '/api/subscription/cancel' ? { ok: true, cancelAtPeriodEnd: true, currentPeriodEnd: END } : { ok: true }) });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
  page.on('dialog', async (d) => { P(`BROWSER DIALOG ${d.type()}: ${flat(d.message(), 160)}`); await d.dismiss().catch(() => {}); });
  return { ctx, page, sent };
}
const metrics = (page: Page) => page.evaluate(() => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const vis = (e: Element) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && b.bottom > 0 && b.top < vh; };
  const controls = Array.from(document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=switch]')).filter(vis);
  const small = controls.filter((c) => { const b = c.getBoundingClientRect(); return b.height < 44 && !(c.tagName === 'A' && c.closest('p, li, span')); }).map((c) => ((c.getAttribute('aria-label') ?? c.textContent ?? '') as string).replace(/\s+/g, ' ').trim().slice(0, 20) + ':' + Math.round(c.getBoundingClientRect().width) + 'x' + Math.round(c.getBoundingClientRect().height));
  const fixed = Array.from(document.querySelectorAll('body *')).filter((e) => { const cs = getComputedStyle(e); if (cs.position !== 'fixed' || parseFloat(cs.opacity) < 0.1 || cs.pointerEvents === 'none') return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.width < vw * 0.9 && b.height < vh * 0.4 && !e.closest('[role=dialog], [role=alertdialog]'); });
  const covered: string[] = [];
  for (const f of fixed) { const fb = f.getBoundingClientRect(); for (const c of controls) { if (f.contains(c) || c.contains(f)) continue; const cb = c.getBoundingClientRect(); const ix = Math.max(0, Math.min(fb.right, cb.right) - Math.max(fb.left, cb.left)), iy = Math.max(0, Math.min(fb.bottom, cb.bottom) - Math.max(fb.top, cb.top)); if (ix * iy > 0.2 * cb.width * cb.height) covered.push(((f.getAttribute('aria-label') ?? (f as HTMLElement).className ?? 'fixed') as string).toString().slice(0, 18) + ' over ' + ((c.getAttribute('aria-label') ?? c.textContent ?? c.tagName) as string).replace(/\s+/g, ' ').trim().slice(0, 18)); } }
  return { sideways: document.documentElement.scrollWidth - vw, small: small.slice(0, 6), nSmall: small.length, covered: covered.slice(0, 5) };
});
const say = async (page: Page, label: string, sel = 'main') => {
  await page.waitForTimeout(900);
  const t = await page.locator(sel).first().innerText().catch(() => '');
  P(`${label} | ${JSON.stringify(await metrics(page))} | ${flat(t)}`);
};
const dialogText = (page: Page) => page.locator('[role=alertdialog], [role=dialog]').last().innerText().catch(() => '');

for (const [width, theme] of [[390, 'dark'], [390, 'light']] as const) {
  test(`settings money flows ${width} ${theme}`, async ({ browser }) => {
    for (const name of ['pro-cancelled']) {
      const { ctx, page, sent } = await world(browser, width, theme, states[name]);
      await page.goto('/settings', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(8_000);
      await say(page, `${width} ${theme} ${name} settings`);
      const banner = page.getByTestId('payment-failed-banner'); if (await banner.count()) P(`${name} banner: ${flat(await banner.first().innerText())} | link ${await banner.first().locator('a').first().getAttribute('href').catch(() => null)} target ${await banner.first().locator('a').first().getAttribute('target').catch(() => null)}`);
      if (name === 'pro-paid') {
        const cancel = page.getByRole('button', { name: /cancel subscription/i }).first();
        await cancel.scrollIntoViewIfNeeded().catch(() => {}); await cancel.click().catch(() => P('cancel button not found'));
        P(`${name} cancel sheet: ${flat(await dialogText(page))} | ${JSON.stringify(await metrics(page))}`);
        const keep = page.getByRole('button', { name: /keep subscription|keep pro/i }).first(); P(`keep is first/focused: ${await keep.evaluate((e) => document.activeElement === e).catch(() => 'n/a')}`);
        await page.keyboard.press('Escape'); await page.waitForTimeout(500); P(`after Escape the sheet is ${await page.locator('[role=alertdialog]').count() ? 'STILL OPEN' : 'closed'}`);
        await cancel.click().catch(() => {}); await page.getByRole('button', { name: /^cancel subscription$/i }).last().click().catch(() => {}); await page.waitForTimeout(1_500);
        await say(page, `${name} after confirming the cancel`); P(`requests sent: ${sent.join(', ')}`);
      }
      if (name === 'pro-cancelled') {
        P('cancelled block: ' + flat(await page.locator('main').first().innerText().then((t) => { const i = t.indexOf('Subscription'); return t.slice(i, i + 600); }).catch(() => ''), 600));
        await page.getByRole('button', { name: /keep my subscription/i }).first().click().catch(() => P('resume button not found')); await page.waitForTimeout(1_200); await say(page, `${name} after Keep my subscription`); P(`requests sent: ${sent.join(', ')}`);
      }
      if (name === 'pro-paid' || name === 'free') {
        const dl = page.getByRole('button', { name: /download my data/i }).first();
        if (await dl.count()) { const waited = page.waitForEvent('download', { timeout: 6_000 }).catch(() => null); await dl.scrollIntoViewIfNeeded().catch(() => {}); await dl.click().catch(() => {}); const d = await waited; P(`${name} Download my data: ${d ? 'file ' + d.suggestedFilename() : 'NO DOWNLOAD'} | label after: ${flat(await dl.innerText().catch(() => ''), 60)}`); } else P(`${name} Download my data: control absent`);
        const all = page.getByTestId('sign-out-all').first();
        if (await all.count()) { await all.scrollIntoViewIfNeeded().catch(() => {}); await all.click().catch(() => {}); P(`${name} sign out of all: ${flat(await page.locator('main').first().innerText().then((t) => t.split('\n').filter((l) => /everywhere|every device|all devices/i.test(l)).join(' / ')).catch(() => ''), 300)}`); await page.getByRole('button', { name: /^cancel$/i }).first().click().catch(() => {}); } else P(`${name} sign out of all: control absent`);
        const del = page.getByRole('button', { name: /delete my account/i }).first();
        if (await del.count()) { await del.scrollIntoViewIfNeeded().catch(() => {}); await del.click().catch(() => {}); P(`${name} delete sheet: ${flat(await dialogText(page))}`); await page.getByRole('button', { name: /keep my account/i }).first().click().catch(() => {}); } else P(`${name} delete my account: control absent`);
      }
      expect(true).toBe(true);
      await ctx.close();
    }
  });
}

test('upgrade page as a Pro payer, and the yearly switch', async ({ browser }) => {
  for (const [width, theme] of [[390, 'dark'], [1280, 'light']] as const) {
    const { ctx, page } = await world(browser, width, theme, states['pro-paid']);
    await page.goto('/upgrade', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(8_000);
    await say(page, `${width} ${theme} upgrade as paid Pro`);
    const yearly = page.getByRole('button', { name: /yearly|annual|switch/i }).first();
    if (await yearly.count()) { await yearly.click().catch(() => {}); P(`yearly sheet: ${flat(await dialogText(page))}`); } else P('no yearly/switch control on /upgrade for a paid Pro');
    await ctx.close();
  }
});

for (const width of [390, 360]) {
  test(`phone: setup row and Ask AI circle ${width}`, async ({ browser }) => {
    const { ctx, page } = await world(browser, width, 'dark', states['pro-paid']);
    for (const path of ['/dashboard', '/settings', '/journal', '/alerts', '/arena']) {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(8_000);
      const fab = await page.locator('.gchat-fab').first().boundingBox().catch(() => null); const row = await page.getByTestId('setup-row').first().boundingBox().catch(() => null); const card = await page.locator('.ob-checklist:visible').count();
      P(`${width} ${path}: ask-AI ${fab ? Math.round(fab.width) + 'x' + Math.round(fab.height) : 'none'} | setup row ${row ? Math.round(row.width) + 'x' + Math.round(row.height) : 'none'} | floating setup card visible ${card} | ${JSON.stringify(await metrics(page))}`);
    }
    await ctx.close();
  });
}
