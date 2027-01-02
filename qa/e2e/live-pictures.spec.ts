/* LIVE PICTURES after the deploy (PM, 2 Jan 2027): full-page pictures of the public pages, signed out, read-only. 1280 and 390: the Arena (BTC) at 15m (signed out this opens 30m), 1h, 4h and 1w; the Arena with Custom pressed; /news; /pricing. Each picture waits for the chart's first drawn text (up to 40 s) so it is taken after the marks are there, and the time is printed. Files: qa/pictures/live-*.png, attached to the run as an artifact.
 * Read-only by construction: GET navigation and one tap on the local strategy row (Custom), which changes nothing on the server. The registry entry lives in qa/prod-readonly.ts. */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { textRecorderInit } from './_textRecorder';
test.skip(!process.env.E2E_BASE_URL, 'hosted only: dispatch with base_url set');
test.describe.configure({ retries: 0, timeout: 600_000, mode: 'serial' });
const say = (s: string) => console.log(`[PIC] ${s}`);
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const BASE = (process.env.E2E_BASE_URL ?? '').replace(/\/$/, '');
const problems: string[] = [];
type Texts = Map<string, { text: string }>;
const drawn = (page: Page) => page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Texts }).__lhqTexts; return m ? m.size : 0; });
async function shot(page: Page, name: string, testInfo: import('@playwright/test').TestInfo) { const png = await page.screenshot({ fullPage: true }); writeFileSync(`${DIR}/live-${name}.png`, png); await testInfo.attach(`live-${name}`, { body: png, contentType: 'image/png' }); say(`picture live-${name}.png ${png.length} bytes`); }
for (const vp of [{ w: 1280, h: 900, phone: false }, { w: 390, h: 844, phone: true }]) test(`pictures at ${vp.w}`, async ({ browser }, testInfo) => {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, baseURL: BASE, colorScheme: 'dark', ...(vp.phone ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }); await ctx.addInitScript(textRecorderInit);
  const page = await ctx.newPage();
  try {
    for (const tf of ['15m', '1h', '4h', '1w']) {
      const t0 = Date.now(); const r = await page.goto(`/arena?coin=btc&tf=${tf}`, { waitUntil: 'domcontentloaded', timeout: 60_000 }); if ((r?.status() ?? 0) !== 200) { problems.push(`${vp.w} ${tf}: HTTP ${r?.status()}`); continue; }
      let n = 0; while (!n && Date.now() - t0 < 40_000) { await page.waitForTimeout(1000); n = await drawn(page); } say(`${vp.w} arena ${tf === '15m' ? '15m (signed out: 30m)' : tf}: first drawn text after ${n ? Math.round((Date.now() - t0) / 1000) + ' s' : 'NEVER (40 s)'}`); await page.waitForTimeout(4000);
      await shot(page, `arena-${tf === '15m' ? '15m-as-30m' : tf}-${vp.w}`, testInfo);
    }
    await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded', timeout: 60_000 }); await page.waitForTimeout(12_000);
    const custom = page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy="custom"]').first();
    if (await custom.isEnabled({ timeout: 1000 }).catch(() => false)) { await custom.click({ timeout: 8000 }).catch(() => problems.push(`${vp.w}: Custom could not be tapped`)); await page.waitForTimeout(3000); await shot(page, `arena-custom-${vp.w}`, testInfo); } else problems.push(`${vp.w}: the Custom button is not enabled`);
    for (const [path, name] of [['/news', 'news'], ['/pricing', 'pricing']] as const) { const r = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 60_000 }); await page.waitForTimeout(10_000); if ((r?.status() ?? 0) >= 400) problems.push(`${vp.w} ${path}: HTTP ${r?.status()}`); await shot(page, `${name}-${vp.w}`, testInfo); const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); say(`${vp.w} ${path}: width ${o.sw}/${o.cw}`); if (o.sw > o.cw + 1) problems.push(`${vp.w} ${path}: sideways scroll ${o.sw}/${o.cw}`); }
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT', async () => { say(`problems: ${JSON.stringify(problems)}`); expect(problems, problems.join('\n')).toEqual([]); });
