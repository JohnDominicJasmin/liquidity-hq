import { test, expect } from '@playwright/test';
import { signedInContext } from './_auth';
import { KEY, LOCAL, P, psql } from './_pay3583';
import { createOwnAccount, dropOwnAccount, type OwnAccount } from './_ownAccount';

/* THE EFFECT OF A NOTICE ROW ON THE ARENA FIT AND ON THE UPGRADE PAGE (QA, 1 Jan): the same measurement as arena-desktop-layout L4 (bottoms of the parts at 1440 x 864) and the page shift of upgrade-top-3654, for an account WITH a trial (its countdown row: on main today) and one WITHOUT a trial (the no-trial row: new). LOCAL STACK ONLY. */
test.skip(!LOCAL || !KEY, 'local stack only');
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ mode: 'serial', retries: 0, timeout: 240_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log('[ROW] ' + s);
const made: OwnAccount[] = [];
test.afterAll(async () => { for (const a of made) await dropOwnAccount(a).catch(() => undefined); });
for (const state of ['trial', 'notrial'] as const) test('row effect: account ' + state, async ({ browser }) => {
  const a = await createOwnAccount('row' + state); made.push(a);
  if (state === 'trial') expect(psql(`update ${P}user_subscriptions set trial_ends_at = now() + interval '14 days' where user_id = '${a.id}'`).ok).toBe(true);
  const ctx = await signedInContext(browser, { email: a.email, password: a.password }, { viewport: { width: 1440, height: 864 }, theme: 'dark', context: { locale: 'en-US', timezoneId: 'UTC' } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_cookie_consent', 'denied'); localStorage.setItem('theme', 'dark'); } catch { /* private */ } });
  try {
    const page = await ctx.newPage(); await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(15_000);
    const rows = await page.evaluate(() => Array.from(document.querySelectorAll('.notice-row')).map((e) => ({ id: e.getAttribute('data-testid'), h: Math.round(e.getBoundingClientRect().height), top: Math.round(e.getBoundingClientRect().top), text: (e as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 70) })));
    say(state + ': notice rows on the Arena: ' + JSON.stringify(rows));
    const ends = await page.evaluate(() => { const b = (id: string) => { const e = document.getElementById(id) ?? document.querySelector(`[data-arena-part="${id}"]`); return e ? Math.round(e.getBoundingClientRect().bottom) : null; }; return { chart: b('chart'), strategy: b('arena-panel-strategy'), /* 25 Dec (PM): a Free account opens on 30m and, with the made-up data, the EMA panel draws all its OPTIONAL lines at once (counter-trend, old signal, warning): 21 px more, the page scrolls and nothing is cut. The chart is taller on purpose (#3566). So the panel is measured up to its "checks agree" block (.ema-count); the chart, the strategy panel, the timeframes and Ask must still end inside the window. */
          ema: (() => { const e = document.querySelector('#arena-panel-ema .ema-count, [data-arena-part="arena-panel-ema"] .ema-count'); return e ? Math.round(e.getBoundingClientRect().bottom) : null; })(), /* the timeframes panel is measured at its LAST ROW (1M, the element just above the panel's footer note), not its box: the three panels of that row stretch to the height of the tallest one (the EMA panel with its optional lines), so the box can reach below the window while the content ends inside it (PM, 25 Dec, read in the picture of the failed run) */ tf: (() => { const foot = document.querySelector('#arena-panel-timeframes .tf-foot'); const row = foot ? foot.previousElementSibling : null; return row ? Math.round(row.getBoundingClientRect().bottom) : null; })(), ask: (() => { const e = document.querySelector('[data-testid="arena-ask-rail"]'); return e ? Math.round(e.getBoundingClientRect().bottom) : null; })(), read: b('arena-panel-ai-read'), vh: innerHeight }; });
    say(state + ': Arena bottoms of the parts at 1440x864: ' + JSON.stringify(ends) + '; over the window: ' + JSON.stringify(Object.entries(ends).filter(([k, v]) => k !== 'vh' && typeof v === 'number' && v > ends.vh).map(([k, v]) => k + ' ' + (Number(v) - ends.vh))));
    await page.setViewportSize({ width: 1280, height: 900 }); await page.goto('/upgrade', { waitUntil: 'commit', timeout: 60_000 });
    const tops: number[] = []; const seen: string[] = []; const t0 = Date.now(); while (Date.now() - t0 < 5000) { const s = await page.evaluate(() => { const h = document.querySelector('h1, h2'); return { top: h ? Math.round(h.getBoundingClientRect().top) : -1, rows: document.querySelectorAll('.notice-row').length }; }).catch(() => ({ top: -2, rows: 0 })); tops.push(s.top); seen.push(String(s.rows)); await page.waitForTimeout(200); }
    const valid = tops.filter((t) => t >= 0); say(state + ': /upgrade first heading top over 5 s: ' + JSON.stringify(Array.from(new Set(tops))) + '; notice rows over time: ' + Array.from(new Set(seen)).join(',') + '; shift ' + (valid.length ? Math.max(...valid) - Math.min(...valid) : -1) + ' px');
  } finally { await ctx.close().catch(() => undefined); }
});
