/* Picture set 7 (QA): page 1 of the owner's list reworked - every dialog, notice and toast OPEN, 390 and 1280 dark and light, plus 360 dark for each dialog, with MEASUREMENTS read from the page.
 * GROUP = the PR number, SIDE before (staging) or after (the PR head). Every sign-in, database and AI request is answered by the test; nothing is created, sent, billed or deleted. Prints [PIC] and [M] lines. */
import { test, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const GROUP: string = '2977';
const SIDE: string = 'p2c';
test.describe.configure({ timeout: 900_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const log = (t: string) => console.log(`[PIC] ${t}`);
const meas = (t: string) => console.log(`[M] ${t}`);
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
const VIEWS = [[390, 'dark'], [390, 'light'], [360, 'dark'], [360, 'light']] as const;
type Stub = (route: Route, path: string, method: string) => Promise<boolean>;
const DAY = 86_400_000;
const sub = (over: Record<string, unknown> = {}) => ({ role: 'pro', lsStatus: 'active', currentPeriodEnd: new Date(Date.now() + 20 * DAY).toISOString(), hasSubscription: true, canCancel: true, provider: 'whop', cancelAtPeriodEnd: false, canceledAt: null, canResume: false, testMode: true, paymentFailed: false, canSwitchToYearly: true, plan: 'monthly', ...over });

async function context(browser: Browser, width: number, theme: 'dark' | 'light', who: 'a' | 'b' | 'out', stub: Stub, ua?: string, height?: number): Promise<BrowserContext> {
  const viewport = { width, height: height ?? (width < 500 ? 780 : 900) };
  const ctx = who === 'out' ? await browser.newContext({ viewport, colorScheme: theme, serviceWorkers: 'block', ...(ua ? { userAgent: ua, isMobile: true, hasTouch: true } : {}) }) : await signedInContext(browser, who, { viewport, theme });
  await ctx.addInitScript((t) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); } catch { /* private */ } }, theme);
  await ctx.route(/whop\.com|posthog|sentry/, (route) => route.abort());
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    if (m === 'OPTIONS') return json(route, 200, {});
    if (await stub(route, u.pathname, m)) return;
    if (u.pathname.endsWith('/auth/v1/token')) return route.fallback();
    if (['GET', 'HEAD'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? json(route, 503, {}) : route.fallback();
    return json(route, 200, { ok: true });
  });
  return ctx;
}
const go = async (page: Page, path: string, wait = 9_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const press = async (page: Page, name: RegExp, root = 'body') => { const b = page.locator(`${root} button:visible, ${root} a:visible`).filter({ hasText: name }).first(); if (await b.count()) { await b.scrollIntoViewIfNeeded().catch(() => {}); await b.click({ timeout: 4_000 }).catch(() => {}); return true; } return false; };

/* what the page says about the thing on screen: the dialog sheet edges, the notice row height, what the floating chips cover */
async function look(page: Page, key: string) {
  await page.waitForTimeout(900);
  const r = await page.evaluate(() => {
    const vw = window.innerWidth, vh = window.innerHeight; const R = (e: Element | null) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; };
    const sheet = R(document.querySelector('.dlg-sheet') ?? document.querySelector('.smod-panel')); const fs = (sel: string) => { const e = document.querySelector(sel); return e ? parseFloat(getComputedStyle(e).fontSize) : null; };
    const rows = Array.from(document.querySelectorAll('.notice-row, .trial-banner, [data-testid="trial-banner"], [data-testid="payment-failed-banner"], [data-testid="trial-ended-notice"]')).map((e) => ({ cls: ((e as HTMLElement).className || '').toString().split(' ')[0], tid: e.getAttribute('data-testid'), ...R(e)!, font: parseFloat(getComputedStyle(e).fontSize), text: ((e as HTMLElement).innerText || '').replace(/\s+/g, ' ').slice(0, 70) }));
    const toast = R(document.querySelector('[data-testid="undo-toast"], .undo-toast, [role="status"].toast'));
    const btns = Array.from(document.querySelectorAll('.dlg-sheet button')).map((b) => R(b));
    const fixed = Array.from(document.querySelectorAll('body *')).filter((e) => { const cs = getComputedStyle(e); if (cs.position !== 'fixed') return false; if (parseFloat(cs.opacity) < 0.1 || cs.pointerEvents === 'none') return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.width < vw * 0.9 && b.height < vh * 0.4 && !e.closest('.dlg-sheet'); });
    const controls = Array.from(document.querySelectorAll('main button, main a[href], main input, main select, main textarea')).filter((c) => { const b = c.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < vh; });
    const covered: string[] = [];
    for (const f of fixed) { const fb = f.getBoundingClientRect(); for (const c of controls) { if (f.contains(c)) continue; const cb = c.getBoundingClientRect(); const ix = Math.max(0, Math.min(fb.right, cb.right) - Math.max(fb.left, cb.left)), iy = Math.max(0, Math.min(fb.bottom, cb.bottom) - Math.max(fb.top, cb.top)); if (ix * iy > 0.2 * cb.width * cb.height) covered.push(`${((f as HTMLElement).innerText || f.getAttribute('aria-label') || (f as HTMLElement).className).toString().replace(/\s+/g, ' ').slice(0, 18)} over "${((c as HTMLElement).innerText || c.getAttribute('aria-label') || '').replace(/\s+/g, ' ').slice(0, 22)}"`); } }
    const small = new Set<string>(); const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const t = (n.textContent || '').trim(); const el = n.parentElement; if (t.length < 2 || !el) continue; const b = el.getBoundingClientRect(); if (b.width === 0 || b.height === 0) continue; if (el.closest('.dlg-sheet, .notice-row, [data-testid*="toast"]') && parseFloat(getComputedStyle(el).fontSize) < 13) small.add(`${getComputedStyle(el).fontSize} "${t.slice(0, 22)}"`); }
    return { vw, vh, sheet, btns, rows, toast, covered: covered.slice(0, 8), small: Array.from(small).slice(0, 6), title: fs('.dlg-title'), body: fs('.dlg-body'), scrollMax: document.documentElement.scrollWidth };
  }).catch(() => null);
  meas(`${key} ${JSON.stringify(r)}`);
}


type Ctx = { page: Page; shot: (state: string, full?: boolean) => Promise<void>; width: number; theme: string; browser: Browser };
const tgStub: Stub = async (r, p, m) => {
  if (m === 'GET' && (/user_settings/.test(p) || p === '/api/settings')) { const res = await r.fetch().catch(() => null); const body = res ? await res.json().catch(() => null) : null; if (body) { const add = (x: Record<string, unknown>) => ({ ...x, telegram_chat_id: '100000001' }); await json(r, 200, Array.isArray(body) ? body.map(add) : body.settings ? { ...body, settings: add(body.settings) } : add(body)); return true; } }
  return false;
};
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 900 + i, coin: ['BTC', 'ETH', 'SOL'][i % 3], target_price: 4200 + i * 100, direction: i % 2 ? 'below' : 'above', label: '', active: true, triggered_at: null, created_at: new Date(Date.now() - (50 - i) * DAY).toISOString() }));
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const SPECS: Record<string, { who: 'a' | 'b' | 'out'; stub?: Stub; states: (c: Ctx) => Promise<void>; synthetic?: boolean }> = {
  '2977': { who: 'a', states: async ({ page, shot }) => { await go(page, '/settings', 11_000); const box = page.locator('[data-testid="change-email"]'); await box.scrollIntoViewIfNeeded().catch(() => {}); await shot('change-email', false); await box.locator('input').first().fill('not-an-address').catch(() => {}); await press(page, /send confirmation/i, '[data-testid="change-email"]'); await page.waitForTimeout(900); await shot('change-email-error', false); } },
  '3007': { who: 'a', stub: tgStub, states: async ({ page, shot }) => { await go(page, '/alerts', 12_000); const d = page.locator('main button:visible').filter({ hasText: /^\s*Disconnect\s*$/i }).first(); await d.scrollIntoViewIfNeeded().catch(() => {}); await shot('telegram-connected', false); await d.click({ timeout: 4_000 }).catch(() => {}); await page.waitForTimeout(900); await shot('disconnect-confirm', false); } },
  '2984': { who: 'out', states: async ({ browser }) => { for (const [name, w, h, ua] of [['android', 412, 915, ANDROID], ['iphone', 390, 844, IPHONE], ['desktop', 1280, 900, undefined]] as const) { const ctx = await context(browser, w, 'dark', 'a', none0, ua as string | undefined, h); await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'denied' }); Notification.requestPermission = async () => 'denied'; } catch { /* no Notification */ } }); const page = await ctx.newPage(); page.setDefaultTimeout(8_000); try { await go(page, '/settings', 11_000); const t = page.locator('[aria-label="Push Notifications"]').first(); await t.scrollIntoViewIfNeeded().catch(() => {}); await t.click({ timeout: 4_000 }).catch(() => {}); await page.waitForTimeout(1_500); await look(page, '2984 push-blocked-' + name + ' ' + SIDE); await page.screenshot({ path: 'qa/.shots/2984-push-blocked-' + name + '-' + SIDE + '-' + w + '-dark.png', timeout: 20_000 }); } catch (e) { log('2984 ' + name + ' STOPPED ' + (e as Error).message.slice(0, 120)); } await ctx.close(); } } },
  '2989': { who: 'a', synthetic: true, states: async ({ page, shot }) => { await go(page, '/alerts', 13_000); const p = page.locator('main input[type="number"]').first(); await p.scrollIntoViewIfNeeded().catch(() => {}); await shot('alert-price-box', false); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(500); await shot('alerts-hint-top', false); await go(page, '/journal', 11_000); await press(page, /log trade/i, 'main'); await page.waitForTimeout(1_200); await shot('journal-entry-price', false); const stop = page.locator('main input').nth(2); await stop.scrollIntoViewIfNeeded().catch(() => {}); await stop.click({ timeout: 3_000 }).catch(() => {}); await page.waitForTimeout(900); await shot('journal-field-focused', false); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(800); await shot('journal-page-end', false); } },
  '2991': { who: 'a', stub: async (r, p, m) => { if (p === '/api/price-alerts') { if (m === 'GET') { await json(r, 200, { alerts: rows(3) }); return true; } if (m === 'POST') { await json(r, 400, { error: 'ALERT_LIMIT', message: 'limit' }); return true; } if (m === 'DELETE') { await json(r, 200, { ok: true }); return true; } } return false; },
    states: async ({ page, shot }) => { await go(page, '/alerts', 12_000); const p = page.locator('main input[type="number"]').first(); await p.scrollIntoViewIfNeeded().catch(() => {}); await p.fill('95000'); await press(page, /\+ Add Alert/i, 'main'); await page.waitForTimeout(1_500); await shot('alert-limit-replace', false); } },
  '2990': { who: 'out', states: async ({ page, shot }) => { await go(page, '/contact', 8_000); await shot('contact', true); const ta = page.locator('main textarea').first(); await ta.scrollIntoViewIfNeeded().catch(() => {}); await ta.fill('The chart did not load on BTC.').catch(() => {}); await shot('report-form', false); await go(page, '/help', 8_000); await shot('help-end', false); } },
  '2990a': { who: 'a', states: async ({ page, shot }) => { await go(page, '/contact', 9_000); const ta = page.locator('main textarea').first(); await ta.scrollIntoViewIfNeeded().catch(() => {}); await shot('report-form-signed-in', false); } },
  '3003': { who: 'a', synthetic: true, stub: async (r, p, m) => { if (m === 'POST' && p === '/api/grok-chat') { await r.abort(); return true; } return false; }, states: async ({ page, shot }) => { await go(page, '/learn', 7_000); await page.locator('[data-testid="grok-launcher"]').first().click(); await page.waitForTimeout(1_800); await shot('chat-open', false); const box = page.locator('textarea.gchat-input'); await box.fill('Is open interest rising?'); await box.press('Enter'); await page.waitForTimeout(3_500); await shot('chat-unanswered', false); } },
  '3095': { who: 'a', states: async ({ page, shot }) => { await go(page, '/upgrade?status=succeeded&payment=pay_QAstandin1', 10_000); await shot('upgrade-pro', true); } },
  '3024': { who: 'out', states: async ({ page, shot }) => { await go(page, '/offline', 6_000); await shot('offline', false); } },
  '3021': { who: 'out', states: async ({ page, shot }) => { await page.setExtraHTTPHeaders({ 'x-qa-throw': '1' }); await go(page, '/offline', 9_000); log('3021 ' + SIDE + ' page says: ' + (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 140)); await shot('error-screen', false); } },
};
const none0: Stub = async () => false;
for (const G of GROUP.split('+')) {
  const spec = SPECS[G];
  if (!spec) continue;
  for (const [width, theme] of VIEWS) {
    test(`${G} ${width} ${theme}`, async ({ browser }) => {
      const ctx = await context(browser, width, theme, spec.who, spec.stub ?? none0);
      const page = await ctx.newPage(); page.setDefaultTimeout(8_000); if (spec.synthetic) await installSyntheticSocket(page);
      let n = 0;
      const shot = async (state: string, full = false) => { try { await page.waitForTimeout(500); await look(page, `${G} ${state} ${SIDE} ${width} ${theme}`); await page.screenshot({ path: `qa/.shots/${G}-${state}-${SIDE}-${width}-${theme}.png`, fullPage: full, timeout: 20_000 }); n++; } catch (e) { log(`${G} ${SIDE} ${width} ${theme} ${state}: shot failed ${(e as Error).message.slice(0, 80)}`); } };
      try { await spec.states({ page, shot, width, theme, browser }); log(`${G} ${SIDE} ${width} ${theme}: ${n} shots`); }
      catch (e) { log(`${G} ${SIDE} ${width} ${theme}: STOPPED after ${n} shots: ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 200)}`); }
      await ctx.close();
    });
  }
}
