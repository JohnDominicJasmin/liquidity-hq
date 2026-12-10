/* Picture page 2 (QA): 13 drafts, 390 wide, dark and light, English. SIDE before = the draft's base build, after = the draft's head build. Pro DEV-project fixture A; every write is answered by the test,
 * paid AI is fenced, the service worker is blocked. Files in qa/.shots: <pr>-<state>-<side>-390-<theme>.png. Prints [Q] lines: the page text and measurements, and 'absent' where a control is missing. */
import { test, type Page, type Route, type BrowserContext } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const SIDE: string = 'after';
const ONLY: string = '3212ru';
test.describe.configure({ timeout: 900_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const Q = (s: string) => console.log('[Q] ' + s);
const flat = (s: string, n = 600) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };

type World = { telegram?: boolean; notif?: 'denied' | 'none'; locale?: string; onboarding?: boolean; manyAlerts?: number; chatFail?: number; drawings?: boolean; mmr?: number; width?: number; lang?: string };

async function build(browser: import('@playwright/test').Browser, theme: 'dark' | 'light', w: World) {
  const ctx: BrowserContext = await signedInContext(browser, w.onboarding ? 'b' : 'a', { viewport: { width: w.width ?? 390, height: (w.width ?? 390) >= 768 ? 900 : 844 }, theme });
  await ctx.addInitScript((cfg: World) => {
    try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', cfg.lang ?? 'en'); } catch { /* private */ }
    try { if (navigator.serviceWorker && !cfg.notif) navigator.serviceWorker.register = () => Promise.reject(new Error('qa')); } catch { /* none */ }
    if (cfg.notif === 'denied') { (window as unknown as { Notification: unknown }).Notification = Object.assign(function () {}, { permission: 'denied', requestPermission: async () => 'denied' }); }
    if (cfg.notif === 'none') { try { delete (window as unknown as { Notification?: unknown }).Notification; } catch { /* kept */ } }
    if (cfg.locale) { Object.defineProperty(navigator, 'language', { get: () => cfg.locale }); Object.defineProperty(navigator, 'languages', { get: () => [cfg.locale] }); }
  }, w);
  await ctx.route(/whop\.com|posthog|sentry|\/(ingest|monitoring)(\/|\?|$)/, (r) => r.abort());
  let chatCalls = 0; let alertRows: unknown[] | null = null;
  await ctx.route(/\/(rest\/v1|auth\/v1|api)(\/|\?|$)/, async (route: Route) => {
    const rq = route.request(); const u = new URL(rq.url()); const m = rq.method(); const p = u.pathname;
    const obj = (rq.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    if (p.endsWith('/auth/v1/token')) return route.fallback();
    if (p === '/api/grok-chat' && m === 'POST' && w.chatFail) { chatCalls++; return route.fulfill({ status: chatCalls <= w.chatFail ? 500 : 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(chatCalls <= w.chatFail ? { error: 'QA stand-in failure' } : { text: 'QA stand-in answer.', followUps: [], citations: [], _usage: null }) }); }
    if (isPaidAiPath(p + u.search) && !(m === 'GET' && (p === '/api/grok' || p === '/api/grok-chat'))) return route.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{}' });
    if (w.onboarding && m === 'GET' && p.endsWith('user_onboarding')) return route.fulfill({ status: 200, contentType: 'application/json', headers: { ...CORS, 'content-range': '0-0/1' }, body: JSON.stringify(obj ? { tour_seen: false, profile_complete: false } : [{ tour_seen: false, profile_complete: false }]) });
    if (p === '/api/market/maintenance-margin' && w.mmr) return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ pct: w.mmr, source: 'bybit', tier: 'first' }) });
    if (p === '/api/price-alerts' && w.manyAlerts) {
      if (!alertRows) alertRows = Array.from({ length: w.manyAlerts }, (_, i) => ({ id: i + 1, coin: 'BTC', direction: 'above', target_price: 90000 + i, note: '', active: true, created_at: new Date(Date.now() - (w.manyAlerts! - i) * 60_000).toISOString() }));
      if (m === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ alerts: alertRows }) });
      if (m === 'POST') return route.fulfill({ status: 400, contentType: 'application/json', headers: CORS, body: JSON.stringify({ error: 'ALERT_LIMIT', message: 'You can have up to 50 active price alerts. Delete one to add another.' }) });
      if (m === 'DELETE') { alertRows = alertRows.filter((r) => String((r as { id: number }).id) !== u.searchParams.get('id')); return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ ok: true }) }); }
    }
    if (m === 'GET' && w.telegram && (p.endsWith('_user_settings') || p === '/api/settings')) {
      const res = await route.fetch(); const text = await res.text();
      try { const j = JSON.parse(text); const patch = (o: Record<string, unknown>) => ({ ...o, telegram_chat_id: '123456789' });
        const body = Array.isArray(j) ? j.map(patch) : j && typeof j === 'object' && 'settings' in j ? { ...j, settings: patch(j.settings ?? {}) } : patch(j);
        return route.fulfill({ response: res, body: JSON.stringify(obj && Array.isArray(body) ? body[0] : body) }); } catch { return route.fulfill({ response: res, body: text }); }
    }
    if (p.endsWith('/auth/v1/user') && (m === 'PUT' || m === 'PATCH')) { try { const real = await route.fetch({ method: 'GET', postData: undefined }); const body = await real.text(); return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body }); } catch { /* fall through */ } }
    if (['GET', 'HEAD', 'OPTIONS'].includes(m) || /\/rpc\//.test(p)) return route.fallback();
    return route.fulfill({ status: m === 'OPTIONS' ? 204 : 200, contentType: 'application/json', headers: CORS, body: m === 'OPTIONS' ? '' : '{}' });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
  page.on('dialog', async (d) => { Q(`BROWSER DIALOG ${d.type()}: ${flat(d.message(), 160)}`); await d.dismiss().catch(() => {}); });
  return { ctx, page };
}
const metrics = (page: Page) => page.evaluate(() => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const vis = (e: Element) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && b.bottom > 0 && b.top < vh; };
  const controls = Array.from(document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=switch]')).filter(vis);
  const inl = (e: Element) => e.tagName === 'A' && !!e.closest('p, li, span') && ((e.parentElement?.textContent ?? '').trim().length > (e.textContent ?? '').trim().length + 6);
  const small = controls.filter((c) => { const b = c.getBoundingClientRect(); return !inl(c) && !c.closest('[aria-hidden=true]') && b.height < 44; }).map((c) => ((c.getAttribute('aria-label') ?? c.textContent ?? c.tagName) as string).replace(/\s+/g, ' ').trim().slice(0, 16) + ':' + Math.round(c.getBoundingClientRect().width) + 'x' + Math.round(c.getBoundingClientRect().height));
  return { sideways: document.documentElement.scrollWidth - vw, nSmall: small.length, small: small.slice(0, 4) };
});
type Shot = (name: string, focus?: string) => Promise<void>;
function scene(pr: string, theme: 'dark' | 'light', w: World, drive: (page: Page, shot: Shot) => Promise<void>) {
  test(`${pr} ${theme} ${w.width ?? 390}`, async ({ browser }) => {
    if (ONLY && !ONLY.split('|').some((p) => pr.startsWith(p))) return;
    const { ctx, page } = await build(browser, theme, w);
    const shot: Shot = async (name, focus) => {
      if (focus) await page.locator(focus).first().scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(700);
      await page.evaluate(() => { const t = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = t.nextNode(); n; n = t.nextNode()) if (/@/.test(n.textContent ?? '')) n.textContent = (n.textContent ?? '').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, 'user@example.test'); }).catch(() => {});
      const txt = await page.locator('main, body').first().innerText().catch(() => '');
      Q(`${pr} ${name} ${SIDE} ${theme} | ${JSON.stringify(await metrics(page))} | ${flat(txt)}`);
      await page.screenshot({ path: `qa/.shots/${pr}-${name}-${SIDE}-${w.width ?? 390}-${theme}.png`, timeout: 20_000 }).catch((e) => Q(`${pr} ${name} shot failed ${String(e).slice(0, 80)}`));
    };
    try { await drive(page, shot); } catch (e) { Q(`${pr} STOPPED ${SIDE} ${theme}: ${flat(String(e), 240)}`); await shot('stopped').catch(() => {}); }
    await ctx.close();
  });
}
const go = async (page: Page, path: string, wait = 9_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const press = async (page: Page, name: RegExp, label: string) => { let b = page.getByRole('button', { name }).first(); if (!(await b.count())) b = page.locator('button').filter({ hasText: name }).first(); if (await b.count()) { await b.scrollIntoViewIfNeeded().catch(() => {}); await b.click({ timeout: 4_000 }).catch(() => {}); return true; } Q(`${label}: absent`); return false; };

for (const theme of ['dark', 'light'] as const) {
  for (const width of [390, 1280]) {
    for (const [pr, path, topic] of [['3209', '/arena?coin=btc&tf=1h', 'arena'], ['3210', '/correlation', 'correlation']] as const) {
      scene(pr, theme, { width }, async (page, shot) => {
        await go(page, path, 12_000);
        Q(`${pr} explainer sections: ${await page.getByTestId('seo-explainer-' + topic).count()} | ld+json scripts: ${await page.locator('script[type="application/ld+json"]').count()} | h2: ${flat((await page.getByTestId('seo-explainer-' + topic).locator('h2, h3').allInnerTexts()).join(' / '), 260)}`);
        await shot('explainer', '[data-testid=seo-explainer-' + topic + ']');
      });
    }
    scene('3211', theme, { width, onboarding: true }, async (page, shot) => {
      await go(page, '/dashboard', 12_000); await shot('step1');
      await page.locator('button.obw-select').first().click({ timeout: 4_000 }).catch(() => Q('3211 country: absent')); await page.locator('.obw-menu-opt').first().click({ timeout: 4_000 }).catch(() => {});
      await page.locator('.obw-tile, .obw-row, .obw-chip').first().click({ timeout: 4_000 }).catch(() => Q('3211 range tile: absent'));
      await page.locator('.obw-btn-next').click({ timeout: 4_000 }).catch(() => Q('3211 next: absent')); await page.waitForTimeout(1_500);
      Q('3211 eyebrow: ' + flat((await page.locator('.obw-eyebrow').allInnerTexts()).join(' | '), 80) + ' | headline: ' + flat((await page.locator('.obw-headline').allInnerTexts()).join(' | '), 100));
      await shot('step2');
    });
  }
  for (const width of [390, 768, 1024, 1280]) {
    scene('3212', theme, { width }, async (page, shot) => {
      await go(page, '/dashboard', 11_000);
      Q(`3212 header ${width}: ${flat(await page.locator('header').first().innerText().catch(() => ''), 200)} | overflow ${await page.locator('header').first().evaluate((h) => h.scrollWidth - h.clientWidth).catch(() => 'n/a')}`);
      await shot('bar', 'header');
    });
  }
  for (const width of [768, 1024]) {
    scene('3212ru', theme, { width, lang: 'ru' }, async (page, shot) => {
      await page.setViewportSize({ width: 1280, height: 900 }); await go(page, '/dashboard', 8_000); await page.getByRole('button', { name: /^EN$/ }).first().click({ timeout: 5_000 }).catch(() => Q('3212ru lang button: absent')); await page.waitForTimeout(600); Q('3212ru lang options: ' + flat((await page.locator('[role=menu], [role=listbox], .lang-menu').allInnerTexts()).join(' | '), 160)); await page.getByText(/Русский|^RU$/).first().click({ timeout: 5_000 }).catch(() => Q('3212ru ru option: absent')); await page.waitForTimeout(5_000); await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(2_500);
      Q(`3212ru header ${width}: ${flat(await page.locator('header').first().innerText().catch(() => ''), 240)} | overflow ${await page.locator('header').first().evaluate((h) => h.scrollWidth - h.clientWidth).catch(() => 'n/a')}`);
      await shot('bar', 'header');
    });
  }
}
