/* QA: THE LAYOUT SHIFT OF arena-desktop-layout L4 AT 981 PX, REPEATED AND EXPLAINED (PM, 2026-12-24, release #3546 run 51517280873: first try 0.197, "0.143 main.app-content" moving once, the retry passed).
 * Runner build, local database, AI stubbed, synthetic live feed: the same stand-ins as L4, signed in as the Pro fixture A, 981 x 800, dark, /arena?coin=btc&tf=15m. DISPATCH-ONLY: it runs only when the spec filter names it (QA_SPEC).
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-981-shift-probe -f project=desktop
 * It repeats L4's own steps (load + 8 s, the last strategy picked, back to Let the read choose, the 4h timeframe + 5 s) 24 times, each in a FRESH browser context, then 6 rounds of 4 loads at the same moment ("loaded":
 * a runner with every core busy, as in a four-shard release run). On a build without the new desktop layout (the live site's main) only the load is measured: the strategy and timeframe steps need the new parts.
 * One line per load:   [L4PROBE] <mode> #<n>: {json}
 *   cls          layout-shift total after the load + 8 s ("load") and at the end ("end"), shifts right after input excluded
 *   shifts       the shift entries over 0.01: time, value, and the nodes that moved (description, dy, dx, dh)
 *   mainMoves    every change of main.app-content's top / left / width, sampled every animation frame, with the time: THE page moving as one piece
 *   vars         every change of --banner-h / --appbar-h / --strip-h and of data-design / data-theme on <html>, with the time: what the page's top offsets were told
 *   boxes        every change of the height of .announcement-banner, .news-ticker, .tnav, .app-bar, header (-1 = not on the page) and of the scrollbar width, with the time
 *   stages       the time (ms since navigation start) at which each step began, so a shift can be placed in a step
 * A final [L4PROBE-SUMMARY] counts the loads, those over 0.1, and those where main.app-content moved by more than 4 px.
 * Asserts nothing about the numbers: it is read by a person. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!/arena-981-shift-probe/.test(process.env.QA_SPEC ?? ''), 'dispatch-only: the spec filter must name this spec (QA_SPEC)');

type Row = { mode: string; n: number; total: number; load: number; bigMove: boolean };
const rows: Row[] = [];

async function oneLoad(browser: Browser, mode: string, n: number) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 981, height: 800 }, theme: 'dark' });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
    const w = window as unknown as { __p: { ls: Array<{ t: number; v: number; src: Array<{ el: string; dy: number; dx: number; dh: number }> }>; main: unknown[]; vars: unknown[]; boxes: unknown[]; stages: Record<string, number> } };
    w.__p = { ls: [], main: [], vars: [], boxes: [], stages: {} };
    const desc = (n: Node | null): string => { const e = !n ? null : n.nodeType === 1 ? (n as Element) : n.parentElement; if (!e) return '(gone)'; const cls = typeof (e as HTMLElement).className === 'string' ? String((e as HTMLElement).className).trim().split(/\s+/).slice(0, 2).join('.') : ''; const mark = e.getAttribute('data-arena-part') ?? e.getAttribute('data-testid') ?? e.id ?? ''; return `${e.tagName.toLowerCase()}${cls ? '.' + cls : ''}${mark ? '[' + mark + ']' : ''}`; };
    try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ startTime: number; value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) { if (e.hadRecentInput) continue; w.__p.ls.push({ t: Math.round(e.startTime), v: e.value, src: (e.sources ?? []).slice(0, 4).map((s) => ({ el: desc(s.node), dy: Math.round(s.currentRect.y - s.previousRect.y), dx: Math.round(s.currentRect.x - s.previousRect.x), dh: Math.round(s.currentRect.height - s.previousRect.height) })) }); } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
    const last: Record<string, string> = {};
    const push = (arr: unknown[], rec: unknown) => { if (arr.length < 120) arr.push(rec); };
    const snap = () => {
      const t = Math.round(performance.now());
      const m = document.querySelector('main.app-content');
      if (m) { const r = m.getBoundingClientRect(); const k = `${Math.round(r.top)},${Math.round(r.left)},${Math.round(r.width)}`; if (last.m !== k) { last.m = k; push(w.__p.main, { t, top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width) }); } }
      const root = document.documentElement; const cs = getComputedStyle(root);
      const v = ['--banner-h', '--appbar-h', '--strip-h'].map((p) => cs.getPropertyValue(p).trim()).join('|') + ` design=${root.getAttribute('data-design') ?? ''} theme=${root.getAttribute('data-theme') ?? ''}`;
      if (last.v !== v) { last.v = v; push(w.__p.vars, { t, v }); }
      for (const sel of ['.announcement-banner', '.news-ticker', '.tnav', '.app-bar', 'header']) { const el = document.querySelector(sel); const h = el ? Math.round(el.getBoundingClientRect().height) : -1; if (last[sel] !== String(h)) { last[sel] = String(h); push(w.__p.boxes, { t, sel, h }); } }
      const sb = innerWidth - root.clientWidth; if (last.sb !== String(sb)) { last.sb = String(sb); push(w.__p.boxes, { t, sel: 'scrollbar', h: sb }); }
    };
    const loop = () => { try { snap(); } catch { /* page tearing down */ } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  const mark = (name: string) => page.evaluate((k) => { (window as unknown as { __p: { stages: Record<string, number> } }).__p.stages[k] = Math.round(performance.now()); }, name).catch(() => {});
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
    const newLayout = await page.locator('[data-arena-part="verdict-row"]').first().waitFor({ state: 'visible', timeout: 45_000 }).then(() => true, () => false);
    if (!newLayout) await page.locator('#main-content').first().waitFor({ state: 'visible', timeout: 45_000 }).catch(() => {});
    await page.waitForTimeout(8000);
    const read = () => page.evaluate(() => { const p = (window as unknown as { __p: { ls: Array<{ v: number }> } }).__p; return Math.round(p.ls.reduce((a, s) => a + s.v, 0) * 1000) / 1000; });
    const load = await read(); await mark('afterLoad');
    if (newLayout) {
      try {
        await mark('strategies');
        const ids = await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-strategy')));
        const lastId = ids[ids.length - 1]; if (lastId) { const last = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${lastId}"]`).first(); await last.focus(); await page.waitForTimeout(1800); await last.click({ timeout: 10_000 }); await page.waitForTimeout(1500); }
        await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy="auto"]').first().click({ timeout: 10_000 }); await page.waitForTimeout(3000);
        await mark('timeframe');
        await page.locator('[data-arena-part="chart-controls"] button').filter({ hasText: /^4h$/ }).first().click({ timeout: 10_000 }); await page.waitForTimeout(5000);
      } catch (e) { console.log(`[L4PROBE-NOTE] ${mode} #${n}: a step did not run: ${String(e).slice(0, 120)}`); }
    }
    const out = await page.evaluate(() => { const p = (window as unknown as { __p: { ls: Array<{ t: number; v: number; src: unknown[] }>; main: Array<{ top: number; left: number; w: number }>; vars: unknown[]; boxes: unknown[]; stages: Record<string, number> } }).__p; return { total: Math.round(p.ls.reduce((a, s) => a + s.v, 0) * 1000) / 1000, shifts: p.ls.filter((s) => s.v > 0.01).map((s) => ({ t: s.t, v: Math.round(s.v * 1000) / 1000, src: s.src })), main: p.main, vars: p.vars, boxes: p.boxes, stages: p.stages }; });
    const tops = out.main.map((m) => m.top), lefts = out.main.map((m) => m.left);
    const bigMove = tops.length > 0 && (Math.max(...tops) - Math.min(...tops) > 4 || Math.max(...lefts) - Math.min(...lefts) > 4);
    rows.push({ mode, n, total: out.total, load, bigMove });
    const compact = out.total > 0.1 || bigMove;
    console.log(`[L4PROBE] ${mode} #${n}: ${JSON.stringify({ newLayout, cls: { load, end: out.total }, bigMove, shifts: out.shifts.slice(0, 5), mainMoves: compact ? out.main.slice(0, 12) : out.main.length, vars: compact ? out.vars : out.vars.length, boxes: compact ? out.boxes.slice(0, 30) : out.boxes.length, stages: out.stages })}`);
  } finally { await ctx.close().catch(() => {}); }
}

test.describe.configure({ mode: 'serial' });
for (let n = 1; n <= 24; n++) test(`P serial #${n}`, async ({ browser }, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); test.setTimeout(240_000); await oneLoad(browser, 'serial', n).catch((e) => { console.log(`[L4PROBE-NOTE] serial #${n} did not finish: ${String(e).slice(0, 160)}`); }); });
for (let r = 1; r <= 6; r++) test(`P loaded round ${r} (4 loads at once)`, async ({ browser }, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); test.setTimeout(360_000); await Promise.all([1, 2, 3, 4].map((k) => oneLoad(browser, 'loaded', (r - 1) * 4 + k).catch((e) => { console.log(`[L4PROBE-NOTE] loaded #${(r - 1) * 4 + k} did not finish: ${String(e).slice(0, 160)}`); }))); });
test('P summary', async () => {
  const sum = (mode: string) => { const rs = rows.filter((x) => x.mode === mode); return { loads: rs.length, over0_1: rs.filter((x) => x.total > 0.1).length, loadOver0_1: rs.filter((x) => x.load > 0.1).length, mainMoved: rs.filter((x) => x.bigMove).length, max: Math.max(0, ...rs.map((x) => x.total)), median: rs.length ? rs.map((x) => x.total).sort((a, b) => a - b)[Math.floor(rs.length / 2)] : null }; };
  console.log(`[L4PROBE-SUMMARY] ${JSON.stringify({ serial: sum('serial'), loaded: sum('loaded') })}`);
  expect(rows.length, 'no load was measured').toBeGreaterThan(0);
});
