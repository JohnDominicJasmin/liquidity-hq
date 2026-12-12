/* Picture page 6 (QA): alerts, Telegram and Arena drafts, 390 wide, dark and light, English. SIDE before = the draft's base build, after = the draft's head build. Pro DEV-project fixture A; every write is answered by the test,
 * paid AI is fenced, the service worker is blocked. Files in qa/.shots: <pr>-<state>-<side>-390-<theme>.png. Prints [Q] lines: the page text and measurements, and 'absent' where a control is missing. */
import { test, type Page, type Route, type BrowserContext } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { installPictureData, qaStringsOnPage, scrubIdentity } from './_picture-data';

const SIDE: string = 'after';
const ONLY: string = '3039';
test.describe.configure({ timeout: 900_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const Q = (s: string) => console.log('[Q] ' + s);
const flat = (s: string, n = 600) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };

type World = { who?: 'a' | 'b'; labelPatch?: Record<string, string>; telegram?: boolean; notif?: 'denied' | 'none'; locale?: string; onboarding?: boolean; manyAlerts?: number; chatFail?: number; drawings?: boolean; mmr?: number };

async function build(browser: import('@playwright/test').Browser, theme: 'dark' | 'light', w: World) {
  const ctx: BrowserContext = await signedInContext(browser, w.onboarding ? 'b' : (w.who ?? 'a'), { viewport: { width: 390, height: 844 }, theme });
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
    if (p === '/api/settings' && m === 'PATCH') { let body: Record<string, unknown> = {}; try { body = (rq.postDataJSON() ?? {}) as Record<string, unknown>; } catch { body = {}; } const { knownAsOf: _k, ...fields } = body; void _k; return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ ok: true, accepted: Object.keys(fields), rejected: [], settings: fields }) }); }
    if (p === '/api/grok-chat' && m === 'POST' && w.chatFail) { chatCalls++; return route.fulfill({ status: chatCalls <= w.chatFail ? 500 : 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(chatCalls <= w.chatFail ? { error: 'Service unavailable' } : { text: 'BTC is holding above 67,000 with funding flat. The next level to watch is 68,400.', followUps: [], citations: [], _usage: null }) }); }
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
  test(`${pr} ${theme}`, async ({ browser }) => {
    if (ONLY && !ONLY.split('|').some((p) => pr.startsWith(p))) return;
    const { ctx, page } = await build(browser, theme, w);
    const qaBad: string[] = [];
    const shot: Shot = async (name, focus) => {
      if (focus) await page.locator(focus).first().scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(700);
      await scrubIdentity(page);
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


const plan = async (page: Page, shot: Shot, id: string, tag: string) => { Q(id + ' ' + tag + ' unreachable: ' + flat((await page.locator('[data-testid=price-alert-unreachable]').allInnerTexts().catch(() => [])).join(' | '), 240) + ' | count ' + await page.locator('[data-testid=price-alert-unreachable]').count()); await shot(tag, '[data-testid=price-alert-unreachable], #pa-price'); };
for (const theme of ['dark', 'light'] as const) {
  scene('3027-notconnected', theme, {}, async (page, shot) => { await go(page, '/alerts', 10_000); await plan(page, shot, '3027', 'not-connected'); });
  scene('3027-connected', theme, { telegram: true }, async (page, shot) => { await go(page, '/alerts', 10_000); await plan(page, shot, '3027', 'connected'); });
  scene('3028-notconnected', theme, {}, async (page, shot) => { await go(page, '/arena?coin=btc&tf=1h', 12_000); await page.getByRole('button', { name: 'Set Alert', exact: true }).first().click({ timeout: 5_000 }).catch(() => Q('3028 Set Alert button: absent')); await page.waitForTimeout(1_500); Q('3028 note: ' + flat((await page.locator('[data-testid*=unreachable], .arena-alert-form, [class*=alert]').allInnerTexts().catch(() => [])).join(' | '), 300)); await shot('form-not-connected', 'text=/cannot reach you/i'); });
  scene('3028-connected', theme, { telegram: true }, async (page, shot) => { await go(page, '/arena?coin=btc&tf=1h', 12_000); await page.getByRole('button', { name: 'Set Alert', exact: true }).first().click({ timeout: 5_000 }).catch(() => Q('3028 Set Alert button: absent')); await page.waitForTimeout(1_500); await shot('form-connected', 'input[aria-describedby="arena-alert-price-now"]'); });
  scene('3029', theme, { telegram: true }, async (page, shot) => {
    await go(page, '/alerts', 10_000); const pr = page.locator('input[type=number]').first(); const dir = page.locator('select').filter({ has: page.locator('option', { hasText: /below/i }) }).first(); Q('3029 inputs: ' + await page.locator('input[type=number]').count() + ' dir select: ' + await dir.count());
    await pr.fill('1000').catch(() => Q('3029 price input: absent')); await dir.selectOption({ label: '↑ Above' }).catch(() => {}); await page.waitForTimeout(1_200); Q('3029 above+low: ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /already|passed|market/i.test(l)).slice(0, 5).join(' | '), 300)); await shot('passed-low-above', 'text=/already (above|below) this/i');
    await pr.fill('9999999').catch(() => {}); await dir.selectOption({ label: '↓ Below' }).catch(() => Q('3029 direction below: absent')); await page.waitForTimeout(1_200); Q('3029 below+high: ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /already|passed|market/i.test(l)).slice(0, 4).join(' | '), 300)); await shot('passed-high-below', 'text=/already (above|below) this/i');
  });
  scene('3030', theme, { telegram: true }, async (page, shot) => {
    await go(page, '/alerts', 10_000); const open = page.getByTestId('price-alert-edit-open').first(); Q('3030 edit-open buttons: ' + await page.getByTestId('price-alert-edit-open').count()); await open.scrollIntoViewIfNeeded().catch(() => {}); await shot('list', '[data-testid=price-alert-edit-open]');
    if (await open.count()) { await open.click().catch(() => {}); await page.waitForTimeout(1_000); Q('3030 editing rows: ' + await page.getByTestId('price-alert-edit').count()); await shot('editing', '[data-testid=price-alert-edit]'); const price = page.getByTestId('price-alert-edit').locator('input[type=number]').first(); await price.fill('0').catch(() => {}); await page.getByRole('button', { name: /^save$/i }).first().click({ timeout: 2_000 }).catch(() => Q('3030 Save: absent')); await page.waitForTimeout(1_200); Q('3030 after refused save: ' + flat((await page.getByTestId('price-alert-edit').allInnerTexts().catch(() => [])).join(' | '), 200) + ' | error: ' + flat((await page.locator('[role=alert]').allInnerTexts().catch(() => [])).join(' | '), 160)); await shot('refused', '[data-testid=price-alert-edit]'); }
  });
  scene('3036', theme, { telegram: true }, async (page, shot) => {
    await page.route((u) => u.pathname === '/api/price-alerts' && u.searchParams.get('fired') === '1', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ fired: [{ id: 901, coin: 'BTC', target_price: 66000, direction: 'below', label: 'Support sweep', triggered_at: new Date(Date.now() - 3_600_000).toISOString() }, { id: 902, coin: 'ETH', target_price: 3500, direction: 'above', label: '', triggered_at: new Date(Date.now() - 86_400_000).toISOString() }] }) }));
    await go(page, '/alerts', 10_000); const box = page.getByTestId('price-alerts-fired'); Q('3036 fired block: ' + (await box.count() ? flat(await box.innerText(), 240) : 'absent')); await shot('fired-list', '[data-testid=price-alerts-fired]');
    const again = box.getByRole('button', { name: /set again/i }).first(); if (await again.count()) { await again.click().catch(() => {}); await page.waitForTimeout(1_000); Q('3036 after Set again: price=' + await page.locator('input[type=number]').first().inputValue().catch(() => '?') + ' coin/dir selects=' + flat((await page.locator('select').evaluateAll((a) => a.map((x) => (x as HTMLSelectElement).selectedOptions[0]?.text ?? '').join(' / '))), 80)); await shot('after-set-again', 'input[type=number]'); } else Q('3036 Set again button: absent');
  });
  scene('3039-free', theme, { who: 'b' }, async (page, shot) => { await go(page, '/arena?coin=btc&tf=1w', 12_000); await shot('free-1w'); Q('3039 1w note: ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /1w|weekly|history|run/i.test(l)).slice(0, 6).join(' | '), 360)); });
  scene('3075', theme, {}, async (page, shot) => { await go(page, '/arena?coin=btc&tf=1h', 12_000); await shot('arena'); Q('3075: forced stale refusal not reproduced by this script'); });
  scene('3209', theme, {}, async (page, shot) => { await go(page, '/arena?coin=btc&tf=1h', 12_000); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); Q('3209 heading: ' + flat((await page.locator('h2').allInnerTexts().catch(() => [])).filter((x) => /how to read/i.test(x)).join(' | '), 100) + ' | ld+json: ' + await page.locator('script[type="application/ld+json"]').count()); await shot('arena-explainer', 'text=/how to read the arena/i'); });
  scene('3210', theme, {}, async (page, shot) => { await go(page, '/correlation', 12_000); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); Q('3210 heading: ' + flat((await page.locator('h2').allInnerTexts().catch(() => [])).filter((x) => /how to read/i.test(x)).join(' | '), 100) + ' | ld+json: ' + await page.locator('script[type="application/ld+json"]').count()); await shot('correlation-explainer', 'text=/how to read the correlation/i'); });
  scene('3086', theme, {}, async (page, shot) => { await go(page, '/liq', 12_000); await shot('liq-top'); await page.evaluate(() => window.scrollBy(0, 900)); await shot('liq-feed'); });
  scene('3089', theme, {}, async (page, shot) => { await go(page, '/arena?coin=btc&tf=1h', 12_000); await shot('arena'); await page.evaluate(() => window.scrollBy(0, 1500)); await shot('arena-mid'); });
}
