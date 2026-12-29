/* QA (29 Dec): #3725 "the coin name in the title is never squeezed in Russian". The Correlation page title ("Moves with" + the coin choice) at 320 / 390 / 1280 in ru, and 390 / 1280 in en, ko, zh,
 * with BTC, SPX6900 and RENDER picked. Per cell: the coin name inside its choice box is whole (the name's text is not wider than the box, the box is not wider than the screen), the title is not cut,
 * no sideways scroll, the title takes at most two lines (two rows of the choice box), and the coin name is picked (the select shows it).
 * The page's price reads are answered by a stub in the browser (the runner has no live prices); the title does not depend on them. Pictures for every cell (image/png).
 * Planted fault (temporary run branch): the css line of .pick put back as it was before the fix (min-width 0 through `.root *`, no nowrap) must make the ru cells red; the dev build is the control. */
import { test, expect, type Page } from '@playwright/test';
import { installCorrelationPrices } from './_corr3688';
const say = (s: string) => console.log(`[CORRTITLE] ${s}`);
test.describe.configure({ retries: 0, timeout: 120_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
const COINS = ['BTC', 'SPX6900', 'RENDER'];
const CELLS: Array<[string, number]> = [['ru', 320], ['ru', 390], ['ru', 1280], ['en', 390], ['en', 1280], ['ko', 390], ['ko', 1280], ['zh', 390], ['zh', 1280]];
async function titleFacts(page: Page) {
  return page.evaluate(() => {
    const h1 = document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('h1'); if (!h1) return null;
    const pick = Array.from(h1.querySelectorAll<HTMLElement>('span')).find((s) => s.querySelector('select')) ?? null; if (!pick) return null;
    const name = pick.querySelector<HTMLElement>('span'); const nr = document.createRange(); if (name) nr.selectNodeContents(name);
    const vw = window.innerWidth; const hb = h1.getBoundingClientRect(); const pb = pick.getBoundingClientRect(); const textW = name ? nr.getBoundingClientRect().width : 0;
    const rows = new Set(Array.from(h1.children).map((c) => Math.round(c.getBoundingClientRect().top))).size;
    const sel = pick.querySelector('select') as HTMLSelectElement | null;
    return { vw, scrollW: document.documentElement.scrollWidth, h1: { l: hb.left, r: hb.right, w: hb.width, h: hb.height, scroll: h1.scrollWidth, client: h1.clientWidth }, pick: { l: pb.left, r: pb.right, w: pb.width, h: pb.height }, textW, nameText: (name?.textContent ?? '').trim(), rows, selText: sel ? (sel.selectedOptions[0]?.textContent ?? '').trim() : '' };
  });
}
for (const [lang, w] of CELLS) test(`title ${lang} ${w}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, colorScheme: 'dark', ...(w < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [lang] as [string]);
  const page = await ctx.newPage();
  try {
    await installCorrelationPrices(page, 'normal', 'walk');
    await page.route(/\/api\/market\/close-set\?/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));   // the page falls back to its own reads, which are stubbed above
    await page.goto('/correlation', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(4000);
    const select = page.locator('main h1 select, h1 select').first(); expect(await select.count(), 'CONTROL: the coin choice is on the page').toBe(1);
    for (const coin of COINS) {
      const val = await select.evaluate((s, c) => { const o = Array.from((s as HTMLSelectElement).options).find((x) => (x.textContent ?? '').trim().toUpperCase() === c); return o ? o.value : null; }, coin);
      expect(val, `CONTROL: ${coin} is in the coin list`).not.toBeNull();
      await select.selectOption(val as string); await page.waitForTimeout(700);
      const f = await titleFacts(page); expect(f, 'the title and its coin choice were found').not.toBeNull(); if (!f) return;
      await test.info().attach(`corrtitle-${lang}-${w}-${coin}`, { body: await page.screenshot({ clip: { x: 0, y: 0, width: w, height: 320 } }), contentType: 'image/png' });
      say(`${lang} ${w} ${coin}: name "${f.nameText}" text ${f.textW.toFixed(1)} px in a box of ${f.pick.w.toFixed(1)} px; the title ${f.h1.w.toFixed(0)} x ${f.h1.h.toFixed(0)}, ${f.rows} row(s); page scroll width ${f.scrollW} of ${f.vw}`);
      expect(f.selText.toUpperCase(), `${coin} is the one picked`).toBe(coin);
      expect(f.nameText.toUpperCase(), `${coin}: the name shown is the name picked`).toBe(coin);
      expect(f.textW, `${coin}: the coin name (${f.textW.toFixed(1)} px) is whole inside its box (${f.pick.w.toFixed(1)} px)`).toBeLessThanOrEqual(f.pick.w + 0.5);
      expect(f.pick.r, `${coin}: the coin box stays on the screen`).toBeLessThanOrEqual(f.vw + 1);
      expect(f.pick.l, `${coin}: the coin box stays on the screen (left)`).toBeGreaterThanOrEqual(-1);
      expect(f.h1.scroll, `${coin}: the title is not cut`).toBeLessThanOrEqual(f.h1.client + 1);
      expect(f.scrollW, `${coin}: no sideways scroll`).toBeLessThanOrEqual(f.vw + 1);
      expect(f.rows, `${coin}: the title takes at most two lines`).toBeLessThanOrEqual(2);
    }
  } finally { await ctx.close().catch(() => undefined); }
});
