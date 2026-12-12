/* Picture page 3 (QA): #3095 upgrade as Pro, #3021 error screen, #3024 offline screen, 390 wide, dark and light, English. SIDE before = the draft's base build, after = the draft's head build. Pro DEV-project fixture A; every write is answered by the test,
 * paid AI is fenced, the service worker is blocked. Files in qa/.shots: <pr>-<state>-<side>-390-<theme>.png. Prints [Q] lines: the page text and measurements, and 'absent' where a control is missing. */
import { test, type Page, type Route, type BrowserContext } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { installPictureData, qaStringsOnPage } from './_picture-data';

const SIDE: string = 'after';
const ONLY: string = '3095';
test.describe.configure({ timeout: 900_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const Q = (s: string) => console.log('[Q] ' + s);
const flat = (s: string, n = 600) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };

type World = { labelPatch?: Record<string, string>; telegram?: boolean; notif?: 'denied' | 'none'; locale?: string; onboarding?: boolean; manyAlerts?: number; chatFail?: number; drawings?: boolean; mmr?: number };

async function build(browser: import('@playwright/test').Browser, theme: 'dark' | 'light', w: World) {
  const ctx: BrowserContext = await signedInContext(browser, w.onboarding ? 'b' : 'a', { viewport: { width: 390, height: 844 }, theme });
  await ctx.addInitScript((cfg: World) => {
    try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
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
    if (w.labelPatch && m === 'GET' && p === '/api/labels') { const lp: Record<string, string> = w.labelPatch; const res = await route.fetch(); const text = await res.text(); try { const patch = (o: unknown): unknown => { if (Array.isArray(o)) return o.map(patch); if (o && typeof o === 'object') { const r: Record<string, unknown> = {}; for (const [k, v] of Object.entries(o as Record<string, unknown>)) r[k] = typeof v === 'string' && Object.prototype.hasOwnProperty.call(lp, k) ? lp[k] : patch(v); return r; } return o; }; Q('labels patched: ' + Object.keys(lp).join(',')); return route.fulfill({ response: res, body: JSON.stringify(patch(JSON.parse(text))) }); } catch { return route.fulfill({ response: res, body: text }); } }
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
  await installPictureData(ctx);
  const page = await ctx.newPage(); page.on('request', (r) => { if (/\/api\/settings/.test(r.url()) && r.method() !== 'GET') Q(`NET-REQ ${r.method()} ${r.url().slice(-30)} body=${(r.postData() ?? '').slice(0, 300)}`); });
  page.on('response', async (r) => { if (/\/api\/settings/.test(r.url())) Q(`NET-RES ${r.request().method()} ${r.status()} ${(await r.text().catch(() => '')).slice(0, 200)}`); });
  page.on('requestfailed', (r) => { if (/\/api\/settings/.test(r.url())) Q(`NET-FAIL ${r.method()} ${r.failure()?.errorText}`); });
  page.on('console', (m) => { if (m.type() === 'error') Q(`CONSOLE-ERR ${m.text().slice(0, 160)}`); }); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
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
  test(`${pr} ${theme}`, async ({ browser }) => {
    if (ONLY && !ONLY.split('|').some((p) => pr.startsWith(p))) return;
    const { ctx, page } = await build(browser, theme, w);
    const qaBad: string[] = [];
    const shot: Shot = async (name, focus) => {
      if (focus) await page.locator(focus).first().scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(700);
      await page.evaluate(() => { const t = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = t.nextNode(); n; n = t.nextNode()) if (/@/.test(n.textContent ?? '')) n.textContent = (n.textContent ?? '').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, 'user@example.test'); }).catch(() => {});
      const txt = await page.locator('main, body').first().innerText().catch(() => '');
      Q(`${pr} ${name} ${SIDE} ${theme} | ${JSON.stringify(await metrics(page))} | ${flat(txt)}`);
      { const bad = await qaStringsOnPage(page); if (bad.length) { Q(`QA STRINGS ON SCREEN ${pr} ${name} ${SIDE} ${theme}: ${bad.join(' | ')}`); qaBad.push(name); } }
      await page.screenshot({ path: `qa/.shots/${pr}-${name}-${SIDE}-390-${theme}.png`, timeout: 20_000 }).catch((e) => Q(`${pr} ${name} shot failed ${String(e).slice(0, 80)}`));
    };
    try { await drive(page, shot); } catch (e) { Q(`${pr} STOPPED ${SIDE} ${theme}: ${flat(String(e), 240)}`); await shot('stopped').catch(() => {}); }
    if (qaBad.length) { await ctx.close(); throw new Error('QA strings on screen: ' + qaBad.join(', ')); }
    await ctx.close();
  });
}
const go = async (page: Page, path: string, wait = 9_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const press = async (page: Page, name: RegExp, label: string) => { let b = page.getByRole('button', { name }).first(); if (!(await b.count())) b = page.locator('button').filter({ hasText: name }).first(); if (await b.count()) { await b.scrollIntoViewIfNeeded().catch(() => {}); await b.click({ timeout: 4_000 }).catch(() => {}); return true; } Q(`${label}: absent`); return false; };


for (const theme of ['dark', 'light'] as const) {
  scene('3095', theme, {}, async (page, shot) => {
    await go(page, '/upgrade?purchase=whop', 12_000);
    Q('3095 plan badge: ' + (await page.locator('.plan-badge-pro').count() ? 'Pro' : 'not Pro') + ' | buttons: ' + flat((await page.locator('main button, main a').allInnerTexts()).join(' | '), 240) + ' | prices on page: ' + (await page.locator('main').innerText().catch(() => '')).match(/\$\s?\d[\d,.]*/g)?.slice(0, 6).join(' ') );
    await shot('pro-confirmation');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await shot('pro-bottom');
  });
  scene('3021', theme, {}, async (page, shot) => {
    await go(page, '/dashboard', 9_000); await shot('before-error');
    await page.evaluate(() => { (window as unknown as { __LHQ_QA_FORCE_GLOBAL_ERROR__?: boolean }).__LHQ_QA_FORCE_GLOBAL_ERROR__ = true; }); await page.waitForTimeout(2_500);
    Q('3021 error screen: ' + flat(await page.locator('body').innerText().catch(() => ''), 240) + ' | html data-theme=' + (await page.evaluate(() => document.documentElement.getAttribute('data-theme'))) + ' | bg=' + (await page.evaluate(() => getComputedStyle(document.body).backgroundColor)));
    await shot('error-screen');
    const home = page.getByRole('link', { name: /home page/i }).first(); Q('3021 home link: ' + (await home.count() ? (await home.getAttribute('href')) : 'absent'));
    const again = page.getByRole('button', { name: /try again/i }).first(); Q('3021 try again: ' + (await again.count() ? 'present' : 'absent'));
    if (await again.count()) { const nav = page.waitForEvent('framenavigated', { timeout: 6_000 }).then(() => 'navigated').catch(() => 'no navigation'); await again.click().catch(() => {}); Q('3021 try again click: ' + await nav); await page.waitForTimeout(4_000); await shot('after-try-again'); }
  });
  scene('3024', theme, {}, async (page, shot) => {
    await go(page, '/offline', 6_000); await shot('offline');
    const again = page.getByRole('button', { name: /try again/i }).first(); Q('3024 try again: ' + (await again.count() ? 'present' : 'absent'));
    if (await again.count()) { const nav = page.waitForEvent('framenavigated', { timeout: 6_000 }).then((f) => 'navigated to ' + new URL(f.url()).pathname).catch(() => 'no navigation'); await again.click().catch(() => {}); Q('3024 try again click: ' + await nav); await page.waitForTimeout(3_000); await shot('after-try-again'); }
  });
}
