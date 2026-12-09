/* Picture set 7 (QA): page 1 of the owner's list reworked - every dialog, notice and toast OPEN, 390 and 1280 dark and light, plus 360 dark for each dialog, with MEASUREMENTS read from the page.
 * GROUP = the PR number, SIDE before (staging) or after (the PR head). Every sign-in, database and AI request is answered by the test; nothing is created, sent, billed or deleted. Prints [PIC] and [M] lines. */
import { test, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

const GROUP: string = '2971';
const SIDE: string = 'p1g';
test.describe.configure({ timeout: 900_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
const log = (t: string) => console.log(`[PIC] ${t}`);
const meas = (t: string) => console.log(`[M] ${t}`);
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
const VIEWS = [[390, 'dark'], [390, 'light'], [360, 'dark'], [360, 'light']] as const;
type Stub = (route: Route, path: string, method: string) => Promise<boolean>;
const DAY = 86_400_000;
const sub = (over: Record<string, unknown> = {}) => ({ role: 'pro', lsStatus: 'active', currentPeriodEnd: new Date(Date.now() + 20 * DAY).toISOString(), hasSubscription: true, canCancel: true, provider: 'whop', cancelAtPeriodEnd: false, canceledAt: null, canResume: false, testMode: true, paymentFailed: false, canSwitchToYearly: true, plan: 'monthly', ...over });

async function context(browser: Browser, width: number, theme: 'dark' | 'light', who: 'a' | 'b', stub: Stub): Promise<BrowserContext> {
  const ctx = await signedInContext(browser, who, { viewport: { width, height: width < 500 ? 780 : 900 }, theme });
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
  const r = await page.evaluate(() => {
    const vw = window.innerWidth, vh = window.innerHeight; const R = (e: Element | null) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; };
    const sheet = R(document.querySelector('.dlg-sheet') ?? document.querySelector('.smod-panel')); const fs = (sel: string) => { const e = document.querySelector(sel); return e ? parseFloat(getComputedStyle(e).fontSize) : null; };
    const rows = Array.from(document.querySelectorAll('.notice-row, .trial-banner, [data-testid="trial-banner"], [data-testid="payment-failed-banner"], [data-testid="trial-ended-notice"]')).map((e) => ({ cls: ((e as HTMLElement).className || '').toString().split(' ')[0], tid: e.getAttribute('data-testid'), ...R(e)!, font: parseFloat(getComputedStyle(e).fontSize), text: ((e as HTMLElement).innerText || '').replace(/\s+/g, ' ').slice(0, 70) }));
    const toast = R(document.querySelector('[data-testid="undo-toast"], .undo-toast, [role="status"].toast'));
    const btns = Array.from(document.querySelectorAll('.dlg-sheet button')).map((b) => R(b));
    const fixed = Array.from(document.querySelectorAll('body *')).filter((e) => { const cs = getComputedStyle(e); if (cs.position !== 'fixed') return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.width < vw * 0.9 && b.height < vh * 0.4 && !e.closest('.dlg-sheet'); });
    const controls = Array.from(document.querySelectorAll('main button, main a[href], main input, main select, main textarea')).filter((c) => { const b = c.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < vh; });
    const covered: string[] = [];
    for (const f of fixed) { const fb = f.getBoundingClientRect(); for (const c of controls) { if (f.contains(c)) continue; const cb = c.getBoundingClientRect(); const ix = Math.max(0, Math.min(fb.right, cb.right) - Math.max(fb.left, cb.left)), iy = Math.max(0, Math.min(fb.bottom, cb.bottom) - Math.max(fb.top, cb.top)); if (ix * iy > 0.2 * cb.width * cb.height) covered.push(`${((f as HTMLElement).innerText || f.getAttribute('aria-label') || (f as HTMLElement).className).toString().replace(/\s+/g, ' ').slice(0, 18)} over "${((c as HTMLElement).innerText || c.getAttribute('aria-label') || '').replace(/\s+/g, ' ').slice(0, 22)}"`); } }
    const small = new Set<string>(); const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const t = (n.textContent || '').trim(); const el = n.parentElement; if (t.length < 2 || !el) continue; const b = el.getBoundingClientRect(); if (b.width === 0 || b.height === 0) continue; if (el.closest('.dlg-sheet, .notice-row, [data-testid*="toast"]') && parseFloat(getComputedStyle(el).fontSize) < 13) small.add(`${getComputedStyle(el).fontSize} "${t.slice(0, 22)}"`); }
    return { vw, vh, sheet, btns, rows, toast, covered: covered.slice(0, 8), small: Array.from(small).slice(0, 6), title: fs('.dlg-title'), body: fs('.dlg-body'), scrollMax: document.documentElement.scrollWidth };
  }).catch(() => null);
  meas(`${key} ${JSON.stringify(r)}`);
}

type Ctx = { page: Page; shot: (state: string, full?: boolean) => Promise<void>; width: number; theme: string };
const SPECS: Record<string, { who: 'a' | 'b'; stub?: Stub; dialog?: boolean; states: (c: Ctx) => Promise<void> }> = {
  '2959': { who: 'a', dialog: true, stub: async (r, p, m) => { if (m === 'GET' && p === '/api/subscription') { await json(r, 200, sub()); return true; } if (m === 'POST' && p === '/api/subscription/cancel') { await json(r, 200, { ok: true, cancelAtPeriodEnd: true }); return true; } return false; },
    states: async ({ page, shot }) => { await go(page, '/settings', 11_000); await shot('settings-subscription', false); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(800); await shot('settings-page-end', false); await page.evaluate(() => window.scrollTo(0, 0)); if (await press(page, /cancel subscription/i, 'main')) { await page.waitForTimeout(900); await shot('cancel-dialog', false); const ok = await press(page, /^\s*Cancel subscription\s*$/i, '.dlg-sheet'); await page.waitForTimeout(1_800); await shot(ok ? 'cancelled' : 'cancel-dialog-2', false); } } },
  '2967': { who: 'b', dialog: true, stub: async (r, p, m) => { if (m === 'GET' && p === '/api/subscription') { await json(r, 200, sub({ role: 'free', hasSubscription: false, canCancel: false, provider: null, plan: null })); return true; } return false; },
    states: async ({ page, shot }) => { await go(page, '/settings', 11_000); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(800); await shot('settings-end', false); if (await press(page, /delete my account/i)) { await page.waitForTimeout(900); await shot('delete-dialog', false); } } },
  '2967p': { who: 'a', dialog: true, stub: async (r, p, m) => { if (m === 'GET' && p === '/api/subscription') { await json(r, 200, sub()); return true; } return false; },
    states: async ({ page, shot }) => { await go(page, '/settings', 11_000); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(800); if (await press(page, /delete my account/i)) { await page.waitForTimeout(900); await shot('delete-dialog-paying', false); } } },
  '2971': { who: 'a', dialog: true, stub: async (r, p, m) => { if (m === 'GET' && p === '/api/subscription') { await json(r, 200, sub()); return true; } return false; },
    states: async ({ page, shot }) => { await go(page, '/settings', 11_000); if (await press(page, /yearly/i, 'main')) { await page.waitForTimeout(900); await shot('yearly-dialog', false); const T = async (k: string) => console.log('[Y] ' + k + ': ' + JSON.stringify({ text: (await page.locator('.dlg-sheet').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400), buttons: await page.locator('.dlg-sheet button:visible, .dlg-sheet a:visible').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return (e.textContent ?? '').trim().slice(0, 24) + ':' + Math.round(r.height) + 'h'; })) })); await T('step1'); if (await press(page, /continue to payment|continue/i, '.dlg-sheet')) { await page.waitForTimeout(2_500); await shot('yearly-step-2', false); await T('failed'); } } } },
  '2963': { who: 'a', stub: async (r, p, m) => { if (m === 'GET' && p === '/api/subscription') { await json(r, 200, sub({ paymentFailed: true })); return true; } return false; },
    states: async ({ page, shot }) => { await go(page, '/dashboard', 13_000); await shot('failed-dashboard', false); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(800); await shot('failed-dashboard-end', false); await go(page, '/settings', 11_000); await shot('failed-settings', false); } },
  '2970': { who: 'b', stub: async (r, p, m) => { if (m === 'GET' && /user_subscriptions/.test(p)) { const row = { role: 'free', trial_ends_at: new Date(Date.now() - 3 * DAY).toISOString(), current_period_end: null }; await json(r, 200, (r.request().headers().accept ?? '').includes('pgrst.object') ? row : [row]); return true; } return false; },
    states: async ({ page, shot }) => { await go(page, '/dashboard', 13_000); await shot('trial-ended-dashboard', false); await go(page, '/arena', 14_000); await shot('trial-ended-arena', false); } },
  '2970t': { who: 'b', stub: async (r, p, m) => { if (m === 'GET' && /user_subscriptions/.test(p)) { const row = { role: 'free', trial_ends_at: new Date(Date.now() + 5 * DAY).toISOString(), current_period_end: null }; await json(r, 200, (r.request().headers().accept ?? '').includes('pgrst.object') ? row : [row]); return true; } return false; },
    states: async ({ page, shot }) => { await go(page, '/dashboard', 13_000); await shot('trial-banner-dashboard', false); } },
  '2974': { who: 'a', stub: async (r, p, m) => { if (p === '/api/price-alerts') { if (m === 'GET') { await json(r, 200, { alerts: [{ id: 901, coin: 'BTC', target_price: 95000, direction: 'above', label: 'qa stand-in', active: true, triggered_at: null, created_at: new Date().toISOString() }] }); return true; } if (m === 'DELETE') { await json(r, 200, { ok: true }); return true; } } return false; },
    states: async ({ page, shot }) => { await go(page, '/alerts', 12_000); const del = page.locator('button[aria-label*="elete" i]:visible, button[title*="elete" i]:visible').first(); if (await del.count()) { await del.scrollIntoViewIfNeeded().catch(() => {}); await del.click({ timeout: 3_000 }).catch(() => {}); await page.waitForTimeout(1_200); await shot('alert-deleted-toast', false); const U = await page.evaluate(() => { const r = (e: Element | null) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; }; const row = document.querySelector('[data-testid="undo-inline"]'); const tst = document.querySelector('[data-testid="undo-toast"]'); const btn = (row ?? tst)?.querySelector('button') ?? null; return { vw: window.innerWidth, inlineRow: r(row), overlayToast: r(tst), undoBtn: r(btn), rowText: (row?.textContent ?? '').trim().slice(0, 40), scroll: document.documentElement.scrollWidth }; }); console.log('[U] ' + JSON.stringify(U)); } } },
  '2976': { who: 'a', states: async ({ page, shot }) => { await go(page, '/settings', 11_000); await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(1_000); await shot('settings-end-download', false); const btn = page.getByRole('button', { name: /download my data/i }).first(); if (await btn.count()) { await btn.scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(900); await shot('download-my-data-control', false); const D = await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find((x) => /download my data/i.test(x.textContent ?? '')); if (!b) return null; const r = b.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), vw: window.innerWidth, vh: window.innerHeight, coveredBy: top === b || b.contains(top) ? null : ((top as HTMLElement | null)?.className?.toString().slice(0, 40) ?? 'other') }; }); console.log('[D] ' + JSON.stringify(D)); } else { console.log('[D] no download button found'); } } },
  '2973': { who: 'a', dialog: true, states: async ({ page, shot }) => { await go(page, '/journal', 12_000); await press(page, /history/i, 'main'); await page.waitForTimeout(1_800); const del = page.locator('main button[aria-label*="elete" i]:visible, main button[title*="elete" i]:visible').first(); if (await del.count()) { await del.scrollIntoViewIfNeeded().catch(() => {}); await del.click({ timeout: 3_000 }).catch(() => {}); await page.waitForTimeout(900); await shot('delete-trade-dialog', false); } else await shot('journal-history', false); } },
};

for (const G of GROUP.split('+')) {
  const spec = SPECS[G];
  if (!spec) continue;
  for (const [width, theme] of VIEWS) {
    test(`${G} ${width} ${theme}`, async ({ browser }) => {
      const ctx = await context(browser, width, theme, spec.who, spec.stub ?? (async () => false));
      const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
      let n = 0;
      const shot = async (state: string, full = false) => { try { await page.waitForTimeout(500); await look(page, `${G} ${state} ${SIDE} ${width} ${theme}`); await page.screenshot({ path: `qa/.shots/${G}-${state}-${SIDE}-${width}-${theme}.png`, fullPage: full, timeout: 20_000 }); n++; } catch (e) { log(`${G} ${SIDE} ${width} ${theme} ${state}: shot failed ${(e as Error).message.slice(0, 80)}`); } };
      try { await spec.states({ page, shot, width, theme }); log(`${G} ${SIDE} ${width} ${theme}: ${n} shots`); }
      catch (e) { log(`${G} ${SIDE} ${width} ${theme}: STOPPED after ${n} shots: ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 200)}`); }
      await ctx.close();
    });
  }
}
