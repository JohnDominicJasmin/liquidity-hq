/* Picture page 5 (QA): Settings and account (#3052 #3042 #3046 #3071 #3072 #3068 #2965 #3054 #3085 #3211 #3212).
 * SIDE = after (head build). Files in qa/.shots: <pr>-<name>-<side>-<width>-<theme>.png. Prints [Q] lines with page text and measurements. */
import { test, type Page, type Route, type BrowserContext } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { installPictureData, qaStringsOnPage, scrubIdentity } from './_picture-data';

const SIDE: string = 'after';
const ONLY: string = '3211';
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
    const qaBad: string[] = [];
    const shot: Shot = async (name, focus) => {
      if (focus) await page.locator(focus).first().scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(700);
      await scrubIdentity(page);
      const txt = await page.locator('main, body').first().innerText().catch(() => '');
      Q(`${pr} ${name} ${SIDE} ${tag} ${theme} | ${JSON.stringify(await metrics(page))} | ${flat(txt)}`);
      { const bad = await qaStringsOnPage(page); if (bad.length) { Q(`QA STRINGS ON SCREEN ${pr} ${name} ${SIDE} ${theme}: ${bad.join(' | ')}`); qaBad.push(name); } }
      await page.screenshot({ path: `qa/.shots/${pr}-${name}-${SIDE}-${tag}-${theme}.png`, timeout: 20_000 }).catch((e) => Q(`${pr} ${name} shot failed ${String(e).slice(0, 80)}`));
    };
    try { await drive(page, shot); } catch (e) { Q(`${pr} STOPPED ${SIDE} ${theme}: ${flat(String(e), 240)}`); await shot('stopped').catch(() => {}); }
    if (qaBad.length) { await ctx.close(); throw new Error('QA strings on screen: ' + qaBad.join(', ')); }
    await ctx.close();
  });
}
const go = async (page: Page, path: string, wait = 7_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const press = async (page: Page, name: RegExp, label: string) => { let b = page.getByRole('button', { name }).first(); if (!(await b.count())) b = page.locator('button').filter({ hasText: name }).first(); if (await b.count()) { await b.scrollIntoViewIfNeeded().catch(() => {}); await b.click({ timeout: 4_000 }).catch(() => {}); return true; } Q(`${label}: absent`); return false; };


for (const theme of ['dark', 'light'] as const) {
  for (const width of [390, 1280]) {
    scene('3052', theme, { w: width, who: 'b' }, async (page, shot) => {
      await go(page, '/settings', 10_000); await shot('settings-free', 'text=/fast timeframes are a pro feature/i');
      const risk = page.getByLabel(/risk per trade/i).first(); if (await risk.count()) { await risk.fill('50').catch(() => {}); await risk.blur().catch(() => {}); await page.waitForTimeout(800); Q('3052 risk after 50: ' + await risk.inputValue().catch(() => '?')); await risk.fill('0.01').catch(() => {}); await risk.blur().catch(() => {}); await page.waitForTimeout(800); Q('3052 risk after 0.01: ' + await risk.inputValue().catch(() => '?')); await page.waitForTimeout(2_500); await shot('risk-clamped', 'text=/risk per trade/i'); await risk.scrollIntoViewIfNeeded().catch(() => {}); await shot('risk-field'); } else Q('3052 risk per trade input: absent');
      Q('3052 locked notes: ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /locked|upgrade|timeframe/i.test(l)).join(' | '), 300));
    });
    scene('3042', theme, { w: width }, async (page, shot) => {
      await go(page, '/dashboard', 12_000); await shot('dashboard'); const wl = page.locator('[data-testid*=watchlist], button, [role=button]').filter({ hasText: /watchlist|edit coins|add coin/i }).first(); Q('3042 watchlist control: ' + (await wl.count() ? flat(await wl.innerText(), 40) : 'absent'));
      if (await wl.count()) { await wl.click().catch(() => {}); await page.waitForTimeout(1200); await shot('picker'); }
    });
    scene('3046', theme, { w: width }, async (page, shot) => { await go(page, '/journal', 10_000); for (const name of ['History', 'Stats', 'Rules', 'Shadow Account', 'Bias Diagnostics', 'Thesis Tracker']) { const t = page.locator('button').filter({ hasText: name }).first(); if (await t.count()) { await t.click().catch(() => {}); await page.waitForTimeout(1_200); Q('3046 ' + name + ' text: ' + flat((await page.locator('main').innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /trade|log|need|more|start|first|next/i.test(l)).slice(0, 6).join(' | '), 300)); await shot('tab-' + name.replace(/\W/g, '')); } else Q('3046 tab ' + name + ': absent'); } });
    scene('3071', theme, { anon: true, w: width, stubAuth: true }, async (page, shot) => {
      await go(page, '/forgot-password', 8_000); await page.locator('input[type=email]').first().fill('person@example.test').catch(() => {}); await press(page, /send|reset/i, '3071 send'); await page.waitForTimeout(2_500); await shot('sent');
      await press(page, /send again/i, '3071 send again'); await page.waitForTimeout(2_000); await shot('sent-again'); await press(page, /change email/i, '3071 change email'); await page.waitForTimeout(800); await shot('change-email');
    });
    scene('3072', theme, { anon: true, w: width }, async (page, shot) => {
      for (const path of ['refund', 'status', 'security', 'accessibility']) { await go(page, '/' + path, 5_000); const a = page.getByRole('link', { name: /report a problem/i }).first(); if (!(await a.count())) { Q('3072 ' + path + ' report link: absent'); continue; } await a.click().catch(() => {}); await page.waitForTimeout(3_000); Q('3072 ' + path + ' -> ' + page.url().replace(/^https?:\/\/[^/]+/, '')); await shot('contact-from-' + path, 'textarea'); }
    });
    scene('3068', theme, { w: width, who: 'b' }, async (page, shot) => { await go(page, '/upgrade', 10_000); await shot('upgrade-free'); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await shot('upgrade-bottom'); });
    scene('2965', theme, { w: width, who: 'b' }, async (page, shot) => { await go(page, '/upgrade?purchase=whop', 10_000); await shot('waiting'); });
    for (const lang of ['en', 'ko', 'zh', 'ru']) scene('3054', theme, { anon: true, w: width, lang }, async (page, shot) => { await go(page, lang === 'en' ? '/' : '/' + lang, 9_000); await shot('landing-top'); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await shot('landing-footer'); });
    scene('3085', theme, { w: width }, async (page, shot) => { await go(page, '/dashboard', 10_000); await shot('dashboard-top'); });
    scene('3211', theme, { w: width, onboarding: true }, async (page, shot) => { await go(page, '/dashboard', 12_000); await shot('setup-step1'); const next = page.getByRole('button', { name: /continue|next/i }).first(); Q('3211 step text: ' + flat(await page.locator('.obw-eyebrow').first().innerText().catch(() => 'absent'), 60) + ' | headline: ' + flat(await page.locator('.obw-headline').first().innerText().catch(() => 'absent'), 80)); if (await next.count()) { await next.click().catch(() => {}); await page.waitForTimeout(1500); Q('3211 step2: ' + flat(await page.locator('.obw-eyebrow').first().innerText().catch(() => 'absent'), 60) + ' | ' + flat(await page.locator('.obw-headline').first().innerText().catch(() => 'absent'), 80)); await shot('setup-step2'); } });
  }
  for (const lang of ['en', 'ru', 'ko']) for (const width of [390, 768, 1024, 1280]) scene('3212', theme, { w: width, lang }, async (page, shot) => { for (const path of ['journal', 'settings']) { await go(page, '/' + path, 8_000); Q(`3212 ${path} bar: ` + flat(await page.locator('.tnav-mbrand, header, nav').first().innerText().catch(() => ''), 160)); await shot('bar-' + path); } });
}
