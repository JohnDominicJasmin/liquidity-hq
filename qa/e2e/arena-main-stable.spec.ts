/* PIN: THE ARENA'S MAIN COLUMN DOES NOT CHANGE WIDTH OR POSITION WHILE THE ARENA BODY ARRIVES (#3546 L4 flake at 981 px; PM 2026-12-24, option B, Dev fixes in the next batch).
 * THE FAULT: <main class="app-content"> is 700 px wide and centred (left 141 at 981 px) until the streamed Arena body brings .arena-ws, then it is the full width (left 0): a 140 px sideways move,
 * 140.5 / 981 = 0.143 of layout shift (limit 0.1). Measured on the runner: main moved in 48 of 48 loads of the new build and 28 of 28 of the live build; whether the browser paints between the two
 * states (which is what turns it into a shift) is a matter of milliseconds, so this pin does NOT wait for a paint: it samples main's rect every animation frame from the first frame main exists.
 * THE CHECK: every sample from the first frame to 1.5 s after the Arena body is in the page has the same left and width (1 px). It also checks that the Arena body did arrive (otherwise nothing was
 * proven), that the final column is the wide one (a fix that keeps the narrow column fails here), and that no layout-shift entry names main.app-content.
 * Signed out, nothing clicked, nothing written, no AI read: the synthetic live feed only (installSyntheticSocket). 981, 1440 and 1920 px, dark. Default suite: 3 loads a width (the fault is in every
 * load, so 3 is enough to turn it red); dispatched with the spec name in the filter: 10 loads a width.
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-main-stable -f project=desktop
 * Read-only, so it may also be dispatched at the live site (base_url=https://liquidity-hq.com): that is the "after the deploy" check. */
import { test, expect } from '@playwright/test';
import { installSyntheticSocket } from './_fixtures';

/* The fault is intermittent in a paint, certain in a frame: a retry that turns green is exactly the flake this pin exists to stop, so no retries. */
test.describe.configure({ retries: 0 });

const WIDTHS = [981, 1440, 1920];
const LOADS = /arena-main-stable/.test(process.env.QA_SPEC ?? '') ? 10 : 3;

type Sample = { t: number; left: number; w: number; late: boolean };

for (const width of WIDTHS) for (let n = 1; n <= LOADS; n++) {
  test(`main keeps its left and width while the Arena body arrives: ${width} px, load ${n}`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewport: the desktop column only');
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: { width, height: width >= 1920 ? 1080 : 900 }, colorScheme: 'dark' });
    await ctx.addInitScript(() => {
      try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
      const w = window as unknown as { __m: Array<{ t: number; left: number; w: number; late: boolean }>; __ls: Array<{ v: number; els: string[] }> };
      w.__m = []; w.__ls = [];
      const desc = (n: Node | null): string => { const e = !n ? null : n.nodeType === 1 ? (n as Element) : n.parentElement; return e ? `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className || '').trim().split(/\s+/).slice(0, 2).join('.')}` : '(gone)'; };
      try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null }> }>) { if (!e.hadRecentInput) w.__ls.push({ v: e.value, els: (e.sources ?? []).map((s) => desc(s.node)) }); } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
      const loop = () => {
        try {
          const m = document.querySelector('main.app-content');
          if (m) { const r = m.getBoundingClientRect(); w.__m.push({ t: Math.round(performance.now()), left: Math.round(r.left * 2) / 2, w: Math.round(r.width * 2) / 2, late: !!document.querySelector('.arena-ws, .arena-term-wrap') }); if (w.__m.length > 4000) w.__m.shift(); }
        } catch { /* page tearing down */ }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    const page = await ctx.newPage();
    await installSyntheticSocket(page);
    try {
      await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.locator('.arena-ws, .arena-term-wrap').first().waitFor({ state: 'attached', timeout: 60_000 });
      await page.waitForTimeout(1500);
      const out = await page.evaluate(() => { const w = window as unknown as { __m: Sample[]; __ls: Array<{ v: number; els: string[] }> }; return { m: w.__m, shiftsOnMain: w.__ls.filter((s) => s.els.some((e) => /^main\.app-content/.test(e))).map((s) => Math.round(s.v * 1000) / 1000) }; });
      expect(out.m.length, 'main never appeared').toBeGreaterThan(0);
      const first = out.m[0], last = out.m[out.m.length - 1];
      const firstLate = out.m.find((s) => s.late);
      expect(firstLate, 'the Arena body (.arena-ws or .arena-term-wrap) was never in the page with main: nothing proven').toBeTruthy();
      const moves = out.m.filter((s) => Math.abs(s.left - first.left) > 1 || Math.abs(s.w - first.w) > 1);
      const where = `first frame (t ${first.t} ms): left ${first.left}, width ${first.w}; Arena body arrived at t ${firstLate?.t}; final: left ${last.left}, width ${last.w}; first change at t ${moves[0]?.t} to left ${moves[0]?.left}, width ${moves[0]?.w}`;
      expect(moves.length, `main moved while the page loaded (${where})`).toBe(0);
      expect(last.w, `the final column is not the wide Arena column (${where})`).toBeGreaterThan(Math.min(width, 1000) * 0.85);
      expect(out.shiftsOnMain, 'a layout shift names main.app-content').toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
    if (process.env.E2E_BASE_URL) await new Promise((r) => setTimeout(r, 1500));
  });
}
