/* QA (29 Dec, PM's question): does the overlap detector see text cut by a box or lying on a box border? textOverlaps (text against text) does not; textUnderBoxes does.
 * Arena signed out, BTC 1h, nothing picked, en / ru / ko at 981, 1024, 1280: the hits are printed and a picture is attached per cell.
 * A REPORT, not a gate: the hits are printed and pictured for a person to read. Its positive control (run 52553157477, 29 Dec) flagged the VWAP / Open interest / Funding line at ru 981 and 1024, the line PM saw cut by the header strip; once Dev fixes that line the control no longer fires, which is why it is not asserted here. */
import { test } from '@playwright/test';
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
  } finally { await ctx.close().catch(() => undefined); }
});
