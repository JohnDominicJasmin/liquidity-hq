/* ARENA LIST #1413, ROW A9 FOR EVERY PLAN (QA, 28 Dec): "390, 768, 1280 and 1920, dark and light: verdict visible without scrolling, tabs work, nothing overlaps, no sideways scroll, no console error."
 * arena-a7-a9.spec.ts proves this for the Pro account only. This runs the same five checks (its code, copied) for the FREE account B and for a SIGNED-OUT visitor too, at the same four windows and both themes
 * (the Pro cells stay in arena-a7-a9). Runner build, local database, synthetic candles and feed, paid AI fenced, nothing written. Dispatch-only (QA_SWEEP or a base_url), project desktop.
 *   F1 the verdict row is on the first screen without scrolling   F2 the page does not scroll sideways   F3 the named parts do not overlap   F4 every visible tab can be tapped and takes the selection   F5 no page error and no console error
 * Prints "[A9PLAN] ..." lines (no signal or strategy numbers). */
import { test, expect, type Browser } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const say = (c: string, ok: boolean, what: string) => console.log(`[A9PLAN] ${c}: ${ok ? 'PASS' : 'FAIL'} ${what}`);
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_cookie_consent', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* storage may be blocked */ } };
type Win = { w: number; h: number; theme: 'dark' | 'light'; touch: boolean };
const WINDOWS: Win[] = [];
for (const [w, h, touch] of [[390, 844, true], [768, 1024, true], [1280, 900, false], [1920, 1080, false]] as Array<[number, number, boolean]>) for (const theme of ['dark', 'light'] as const) WINDOWS.push({ w, h, theme, touch });

async function open(browser: Browser, who: 'b' | 'out', win: Win) {
  if (who === 'b') {
    const ctx = await signedInContext(browser, 'b', { viewport: { width: win.w, height: win.h }, theme: win.theme, context: win.touch ? { hasTouch: true, isMobile: true } : undefined });
    await ctx.addInitScript(init); const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page, {}); return { ctx, page };
  }
  const ctx = await browser.newContext({ viewport: { width: win.w, height: win.h }, colorScheme: win.theme, ...(win.touch ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(init); await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); } catch { /* private */ } }, win.theme);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page, {}); return { ctx, page };
}

for (const who of ['b', 'out'] as const) for (const win of WINDOWS) test(`A9 ${who === 'b' ? 'Free' : 'signed out'} ${win.w} ${win.theme}: the first screen of the Arena`, async ({ browser }) => {
  test.skip(who === 'b' && !AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, who, win); const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e.message).slice(0, 160)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR|ResizeObserver/i.test(m.text())) errors.push(`console: ${m.text().slice(0, 160)}`); });
  try {
    if (who === 'b') await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); else await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page.waitForTimeout(8000);
    const problems: string[] = [];
    const v = await page.locator('[data-arena-part="verdict-row"]').first().boundingBox().catch(() => null);
    const onScreen = !!v && v.width > 0 && v.height > 0 && v.y >= 0 && v.y + v.height <= win.h + 1; if (!onScreen) problems.push(`F1 the verdict row is not fully on the first screen (${v ? `top ${Math.round(v.y)}, bottom ${Math.round(v.y + v.height)} of ${win.h}` : 'absent'})`);
    const sw = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); if (sw.sw > win.w + 1) problems.push(`F2 the page scrolls sideways: scrollWidth ${sw.sw} on a ${win.w} window`);
    const parts = ['verdict-row', 'timeframes', 'strategy-picker', 'coin-picker', 'market-strip'];
    const rects = await page.evaluate((names) => names.flatMap((n) => Array.from(document.querySelectorAll(`[data-arena-part="${n}"]`)).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }).slice(0, 1).map((e) => { const r = e.getBoundingClientRect(); return { n, l: r.left, t: r.top, r: r.right, b: r.bottom }; })), parts);
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], b = rects[j]; const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t); const nested = (a.l <= b.l && a.r >= b.r && a.t <= b.t && a.b >= b.b) || (b.l <= a.l && b.r >= a.r && b.t <= a.t && b.b >= a.b); if (ox > 2 && oy > 2 && !nested) problems.push(`F3 ${a.n} and ${b.n} overlap by ${Math.round(ox)} x ${Math.round(oy)} px`); }
    const tabs = page.locator('[role="tab"]:visible'); const n = await tabs.count(); let tabsOk = 0;
    for (let i = 0; i < n; i++) { const t = tabs.nth(i); const label = ((await t.textContent()) ?? '').trim().slice(0, 24); try { await t.scrollIntoViewIfNeeded({ timeout: 4000 }); await t.click({ timeout: 6000 }); await page.waitForTimeout(500); const sel = await t.getAttribute('aria-selected'); if (sel === 'true') tabsOk++; else problems.push(`F4 tab "${label}" did not take the selection after a click`); } catch { problems.push(`F4 tab "${label}" could not be tapped`); } }
    if (errors.length) problems.push(...errors.slice(0, 4).map((e) => `F5 ${e}`));
    say(`${who === 'b' ? 'Free' : 'out'} ${win.w} ${win.theme}`, problems.length === 0, `verdict on first screen ${onScreen}; scrollWidth ${sw.sw}/${win.w}; ${rects.length} parts checked for overlap; tabs ${tabsOk}/${n} take the selection; errors ${errors.length}${problems.length ? ' :: ' + problems.join(' ; ') : ''}`);
    expect(problems, 'first screen problems (A9)').toEqual([]); expect(n, 'CONTROL: no tab found on the page').toBeGreaterThan(0);
  } finally { await ctx.close().catch(() => {}); }
});
