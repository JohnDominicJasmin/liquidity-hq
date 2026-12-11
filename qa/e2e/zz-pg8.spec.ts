/* Picture page 8 (QA): leftovers (#3252 #3033 #3231 #3230 #3229 #3228 #3227).
 * SIDE = after (head build). Files in qa/.shots: <pr>-<name>-<side>-<width>-<theme>.png. Prints [Q] lines with page text and measurements. */
import { test, type Page, type Route, type BrowserContext } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const SIDE: string = 'after';
const ONLY: string = '3231';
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



for (const theme of ['dark', 'light'] as const) {
  for (const width of [390, 1280]) {
    scene('3252', theme, { w: width, who: 'b' }, async (page, shot) => {
      await go(page, '/settings', 10_000); const acct = page.getByLabel(/account size/i).first(); const risk = page.getByLabel(/risk per trade/i).first();
      Q('3252 account size: value=' + JSON.stringify(await acct.inputValue().catch(() => '?')) + ' placeholder=' + JSON.stringify(await acct.getAttribute('placeholder').catch(() => '?')) + ' | risk: value=' + JSON.stringify(await risk.inputValue().catch(() => '?')) + ' placeholder=' + JSON.stringify(await risk.getAttribute('placeholder').catch(() => '?')));
      Q('3252 at-risk line: ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /at risk/i.test(l)).join(' | '), 160)); await shot('settings-profile', 'text=/risk per trade/i');
    });
    scene('3033', theme, { w: width }, async (page, shot) => { await go(page, '/settings', 10_000); Q('3033 push lines: ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /push|install|home screen|notification/i.test(l)).slice(0, 8).join(' | '), 400)); await shot('settings-push', 'text=/push notifications/i'); });
    scene('3231', theme, { w: width }, async (page, shot) => {
      page.on('pageerror', (e) => Q('3231 PAGE ERROR: ' + flat(String(e), 260)));
      await go(page, '/journal', 10_000); await page.locator('[data-testid="journal-log-trade"]').first().click({ timeout: 6_000 }).catch(() => Q('3231 open: no button')); await page.waitForTimeout(1_500);
      const inputs = await page.locator('main input:visible').evaluateAll((a) => (a as HTMLInputElement[]).map((x) => (x.getAttribute('aria-label') || x.getAttribute('placeholder') || x.getAttribute('name') || x.id || x.type) + ':' + x.type).join(' | '));
      Q('3231 form inputs: ' + flat(inputs, 400)); Q('3231 form buttons: ' + flat((await page.locator('main button:visible').allInnerTexts()).join(' | '), 400)); await shot('log-form-open');
      const nums = page.locator('main input[type=number]:visible'); const nn = await nums.count(); Q('3231 number inputs: ' + nn);
      if (nn >= 2) { await nums.nth(0).fill('100').catch(() => {}); await nums.nth(1).fill('105').catch(() => {}); }
      await page.getByRole('button', { name: /^(log trade|save trade|save|add)/i }).last().click({ timeout: 3_000 }).catch(() => Q('3231 save: absent')); await page.waitForTimeout(1_200);
      Q('3231 messages: ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /stop|below|above|price|enter|required|missing|must|fill|wrong/i.test(l) && l.length < 200).slice(0, 8).join(' | '), 500)); await shot('log-form-after-save', 'text=/stop|must|enter|required/i');
    });
    scene('3230', theme, { anon: true, w: width, stubAuth: true }, async (page, shot) => {
      await go(page, '/login?signup=1', 9_000); await shot('signup-default'); await press(page, /use password instead|password/i, '3230 password method'); await page.waitForTimeout(800); Q('3230 inputs: ' + await page.locator('input:not([type=hidden])').count() + ' types: ' + (await page.locator('input:not([type=hidden])').evaluateAll((a) => a.map((i) => (i as HTMLInputElement).type).join(','))) + ' | buttons: ' + flat((await page.locator('button').allInnerTexts()).join(' | '), 200)); await shot('signup-password-method');
    });
    scene('3229', theme, { w: width, who: 'b' }, async (page, shot) => { await go(page, '/upgrade?status=succeeded&payment=pay_test1', 10_000); Q('3229 text: ' + flat(await page.locator('main').innerText().catch(() => ''), 300)); await shot('payment-succeeded'); });
    scene('3228', theme, { w: width, who: 'b' }, async (page, shot) => { await go(page, '/settings', 10_000); Q('3228 range lines: ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /range|25k|account size/i.test(l)).slice(0, 5).join(' | '), 240)); await shot('settings-account-size', 'text=/account size/i'); });
    scene('3227', theme, { w: width }, async (page, shot) => {
      await go(page, '/alerts', 10_000); Q('3227 line: ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /telegram/i.test(l) && /alert/i.test(l)).slice(0, 3).join(' | '), 240)); await shot('alerts-form', '#pa-price, input[type=number]');
      const btn = page.getByRole('button', { name: /connect telegram/i }).last(); if (await btn.count()) { await btn.click().catch(() => {}); await page.waitForTimeout(1_500); await shot('after-connect-press'); } else Q('3227 connect button: absent');
    });
  }
  scene('jh', theme, { w: 390 }, async (page, shot) => {
    await go(page, '/journal', 10_000); const ht = page.locator('[data-testid="journal-tab"]').filter({ hasText: /history/i }).first();
    for (let i = 0; i < 6; i++) { await ht.click({ timeout: 4_000 }).catch(() => {}); await page.waitForTimeout(1_200); if (await page.locator('[data-testid="journal-edit"]').count()) break; }
    Q('jh tabs: ' + flat((await page.locator('[data-testid="journal-tab"]').allInnerTexts()).join(' | '), 200) + ' | edit buttons: ' + await page.locator('[data-testid="journal-edit"]').count() + ' | visible: ' + await page.locator('[data-testid="journal-edit"]:visible').count() + ' | .tj-trade: ' + await page.locator('.tj-trade').count());
    Q('jh testids: ' + (await page.locator('main [data-testid]').evaluateAll((a) => [...new Set(a.map((x) => x.getAttribute('data-testid')))].join(','))).slice(0, 300));
    Q('jh history text: ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).slice(0, 40).join(' / '), 500)); await shot('history');
  });
}
