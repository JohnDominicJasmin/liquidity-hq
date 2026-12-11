/* Picture page 7 (QA): public pages and tools.
 * SIDE = after (head build). Files in qa/.shots: <pr>-<name>-<side>-<width>-<theme>.png. Prints [Q] lines with page text and measurements. */
import { test, type Page, type Route, type BrowserContext } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const SIDE: string = 'after';
const ONLY: string = '3074';
test.describe.configure({ timeout: 900_000, retries: 0 });
const Q = (s: string) => console.log('[Q] ' + s);
const flat = (s: string, n = 500) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };

type World = { w?: number; anon?: boolean; lang?: string; block?: RegExp; hold?: RegExp; stubAuth?: boolean; weekly?: boolean };

async function build(browser: import('@playwright/test').Browser, theme: 'dark' | 'light', w: World) {
  const viewport = { width: w.w ?? 390, height: 844 };
  const ctx: BrowserContext = w.anon ? await browser.newContext({ viewport, colorScheme: theme }) : await signedInContext(browser, 'a', { viewport, theme });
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


const W = [390, 768, 1280];
for (const theme of ['dark', 'light'] as const) {
  for (const width of W) for (const lang of ['en', 'ru']) {
    scene('3108', theme, { anon: true, w: width, lang }, async (page, shot) => { await go(page, lang === 'en' ? '/' : '/' + lang, 9_000); const h = page.locator('text=/how it works|как это работает/i').first(); await shot('how-it-works', 'text=/how it works|как это работает/i'); Q('3108 steps: ' + flat((await page.locator('section, div').filter({ has: h }).first().innerText().catch(() => '')), 420)); });
    scene('3109', theme, { anon: true, w: width, lang }, async (page, shot) => { await go(page, lang === 'en' ? '/' : '/' + lang, 9_000); await shot('hero-stats'); await page.evaluate(() => window.scrollBy(0, 500)); await shot('hero-stats-2'); });
    scene('3110', theme, { anon: true, w: width, lang }, async (page, shot) => { await go(page, lang === 'en' ? '/' : '/' + lang, 9_000); const card = page.locator('text=/whale/i').first(); await shot('whale-card', 'text=/whale tracker|трекер китов/i'); const a = page.locator('a').filter({ hasText: /^open$|открыть/i }); Q('3110 open links: ' + (await a.evaluateAll((l) => l.map((x) => (x as HTMLAnchorElement).getAttribute('href')).join(' , ')).catch(() => '?'))); });
  }
  for (const width of W) {
    scene('3112', theme, { anon: true, w: width }, async (page, shot) => { await go(page, '/markets', 11_000); Q('3112 h1 count: ' + await page.locator('h1').count() + ' | back button: ' + await page.getByRole('button', { name: /^back$/i }).count() + ' | back link: ' + await page.getByRole('link', { name: /^back$/i }).count()); await shot('markets-head'); });
    for (const lang of ['en', 'ru', 'ko']) scene('3113', theme, { anon: true, w: width, lang }, async (page, shot) => { await go(page, '/hours', 9_000); Q('3113 pills: ' + flat((await page.locator('.wp-god, .wp-prime, .wp-london, .wp-dead, [class*=wp-]').allInnerTexts().catch(() => [])).filter((x) => x.length < 60).join(' | '), 360)); await shot('hours-pills', '.wp-god, .wp-london, [class*=wp-]'); });
  }
  for (const width of [390, 1280]) {
    for (const path of ['help', 'faq', 'about']) scene(`3074-${path}`, theme, { anon: true, w: width }, async (page, shot) => { await go(page, '/' + path, 8_000); const sums = page.locator('main [aria-expanded]'); const n = Math.min(await sums.count(), 3); for (let i = 0; i < n; i++) { await sums.nth(i).click().catch(() => {}); await page.waitForTimeout(400); } const open = page.locator('main [aria-expanded="true"]'); const ans = page.locator('main [role=region], main [aria-expanded="true"] + *, main details[open]'); Q('3074 ' + path + ' toggles ' + await sums.count() + ' open ' + await open.count() + ' answer links: ' + flat((await ans.locator('a[href^="/"]').evaluateAll((l) => l.map((x) => (x.textContent ?? '').trim() + '->' + x.getAttribute('href')))).join(' ; '), 360)); await shot(path, 'main [aria-expanded="true"]'); });
    scene('3081', theme, { anon: true, w: width }, async (page, shot) => {
      for (const term of ['funding-rate', 'session-windows']) { const res = await page.goto('/learn/' + term, { waitUntil: 'domcontentloaded', timeout: 60_000 }); await page.waitForTimeout(5_000); Q('3081 ' + term + ' status ' + res?.status() + ' | h1 count ' + await page.locator('h1').count() + ' | canonical ' + (await page.locator('link[rel=canonical]').getAttribute('href').catch(() => 'none')) + ' | ld+json ' + await page.locator('script[type="application/ld+json"]').count()); await shot(term); }
      const nf = await page.goto('/learn/not-a-term', { waitUntil: 'domcontentloaded', timeout: 60_000 }); Q('3081 not-a-term status ' + nf?.status());
    });
  }
  for (const path of ['calc', 'funding', 'correlation', 'econ-calendar', 'hours']) scene(`3077-${path}`, theme, { anon: true, w: 390 }, async (page, shot) => { await go(page, '/' + path, 10_000); await shot(path); });
  for (const path of ['funding', 'settings', 'journal']) scene(`3080-${path}`, theme, { w: 390 }, async (page, shot) => { await go(page, '/' + path, 10_000); await shot(path); });
}
