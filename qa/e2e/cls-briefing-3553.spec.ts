import { test, expect } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

/* QA: PR #3553, "the Morning Briefing holds the room of what arrives late" (first-load movement on /briefing, audit #1185). Expected numbers come from the PR's own "How to test (QA)":
 *   /briefing signed out with the analytics consent stored (lhq_analytics_consent_v1), at 390, 768, 1280 and 1440 px, English and Russian (cookie lhq_lang=ru): layout shift UNDER 0.1 on every load;
 *   div.sc-wrap (the session countdown card) does not change height after the first frame.
 * The PR's own numbers (dev server, medians): Russian with the cookie 0.059 / 0.005 / 0.008 / 0.007, English 0.031 / 0.003 / 0.006 / 0.005; before the PR Russian 0.2 / 0.125 / 0.093 / 0.078 and English 0.106 / 0.071 / 0.079 (one load 0.255).
 * Five fresh loads per cell; the cell fails when the WORST load is over 0.1 (the owner's rule is about any load). Prints [CLS3553] lines with every shift's source elements. Read-only: GETs only, the paid-AI fence is installed.
 * RUN (runner build, project desktop; red expected on dev, green on the PR head):  gh workflow run local-db-e2e.yml --ref <branch> -f spec=cls-briefing-3553 -f project=desktop -f matrix_plan=pro */
test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL or QA_SWEEP (a runner build)');
test.describe.configure({ retries: 0 });

const BUDGET = 0.1; const LOADS = 5;
type Shift = { value: number; t: number; hadRecentInput: boolean; src: string[] };

const OBSERVER = () => {
  const w = window as unknown as { __cls: unknown[]; __sc: number[] }; w.__cls = []; w.__sc = [];
  const d = (n: Node | null) => { const el = n && n.nodeType === 1 ? (n as HTMLElement) : (n && n.parentElement) || null; return el ? `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className ? '.' + el.className.split(/\s+/).slice(0, 2).join('.') : ''}` : '(gone)'; };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; startTime: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null }> }>) w.__cls.push({ value: e.value, t: Math.round(e.startTime), hadRecentInput: e.hadRecentInput, src: (e.sources ?? []).map((s) => d(s.node)) }); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* no layout-shift support */ }
  const sample = () => { const el = document.querySelector('div.sc-wrap') as HTMLElement | null; if (el) w.__sc.push(Math.round(el.getBoundingClientRect().height)); };
  const tick = () => { sample(); if (performance.now() < 8000) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
};

for (const lang of ['en', 'ru'] as const) for (const w of [390, 768, 1280, 1440]) {
  test(`CLS3553 /briefing ${lang} ${w}: layout shift under ${BUDGET} on every load, the countdown card keeps its height`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const totals: number[] = []; const detail: string[] = []; const langSeen: string[] = []; let scMove = 0;
    for (let i = 1; i <= LOADS; i++) {
      const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 } });
      await ctx.addInitScript(OBSERVER);
      await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
      /* a returning Russian visitor has BOTH: the browser's saved language (lhq_lang_v1) and the cookie the provider writes after it (lhq_lang); the cookie alone leaves the page in English */
      if (lang === 'ru') await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'ru'); } catch { /* private */ } });
      if (lang === 'ru') await ctx.addCookies([{ name: 'lhq_lang', value: 'ru', url: new URL(baseURL || process.env.E2E_BASE_URL || 'http://localhost:3100').origin }]);
      const page = await ctx.newPage(); await installPaidAiFence(page);
      try {
        await page.goto('/briefing', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(9_000);
        const r = await page.evaluate(() => { const x = window as unknown as { __cls: Shift[]; __sc: number[] }; const body = document.body.innerText; return { cls: x.__cls, sc: x.__sc, htmlLang: document.documentElement.lang, cyr: (body.match(/[\u0400-\u04FF]/g) || []).length, latin: (body.match(/[A-Za-z]/g) || []).length }; });
        langSeen.push(`${r.htmlLang}/cyr${r.cyr}/lat${r.latin}`);
        const total = +r.cls.filter((s) => !s.hadRecentInput).reduce((a, s) => a + s.value, 0).toFixed(3); totals.push(total);
        const hs = r.sc.filter((h) => h > 0); const move = hs.length ? Math.max(...hs) - hs[0] : 0; const minMove = hs.length ? hs[0] - Math.min(...hs) : 0; scMove = Math.max(scMove, move, minMove);
        console.log(`[CLS3553] ${lang} ${w} load ${i}: ${total} over ${r.cls.length} entries; sc-wrap first ${hs[0] ?? 'none'} range ${hs.length ? Math.min(...hs) + '-' + Math.max(...hs) : 'none'}`);
        for (const s of r.cls.filter((x) => !x.hadRecentInput && x.value >= 0.005)) detail.push(`load ${i}: +${s.value} at ${s.t}ms: ${s.src.join(', ')}`);
      } finally { await ctx.close(); }
    }
    const worst = Math.max(...totals);
    console.log(`[CLS3553] ${lang} ${w} LANGUAGE ${JSON.stringify(langSeen)}`);
    if (lang === 'ru') expect(langSeen.every((s) => /cyr[1-9][0-9]+/.test(s)), `the ru cells did not show Russian: ${JSON.stringify(langSeen)} (the cookie lhq_lang=ru did not take effect)`).toBe(true);
    console.log(`[CLS3553] ${lang} ${w} SUMMARY loads=${JSON.stringify(totals)} worst=${worst} budget=${BUDGET} scWrapMove=${scMove}`);
    expect(worst, `/briefing ${lang} at ${w}: worst layout shift ${worst} of ${JSON.stringify(totals)} is over ${BUDGET}. Shifts:\n${detail.join('\n')}`).toBeLessThanOrEqual(BUDGET);
    expect(scMove, `div.sc-wrap changed height by ${scMove} px after its first frame`).toBeLessThanOrEqual(1);
  });
}
