/* #2922 pictures for the owner (QA): "page not found" and the sign-in tour. With a base URL (the staging site, old code) the files are named "before"; without one (this
 * branch's runner build) "after", and the three new label rows are stood in at the network. The tour is reached through the wizard with every write answered by the test, the
 * service worker blocked, and the fixture's rows compared before and after. Nothing is applied to any database. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { AUTH_READY, signedInContext } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

const SIDE = process.env.E2E_BASE_URL ? 'before' : 'after';
test.describe.configure({ timeout: 900_000, retries: 0 });
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };
const ROW = { tour_seen: false, profile_complete: false, checklist_telegram: false, checklist_price_alert: false, checklist_grok: false, checklist_coins: false };
/* The DEV block of 20261208c, read from the file in this ref. */
const sql = readFileSync('supabase/migrations/20261208c_labels_tour_example_plain_words_again.sql', 'utf8');
const NEW_ROWS = [...sql.slice(sql.indexOf('insert into lhq_dev_labels')).matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)].map((m) => ({ key: m[1], locale: m[2], value: m[3].replace(/''/g, "'") }));

async function fixtureRows() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''; expect(new URL(url).hostname.split('.')[0], 'dev project only').toBe('wdtjhrilakoitfcezxpx');
  const sb = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', { auth: { persistSession: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email: process.env.E2E_USER_A_EMAIL ?? '', password: process.env.E2E_USER_A_PASSWORD ?? '' }); expect(error?.message ?? null).toBeNull();
  const one = async (t: string) => { const r = await sb.from(t).select('*').eq('user_id', data.user!.id).maybeSingle(); expect(r.error?.message ?? null, t).toBeNull(); return r.data; };
  return { settings: await one('lhq_dev_user_settings'), onboarding: await one('lhq_dev_user_onboarding') };
}
async function open(browser: Browser, width: number, lang: string) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme: 'light' });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('blocked by the test')); } catch { /* private */ } }, lang);
  await ctx.route(/\/(rest\/v1|api)\//, async (route) => {
    const req = route.request(); const u = new URL(req.url()); const path = u.pathname; const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method()) && !/\/rpc\//.test(path);
    if (req.method() === 'OPTIONS' && /\/rest\//.test(path)) return route.fulfill({ status: 204, headers: CORS });
    if (write) return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(path === '/api/settings' ? { accepted: [], rejected: [], settings: null } : []) });
    if (/user_onboarding$/.test(path)) { const one = /vnd\.pgrst\.object/.test(req.headers().accept ?? ''); return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(one ? ROW : [ROW]) }); }
    if (req.method() === 'GET' && /user_settings$/.test(path)) { const r = await route.fetch(); const body = await r.json().catch(() => null); const set = (x: Record<string, unknown>) => ({ ...x, language: lang }); return route.fulfill({ response: r, json: Array.isArray(body) ? body.map(set) : body ? set(body) : body }); }
    if (SIDE === 'after' && path === '/api/labels') {
      const r = await route.fetch(); const table = (await r.json().catch(() => ({}))) as Record<string, string>;
      if (Object.keys(table).length) for (const row of NEW_ROWS) if (row.locale === (u.searchParams.get('locale') ?? 'en')) table[row.key] = row.value;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(table) });
    }
    return route.fallback();
  });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}
async function toTour(page: Page) {
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded', timeout: 150_000 });
  await page.locator('[class*="obw-"]').first().waitFor({ state: 'visible', timeout: 90_000 }); await page.waitForTimeout(2_500);
  for (let s = 0; s < 6 && !(await page.locator('.obw-skip').isVisible().catch(() => false)); s++) {
    const country = page.locator('button.obw-select');
    if (await country.isVisible().catch(() => false)) { await country.click(); await page.locator('.obw-menu-opt').first().click({ timeout: 10_000 }); }
    await page.locator('.obw-tile, .obw-row, .obw-chip').first().click({ timeout: 10_000 });
    await page.locator('.obw-btn-next').click({ timeout: 10_000 }); await page.waitForTimeout(900);
  }
  await page.locator('.obw-skip').click({ timeout: 20_000 });
  const dialog = page.locator('.tour-term-wrap[role="dialog"]'); await dialog.waitFor({ state: 'visible', timeout: 60_000 }); return dialog;
}

test(`404 ${SIDE}`, async ({ browser }) => {
  for (const width of [1280, 390] as const) for (const theme of ['light', 'dark'] as const) {
    const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme });
    await ctx.route(/\/(rest\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: CORS }); });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    try {
      await page.goto('/qa-no-such-page', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(6_000);
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      console.log(`[T] 404 ${width} ${theme} ${SIDE}: background ${bg}`);
      await page.screenshot({ path: `qa/.shots/404-${width}-${theme}-${SIDE}.png` });
    } finally { await ctx.close().catch(() => {}); }
  }
});

test(`tour ${SIDE}`, async ({ browser }) => {
  test.skip(!AUTH_READY, 'no fixtures');
  expect(NEW_ROWS.length, 'CONTROL: the new rows were not read').toBe(15);
  const rows = await fixtureRows();
  for (const [width, lang] of [[390, 'en'], [390, 'ru'], [360, 'en'], [360, 'ru'], [1280, 'en']] as const) {
    const { ctx, page } = await open(browser, width, lang);
    try {
      const dialog = await toTour(page);
      for (let step = 1; step <= 2; step++) {
        await page.waitForTimeout(5_000);
        const m = await dialog.evaluate((d) => { const card = d.firstElementChild as HTMLElement; const c = card.getBoundingClientRect(); const past = Array.from(card.querySelectorAll('*')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > c.right + 1; }).length; return { past, scroll: card.scrollWidth - card.clientWidth, text: card.innerText.replace(/\s+/g, ' ').slice(0, 220) }; });
        console.log(`[T] tour ${lang} ${width} step ${step} ${SIDE}: ${m.past} elements past the card edge, scroll ${m.scroll}px | ${m.text}`);
        await page.screenshot({ path: `qa/.shots/tour-${step === 1 ? 'step1' : 'example'}-${lang}-${width}-${SIDE}.png` });
        if (step === 1) { await dialog.locator('button').last().click(); await page.waitForTimeout(600); }
      }
    } finally { await ctx.close().catch(() => {}); }
  }
  const now = await fixtureRows(); expect(now.settings).toEqual(rows.settings); expect(now.onboarding).toEqual(rows.onboarding); console.log('[T] fixture rows unchanged');
});
