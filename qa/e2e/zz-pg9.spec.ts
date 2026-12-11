/* Picture page 9 (QA): flat-style pages and layout holds.
 * SIDE = after (head build). Files in qa/.shots: <pr>-<name>-<side>-<width>-<theme>.png. Prints [Q] lines with page text and measurements. */
import { test, type Page, type Route, type BrowserContext } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const SIDE: string = 'after';
const ONLY: string = '2997';
test.describe.configure({ timeout: 900_000, retries: 0 });
const Q = (s: string) => console.log('[Q] ' + s);
const flat = (s: string, n = 500) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };

type World = { w?: number; anon?: boolean; lang?: string; block?: RegExp; hold?: RegExp; stubAuth?: boolean; weekly?: boolean; who?: 'a' | 'b'; onboarding?: boolean };

async function build(browser: import('@playwright/test').Browser, theme: 'dark' | 'light', w: World) {
  const viewport = { width: w.w ?? 390, height: 844 };
  const ctx: BrowserContext = w.anon ? await browser.newContext({ viewport, colorScheme: theme }) : await signedInContext(browser, w.onboarding ? 'b' : (w.who ?? 'a'), { viewport, theme });
  await ctx.addInitScript((cfg: { lang: string; theme: string }) => {
    try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', cfg.lang); localStorage.setItem('theme', cfg.theme); } catch { /* private */ }
    try { if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('qa')); } catch { /* none */ }
  }, { lang: w.lang ?? 'en', theme });
  await ctx.route(/whop\.com|posthog|sentry|\/(ingest|monitoring)(\/|\?|$)/, (r) => r.abort());
  if (w.block) await ctx.route(w.block, (r) => r.abort());
  await ctx.route(/\/(rest\/v1|auth\/v1|api)(\/|\?|$)/, async (route: Route) => {
    const rq = route.request(); const u = new URL(rq.url()); const m = rq.method(); const p = u.pathname;
    if (p.endsWith('/auth/v1/token')) return route.fallback();
    if (p === '/api/settings' && m === 'PATCH') { let body: Record<string, unknown> = {}; try { body = (rq.postDataJSON() ?? {}) as Record<string, unknown>; } catch { body = {}; } const { knownAsOf: _k, ...fields } = body; void _k; return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ ok: true, accepted: Object.keys(fields), rejected: [], settings: fields }) }); }
    if (w.stubAuth && m === 'POST' && /\/auth\/v1\/(otp|recover|signup|magiclink)/.test(p)) return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: '{}' });
    if (w.hold && w.hold.test(p)) { await new Promise((r) => setTimeout(r, 60_000)); return route.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{}' }); }
    if (w.onboarding && m === 'GET' && p.endsWith('user_onboarding')) { const obj = (rq.headers()['accept'] ?? '').includes('vnd.pgrst.object'); return route.fulfill({ status: 200, contentType: 'application/json', headers: { ...CORS, 'content-range': '0-0/1' }, body: JSON.stringify(obj ? { tour_seen: false, profile_complete: false } : [{ tour_seen: false, profile_complete: false }]) }); }
    if (isPaidAiPath(p + u.search) && !(m === 'GET' && (p === '/api/grok' || p === '/api/grok-chat'))) return route.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{}' });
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
  const h1 = document.querySelector('h1'); const dis = Array.from(document.querySelectorAll('button:disabled')).map((b) => { const cs = getComputedStyle(b); return ((b.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 14)) + ' op=' + cs.opacity + ' bg=' + cs.backgroundColor + ' fg=' + cs.color; }).slice(0, 3);
  return { sideways: document.documentElement.scrollWidth - vw, nSmall: small.length, small: small.slice(0, 4), h1px: h1 ? getComputedStyle(h1).fontSize : null, disabled: dis };
});
type Shot = (name: string, focus?: string) => Promise<void>;
function scene(pr: string, theme: 'dark' | 'light', w: World, drive: (page: Page, shot: Shot) => Promise<void>) {
  test(`${pr} ${theme} ${w.w ?? 390} ${w.lang ?? 'en'}`, async ({ browser }) => {
    if (!w.anon && !AUTH_READY) { Q(`${pr} skipped: no fixtures`); return; }
    if (ONLY && !ONLY.split('|').some((p) => pr.startsWith(p))) return;
    const { ctx, page } = await build(browser, theme, w);
    const tag = `${w.w ?? 390}${w.lang && w.lang !== 'en' ? '-' + w.lang : ''}`;
    const shot: Shot = async (name, focus) => {
      if (focus) await page.locator(focus).first().scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(700);
      const txt = await page.locator('main, body').first().innerText().catch(() => '');
      Q(`${pr} ${name} ${SIDE} ${tag} ${theme} | ${JSON.stringify(await metrics(page))} | ${flat(txt)}`);
      await page.screenshot({ path: `qa/.shots/${pr}-${name}-${SIDE}-${tag}-${theme}.png`, timeout: 20_000 }).catch((e) => Q(`${pr} ${name} shot failed ${String(e).slice(0, 80)}`));
    };
    try { await drive(page, shot); } catch (e) { Q(`${pr} STOPPED ${SIDE} ${theme}: ${flat(String(e), 240)}`); await shot('stopped').catch(() => {}); }
    await ctx.close();
  });
}
const go = async (page: Page, path: string, wait = 7_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const press = async (page: Page, name: RegExp, label: string) => { let b = page.getByRole('button', { name }).first(); if (!(await b.count())) b = page.locator('button').filter({ hasText: name }).first(); if (await b.count()) { await b.scrollIntoViewIfNeeded().catch(() => {}); await b.click({ timeout: 4_000 }).catch(() => {}); return true; } Q(`${label}: absent`); return false; };



async function cls(browser: import('@playwright/test').Browser, path: string, w: number, theme: 'dark' | 'light', slow: boolean) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 844 } });
  await ctx.addInitScript((t: string) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('theme', t); } catch { /* private */ } (window as unknown as { __cls: number }).__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ hadRecentInput: boolean; value: number }>) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); }, theme);
  const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page);
  if (slow) { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 }); }
  await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(slow ? 14_000 : 10_000);
  const v = await page.evaluate(() => (window as unknown as { __cls: number }).__cls); await ctx.close(); return v;
}
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const theme of ['dark', 'light'] as const) {
  scene('3087', theme, { w: 390 }, async (page, shot) => { await go(page, '/dashboard', 12_000); await shot('dashboard'); await page.evaluate(() => window.scrollBy(0, 900)); await shot('dashboard-2'); });
  scene('3088', theme, { anon: true, w: 390 }, async (page, shot) => { await go(page, '/news', 11_000); await shot('news'); await page.evaluate(() => window.scrollBy(0, 800)); await shot('news-2'); });
  scene('3214', theme, { anon: true, w: 390 }, async (page, shot) => { await go(page, '/news', 11_000); await shot('news-flat'); });
  scene('3215', theme, { anon: true, w: 390 }, async (page, shot) => { await go(page, '/hours', 9_000); await shot('hours'); await page.evaluate(() => window.scrollBy(0, 800)); await shot('hours-2'); });
  scene('3216', theme, { anon: true, w: 390 }, async (page, shot) => { await go(page, '/calc', 9_000); await shot('calc'); const coin = page.getByText('Any coin (manual)').first(); if (await coin.count()) { await coin.click().catch(() => {}); await page.waitForTimeout(800); await shot('calc-coin-menu'); } });
  for (const path of ['settings', 'funding', 'markets']) scene(`3217-${path}`, theme, { w: 390 }, async (page, shot) => { await go(page, '/' + path, 10_000); await shot(path); });
  for (const path of ['briefing', 'liq', 'correlation']) scene(`3222-${path}`, theme, { anon: true, w: 390 }, async (page, shot) => { await go(page, '/' + path, 11_000); await shot(path); });
  scene('3223', theme, { anon: true, w: 390 }, async (page, shot) => { await go(page, '/research', 11_000); await shot('research'); await page.evaluate(() => window.scrollBy(0, 900)); await shot('research-2'); });
  scene('3289', theme, { anon: true, w: 390 }, async (page, shot) => { await go(page, '/liq', 11_000); await page.evaluate(() => window.scrollBy(0, 900)); await shot('live-liquidations', 'text=/live liquidations/i'); });
  scene('3290', theme, { w: 390 }, async (page, shot) => { await go(page, '/arena?coin=btc&tf=1h', 13_000); await page.evaluate(() => window.scrollBy(0, 1200)); await shot('arena-notes', 'text=/explain signal/i'); });
}
for (const [pr, paths] of [['2997', ['/calc', '/econ-calendar']], ['2998', ['/funding', '/correlation']], ['3000', ['/scanner']]] as const) for (const w of [390, 1280]) test(`${pr} cls ${w}`, async ({ browser }) => {
  if (ONLY && !ONLY.split('|').some((p) => pr.startsWith(p))) return;
  for (const path of paths) { const vals: number[] = []; for (let k = 0; k < 3; k++) vals.push(await cls(browser, path, w, 'dark', w === 390)); Q(`${pr} CLS ${path} ${w} ${w === 390 ? 'slow 4G + CPU x4' : 'laptop'}: loads ${vals.map((x) => x.toFixed(3)).join(' / ')} median ${median(vals).toFixed(3)}`); }
});
