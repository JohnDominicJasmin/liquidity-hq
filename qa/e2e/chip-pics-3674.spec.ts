/* #3674 (row 230): the factor chip under the Arena's AI read says "CVD divergence", not "Whale CVD". The AI is a stand-in (a fixed read), the chip itself is computed by the page from its own data; the runner's candles are shaped by QA_CVD_CASES so the chip's VALUE is the same on dev and on the PR head.
 * BTC and PEPE, 390 and 1280, dark and light, English. Prints "[CHIP3674] ..."; the chip row goes into the report. On the PR head (migration 20261228c exists) the chip says "CVD divergence" and never "Whale"; on dev it says "Whale CVD".
 * Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
const say = (s: string) => console.log(`[CHIP3674] ${s}`);
const AFTER = existsSync('supabase/migrations/20261228c_labels_cvd_chip_name.sql');
const INIT = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
function readBody(price: number) {
  return { usage: { quick_used: 1, quick_limit: 50, deep_used: 0, deep_limit: 20 }, result: { signal: 'BULLISH', confidence: 62, entryLow: null, entryHigh: null, tp: null, sl: null, levels: [], fixedLevels: { below: Math.round(price * 0.99), above: Math.round(price * 1.01) }, chartAnalysis: 'fixture analysis', patterns: [], reasoning: 'fixture reasoning', catalysts: [], waitFor: 'fixture', bias: 'NEUTRAL', raidSetup: null, summary: 'fixture' } };
}
async function quickRead(page: Page) {
  await page.route('**/api/grok**', async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: { quick_used: 0, quick_limit: 50, deep_used: 0, deep_limit: 20 } }) }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(readBody(65_000)) })));
}
for (const [w, h] of [[390, 844], [1280, 900]] as const) for (const theme of ['dark', 'light'] as const) for (const coin of ['btc', 'pepe'] as const) test(`CHIP ${coin} ${w} ${theme}: ${AFTER ? 'PR head' : 'dev'}`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme }); await ctx.addInitScript(INIT);
  const page = await ctx.newPage(); await installPaidAiFence(page); await quickRead(page);
  try {
    await gotoSignedIn(page, `/arena?coin=${coin}&tf=1h`); await page.waitForTimeout(14_000);
    const sig = page.getByRole('tab', { name: /^Signals$/ }).or(page.getByText(/^Signals$/)).first(); if (await sig.count()) { await sig.click({ timeout: 8_000 }).catch(() => undefined); await page.waitForTimeout(2_500); }
    await page.locator('button.arena-quick-btn').first().click({ timeout: 10_000 }).catch(() => undefined); await page.waitForSelector('.av-fchip', { timeout: 25_000 }).catch(() => undefined); await page.waitForTimeout(1_500);
    const info = await page.evaluate(() => { const els = [...document.querySelectorAll('.av-fchip')] as HTMLElement[]; if (!els.length) return null; els[0].scrollIntoView({ block: 'center' }); const rs = els.map((e) => e.getBoundingClientRect()); const x0 = Math.min(...rs.map((r) => r.left)), y0 = Math.min(...rs.map((r) => r.top)), x1 = Math.max(...rs.map((r) => r.right)), y1 = Math.max(...rs.map((r) => r.bottom)); return { chips: els.map((e) => ({ text: (e.innerText || '').replace(/\s+/g, ' ').trim(), cut: e.scrollWidth > e.clientWidth + 1, h: Math.round(e.getBoundingClientRect().height) })), box: { x: Math.max(0, x0 - 12), y: Math.max(0, y0 - 40), width: Math.min(window.innerWidth, x1 - x0 + 24), height: y1 - y0 + 80 } }; });
    expect(info, 'CONTROL: the chip row is drawn').not.toBeNull();
    const cvd = info!.chips.find((c) => /CVD/i.test(c.text)); say(`${coin} ${w} ${theme} ${AFTER ? 'PR head' : 'dev'}: chips ${JSON.stringify(info!.chips.map((c) => c.text))}; the CVD chip ${JSON.stringify(cvd)}`);
    await page.waitForTimeout(400); await test.info().attach(`chip-${AFTER ? 'after' : 'before'}-${coin}-${w}-${theme}`, { body: await page.screenshot({ clip: info!.box }), contentType: 'image/png' });
    expect(cvd, 'the CVD chip is drawn').toBeTruthy(); expect(cvd!.cut, 'the chip word is whole').toBe(false);
    if (AFTER) { expect(cvd!.text, 'the chip says CVD divergence').toMatch(/CVD divergence/); expect(cvd!.text, 'and never Whale').not.toMatch(/whale/i); } else expect(cvd!.text, 'dev still says Whale CVD').toMatch(/Whale CVD/);
  } finally { await ctx.close().catch(() => {}); }
});
