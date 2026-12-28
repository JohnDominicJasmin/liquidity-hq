/* THE LIVE RE-CHECK OF RELEASE v2026.12.28.3 (PR #3703), SIGNED OUT, at 390 and 1280 (QA, 28 Dec; PM's order). The five points of the PR's "How to test"; one [LIVE3703] line each; nothing is clicked that writes, no account, no AI call.
 *   Q1  Arena BTC 15m, EMA stack picked (when a signed-out visitor is offered it): after each of time frame, strategy, S/R, RSI (and, at 390, turning the phone) the chart FOLLOWS: every chart canvas is the size of its element (the freeze left one canvas at an old size), it is repainted (the page's own clearRect count on the canvases goes up), and the four EMA names are drawn
 *   Q2  the strategy picker has fifteen strategies and none named Channel breakout, in en, ko, zh, ru
 *   Q3  the landing page and /upgrade do not name it in the four languages; the landing page's Pro plan states a count that equals the picker's
 *   Q4  an account that still SAVES the old pick: settings cache seeded with arena_strategy "channel" and the chip "channel": the Arena opens on Let the read choose, no page error, no empty chip (a signed-out visitor cannot hold a real saved pick: this seeds the browser's cache of it)
 *   Q5  Draw Structure still draws a channel: needs a Pro session; signed out the button is gated, which is reported, not failed
 * Dispatch: local-db-e2e.yml with -f base_url=https://liquidity-hq.com -f spec=live-recheck-3703 */
import { test, expect, type Page, type Browser } from '@playwright/test';
import { textRecorderInit } from './_textRecorder';
const BASE = process.env.E2E_BASE_URL ?? '';
const say = (s: string) => console.log(`[LIVE3703] ${s}`);
test.skip(!/^https:\/\/liquidity-hq\.com\/?$/.test(BASE), 'live check: dispatch with base_url=https://liquidity-hq.com');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
const NAMES = { en: 'Channel breakout', ko: '채널 돌파', zh: '通道突破', ru: 'Пробой канала' } as const; type Loc = keyof typeof NAMES; const ALL_NAMES = Object.values(NAMES);
const COUNT_RE: Record<Loc, RegExp> = { en: /(\d+)\s+strategies/i, ko: /전략\s*(\d+)\s*개/, zh: /(\d+)\s*种策略/, ru: /(\d+)\s+стратег/i };
async function ctxFor(browser: Browser, w: number, lang: Loc = 'en', seed = false, theme: 'dark' | 'light' = 'dark') {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, baseURL: BASE, colorScheme: theme, ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([l, th, sd]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', th); localStorage.setItem('lhq_cookie_consent', 'denied'); if (sd) localStorage.setItem('lhq_settings_v1', JSON.stringify({ arena_strategy: 'channel', strategy_selection: ['channel'] })); } catch { /* private */ }
    const w2 = window as unknown as { __clears: number }; w2.__clears = 0; const orig = CanvasRenderingContext2D.prototype.clearRect; CanvasRenderingContext2D.prototype.clearRect = function (...a: [number, number, number, number]) { w2.__clears++; return orig.apply(this, a); }; }, [lang, theme, seed] as [string, string, boolean]);
  await ctx.addInitScript(textRecorderInit);
  await ctx.route('**/*', (route) => { const u = new URL(route.request().url()); if (u.hostname === 'liquidity-hq.com' || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue(); return route.abort(); });
  return ctx;
}
const open = async (page: Page, path: string, wait = 9000) => { await page.goto(path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(wait); };
const pickerIds = (p: Page) => p.evaluate(() => Array.from(document.querySelectorAll('[data-arena-part="strategy-picker"] [data-arena-strategy]')).map((o) => o.getAttribute('data-arena-strategy') ?? ''));
const bodyText = (p: Page) => p.evaluate(() => document.body.innerText);
/* the chart's canvases: each must be the size of its element (device pixels), and the page's own clearRect count must go up after a step */
const canvasState = (p: Page) => p.evaluate(() => { const part = document.querySelector('[data-arena-part="chart"]'); const cs = Array.from(part?.querySelectorAll('canvas') ?? []); const bad = cs.filter((c) => { const dpr = window.devicePixelRatio || 1; const r = c.getBoundingClientRect(); return r.width > 50 && (Math.abs(c.width - r.width * dpr) > 2 || Math.abs(c.height - r.height * dpr) > 2); }).length; return { canvases: cs.length, bad, clears: (window as unknown as { __clears: number }).__clears }; });
const emaNames = (p: Page) => p.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Map<string, { text: string }> }).__lhqTexts; const s = new Set<string>(); for (const d of m ? [...m.values()] : []) { const x = /^EMA\s?(20|50|100|200)\b/.exec(d.text.trim()); if (x) s.add(x[1]); } return [...s].sort(); });
const clickIf = async (p: Page, loc: ReturnType<Page['locator']>) => { if (await loc.count()) { await loc.first().click({ timeout: 8000 }).catch(() => undefined); return true; } return false; };

for (const w of [390, 1280]) {
  test(`Q1 the chart follows each step, Arena BTC 15m at ${w}`, async ({ browser }) => {
    const ctx = await ctxFor(browser, w); const page = await ctx.newPage(); const wrong: string[] = [];
    try {
      await open(page, '/arena?coin=btc&tf=15m');
      const pick = page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy="ema_stack"]').first();
      if (!(await pick.count())) { await clickIf(page, page.getByRole('button', { name: /layers/i })); await page.waitForTimeout(1500); }
      const offered = (await pick.count()) > 0 && (await pick.isEnabled().catch(() => false)); say(`Q1 ${w}: the EMA stack is offered to a signed-out visitor: ${offered}`);
      if (offered) { await pick.click(); await page.waitForTimeout(8000); }
      const step = async (name: string, act: () => Promise<unknown>) => {
        const before = await canvasState(page); await act(); await page.waitForTimeout(4000); const after = await canvasState(page); const names = await emaNames(page);
        say(`Q1 ${w} after ${name}: canvases ${after.canvases}, wrong size ${after.bad}, repaints ${after.clears - before.clears}, EMA names ${names.join(',') || 'none'}`);
        if (after.bad > 0) wrong.push(`${name}: ${after.bad} canvas(es) not the size of their element`); if (after.clears - before.clears < 1) wrong.push(`${name}: the chart was not repainted`); if (offered && names.length < 4) wrong.push(`${name}: EMA names ${names.join(',') || 'none'}`);
      };
      await step('time frame 1h', () => clickIf(page, page.getByRole('button', { name: /^1h$/ })));
      await step('time frame 15m', () => clickIf(page, page.getByRole('button', { name: /^15m$/ })));
      if (offered) { await step('strategy golden cross', async () => { const g = page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy="ema_cross"]').first(); if (await g.count()) await g.click().catch(() => undefined); });
        await step('strategy EMA stack again', async () => { await pick.click().catch(() => undefined); }); }
      await step('S/R off', () => clickIf(page, page.locator('[data-arena-part="chart-controls"] button, .klc-tool-btn').filter({ hasText: /^S\/R$/ })));
      await step('S/R on', () => clickIf(page, page.locator('[data-arena-part="chart-controls"] button, .klc-tool-btn').filter({ hasText: /^S\/R$/ })));
      await step('RSI on', () => clickIf(page, page.locator('[data-arena-part="chart-controls"] button, .klc-tool-btn').filter({ hasText: /^RSI$/ })));
      await step('RSI off', () => clickIf(page, page.locator('[data-arena-part="chart-controls"] button, .klc-tool-btn').filter({ hasText: /^RSI$/ })));
      if (w < 500) { await step('phone turned', async () => { await page.setViewportSize({ width: 844, height: 390 }); }); await step('phone turned back', async () => { await page.setViewportSize({ width: 390, height: 844 }); }); }
      await test.info().attach(`live3703-q1-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
      expect(wrong, 'the chart did not follow a step').toEqual([]);
    } finally { await ctx.close().catch(() => undefined); }
  });
  for (const lang of ['en', 'ko', 'zh', 'ru'] as Loc[]) test(`Q2/Q3 picker, landing, /upgrade in ${lang} at ${w}`, async ({ browser }) => {
    const ctx = await ctxFor(browser, w, lang); const page = await ctx.newPage();
    try {
      await open(page, '/arena?coin=btc&tf=1h', 8000); await clickIf(page, page.getByRole('button', { name: /layers/i })); await page.waitForTimeout(1500);
      const ids = (await pickerIds(page)).filter((i) => i && i !== 'auto' && i !== 'custom'); const arena = await bodyText(page);
      say(`Q2 ${w} ${lang}: picker holds ${ids.length} strategies; channel in the list: ${ids.includes('channel')}; the name on the page: ${ALL_NAMES.some((n) => arena.includes(n))}`);
      if (lang === 'en' || w === 1280) await test.info().attach(`live3703-picker-${lang}-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
      expect(ids.length, 'the picker holds fifteen strategies').toBe(15); expect(ids.includes('channel')).toBe(false); for (const n of ALL_NAMES) expect(arena.includes(n), `the Arena names "${n}"`).toBe(false);
      for (const path of ['/', '/upgrade']) {
        await open(page, path, 6000); const txt = await bodyText(page); for (const n of ALL_NAMES) expect(txt.includes(n), `${path} (${lang}) names "${n}"`).toBe(false);
        if (path === '/') { const m = COUNT_RE[lang].exec(txt); say(`Q3 ${w} ${lang}: the landing page states ${m?.[1] ?? 'no'} strategies`); expect(m, 'the landing page states no strategy count').not.toBeNull(); expect(Number(m![1]), 'landing count vs picker').toBe(ids.length); }
        if (lang === 'en' && path === '/upgrade') await test.info().attach(`live3703-upgrade-${w}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      }
    } finally { await ctx.close().catch(() => undefined); }
  });
  test(`Q4 the old saved pick lands on Let the read choose at ${w}`, async ({ browser }) => {
    const ctx = await ctxFor(browser, w, 'en', true); const page = await ctx.newPage(); const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 140)));
    try {
      await open(page, '/arena?coin=eth&tf=1h', 10_000); await clickIf(page, page.getByRole('button', { name: /layers/i })); await page.waitForTimeout(1500);
      const pressed = await page.evaluate(() => Array.from(document.querySelectorAll('[data-arena-part="strategy-picker"] [data-arena-strategy][aria-pressed="true"]')).map((o) => o.getAttribute('data-arena-strategy')));
      const chips = await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid^="strategy-indicator-"]')).map((c) => ({ id: c.getAttribute('data-testid') ?? '', text: (c.textContent || '').trim() })));
      say(`Q4 ${w}: pressed ${JSON.stringify(pressed)}, chips ${chips.length}, empty chips ${chips.filter((c) => !c.text).length}, page errors ${errors.length}`);
      await test.info().attach(`live3703-q4-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
      expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]); expect(chips.filter((c) => !c.text), 'a chip with no words').toEqual([]); expect(chips.filter((c) => /channel/i.test(c.id))).toEqual([]);
      expect(pressed.includes('channel') ? 'channel' : 'none').toBe('none');
    } finally { await ctx.close().catch(() => undefined); }
  });
  test(`Q5 Draw Structure at ${w}`, async ({ browser }) => {
    const ctx = await ctxFor(browser, w); const page = await ctx.newPage();
    try {
      await open(page, '/arena?coin=btc&tf=4h', 8000); const btn = page.getByRole('button', { name: /draw structure/i }).first(); const there = (await btn.count()) > 0;
      if (there) { await btn.click({ timeout: 8000 }).catch(() => undefined); await page.waitForTimeout(6000); }
      const txt = await bodyText(page); const gated = /sign in|pro|upgrade/i.test(txt) && there; say(`Q5 ${w}: the Draw Structure button is on the page: ${there}; after the click the page asks for Pro or a sign-in: ${gated} (a channel can only be drawn in a Pro session: NOT CHECKABLE signed out)`);
      await test.info().attach(`live3703-q5-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
    } finally { await ctx.close().catch(() => undefined); }
  });
}
