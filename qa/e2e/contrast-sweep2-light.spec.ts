/* THE CONTRAST SWEEP, SECOND VERSION (row 390, PM 2 Jan 2027): the light theme on the RUNNER'S OWN BUILD (local database). Every text that is SHOWN and under its limit (4.5:1; 3:1 for text of 24 px or 18.66 px bold), once per text and place, with the element's selector, test id, ratio, ink, ground, font size and weight, and where it was seen (route @ width @ who). Three parts: PUBLIC pages signed out (1280 and 390), then PRO (fixture A) and FREE (fixture B) signed in on Dashboard, Arena (the EMA strategy picked, a read on the page), Alerts, Settings and Journal. Read-only: GET navigation, one strategy pick in the test's own accounts; nothing else is clicked. The last block of the log is the list that goes to Dev in one piece. Proves no unit test. */
import { test, expect } from '@playwright/test';
import { sweepPage2, type Measured2 } from './_contrast2';
import { AUTH_READY, signedInContext, gotoSignedIn, pickStrategy } from './_auth';
test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 1_200_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[SWEEP2] ${s}`);
const THEME = 'light' as 'dark' | 'light'; const BASE = () => String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000');
const PUBLIC = ['/', '/news', '/briefing', '/pricing', '/faq', '/help', '/learn', '/changelog', '/about', '/login', '/markets', '/funding', '/liq', '/scanner', '/calc', '/playbook', '/econ-calendar', '/research', '/upgrade', '/disclaimer', '/security', '/status', '/accessibility', '/terms', '/privacy', '/refund'];
const SIGNED = ['/dashboard', '/arena?coin=btc&tf=1h', '/alerts', '/settings', '/journal'];
const all: Array<Measured2 & { where: string }> = []; const skipped: string[] = [];
const run = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as { __sweep2: () => Measured2[] }).__sweep2());
const INIT = `window.__sweep2 = ${sweepPage2.toString()};`;
for (const width of [1280, 390]) test(`public, signed out, ${THEME} ${width}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, baseURL: BASE(), colorScheme: THEME, ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript({ content: INIT }); await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq-design-mode', 'terminal'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }, THEME);
  const page = await ctx.newPage(); page.setDefaultTimeout(10_000);
  try {
    for (const route of PUBLIC) {
      try { const r = await page.goto(route, { waitUntil: 'domcontentloaded', timeout: 45_000 }); const st = r?.status() ?? 0; if (st >= 400) { skipped.push(`${route} ${width}: HTTP ${st}`); continue; } await page.waitForTimeout(6000); const found = await run(page); say(`out ${THEME} ${width} ${route}: ${found.length} text(s) under the limit`); for (const f of found) all.push({ ...f, where: `${route}@${width}@out` }); } catch (e) { skipped.push(`${route} ${width}: ${(e as Error).message.slice(0, 60)}`); }
    }
  } finally { await ctx.close().catch(() => undefined); }
});
for (const who of ['a', 'b'] as const) for (const width of [1280, 390]) test(`signed in ${who === 'a' ? 'Pro' : 'Free'}, ${THEME} ${width}`, async ({ browser }) => {
  test.skip(!AUTH_READY, 'no signed-in fixtures on this run');
  const ctx = await signedInContext(browser, who, { viewport: { width, height: width < 500 ? 844 : 900 }, theme: THEME, ...(width < 500 ? { context: { hasTouch: true, isMobile: true } } : {}) });
  await ctx.addInitScript({ content: INIT }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); page.setDefaultTimeout(10_000);
  try {
    for (const route of SIGNED) {
      try {
        await gotoSignedIn(page, route); await page.waitForTimeout(5000);
        if (route.startsWith('/arena')) { if (who === 'a') await pickStrategy(page, 'ema_stack').catch(() => undefined); await page.waitForTimeout(9000); }
        const found = await run(page); say(`${who === 'a' ? 'pro' : 'free'} ${THEME} ${width} ${route}: ${found.length} text(s) under the limit`); for (const f of found) all.push({ ...f, where: `${route.split('?')[0]}@${width}@${who === 'a' ? 'pro' : 'free'}` });
      } catch (e) { skipped.push(`${route} ${width} ${who}: ${(e as Error).message.slice(0, 60)}`); }
    }
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT', async () => {
  const uniq = new Map<string, Measured2 & { where: string[] }>(); for (const a of all) { const k = `${a.text}|${a.place}`; const u = uniq.get(k); if (u) { if (!u.where.includes(a.where)) u.where.push(a.where); if (a.ratio < u.ratio) { u.ratio = a.ratio; u.ink = a.ink; u.ground = a.ground; } } else uniq.set(k, { ...a, where: [a.where] }); }
  const rows = [...uniq.values()].sort((x, y) => x.ratio - y.ratio);
  say(`THEME ${THEME}: ${rows.length} different texts under their limit (text | selector | path | testid | ink on ground = ratio (need) | size px weight | where):\n` + rows.map((u) => `${JSON.stringify(u.text)} | ${u.sel} | ${u.place} | ${u.testid ?? '-'} | ${u.ink} on ${u.ground} = ${u.ratio} (need ${u.need}) | ${u.size}px ${u.weight} | ${u.where.slice(0, 8).join(', ')}${u.where.length > 8 ? ` +${u.where.length - 8}` : ''}`).join('\n'));
  say(`pages not measured: ${JSON.stringify(skipped)}`); expect(true).toBe(true);
});
