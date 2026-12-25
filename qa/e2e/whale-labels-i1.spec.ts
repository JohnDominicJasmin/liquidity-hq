import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { answerAccountLanguage } from './_shippedLabels';

/* ROW 65 AND 66, THE PHONE CHECK (PM, 25 Dec, #3614): the whale feed on /liq says how many minutes its totals cover ("Whale buys (last N min)") until a full hour has been read. The labels are longer than before, so they must fit on a phone in all four languages. A stand-in feed sends a few whale trades; then at 390 and 1280 in en, ko, zh and ru every stat label must lie inside the page and not be cut (scrollWidth within clientWidth), the page must not scroll sideways, and a picture is attached.
 * Pro fixture A on a runner build, dispatch-only. Nothing is sent anywhere: the exchange sockets are stood in. */
test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL or QA_SWEEP');
test.describe.configure({ retries: 0, timeout: 180_000 });

const trade = (s: string, p: number, q: number, m: boolean) => JSON.stringify({ stream: `${s.toLowerCase()}@aggTrade`, data: { e: 'aggTrade', s, p: String(p), q: String(q), m, T: Date.now() } });
const LOCALES: Array<['en' | 'ko' | 'zh' | 'ru', string]> = [['en', ''], ['ko', '한국어'], ['zh', '中文'], ['ru', 'Русский']];

for (const w of [390, 1280]) for (const [loc] of LOCALES) test(`WHALE labels ${w} px ${loc}: the longer labels fit`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: w === 390 ? 844 : 900 }, theme: 'dark', context: w === 390 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* storage may be blocked */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  if (loc !== 'en') await answerAccountLanguage(page, loc);
  /* the Binance streams of /liq: answer with a few whale trades over $50K a moment after the socket opens */
  await page.routeWebSocket(/binance\.com/, (ws) => { setTimeout(() => { for (const [s, p, q, m] of [['BTCUSDT', 90000, 3, false], ['ETHUSDT', 3300, 120, true], ['SOLUSDT', 190, 900, false]] as Array<[string, number, number, boolean]>) ws.send(trade(s, p, q, m)); }, 1500); });
  try {
    await gotoSignedIn(page, '/liq'); await page.waitForTimeout(12_000);
    const labels = page.locator('.wf-stat-lbl'); const n = await labels.count();
    const read = await labels.evaluateAll((els, vw) => els.map((e) => { const r = (e as HTMLElement).getBoundingClientRect(); const h = e as HTMLElement; return { text: (h.innerText || '').trim(), left: Math.round(r.left), right: Math.round(r.right), cut: h.scrollWidth > h.clientWidth + 1, outside: r.left < -0.5 || r.right > vw + 0.5 }; }), w);
    const side = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    await test.info().attach(`whale-labels-${w}-${loc}`, { body: await (page.locator('.wf-stat').first().locator('xpath=ancestor::*[contains(@class,"wf") or self::section or self::div][1]').screenshot().catch(async () => page.screenshot())), contentType: 'image/png' });
    console.log(`[WHALE] ${w} ${loc}: ${JSON.stringify(read)}; page scrollWidth ${side.sw}/${side.iw}`);
    expect(n, 'CONTROL: the whale stat labels are not on /liq').toBeGreaterThanOrEqual(3);
    const bad = read.filter((r) => r.cut || r.outside).map((r) => `"${r.text}" (${r.left}..${r.right}${r.cut ? ', cut' : ''}${r.outside ? ', outside the page' : ''})`);
    expect(bad, `labels that do not fit at ${w} px in ${loc}`).toEqual([]);
    expect(side.sw, 'the page scrolls sideways').toBeLessThanOrEqual(side.iw + 1);
  } finally { await ctx.close().catch(() => {}); }
});
