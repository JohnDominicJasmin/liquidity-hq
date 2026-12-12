/* Picture page 4 (QA): #3061 disabled buttons, #3063 login polish, #3067 stuck security check, #3144 econ headers, #3147 backup feed note, #3148 markets signal words, #3149 static titles, #3115 EMA on 1w/1M.
 * SIDE = after (head build). Files in qa/.shots: <pr>-<name>-<side>-<width>-<theme>.png. Prints [Q] lines with page text and measurements. */
import { test, type Page, type Route, type BrowserContext } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { installPictureData, qaStringsOnPage, scrubIdentity } from './_picture-data';

const SIDE: string = 'after';
const ONLY: string = '3298';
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
  await installPictureData(ctx);
  const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page, w.weekly ? { priceOverride: (sym) => (sym === 'BTCUSDT' ? '47600' : undefined) } : {});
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
    scene('3061-login', theme, { anon: true, w: width }, async (page, shot) => { await go(page, '/login', 9_000); await shot('login-empty'); });
    scene('3061-tab', theme, { anon: true, w: width }, async (page, shot) => { await go(page, '/', 9_000); for (let i = 0; i < 3; i++) await page.keyboard.press('Tab'); await shot('focus-3'); for (let i = 0; i < 3; i++) await page.keyboard.press('Tab'); await shot('focus-6'); });
    scene('3061-alerts', theme, { w: width }, async (page, shot) => { await go(page, '/alerts', 10_000); await shot('alerts-no-telegram'); });
    scene('3061-chat', theme, { w: width, hold: /\/api\/grok-chat/ }, async (page, shot) => {
      await go(page, '/dashboard', 10_000); await page.getByTestId('grok-launcher').click({ timeout: 5_000 }).catch(() => Q('3061 chat launcher: absent'));
      const box = page.getByTestId('grok-panel').locator('textarea').first(); await box.fill('what is funding doing on BTC?').catch(() => {}); await page.locator('.gchat-send:visible').first().click({ timeout: 4_000 }).catch(() => {}); await page.waitForTimeout(2_500); await shot('chat-pending');
    });
    scene('3063-login', theme, { anon: true, w: width, stubAuth: true }, async (page, shot) => {
      await go(page, '/login', 9_000); await shot('login');
      const email = page.locator('input[type=email]').first(); await email.fill('person@example.test').catch(() => Q('3063 email input: absent')); await shot('login-filled');
      await press(page, /magic link|email me|send/i, '3063 magic link'); await page.waitForTimeout(2_500); await shot('check-inbox');
    });
    scene('3063-forgot', theme, { anon: true, w: width, stubAuth: true }, async (page, shot) => {
      await go(page, '/forgot-password', 8_000); await shot('forgot'); await page.locator('input[type=email]').first().fill('person@example.test').catch(() => {}); await press(page, /send|reset/i, '3063 forgot send'); await page.waitForTimeout(2_500); await shot('forgot-sent');
      await go(page, '/reset-password', 6_000); await shot('reset');
    });
    scene('3067', theme, { anon: true, w: width, block: /challenges\.cloudflare\.com/ }, async (page, shot) => {
      await go(page, '/login', 11_000); await shot('stuck-email'); const pw = page.getByRole('tab', { name: /password/i }).first(); if (await pw.count()) { await pw.click().catch(() => {}); await page.waitForTimeout(800); await shot('stuck-password'); }
      Q('3067 google buttons: ' + await page.getByRole('button', { name: /google/i }).count());
      await go(page, '/forgot-password', 11_000); Q('3067 forgot google buttons: ' + await page.getByRole('button', { name: /google/i }).count()); await shot('forgot-stuck');
    });
  }
  for (const width of [390, 360, 320, 1280]) for (const lang of ['en', 'ru']) scene('3144', theme, { anon: true, w: width, lang }, async (page, shot) => { await go(page, '/econ-calendar', 9_000); await shot('econ-header'); });
  for (const width of [390, 1280]) {
    for (const state of ['backup', 'delayed']) scene('3147-' + state, theme, { w: width }, async (page, shot) => {
      await page.addInitScript((st) => { (window as unknown as { __LHQ_QA_FORCE_FEED_STATE__?: string }).__LHQ_QA_FORCE_FEED_STATE__ = st; }, state);
      await go(page, '/dashboard', 12_000); Q('3147 ' + state + ' chips: ' + flat((await page.locator('header, nav, [class*=chip], [class*=feed]').allInnerTexts().catch(() => [])).filter((x) => /delayed|backup|feed/i.test(x)).join(' | '), 240)); await shot('top'); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await shot('bottom'); Q('3147 ' + state + ' note position: ' + JSON.stringify(await page.evaluate(() => { const els = Array.from(document.querySelectorAll('body *')).filter((e) => e.children.length === 0 && /backup feed|Delayed as of/i.test(e.textContent ?? '')); const doc = document.documentElement.scrollHeight; return els.map((e) => { const r = e.getBoundingClientRect(); return { text: (e.textContent ?? '').trim().slice(0, 60), top: Math.round(r.top + window.scrollY), doc, inFooter: !!e.closest('footer'), tag: e.tagName, h: Math.round(r.height) }; }); }))); Q('3147 ' + state + ' footer note: ' + flat((await page.locator('footer').first().innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /feed|backup|delayed|price/i.test(l)).join(' | '), 240));
    });
  }
  for (const width of [390, 360]) for (const lang of ['en', 'ru', 'ko']) scene('3148', theme, { anon: true, w: width, lang }, async (page, shot) => { await go(page, '/markets', 11_000); await shot('markets-top'); await page.evaluate(() => window.scrollBy(0, 700)); await shot('markets-mid'); });
  for (const lang of ['en', 'ru']) for (const path of ['about', 'faq', 'help', 'learn', 'changelog', 'status', 'security', 'accessibility', 'terms', 'privacy']) scene(`3149-${path}`, theme, { anon: true, w: 390, lang }, async (page, shot) => { await go(page, '/' + path, 6_000); await shot('top'); });
  scene('3298', theme, { weekly: true }, async (page, shot) => {
    const liqOn = async () => { const b = page.locator('button.klc-tool-btn[aria-pressed]').filter({ hasText: /liq/i }).first(); if (!(await b.count())) { Q('3298 liq button: absent'); return false; } if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click({ timeout: 4_000 }).catch(() => {}); await page.waitForTimeout(2_500); return (await b.getAttribute('aria-pressed')) === 'true'; };
    await page.route('**/api/market/klines**', (route) => { const u = new URL(route.request().url()); const wk = /1w|1M/.test(u.searchParams.get('interval') ?? u.searchParams.get('tf') ?? ''); const ivs = u.searchParams.get('interval') ?? u.searchParams.get('tf') ?? ''; const step = ({ '1m': 60e3, '5m': 300e3, '15m': 900e3, '30m': 1800e3, '1h': 3600e3, '2h': 7200e3, '4h': 14400e3, '1d': 86400e3 } as Record<string, number>)[ivs] ?? (wk ? 7 * 86_400_000 : 3600e3); const n = 300; let seed = 20261212; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; const closes: number[] = new Array(n); closes[n - 1] = 47_600; for (let i = n - 1; i > 0; i--) { const r = (rnd() - (wk ? 0.47 : 0.54)) * (wk ? 0.12 : 0.012); closes[i - 1] = closes[i] / (1 + r); } const t0 = Math.floor(Date.now() / step) * step - (n - 1) * step; const rows = closes.map((c, i) => { const o = i === 0 ? c * 0.99 : closes[i - 1]; const hi = Math.max(o, c) * (1 + rnd() * (wk ? 0.03 : 0.004)); const lo = Math.min(o, c) * (1 - rnd() * (wk ? 0.03 : 0.004)); return [t0 + i * step, ...[o, hi, lo, c, 1000 + rnd() * 9000].map((x) => Math.round(x * 100) / 100)]; }); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }); });
    await go(page, '/arena?coin=btc&tf=1h', 13_000);
    Q('3298 liq on 1h: ' + (await liqOn()));
    await shot('liq-1h');
    const tf4 = page.locator('button.klc-tf-btn').filter({ hasText: /^4h$/i }).first();
    if (await tf4.count()) { await tf4.click({ timeout: 4_000 }).catch(() => {}); await page.waitForTimeout(4_000); } else Q('3298 4h button: absent');
    Q('3298 liq on 4h: ' + (await liqOn()));
    await shot('liq-4h');
  });
  scene('3115', theme, { weekly: true }, async (page, shot) => {
    page.on('request', (rq) => { if (!['GET', 'HEAD', 'OPTIONS'].includes(rq.method())) Q('3115 write: ' + rq.method() + ' ' + new URL(rq.url()).pathname + ' ' + flat(rq.postData() ?? '', 120)); });
    page.on('response', (rs) => { if (rs.status() >= 400) Q('3115 http ' + rs.status() + ' ' + new URL(rs.url()).pathname); });
    /* A realistic weekly BTC series: a seeded random walk (about 6% a week, a mild upward drift) built BACKWARDS from the last close, so the last bar ends at the live price the page shows (about 47,600, the real market). No spike, no gap. */
    await page.route('**/api/market/klines**', (route) => { const u = new URL(route.request().url()); const wk = /1w|1M/.test(u.searchParams.get('interval') ?? u.searchParams.get('tf') ?? ''); const ivs = u.searchParams.get('interval') ?? u.searchParams.get('tf') ?? ''; const step = ({ '1m': 60e3, '5m': 300e3, '15m': 900e3, '30m': 1800e3, '1h': 3600e3, '2h': 7200e3, '4h': 14400e3, '1d': 86400e3 } as Record<string, number>)[ivs] ?? (wk ? 7 * 86_400_000 : 3600e3); const n = 300; let seed = 20261212; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; const closes: number[] = new Array(n); closes[n - 1] = 47_600; for (let i = n - 1; i > 0; i--) { const r = (rnd() - (wk ? 0.47 : 0.54)) * (wk ? 0.12 : 0.012); closes[i - 1] = closes[i] / (1 + r); } const t0 = Math.floor(Date.now() / step) * step - (n - 1) * step; const rows = closes.map((c, i) => { const o = i === 0 ? c * 0.99 : closes[i - 1]; const hi = Math.max(o, c) * (1 + rnd() * (wk ? 0.03 : 0.004)); const lo = Math.min(o, c) * (1 - rnd() * (wk ? 0.03 : 0.004)); return [t0 + i * step, ...[o, hi, lo, c, 1000 + rnd() * 9000].map((x) => Math.round(x * 100) / 100)]; }); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }); });
    await go(page, '/arena?coin=btc&tf=1w', 13_000);
    const sel = page.locator('select.strat-sel').first(); Q('3115 strategy options: ' + flat((await sel.locator('option').allInnerTexts().catch(() => [])).join(' | '), 400));
    for (const label of [/EMA 20.50.100.200/i, /golden/i]) { const opt = sel.locator('option').filter({ hasText: label }).first(); if (await opt.count()) { await sel.selectOption({ label: ((await opt.innerText()).trim()) }).catch(() => {}); await page.waitForTimeout(3_500); Q('3115 toast: ' + flat((await page.locator('[role=alert], [class*=toast]').allInnerTexts().catch(() => [])).join(' | '), 160)); await page.locator('[role=alert] button[aria-label*="lose" i], [role=alert] button:has-text("×")').first().click({ timeout: 1_500 }).catch(() => {}); await page.waitForTimeout(600); Q('3115 panel ' + label + ': ' + flat((await page.locator('.strategy-panel, [data-testid=strategy-panel], main').first().innerText().catch(() => '')).split(String.fromCharCode(10)).filter((l) => /ema|history|candles|more|draw/i.test(l)).join(' | '), 420)); await shot('ema-' + String(label).replace(/\W/g, '')); } else Q('3115 option ' + label + ': absent'); }
  });
}
