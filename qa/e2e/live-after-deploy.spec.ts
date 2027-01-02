/* THE FIVE-MINUTE LIVE CHECK AFTER A DEPLOY (PM, 2 Jan 2027): read-only, SIGNED OUT, nothing saved, no paid button, no sign-in. One command starts it (fullrun/live-after-deploy.sh). On a deployed address (E2E_BASE_URL), 1280 and 390:
 *   V0 THE COMMIT: /api/version reports the commit the branch it serves should be at (main for the live site, qa for the test site): read from the public GitHub API, 7 characters
 *   V1 BTC 15m, 1h, 4h and 1W show Buy and Sell marks WITH their words (the chart's drawn texts are read from the recorder; the count of Buy and of Sell words is printed per time frame)
 *   V2 THE STRATEGY ROW signed out: Custom is ENABLED once the page has settled (disabled only while the plan/settings are read); a tap shows Custom in the row, the strip and the panel note; a tap on Let the read choose brings all back to Auto (nothing saved: signed out)
 *   V3 NEWS starts with a market story: /news shows stories, the first three titles are printed and the first is not empty
 *   V4 /pricing answers 200 and names the two prices of the page (printed)
 *   V5 (its own spec, live-faq-words: run after the label file is on the database) the FAQ holds the new rule's words in en, ko, zh and ru, read where they are VISIBLE (every folded answer is opened first)
 *   V6 NO SIDEWAYS SCROLL (scrollWidth against the window) and NO CONSOLE ERROR or uncaught page error on every page visited, at both widths
 * Read-only by construction: GET navigation and two taps on the local strategy row. The registry entry lives in qa/prod-readonly.ts. */
import { execFileSync } from 'node:child_process';
import { test, expect, type Page } from '@playwright/test';
import { readFileSync, existsSync } from 'node:fs';
import { textRecorderInit } from './_textRecorder';

test.skip(!process.env.E2E_BASE_URL, 'hosted only: dispatch with base_url set');
test.describe.configure({ retries: 0, timeout: 600_000, mode: 'serial' });
const say = (s: string) => console.log(`[LIVE] ${s}`);
const BASE = (process.env.E2E_BASE_URL ?? '').replace(/\/$/, ''); const isTestSite = /onrender\.com/.test(BASE);
const PHRASES: Record<string, string> = existsSync('qa/live-faq-phrases.json') ? (JSON.parse(readFileSync('qa/live-faq-phrases.json', 'utf8')) as Record<string, string>) : {};
const problems: string[] = [];
type Texts = Map<string, { text: string }>;
const words = (page: Page) => page.evaluate(() => { const m = (window as unknown as { __lhqTexts?: Texts }).__lhqTexts; return m ? [...m.values()].map((d) => d.text.trim()) : []; });
async function visit(page: Page, path: string, wait = 8000): Promise<number> { const r = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 60_000 }); await page.waitForTimeout(wait); return r?.status() ?? 0; }
async function audit(page: Page, label: string) { const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); if (o.sw > o.cw + 1) problems.push(`${label}: the page is ${o.sw} px wide in a ${o.cw} px window`); }
const EXCHANGE_NOISE = /wss?:\/\/(stream|fstream|stream-futures|ws)\.(binance|bybit)|status of (451|403)|Failed to load resource.*(binance|bybit|okx)/i;   /* the runner sits in a region the exchanges refuse: their socket and REST refusals are printed as a count, never as a fault of the site */
function watch(page: Page, label: string) { const errs: string[] = []; let noise = 0; page.on('console', (m) => { if (m.type() === 'error') { if (EXCHANGE_NOISE.test(m.text())) noise += 1; else errs.push(m.text().slice(0, 160)); } }); page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 160))); return () => { if (errs.length) problems.push(`${label}: ${errs.length} console errors, first: ${JSON.stringify(errs.slice(0, 2))}`); say(`${label}: console errors ${errs.length} (plus ${noise} exchange refusals from the runner's region, not counted)`); }; }

test('V0. the commit', async ({ request }) => {
  const v = (await (await request.get(`${BASE}/api/version`)).json()) as { commit?: string; branch?: string }; const branch = isTestSite ? 'qa' : 'main';
  /* the branch head by git ls-remote, not by the API: the runner's API answer can be a rate limit without a token (2 Jan 2027: it stopped V0) */ const gh = { sha: (() => { try { return execFileSync('git', ['ls-remote', 'https://github.com/JohnDominicJasmin/liquidity-hq.git', `refs/heads/${branch}`], { encoding: 'utf8', timeout: 30_000 }).split(/\s/)[0] || undefined; } catch { return undefined; } })() } as { sha?: string };
  say(`V0 ${BASE} serves ${JSON.stringify(v)}; ${branch} on GitHub is ${gh.sha?.slice(0, 7)}`); expect(gh.sha, 'CONTROL: the GitHub answer was read').toBeTruthy(); expect(v.commit?.slice(0, 7), `the site serves the head of ${branch}`).toBe(gh.sha!.slice(0, 7));
});
for (const vp of [{ w: 1280, h: 900, phone: false }, { w: 390, h: 844, phone: true }]) test(`V1-V6 at ${vp.w}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, baseURL: BASE, colorScheme: 'dark', ...(vp.phone ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }); await ctx.addInitScript(textRecorderInit);
  const page = await ctx.newPage(); const done = watch(page, `width ${vp.w}`);
  try {
    for (const tf of ['15m', '1h', '4h', '1w']) { const st = await visit(page, `/arena?coin=btc&tf=${tf}`, 12_000); if (tf === '15m') { /* A CLOSED DOOR MUST NOT LOOK LIKE A PRODUCT FAULT (PM, 2 Jan): the first answer must be 200 and the strategy row in the page within 30 s; otherwise stop at once */ if (st !== 200) throw new Error(`the page did not open (HTTP ${st})`); await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]').first().waitFor({ timeout: 30_000 }).catch(() => { throw new Error('the page did not open (HTTP 200 but the strategy row is not in the page after 30 s)'); }); } const w = await words(page); const buy = w.filter((t) => /^Buy\b/.test(t)).length, sell = w.filter((t) => /^Sell\b/.test(t)).length; say(`V1 ${vp.w} BTC ${tf}: Buy words ${buy}, Sell words ${sell}`); if (buy + sell < 1 && !vp.phone) problems.push(`V1 ${vp.w} BTC ${tf}: no Buy or Sell word on the chart`);   /* at 390 the words are printed only: the hard phone proof is marks-visible-3800 */ await audit(page, `V6 ${vp.w} /arena ${tf}`); }
    await visit(page, '/arena?coin=btc&tf=1h', 10_000);
    const row = (id: string) => page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${id}"]`).first(); const strip = async () => ((await page.locator('[data-verdict="strategy"] .arena-verdict-text').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
    /* V2 (PM, 2 Jan, corrected): signed out, Custom is ENABLED once the page has settled (the row is disabled only while the plan or the settings are still being read); a tap shows Custom in the row, the top strip and (wide layout) the panel's Custom note; a tap on Let the read choose brings all back to Auto. Still disabled after the page has settled = RED. */
    const custom = row('custom'); const auto = row('auto'); let waited = 0; while (waited < 25_000 && (await custom.isDisabled({ timeout: 1000 }).catch(() => true))) { await page.waitForTimeout(1000); waited += 1000; }
    const disabled = await custom.isDisabled({ timeout: 1000 }).catch(() => true); say(`V2 ${vp.w}: the Custom button is ${disabled ? 'STILL DISABLED after ' + waited / 1000 + ' s' : 'enabled after ' + waited / 1000 + ' s'}`);
    if (disabled) problems.push(`V2 ${vp.w}: the Custom button is still disabled ${waited / 1000} s after the page settled (signed out)`); else {
      await custom.scrollIntoViewIfNeeded(); await custom.click(); await page.waitForTimeout(2500); const c1 = { row: await custom.getAttribute('aria-pressed'), strip: await strip(), note: vp.phone ? '(phone: the panel is a tab)' : (((await page.locator('[data-testid="strategy-no-pick-note"]').first().innerText().catch(() => '')) || '').slice(0, 40)) };
      say(`V2 ${vp.w} after a tap on Custom: row pressed ${c1.row}, strip ${JSON.stringify(c1.strip)}, panel note ${JSON.stringify(c1.note)}`); if (c1.row !== 'true' || c1.strip !== 'Custom') problems.push(`V2 ${vp.w}: after a tap on Custom the row says ${c1.row} and the strip ${JSON.stringify(c1.strip)}`); if (!vp.phone && !/^Custom/.test(c1.note)) problems.push(`V2 ${vp.w}: the panel note is not the Custom note (${JSON.stringify(c1.note)})`);
      await auto.scrollIntoViewIfNeeded(); await auto.click(); await page.waitForTimeout(2500); const c2 = { row: await auto.getAttribute('aria-pressed'), strip: await strip() }; say(`V2 ${vp.w} back on Let the read choose: row pressed ${c2.row}, strip ${JSON.stringify(c2.strip)}`); if (c2.row !== 'true' || c2.strip !== 'Auto') problems.push(`V2 ${vp.w}: back on Auto the row says ${c2.row} and the strip ${JSON.stringify(c2.strip)}`);
    }
    await visit(page, '/news', 10_000); const cards = await page.locator('[class*="nc"]').evaluateAll((els) => els.map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim().slice(0, 100)).filter((t) => t.length > 20)); say(`V3 ${vp.w} news: ${cards.length} story-like blocks; first three: ${JSON.stringify(cards.slice(0, 3))}`); if (!cards.length) problems.push(`V3 ${vp.w}: News shows no story`); const tagged = cards.slice(0, 12).filter((c) => /Bullish|Bearish/.test(c) && /Geopolitical/i.test(c)); say(`V3 ${vp.w} news: stories of the first 12 with a Bullish/Bearish word AND a Geopolitical category: ${tagged.length}`); if (tagged.length) problems.push(`V3 ${vp.w}: a Geopolitical story carries Bullish/Bearish (${JSON.stringify(tagged[0].slice(0, 80))}); the release says the word shows only on a story about the market or a coin`); await audit(page, `V6 ${vp.w} /news`);
    const pr = await page.request.get('/pricing'); await visit(page, '/pricing', 6000); const pt = await page.evaluate(() => document.body.innerText); say(`V4 ${vp.w} /pricing HTTP ${pr.status()}, prices in the text: ${JSON.stringify((pt.match(/\$\d+/g) ?? []).slice(0, 6))}`); if (pr.status() !== 200) problems.push(`V4 ${vp.w}: /pricing answers ${pr.status()}`); await audit(page, `V6 ${vp.w} /pricing`);
  } finally { done(); await ctx.close().catch(() => undefined); }
});
test('RESULT', async () => { say(`problems: ${JSON.stringify(problems)}`); expect(problems, problems.join('\n')).toEqual([]); });
