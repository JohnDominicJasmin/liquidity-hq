/* THE VISIBLE PART OF THE 2 JAN 2027 BATCH on the DEPLOYED qa site (base_url), computer and phone, dark and light (PM): Arena BTC 15m, 1h, 4h and 1W with Auto and with EMA 9/20/50/100 + MA 200; Draw Structure; the EMA ribbon switch "fewer, stricter signals"; ko and ru once; a locked coin (AERO) as Free and signed out; FAQ, Help and Learn (the words of the new EMA rule). Pictures only, composed into contact sheets (one per viewport and theme), plus two printed measures per page: sideways overflow and the title. Dispatch: ci.yml e2e=true base_url=https://liquidity-hq-qa.onrender.com spec=qa-visible-batch-2jan project=desktop. The app here talks to the REAL exchanges through Render. */
import { test, expect, type Page, type Browser } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.E2E_BASE_URL, 'hosted only: dispatch with base_url set to the deployed qa address');
test.describe.configure({ retries: 0, timeout: 1_200_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
/* PM: desktop + dark + the BTC timeframes were seen by him on 85800fd (trial account): not repeated; left are the phone, the light theme, ko and ru, a Free account and a visitor on a coin outside BTC, ETH and SOL with a strategy picked, FAQ, Help and Learn */
const SEEN = (w: number, theme: string) => w === 1280 && theme === 'dark';
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const say = (s: string) => console.log(`[VIS] ${s}`);
type Shot = { name: string; png: Buffer };
async function overflow(page: Page) { return page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); }
async function sheet(browser: Browser, shots: Shot[], cols: number, file: string, label: string, thumbW: number) {
  const ctx = await browser.newContext({ viewport: { width: cols * thumbW + 20, height: 900 } }); const page = await ctx.newPage();
  const cells = shots.map((s) => `<figure style="margin:0;width:${thumbW}px"><img style="width:${thumbW}px;display:block" src="data:image/png;base64,${s.png.toString('base64')}"><figcaption style="font:11px monospace;color:#ddd;padding:2px 0">${s.name}</figcaption></figure>`).join('');
  await page.setContent(`<body style="margin:0;background:#222;color:#ddd"><div style="font:12px monospace;padding:4px">${label}</div><div style="display:grid;grid-template-columns:repeat(${cols},${thumbW}px);gap:6px;padding:4px">${cells}</div></body>`); await page.waitForTimeout(500);
  const png = await page.screenshot({ fullPage: true }); writeFileSync(`${DIR}/${file}.png`, png); await test.info().attach(file, { body: png, contentType: 'image/png' }); await ctx.close();
}
const COMMIT = process.env.GITHUB_SHA ? 'runner' : 'local';
for (const vp of [{ w: 1280, h: 900, tag: 'desktop' }, { w: 390, h: 844, tag: 'phone' }]) for (const theme of ['dark', 'light'] as const) test(`qa site, ${vp.tag} ${vp.w} px, ${theme}`, async ({ browser }) => {
  test.skip(SEEN(vp.w, theme), 'seen by PM on 85800fd');
  const version = await (await fetch(`${process.env.E2E_BASE_URL}/api/version`)).text().catch(() => '?'); say(`site ${process.env.E2E_BASE_URL} reports ${version}`);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vp.w, height: vp.h }, theme, ...(vp.w < 500 ? { context: { hasTouch: true, isMobile: true } } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); const shots: Shot[] = []; const problems: string[] = [];
  const snapIt = async (name: string) => { await page.waitForTimeout(1500); const o = await overflow(page); if (o.sw > o.cw + 1) problems.push(`${name}: the page is ${o.sw} px wide in a ${o.cw} px window`); shots.push({ name, png: await page.screenshot() }); };
  try {
    for (const tf of ['15m', '1h', '4h', '1w']) for (const strat of ['auto', 'ema_stack'] as const) {
      await gotoSignedIn(page, `/arena?coin=btc&tf=${tf}`); await page.waitForTimeout(9000); await pickStrategy(page, 'auto').catch(() => undefined); if (strat !== 'auto') { await page.waitForTimeout(1500); await pickStrategy(page, strat).catch(() => undefined); } await page.waitForTimeout(8000); await snapIt(`btc ${tf} ${strat === 'auto' ? 'Auto' : 'EMA 9/20/50/100 + MA 200'}`);
    }
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9000); await pickStrategy(page, 'ema_stack').catch(() => undefined); await page.waitForTimeout(6000);
    const ds = page.getByRole('button', { name: /Draw Structure/i }).first(); if (await ds.count()) { await ds.click({ timeout: 6000 }).catch(() => undefined); await page.waitForTimeout(3500); } else problems.push('no Draw Structure button'); await snapIt('btc 1h EMA + Draw Structure');
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000); await pickStrategy(page, 'ema_stack').catch(() => undefined); await page.waitForTimeout(6000);
    const sw = page.getByText('EMA ribbon: fewer, stricter signals', { exact: false }).first(); if (await sw.count()) { await sw.click({ timeout: 6000 }).catch(() => undefined); await page.waitForTimeout(4000); } else problems.push('no "fewer, stricter signals" switch found'); await snapIt('btc 15m EMA + "fewer, stricter signals" on');
    if (theme === 'dark') for (const lang of ['ko', 'ru'] as const) { await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); } catch { /* private */ } }, lang); await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.evaluate((l) => { try { localStorage.setItem('lhq_lang_v1', l); } catch { /* private */ } }, lang); await page.reload(); await page.waitForTimeout(10_000); await snapIt(`btc 1h in ${lang}`); await page.evaluate(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }); }
    await gotoSignedIn(page, '/arena?coin=aero&tf=1h'); await page.waitForTimeout(9000); await snapIt('AERO 1h signed in (account A)');
    for (const path of ['/faq', '/help', '/learn']) { await gotoSignedIn(page, path); await page.waitForTimeout(5000); await snapIt(path); }
  } finally { await ctx.close().catch(() => undefined); }
  /* a locked coin as Free and signed out */
  const free = await signedInContext(browser, 'b', { viewport: { width: vp.w, height: vp.h }, theme, ...(vp.w < 500 ? { context: { hasTouch: true, isMobile: true } } : {}) }); const fp = await free.newPage();
  try { await gotoSignedIn(fp, '/arena?coin=aero&tf=1h'); await fp.waitForTimeout(9000); await pickStrategy(fp, 'ema_stack').catch(() => undefined); await fp.waitForTimeout(6000); await fp.locator('[data-testid="strategy-call-locked"]').first().waitFor({ timeout: 8000 }).catch(() => undefined); shots.push({ name: 'AERO 1h as Free (account B)', png: await fp.screenshot() }); } finally { await free.close().catch(() => undefined); }
  const out = await browser.newContext({ ...(test.info().project.use as object), viewport: { width: vp.w, height: vp.h }, colorScheme: theme, ...(vp.w < 500 ? { hasTouch: true, isMobile: true } : {}) }); const op = await out.newPage();
  try { await op.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }); await op.goto('/arena?coin=aero&tf=1h', { waitUntil: 'domcontentloaded' }); await op.waitForTimeout(10_000); await pickStrategy(op, 'ema_stack').catch(() => undefined); await op.waitForTimeout(6000); shots.push({ name: 'AERO 1h signed out with EMA picked', png: await op.screenshot() }); } finally { await out.close().catch(() => undefined); }
  const cols = vp.w < 500 ? 4 : 2; const thumb = vp.w < 500 ? 390 : 720; const per = vp.w < 500 ? 8 : 6; const n = Math.ceil(shots.length / per);
  for (let i = 0; i < n; i++) await sheet(browser, shots.slice(i * per, (i + 1) * per), cols, `qa-vis-${vp.tag}-${theme}-${i + 1}`, `qa site ${version} (${COMMIT} run), ${vp.tag} ${vp.w} px, ${theme}, part ${i + 1} of ${n}`, thumb);
  say(`${vp.tag} ${theme}: ${shots.length} pictures in ${n} sheet(s); problems: ${JSON.stringify(problems)}`); expect(problems, problems.join('\n')).toEqual([]);
});
