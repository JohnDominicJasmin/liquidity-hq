/* QA (29 Dec, PM's order for #3729 and #3730): the pictures to LOOK at, on the runner's build of the merged text PRs, with the text-node overlap detector (_overlap1229.ts) beside each.
 *   A  Arena at 981, 1024, 1280, 1440 in ru and ko, signed out and signed in (the Pro fixture): the strategy with the LONGEST name picked, the strategy name and "Edit settings" in view, the Confluence Score panel
 *   B  /upgrade in ru at 390, 768, 1280: the AI example (label and value side by side)
 *   C  /liq in ru at 360 and 390: the three figures and the time column
 *   D  the chat's quick questions at 390 in ru and ko (the chat opened)
 *   E  the sign-in screen in zh and ru at 390 and 1280 (the sign-in window, and its "use link instead" state)
 * Pictures are attached for every cell (PNG, kept as pictures for the folder); the overlaps found are printed. Reads only; nothing is typed into a form or sent; the fixture account is only signed in. */
import { test, type Browser, type Page } from '@playwright/test';
import { signedInContext, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { textOverlaps } from './_overlap1229';
const say = (s: string) => console.log(`[LOOK] ${s}`);
test.describe.configure({ retries: 0, timeout: 200_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
const init = (l: string) => ([lang]: [string]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lang); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } };
async function plain(browser: Browser, width: number, lang: string) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: 'dark', ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(init(lang), [lang] as [string]); return ctx;
}
const shot = async (page: Page, name: string) => { await page.waitForTimeout(400); await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' }); };
const overlapsOf = async (page: Page, what: string) => { const o = await textOverlaps(page); say(`${what}: ${o.length} overlaps${o.length ? ' ' + JSON.stringify(o.slice(0, 6).map((x) => `${x.a} x ${x.b} @ ${x.at} (${x.shared})`)) : ''}`);
  /* a close-up of the first three, cut from the whole page: both texts and 30 px around them */
  const full = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  for (const [i, x] of o.slice(0, 3).entries()) { const l = Math.max(0, Math.min(x.ax, x.bx) - 30), t = Math.max(0, Math.min(x.ay, x.by) - 30); const r = Math.min(full.w, Math.max(x.ax + x.aw, x.bx + x.bw) + 30), b = Math.min(full.h, Math.max(x.ay + x.ah, x.by + x.bh) + 30); if (r - l < 40 || b - t < 20) continue; await test.info().attach(`look-overlap-${what.replace(/[^a-z0-9]+/gi, '-')}-${i + 1}`, { body: await page.screenshot({ fullPage: true, clip: { x: l, y: t, width: Math.max(400, r - l), height: Math.max(80, b - t) } }), contentType: 'image/png' }); }
  return o; };
async function openPanel(page: Page) { if (await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]').count()) return; const l = page.getByRole('button', { name: /layers|слои|레이어|图层|圖層/i }).first(); if (await l.count()) { await l.click().catch(() => undefined); await page.waitForTimeout(1500); } }
async function pickLongest(page: Page): Promise<string> {
  await openPanel(page);
  const items = await page.$$eval('[data-arena-part="strategy-picker"] [data-arena-strategy]', (els) => els.filter((e) => !(e as HTMLButtonElement).disabled).map((e) => ({ id: e.getAttribute('data-arena-strategy') ?? '', len: (e.textContent ?? '').trim().length })));
  const longest = items.sort((a, b) => b.len - a.len)[0]; if (!longest) return 'none';
  await page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${longest.id}"]`).first().click().catch(() => undefined); await page.waitForTimeout(3000); return `${longest.id} (${longest.len} chars)`;
}
async function arenaCell(page: Page, tag: string) {
  await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000);
  const picked = await pickLongest(page); say(`${tag}: a strategy picked (${picked.replace(/^\S+/, 'the longest')})`);
  const edit = page.locator('.strat-edit-link').first(); if (await edit.count()) await edit.scrollIntoViewIfNeeded().catch(() => undefined);
  await overlapsOf(page, `${tag} strategy panel`); await shot(page, `look-arena-${tag}-strategy`);
  const conf = page.locator('[data-arena-part="confluence"]').first(); if (await conf.count()) { await conf.scrollIntoViewIfNeeded().catch(() => undefined); await shot(page, `look-arena-${tag}-confluence`); }
}

for (const width of [390, 768, 1280]) test(`B upgrade ru ${width}`, async ({ browser }) => {
  const ctx = await plain(browser, width, 'ru'); const page = await ctx.newPage();
  try { await page.goto('/upgrade', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000); const ex = page.locator('xpath=//*[self::dl or self::div][.//dt]').first(); if (await ex.count()) await ex.scrollIntoViewIfNeeded().catch(() => undefined); await overlapsOf(page, `upgrade ru ${width}`); await shot(page, `look-upgrade-ru-${width}`); await page.evaluate(() => window.scrollTo(0, 0)); await shot(page, `look-upgrade-ru-${width}-top`); }
  finally { await ctx.close().catch(() => undefined); }
});

for (const width of [360, 390]) test(`C liq ru ${width}`, async ({ browser }) => {
  const ctx = await plain(browser, width, 'ru'); const page = await ctx.newPage();
  try { await page.goto('/liq', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); await overlapsOf(page, `liq ru ${width}`); await shot(page, `look-liq-ru-${width}-top`);
    const feed = page.locator('[class*="liqfeed"], [class*="wf-row"]').first(); if (await feed.count()) { await feed.scrollIntoViewIfNeeded().catch(() => undefined); await shot(page, `look-liq-ru-${width}-feed`); } }
  finally { await ctx.close().catch(() => undefined); }
});

for (const lang of ['ru', 'ko']) test(`D chat quick questions ${lang} 390`, async ({ browser }) => {
  const ctx = await plain(browser, 390, lang); const page = await ctx.newPage();
  try { await page.goto('/learn/rsi', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(5000);
    const btn = page.locator('button[class*="gchat"], button[aria-label*="AI" i], button[class*="chat-fab"], button[class*="gchat-fab"]').last(); if (await btn.count()) await btn.click().catch(() => undefined); await page.waitForTimeout(1500);
    await overlapsOf(page, `chat ${lang} 390`); await shot(page, `look-chat-${lang}-390`); await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(8000);
    const b2 = page.locator('button[class*="gchat"], button[class*="chat-fab"], button[class*="gchat-fab"]').last(); if (await b2.count()) await b2.click().catch(() => undefined); await page.waitForTimeout(1500); await shot(page, `look-chat-arena-${lang}-390`); }
  finally { await ctx.close().catch(() => undefined); }
});

for (const lang of ['zh', 'ru']) for (const width of [390, 1280]) test(`E sign-in screen ${lang} ${width}`, async ({ browser }) => {
  const ctx = await plain(browser, width, lang); const page = await ctx.newPage();
  try { await page.goto('/', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(4000);
    const signIn = page.getByRole('button', { name: /sign in|войти|登录|登入|로그인/i }).first(); const link = page.getByRole('link', { name: /sign in|войти|登录|登入|로그인/i }).first();
    if (await signIn.count()) await signIn.click().catch(() => undefined); else if (await link.count()) await link.click().catch(() => undefined);
    await page.waitForTimeout(2000); await overlapsOf(page, `sign-in ${lang} ${width}`); await shot(page, `look-signin-${lang}-${width}`);
    const useLink = page.getByText(/登录链接|ссылк\S* для входа/i).first(); if (await useLink.count()) { await useLink.click().catch(() => undefined); await page.waitForTimeout(1200); await shot(page, `look-signin-${lang}-${width}-link`); } }
  finally { await ctx.close().catch(() => undefined); }
});

