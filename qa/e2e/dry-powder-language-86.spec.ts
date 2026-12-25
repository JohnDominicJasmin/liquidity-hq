import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { answerAccountLanguage } from './_shippedLabels';

/* BUG LIST ROW 86 (Dry Powder in English). The card on /research read in the language of its FIRST render (fetchData is a useCallback with an empty dependency list) and the saved copy (lhq_dry_powder, 4 hours) carries no language. With ENGLISH saved and ko, zh or ru chosen, the card must ask the server for the chosen language and show it, not show the saved English.
 * Pro fixture A on a runner build, dispatch-only. The two /api/dry-powder answers are stood in (nothing paid is called): the figures, and a text whose three parts name the language asked for, so the page can be told apart. */
test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL or QA_SWEEP');
test.describe.configure({ retries: 0, timeout: 180_000 });

const NUMBERS = { current: 300e9, prev30: 290e9, prev90: 270e9, series: Array.from({ length: 30 }, (_, i) => 280e9 + i * 1e9), from: '2026-12-01' };
const SAVED_EN = { ts: 0, data: { current: 300e9, prev30: 290e9, prev90: 270e9, series: NUMBERS.series, signal: 'SAVED-EN-SIGNAL', narrative: 'SAVED-EN-NARRATIVE', keyLevel: 'SAVED-EN-KEYLEVEL', analysis: 'ready', from: '2026-12-01' } };

async function run(browser: import('@playwright/test').Browser, loc: 'en' | 'ko' | 'zh' | 'ru', withSavedEnglish: boolean, switchTo?: 'ko') {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript((saved: { ts: number; data: unknown } | null) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (saved) localStorage.setItem('lhq_dry_powder', JSON.stringify({ ...saved, ts: Date.now() })); } catch { /* storage may be blocked */ } }, withSavedEnglish ? SAVED_EN : null);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  const asked: string[] = [];
  if (loc !== 'en') await answerAccountLanguage(page, loc);   // the account's saved language arrives with the settings read, after the first render: the real order
  await page.route(/\/api\/dry-powder/, async (r) => {
    const u = new URL(r.request().url());
    if (u.searchParams.get('part') === 'numbers') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NUMBERS) });
    const l = u.searchParams.get('locale') ?? 'none'; asked.push(l);
    if (switchTo && l === 'en') await new Promise((res) => setTimeout(res, 9_000));   // the ENGLISH answer is late: it arrives after the switch and must be dropped
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ analysis: `SIGNAL: SIG-${l}\nNARRATIVE: NARR-${l}\nKEY_LEVEL: KEY-${l}`, from: '2026-12-01' }) });
  });
  try {
    await gotoSignedIn(page, '/research'); await page.waitForTimeout(switchTo ? 5_000 : 12_000);
    if (switchTo) { await page.locator('.lang-nav-btn').first().click(); await page.locator('.lang-nav-item', { hasText: '한국어' }).first().click(); await page.waitForTimeout(16_000); }
    const text = await page.evaluate(() => document.body.innerText);
    return { asked, text };
  } finally { await ctx.close().catch(() => {}); }
}

test('ROW 86 control: the stand-in works (the card asks, and shows what it was answered)', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const r = await run(browser, 'en', false);
  console.log(`[ROW86] control en, no saved copy: asked ${JSON.stringify(r.asked)}; shows NARR-en ${r.text.includes('NARR-en')}`);
  expect(r.asked, 'CONTROL: the stand-in was never asked for the text').toContain('en'); expect(r.text, 'CONTROL: the stand-in text is not on the page').toContain('NARR-en');
});
test('ROW 86 ko, no saved copy: the account\'s language arrives after the first render and the card asks for it', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const r = await run(browser, 'ko', false);
  console.log(`[ROW86] ko, no saved copy: asked ${JSON.stringify(r.asked)}; shows NARR-ko ${r.text.includes('NARR-ko')}`);
  expect(r.asked, 'the card asked only in the language of its first render').toContain('ko'); expect(r.text, 'the card does not show the ko text').toContain('NARR-ko');
});
test('ROW 86 switch: English is shown, ko is picked in the menu, the card asks again, and the late English answer is dropped', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const r = await run(browser, 'en', false, 'ko');
  console.log(`[ROW86] switch en to ko: asked ${JSON.stringify(r.asked)}; shows NARR-ko ${r.text.includes('NARR-ko')}; shows NARR-en ${r.text.includes('NARR-en')}`);
  expect(r.asked, 'after the switch the card did not ask for ko').toContain('ko'); expect(r.text, 'the card does not show the ko text after the switch').toContain('NARR-ko'); expect(r.text, 'the late English answer replaced the Korean text').not.toContain('NARR-en');
});
for (const loc of ['ko', 'zh', 'ru'] as const) test(`ROW 86 ${loc}: English saved, ${loc} chosen: the card asks for ${loc} and shows ${loc}`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const r = await run(browser, loc, true);
  const shownSaved = r.text.includes('SAVED-EN-NARRATIVE'), shownChosen = r.text.includes(`NARR-${loc}`);
  console.log(`[ROW86] ${loc}, English saved: asked ${JSON.stringify(r.asked)}; shows the saved English ${shownSaved}; shows ${loc} ${shownChosen}`);
  expect(r.asked, `the card never asked the server for ${loc}`).toContain(loc);
  expect(shownSaved, 'the card shows the saved English text on a page in another language').toBe(false);
  expect(shownChosen, `the card does not show the ${loc} text`).toBe(true);
});
