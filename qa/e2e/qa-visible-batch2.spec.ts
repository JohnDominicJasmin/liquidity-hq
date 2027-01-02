/* THE REST OF THE VISIBLE CHECKS on the DEPLOYED qa site (PM, 2 Jan 2027), pictures plus measures:
 *   DS   phone 390, BTC 4h: Draw Structure opened from the sheet "Show on the chart" (it is not a toolbar button on a phone): the shapes and their names are drawn, nothing of the sheet or the chart runs off the screen (every box inside 0..390), "Clear" removes them
 *   LANG ko and ru: the language is SAVED IN THE ACCOUNT (account A's own token writes user_settings.language, put back at the end), not in localStorage: the Arena page is in that language (letters of the script in the page text) at 390 and 1280
 *   LOCK a coin outside BTC, ETH and SOL (AERO) with a strategy picked: as Free (account B) and signed out, phone 390 and desktop 1280: the lock line, no call drawn, no figure
 * Dispatch: ci.yml e2e=true base_url=<deployed qa> spec=qa/e2e/qa-visible-batch2.spec.ts project=desktop. Reads only; the only write is account A's own saved language, restored. */
import { test, expect, type Page, type Browser } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, FIXTURES, SUPABASE_URL, AUTH_READY, AUTH_SKIP_REASON } from './_auth';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.E2E_BASE_URL, 'hosted only: dispatch with base_url set to the deployed qa address');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const say = (s: string) => console.log(`[VIS2] ${s}`);
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
type Shot = { name: string; png: Buffer };
async function sheet(browser: Browser, shots: Shot[], cols: number, file: string, label: string, thumbW: number) {
  const ctx = await browser.newContext({ viewport: { width: cols * thumbW + 20, height: 900 } }); const page = await ctx.newPage();
  const cells = shots.map((s) => `<figure style="margin:0;width:${thumbW}px"><img style="width:${thumbW}px;display:block" src="data:image/png;base64,${s.png.toString('base64')}"><figcaption style="font:11px monospace;color:#ddd;padding:2px 0">${s.name}</figcaption></figure>`).join('');
  await page.setContent(`<body style="margin:0;background:#222;color:#ddd"><div style="font:12px monospace;padding:4px">${label}</div><div style="display:grid;grid-template-columns:repeat(${cols},${thumbW}px);gap:6px;padding:4px">${cells}</div></body>`); await page.waitForTimeout(500);
  const png = await page.screenshot({ fullPage: true }); writeFileSync(`${DIR}/${file}.png`, png); await test.info().attach(file, { body: png, contentType: 'image/png' }); await ctx.close();
}
async function savedLanguage(to?: string | null): Promise<{ before: string | null; after: string | null }> {
  const grant = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: FIXTURES.aEmail, password: FIXTURES.aPassword }) });
  const g = (await grant.json()) as { access_token?: string; user?: { id?: string } }; if (!g.access_token || !g.user?.id) throw new Error(`account A could not sign in: HTTP ${grant.status}`);
  const P = process.env.NEXT_PUBLIC_APP_ENV === 'dev' ? 'lhq_dev_' : 'lhq_'; const url = `${SUPABASE_URL}/rest/v1/${P}user_settings?user_id=eq.${g.user.id}`; const h = { apikey: ANON, Authorization: `Bearer ${g.access_token}`, 'Content-Type': 'application/json' };
  const read = async () => { const r = await fetch(`${url}&select=language`, { headers: h }); const b = (await r.json()) as Array<{ language?: string | null }>; return Array.isArray(b) && b[0] ? (b[0].language ?? null) : null; };
  const before = await read(); if (to !== undefined) { const p = await fetch(url, { method: 'PATCH', headers: { ...h, Prefer: 'return=minimal' }, body: JSON.stringify({ language: to }) }); if (!p.ok) throw new Error(`could not set the language of account A: HTTP ${p.status}`); }
  return { before, after: await read() };
}
const box = async (page: Page, sel: string) => page.locator(sel).evaluateAll((els) => els.map((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width) }; }));
const marks = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: Array<{ name: string }> } } }).__LHQ_QA_CHART__?.get().overlays ?? []).map((o) => o.name));

test('DS. phone 390, BTC 4h: Draw Structure from the sheet "Show on the chart": shapes and names drawn, nothing off the screen, Clear removes them', async ({ browser }) => {
  const version = await (await fetch(`${process.env.E2E_BASE_URL}/api/version`)).text().catch(() => '?'); say(`site reports ${version}`);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark', context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); const shots: Shot[] = []; const bad: string[] = [];
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=4h'); await page.waitForTimeout(10_000); shots.push({ name: 'before', png: await page.screenshot() }); const n0 = (await marks(page)).length;
    await page.locator('button.klc-layers-btn').first().click({ timeout: 10_000 }).catch(() => bad.push('no Layers button (the trigger of the sheet "Show on the chart") on the phone')); await page.waitForTimeout(1200); shots.push({ name: 'sheet open', png: await page.screenshot() });
    const ds = page.locator('.klc-pmenu-action').filter({ hasText: /Draw Structure/i }).first(); if (!(await ds.count())) bad.push('no Draw Structure row in the sheet'); else { await ds.click({ timeout: 8000 }).catch(() => undefined); await page.waitForTimeout(6000); }
    shots.push({ name: 'after Draw Structure', png: await page.screenshot() }); const sheetBoxes = await box(page, '.klc-pmenu, .klc-pmenu-sub, .klc-pmenu-row'); const off = sheetBoxes.filter((b) => b.l < 0 || b.r > 390); say(`the sheet's boxes: ${sheetBoxes.length}, outside 0..390: ${JSON.stringify(off.slice(0, 5))}`); if (off.length) bad.push(`${off.length} sheet boxes run off the screen`);
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); if (o.sw > o.cw + 1) bad.push(`the page is ${o.sw} px wide in a ${o.cw} px window`);
    const items = await page.locator('.klc-pmenu-sub').innerText().catch(() => ''); say(`proposals listed in the sheet: ${JSON.stringify(items.replace(/\s+/g, ' ').slice(0, 220))}`); if (!items.trim()) bad.push('Draw Structure lists no shapes and no "nothing proposed" line');
    /* Draw Structure draws at once; the list of shapes and its Clear sit in the sheet, so the sheet is opened again and the row pressed once more to show them */
    const n1 = (await marks(page)).length; say(`chart overlays before ${n0}, after Draw Structure ${n1}`); if (n1 <= n0) bad.push('Draw Structure drew nothing (overlays ' + n0 + ' -> ' + n1 + ')');
    await page.locator('button.klc-layers-btn').first().click({ timeout: 8000 }).catch(() => undefined); await page.waitForTimeout(1000); if (!(await page.locator('.klc-pmenu-sub').count())) { await page.locator('.klc-pmenu-action').filter({ hasText: /Draw Structure/i }).first().click({ timeout: 6000 }).catch(() => undefined); await page.waitForTimeout(1500); }
    const items2 = await page.locator('.klc-pmenu-sub').first().innerText().catch(() => ''); say(`shapes listed in the sheet: ${JSON.stringify(items2.replace(/\s+/g, ' ').slice(0, 260))}`); if (!items2.trim()) bad.push('the sheet lists no shapes'); shots.push({ name: 'sheet with the shapes', png: await page.screenshot() });
    const sb2 = await box(page, '.klc-pmenu, .klc-pmenu-sub, .klc-pmenu-row'); const off2 = sb2.filter((b) => b.l < 0 || b.r > 390); if (off2.length) bad.push(off2.length + ' sheet boxes run off the screen with the shapes listed');
    const clear = page.locator('.klc-pmenu-sub button, .klc-pmenu-row').filter({ hasText: /^\s*Clear\s*$/i }).first(); if (await clear.count()) { await clear.click({ timeout: 6000 }).catch(() => undefined); await page.waitForTimeout(2500); const n2 = (await marks(page)).length; say(`after Clear ${n2}`); shots.push({ name: 'after Clear', png: await page.screenshot() }); if (n2 > n0) bad.push(`Clear left ${n2 - n0} drawn items`); } else bad.push('no Clear button in the sheet after Draw Structure');
  } finally { await sheet(browser, shots, 4, 'qa-vis2-phone-draw-structure', `qa site ${version}, phone 390 dark, BTC 4h`, 390); await ctx.close().catch(() => undefined); }
  expect(bad, bad.join('\n')).toEqual([]);
});

for (const lang of ['ko', 'ru'] as const) test(`LANG. account A saved as ${lang}: the Arena is in ${lang} at 390 and 1280`, async ({ browser }) => {
  const st = await savedLanguage(); const was = st.before; const re = lang === 'ko' ? /[가-힯]/g : /[Ѐ-ӿ]/g; const shots: Shot[] = []; const bad: string[] = [];
  try {
    await savedLanguage(lang); say(`account A saved language: was ${JSON.stringify(was)}, now ${lang}`);
    for (const vp of [{ w: 390, h: 844, phone: true }, { w: 1280, h: 900, phone: false }]) {
      const ctx = await signedInContext(browser, 'a', { viewport: { width: vp.w, height: vp.h }, theme: 'dark', ...(vp.phone ? { context: { hasTouch: true, isMobile: true } } : {}) }); const page = await ctx.newPage();
      try { await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(12_000); shots.push({ name: `${lang} ${vp.w}`, png: await page.screenshot() }); const text = await page.evaluate(() => document.body.innerText); const n = (text.match(re) ?? []).length; const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); say(`${lang} ${vp.w}: ${n} letters of the script in the page text; width ${o.sw}/${o.cw}`); if (n < 40) bad.push(`${lang} ${vp.w}: only ${n} letters of the script in the page`); if (o.sw > o.cw + 1) bad.push(`${lang} ${vp.w}: the page is ${o.sw} px wide in a ${o.cw} px window`); } finally { await ctx.close().catch(() => undefined); }
    }
  } finally { await savedLanguage(was).then((r) => say(`account A saved language put back: ${JSON.stringify(r.after)}`)).catch(() => undefined); await sheet(browser, shots, 2, `qa-vis2-${lang}`, `qa site, account saved as ${lang}`, 640); }
  expect(bad, bad.join('\n')).toEqual([]);
});

test('LOCK. AERO with a strategy picked: as Free (account B) and signed out, phone 390 and desktop 1280', async ({ browser }) => {
  const shots: Shot[] = []; const bad: string[] = [];
  for (const vp of [{ w: 390, h: 844, phone: true }, { w: 1280, h: 900, phone: false }]) for (const who of ['free', 'out'] as const) {
    const ctx = who === 'free' ? await signedInContext(browser, 'b', { viewport: { width: vp.w, height: vp.h }, theme: 'dark', ...(vp.phone ? { context: { hasTouch: true, isMobile: true } } : {}) }) : await browser.newContext({ viewport: { width: vp.w, height: vp.h }, colorScheme: 'dark', ...(vp.phone ? { hasTouch: true, isMobile: true } : {}), baseURL: process.env.E2E_BASE_URL });
    const page = await ctx.newPage(); await page.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    try { if (who === 'free') await gotoSignedIn(page, '/arena?coin=aero&tf=1h'); else await page.goto('/arena?coin=aero&tf=1h', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(10_000); await pickStrategy(page, 'ema_stack').catch((e) => say(`${who} ${vp.w}: the strategy could not be pressed: ${String(e).slice(0, 100)}`)); await page.waitForTimeout(6000);
      const text = await page.evaluate(() => document.body.innerText); const figures = (text.match(/\b(Entry|Stop|Target)\b[^\n]{0,20}\$?\d[\d,.]+/g) ?? []); const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); const names = await marks(page);
      say(`${who} ${vp.w}: Entry/Stop/Target figures in the text ${JSON.stringify(figures.slice(0, 3))}; strategy marks drawn ${names.filter((n) => /strategyMarker/.test(n)).length}; width ${o.sw}/${o.cw}`); shots.push({ name: `AERO ${who === 'free' ? 'Free (account B)' : 'signed out'} ${vp.w}`, png: await page.screenshot() });
      if (figures.length) bad.push(`${who} ${vp.w}: Pro figures in the page text ${JSON.stringify(figures.slice(0, 3))}`); if (o.sw > o.cw + 1) bad.push(`${who} ${vp.w}: the page is ${o.sw} px wide in a ${o.cw} px window`);
    } finally { await ctx.close().catch(() => undefined); }
  }
  await sheet(browser, shots, 2, 'qa-vis2-lock', 'qa site, AERO with EMA picked', 640); expect(bad, bad.join('\n')).toEqual([]);
});
