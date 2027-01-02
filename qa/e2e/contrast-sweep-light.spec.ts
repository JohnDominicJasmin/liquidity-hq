/* THE INVISIBLE-TEXT SWEEP (row 390, PM 2 Jan 2027): every public page, the light theme, 1280 and 390, signed out, read-only (GET navigation and reading the page; nothing is clicked or written). Every element that holds its own text and takes room (width and height over 0, visible, not clipped to nothing) is measured with the same measure as the watchlist-letter cell (ink against the real ground, see _contrast.ts); the ones under 1.5 are listed: text and place. A ground with a background image is measured without the image and the line says "image". REPORT ONLY: the spec passes, the list is the result (printed per page, then once, deduplicated by text and place). No fixes here. */
import { test, expect } from '@playwright/test';
import { sweepPage, type Measured } from './_contrast';
test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 900_000, mode: 'serial' });
const say = (s: string) => console.log(`[SWEEP] ${s}`);
const THEME = 'light' as 'dark' | 'light'; const BASE = () => String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000');
const ROUTES = ['/', '/dashboard', '/arena', '/news', '/briefing', '/pricing', '/faq', '/help', '/learn', '/changelog', '/about', '/login', '/markets', '/funding', '/liq', '/scanner', '/calc', '/journal', '/playbook', '/econ-calendar', '/research', '/alerts', '/settings', '/upgrade', '/disclaimer', '/security', '/status', '/accessibility', '/terms', '/privacy', '/refund'];
const all: Array<Measured & { route: string; width: number }> = []; const skipped: string[] = [];
for (const width of [1280, 390]) test(`sweep ${THEME} at ${width}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, baseURL: BASE(), colorScheme: THEME, ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript({ content: `window.__sweep = ${sweepPage.toString()};` });
  await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq-design-mode', 'terminal'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } }, THEME);
  const page = await ctx.newPage();
  try {
    for (const route of ROUTES) {
      try {
        const r = await page.goto(route, { waitUntil: 'domcontentloaded', timeout: 45_000 }); const st = r?.status() ?? 0; if (st >= 400) { skipped.push(`${route} ${width}: HTTP ${st}`); continue; }
        await page.waitForTimeout(7000); const found = await page.evaluate(() => (window as unknown as { __sweep: (b: number) => Measured[] }).__sweep(1.5));
        say(`${THEME} ${width} ${route}: ${found.length} element(s) under 1.5`); for (const f of found) all.push({ ...f, route, width });
      } catch (e) { skipped.push(`${route} ${width}: ${(e as Error).message.slice(0, 60)}`); }
    }
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT', async () => {
  const uniq = new Map<string, (typeof all)[number] & { where: string[] }>(); for (const a of all) { const k = `${a.text}|${a.place}`; const u = uniq.get(k); if (u) u.where.push(`${a.route}@${a.width}`); else uniq.set(k, { ...a, where: [`${a.route}@${a.width}`] }); }
  say(`THEME ${THEME}: ${uniq.size} different texts under 1.5 (text | place | ink on ground = ratio | where):\n` + [...uniq.values()].sort((x, y) => x.ratio - y.ratio).map((u) => `${JSON.stringify(u.text)} | ${u.place} | ${u.ink} on ${u.ground} = ${u.ratio}${u.image ? ' (image)' : ''} | ${[...new Set(u.where)].slice(0, 6).join(', ')}`).join('\n'));
  say(`pages not measured: ${JSON.stringify(skipped)}`); expect(true).toBe(true);
});
