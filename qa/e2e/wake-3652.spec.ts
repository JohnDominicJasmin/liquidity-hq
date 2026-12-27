/* #3652 (PM, 27 Dec): the Correlation matrix and the economic calendar read again after a sleep. A tab asleep longer than the refresh time, then awake: a new read at once, ONE and not several, and the age text is right. Runner build, signed out, nothing written. Prints "[WAKE3652] ...".
 * The sleep is the clock moved forward with no timer having run (Date.now is skewed in the page; the page's own timers keep their real time), exactly what a frozen timer looks like when the machine wakes with the tab in front.
 *   CORR  /correlation: the matrix read is 10 minutes; skew +11 minutes; reads counted as requests of one coin's klines
 *   CAL   /dashboard (the calendar widget, components/EconCalendarWidget.tsx; the /econ-calendar PAGE has its own one-time read and is not part of #3652): the read is 15 minutes; skew +16 minutes; reads counted as requests of /api/econ-calendar
 *   each: (a) tab in front: a new read within 45 s, one, and none again 40 s later; (b) tab hidden through the sleep: no read while hidden, one read within 45 s of being shown (the resume event and the wake check must not both read)
 * Funding (30 minutes) is on the hidden /funding page: not reachable on a runner build, so no cell for it here. The age text of the Correlation matrix is its own "Read ..." line; the calendar widget shows no age line unless its read failed, so its cell checks that event rows stay shown. */
import { test, expect, type Page } from '@playwright/test';
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const say = (s: string) => console.log(`[WAKE3652] ${s}`);
const MIN = 60_000;

async function open(page: Page, path: string, match: (u: string) => boolean) {
  const stamps: number[] = [];
  await page.addInitScript(() => {
    try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
    const w = window as unknown as { __skew: number; __vis: string }; w.__skew = 0; w.__vis = 'visible';
    const realNow = Date.now.bind(Date); Date.now = () => realNow() + w.__skew;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => w.__vis }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => w.__vis !== 'visible' });
  });
  page.on('request', (r) => { if (match(r.url())) stamps.push(Date.now()); });
  await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  return stamps;
}
const settle = async (page: Page, stamps: number[], ms = 25_000) => { await page.waitForTimeout(ms); return stamps.length; };
const skewBy = (page: Page, ms: number) => page.evaluate((d) => { (window as unknown as { __skew: number }).__skew += d; }, ms);
const setVis = (page: Page, v: 'hidden' | 'visible') => page.evaluate((x) => { (window as unknown as { __vis: string }).__vis = x; document.dispatchEvent(new Event('visibilitychange')); }, v);

const PANELS = [
  { name: 'CORR', path: '/correlation', sleep: 11 * MIN, match: (u: string) => /\/api\/market\/klines\?/.test(u) && /symbol=BTCUSDT/.test(u), ageText: async (p: Page) => (await p.locator('body').innerText()).replace(/\s+/g, ' ').match(/Read (just now|\d+[mh] ago)/)?.[0] ?? '(no age text)', freshAfterRead: /Read just now/ },
  { name: 'CAL', path: '/dashboard', sleep: 16 * MIN, match: (u: string) => /\/api\/econ-calendar(\?|$)/.test(u), ageText: async (p: Page) => ((await p.locator('body').innerText()).match(/\b(CPI|FOMC|NFP|GDP|PCE|PMI|Payrolls|Retail Sales|Jobless|Powell|Fed)\b/) ? 'event rows shown' : '(no event rows)'), freshAfterRead: /event rows shown/ },
] as const;

for (const P of PANELS) {
  test(`${P.name} (a): the tab in front, the clock moves ${P.sleep / MIN} minutes with no timer run: a new read within 45 s, one, and none again`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
    try {
      const stamps = await open(page, P.path, P.match); const n0 = await settle(page, stamps); const age0 = await P.ageText(page);
      say(`${P.name} (a): first load made ${n0} request(s) of the read; age text "${age0}"`); expect(n0, 'CONTROL: the page made its first read').toBeGreaterThan(0);
      const t0 = Date.now(); await skewBy(page, P.sleep); const real0 = Date.now(); const before = stamps.length;
      /* the age text straight after the clock moved, before any check ran, then every few seconds until the new read */
      let firstNew = -1; let ageDuring = ''; for (let i = 0; i < 12; i++) { await page.waitForTimeout(4_000); if (i === 0) ageDuring = await P.ageText(page); if (stamps.length > before && firstNew < 0) firstNew = Math.round((Date.now() - real0)); if (firstNew >= 0 && i >= 3) break; }
      await page.waitForTimeout(6_000); const n1 = stamps.length; const age1 = await P.ageText(page); const perRead = n0;
      await page.waitForTimeout(40_000); const n2 = stamps.length; void t0;
      say(`${P.name} (a): clock +${P.sleep / MIN} min: age text right after "${ageDuring}"; first new request ${firstNew >= 0 ? `after ${firstNew} ms (real time)` : 'NEVER within 48 s'}; requests added by the wake ${n1 - before} (one read = ${perRead}); age text after the read "${age1}"; requests added in the next 40 s ${n2 - n1}`);
      expect(firstNew, 'a new read within 45 s').toBeGreaterThanOrEqual(0); expect(firstNew, 'within 45 s').toBeLessThanOrEqual(45_000);
      expect(age1, 'the age text after the new read says it is fresh').toMatch(P.freshAfterRead); expect(n1 - before, 'ONE read, not several').toBe(perRead); expect(n2 - n1, 'no further read in the next 40 s').toBe(0);
    } finally { await ctx.close().catch(() => {}); }
  });
  test(`${P.name} (b): the tab hidden through the sleep: no read while hidden, one read within 45 s of showing it`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
    try {
      const stamps = await open(page, P.path, P.match); const n0 = await settle(page, stamps); expect(n0, 'CONTROL: the page made its first read').toBeGreaterThan(0);
      await setVis(page, 'hidden'); await skewBy(page, P.sleep); const before = stamps.length; await page.waitForTimeout(40_000); const whileHidden = stamps.length - before;
      await setVis(page, 'visible'); const shownAt = Date.now(); let firstNew = -1; for (let i = 0; i < 12; i++) { await page.waitForTimeout(4_000); if (stamps.length > before && firstNew < 0) { firstNew = Date.now() - shownAt; break; } }
      await page.waitForTimeout(8_000); const n1 = stamps.length; const age1 = await P.ageText(page); await page.waitForTimeout(30_000); const n2 = stamps.length;
      say(`${P.name} (b): hidden for the sleep: requests while hidden ${whileHidden}; after showing the tab the first new request came ${firstNew >= 0 ? `${firstNew} ms later` : 'NEVER within 48 s'}; requests added in all ${n1 - before} (one read = ${n0}); age text "${age1}"; added in the next 30 s ${n2 - n1}`);
      expect(age1, 'the age text after the new read says it is fresh').toMatch(P.freshAfterRead); expect(whileHidden, 'a hidden tab does not read').toBe(0); expect(firstNew, 'one read after showing the tab, within 45 s').toBeGreaterThanOrEqual(0); expect(n1 - before, 'ONE read: the resume event and the wake check do not both read').toBe(n0); expect(n2 - n1, 'no further read').toBe(0);
    } finally { await ctx.close().catch(() => {}); }
  });
}
