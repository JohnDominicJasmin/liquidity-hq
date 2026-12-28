/* #3700 CHANNEL BREAKOUT IS REMOVED (owner decision 28 Dec via PM). Browser side, on the build under test (the CI stand-in market, a local database).
 *   R1  a visitor whose account still SAVES the old pick (arena_strategy "channel") and the old chip (strategy_selection ["channel"]) lands on "Let the read choose": no call box, no page error, nothing written, no empty chip
 *   R2  the picker, the landing page and /upgrade do not name the strategy in en, ko, zh, ru (the four names: Channel breakout, 채널 돌파, 通道突破, Пробой канала)
 *   R3  the strategy count the landing page's Pro plan states ("15 strategies on the chart", the one place the count is written) equals the number of options in the picker; /upgrade carries no count (its plan table says "Strategy: every coin") and is read for the names
 *   R4  Draw Structure still draws a channel (a detected channel is a structure, not the strategy) and no strategy box waits for the old one: the Draw Structure click puts overlays on the chart and none of them carries a Channel strategy label
 *   R5  pictures of the picker and of /upgrade at 390 and 1280, dark and light: qa/.shots/channel-removed-<page>-<width>-<theme>.png
 * NOT covered: the chat (no AI call is made on a test site; the chat's own prompt is read as source by __tests__/labelMigrationsHeld M7). A link carries no strategy (only coin and tf), so there is no shared-link case. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext, gotoSignedIn, openStrategyPanel, activeStrategy } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

mkdirSync('qa/.shots', { recursive: true });
const NAMES = { en: 'Channel breakout', ko: '채널 돌파', zh: '通道突破', ru: 'Пробой канала' } as const; type Loc = keyof typeof NAMES;
const ALL_NAMES = Object.values(NAMES);
const COUNT_RE: Record<Loc, RegExp> = { en: /(\d+)\s+strategies/i, ko: /전략\s*(\d+)\s*개/, zh: /(\d+)\s*种策略/, ru: /(\d+)\s+стратег/i };

async function openArena(browser: Browser, o: { width?: number; theme?: 'dark' | 'light'; loc?: Loc; saved?: string | null; chips?: string[] | null } = {}) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(([l, t]) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', t); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private mode */ } }, [o.loc ?? 'en', o.theme ?? 'dark']);
  const page = await ctx.newPage(); await page.setViewportSize({ width: o.width ?? 1280, height: (o.width ?? 1280) < 500 ? 844 : 900 });
  await installPaidAiFence(page);
  const writes: Array<Record<string, unknown>> = [];
  await page.route(/\/api\/settings(\?|$)/, async route => {
    const req = route.request(); if (req.method() === 'GET') return route.fallback();
    const body = (req.postDataJSON() ?? {}) as Record<string, unknown>; writes.push(body);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: Object.keys(body).filter(k => k !== 'knownAsOf'), rejected: [], settings: null }) });
  });
  const patchRow: Record<string, unknown> = { arena_sound: false };
  if (o.saved !== undefined) patchRow.arena_strategy = o.saved; if (o.chips !== undefined) patchRow.strategy_selection = o.chips; if (o.loc && o.loc !== 'en') patchRow.language = o.loc;
  await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async route => {
    if (route.request().method() !== 'GET') return route.fallback();
    const res = await route.fetch(); const body = await res.json().catch(() => null); if (body == null) return route.fulfill({ response: res });
    const patch = (r: Record<string, unknown>) => ({ ...r, ...patchRow });
    return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) });
  });
  await gotoSignedIn(page, '/arena?coin=eth&tf=1h'); await openStrategyPanel(page); await page.waitForTimeout(10_000);
  return { ctx, page, writes };
}
const row = (p: Page) => p.getByTestId('arena-strategy-row');
const optionCount = (p: Page) => p.evaluate(() => Array.from(document.querySelectorAll('[data-arena-part="strategy-picker"] [data-arena-strategy]')).map(o => o.getAttribute('data-arena-strategy') ?? '').filter(v => v && v !== 'auto' && v !== 'custom').length);
/* /upgrade is a page for visitors without Pro: the Pro fixture is sent on to /arena, so the landing page and /upgrade are read signed OUT (first run 52287708268 read the arena twice and found no count). */
async function signedOut(browser: Browser, o: { width?: number; theme?: 'dark' | 'light'; loc?: Loc } = {}) {
  const ctx = await browser.newContext({ viewport: { width: o.width ?? 1280, height: (o.width ?? 1280) < 500 ? 844 : 900 } });
  await ctx.addInitScript(([l, t]) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', t); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private mode */ } }, [o.loc ?? 'en', o.theme ?? 'dark']);
  return { ctx, page: await ctx.newPage() };
}
const bodyText = (p: Page) => p.evaluate(() => document.body.innerText);

test.describe('Channel breakout removed (#3700)', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.describe.configure({ timeout: 170_000 });

  test('R1. an account that still saves "channel" as its pick and as a chip lands on Let the read choose: no call box, no error, nothing written, no empty chip', async ({ browser }) => {
    const { ctx, page, writes } = await openArena(browser, { saved: 'channel', chips: ['channel'] });
    const errors: string[] = []; page.on('pageerror', e => errors.push(String(e).slice(0, 140)));
    try {
      await expect(row(page)).toBeVisible({ timeout: 30_000 });
      expect(await activeStrategy(page)).toBe('auto'); await expect(page.getByTestId('strategy-call-box')).toHaveCount(0);
      const chips = await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid^="strategy-indicator-"]')).map(c => ({ id: c.getAttribute('data-testid') ?? '', text: (c.textContent || '').trim() })));
      console.log(`[R1] chips ${JSON.stringify(chips)}`); expect(chips.length, 'CONTROL: the indicator chips are on the page').toBeGreaterThan(0);
      expect(chips.filter(c => !c.text), 'a chip with no words').toEqual([]); expect(chips.filter(c => /channel/i.test(c.id)), 'a chip for the removed strategy').toEqual([]);
      expect(writes.filter(w => 'arena_strategy' in w), 'the unknown pick was written back').toEqual([]); expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
      expect((await bodyText(page)).includes(NAMES.en), 'the removed name is on the page').toBe(false);
    } finally { await ctx.close(); }
  });

  for (const loc of ['en', 'ko', 'zh', 'ru'] as Loc[]) test(`R2/R3 ${loc}. the picker, the landing page and /upgrade do not name the strategy, and the landing page's strategy count equals the picker`, async ({ browser }) => {
    const { ctx, page } = await openArena(browser, { loc });
    try {
      await expect(row(page)).toBeVisible({ timeout: 30_000 });
      const n = await optionCount(page); console.log(`[R3] ${loc} picker options ${n}`); expect(n, 'the picker has the fifteen strategies').toBe(15);
      const picker = await bodyText(page); for (const nm of ALL_NAMES) expect(picker.includes(nm), `the arena page names "${nm}"`).toBe(false);
      const out = await signedOut(browser, { loc });
      try { for (const path of ['/', '/upgrade']) {
        const page = out.page; await page.goto(path, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6_000); const txt = await bodyText(page);
        for (const nm of ALL_NAMES) expect(txt.includes(nm), `${path} (${loc}) names "${nm}"`).toBe(false);
        if (path === '/') { const m = COUNT_RE[loc].exec(txt); console.log(`[R3] ${loc} landing count ${m?.[1] ?? 'none'}`); expect(m, `the landing page (${loc}) states no strategy count`).not.toBeNull(); expect(Number(m![1]), `the landing page (${loc}) count vs picker`).toBe(n); }
        if (path === '/upgrade') expect(page.url(), '/upgrade stayed on /upgrade').toContain('/upgrade');
      } } finally { await out.ctx.close(); }
    } finally { await ctx.close(); }
  });

  test('R4. Draw Structure still draws a channel, and no overlay carries a Channel strategy label', async ({ browser }) => {
    const { ctx, page } = await openArena(browser, {});
    try {
      await page.waitForTimeout(2_000);
      const btn = page.getByRole('button', { name: /draw structure/i }).first(); await expect(btn, 'the Draw Structure button').toBeVisible({ timeout: 20_000 }); await btn.click(); await page.waitForTimeout(8_000);
      const s = await page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as { overlays: Array<{ name: string; groupId?: string; label?: string | null; extendData?: unknown }> } | null;
      const snap = (s?.overlays ?? []).map(o => ({ name: o.name, group: o.groupId ?? '', text: JSON.stringify(o.extendData ?? o.label ?? '') }));
      console.log(`[R4] overlays ${snap.length}; groups ${JSON.stringify([...new Set(snap.map(x => x.group))])}`);
      expect(snap.length, 'Draw Structure drew nothing on the chart').toBeGreaterThan(0);
      expect(snap.filter(s => /channel_box|STRAT_OV_CHANNEL|Channel (top|bottom)|Levels from the Channel strategy/i.test(s.group + s.text)), 'an overlay of the removed strategy or its box').toEqual([]);
      expect((await bodyText(page)).includes('Levels from the Channel strategy'), 'the old box caption is on the page').toBe(false);
    } finally { await ctx.close(); }
  });

  for (const [w, theme] of [[390, 'dark'], [390, 'light'], [1280, 'dark'], [1280, 'light']] as const) test(`R5 ${w} ${theme}. pictures of the picker and of /upgrade`, async ({ browser }) => {
    const { ctx, page } = await openArena(browser, { width: w, theme });
    try {
      await expect(row(page)).toBeVisible({ timeout: 30_000 }); await row(page).scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `sideways scroll on /arena at ${w}`).toBe(true);
      await test.info().attach(`channel-removed-picker-${w}-${theme}`, { body: await page.screenshot({ fullPage: false }), contentType: 'image/png' });
      const out = await signedOut(browser, { width: w, theme }); const up = out.page;
      try {
        await up.goto('/upgrade', { waitUntil: 'domcontentloaded' }); await up.waitForTimeout(6_000); expect(up.url(), '/upgrade stayed on /upgrade').toContain('/upgrade');
        expect(await up.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `sideways scroll on /upgrade at ${w}`).toBe(true);
        await test.info().attach(`channel-removed-upgrade-${w}-${theme}`, { body: await up.screenshot({ fullPage: true }), contentType: 'image/png' });
      } finally { await out.ctx.close(); }
    } finally { await ctx.close(); }
  });
});
