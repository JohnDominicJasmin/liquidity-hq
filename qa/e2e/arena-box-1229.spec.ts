/* QA (29 Dec, PM's question): does the overlap detector see text cut by a box or lying on a box border? textOverlaps (text against text) does not; textUnderBoxes does.
 * Arena signed out, BTC 1h, nothing picked, en / ru / ko at 981, 1024, 1280: the hits are printed and a picture is attached per cell.
 * POSITIVE CONTROL (PM saw it): at ru 981 and ru 1024 the line "VWAP / Открытый интерес / Ставка финансирования" is cut by the header strip and lies on the chart's border: the check must flag one of those three texts, or the cell goes red as "control missed". */
import { test, expect } from '@playwright/test';
import { textUnderBoxes } from './_overlap1229';
const say = (s: string) => console.log(`[ARENABOX] ${s}`);
test.describe.configure({ retries: 0, timeout: 150_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
for (const lang of ['ru', 'ko', 'en']) for (const width of [981, 1024, 1280]) test(`box ${lang} ${width}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: 'dark' });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [lang] as [string]);
  const page = await ctx.newPage();
  try {
    await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000);
    await test.info().attach(`arenabox-${lang}-${width}`, { body: await page.screenshot(), contentType: 'image/png' });
    const hits = await textUnderBoxes(page, 'main'); say(`${lang} ${width}: ${hits.length} hits ${JSON.stringify(hits.slice(0, 14).map((h) => `${h.t} [${h.edge} under ${h.by}]`))}`);
    if (lang === 'ru' && (width === 981 || width === 1024)) expect(hits.some((h) => /VWAP|Открытый интерес|Ставка финансирования/.test(h.t)), 'CONTROL: the detector flags the VWAP / Open interest / Funding line PM saw').toBe(true);
  } finally { await ctx.close().catch(() => undefined); }
});
