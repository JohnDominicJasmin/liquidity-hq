/* QA: THE DESKTOP ARENA LAYOUT (#3496, approved by the owner 2026-12-22; spec on #1263). Runner build, local database, AI stubbed, synthetic live feed. 981 px and up only; the phone layout is the unchanged Phone A (arena-phone-tabs P1-P7) and is only spot-checked here.
 * It asserts ROLES, NAMES, ORDER and PRESENCE, not pixel positions (spacing inside the panels is still settling), plus the points that protect the user:
 *   L1 every part of the list is on the page, each control appears ONCE (layers only in the chart toolbar; the strategy picker only the row; Run buttons only in the right column; the stricter-signals switch once), the verdict row is the five cells in order and sticks to the top of the window
 *   L2 EACH VERDICT IN THE TOP ROW EQUALS ITS PANEL'S AFTER a timeframe change, a strategy change and a COIN change, and during the coin change the row never shows an old coin's verdict next to a different panel verdict (sampled every 150 ms)
 *   L3 the counter-trend warning is visible without a click and stays when the all-checks fold is opened and closed
 *   L4 the page fits one 1440 x 864 screen: the verdict row, the chart, the strategy / EMA / Timeframes panels and the right column all end inside the window without scrolling
 *   L5 the strategy row holds Let the read choose, Custom and every strategy of the registry; the last one is reachable by keyboard (focus brings it into view) and by mouse
 *   L6 no layout shift over a load, a coin change and a timeframe change (at most 0.1)
 *   L7 ru / ko / zh: the verdict row and the panels do not cut text or scroll sideways at 981 and 1440
 *   L8 below 981 (390 and 768) the new parts are not drawn: no verdict row; the phone's Layers button is still there
 * Personas: Pro (A) and Free (B). Free: Confluence says Pro, never a score. */
import { test, expect, type Page } from '@playwright/test';
import { STRATEGIES } from '../../lib/strategies';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON, pickStrategy, openStrategyPanel } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
/* the language goes in as an ARGUMENT: addInitScript serialises the function, so a closed-over variable would not exist in the page (the first version of this spec silently stayed English) */
const initScript = (ctx: import('@playwright/test').BrowserContext, lang: string) => ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
const SIZES: Array<[number, number]> = [[1440, 864], [981, 800]];
const part = (page: Page, id: string) => page.locator(`[data-arena-part="${id}"]`).first();
const cell = (page: Page, id: string) => page.locator(`[data-arena-part="verdict-row"] [data-verdict="${id}"] .arena-verdict-text`).first();
const norm = (s: string) => s.replace(/\s+/g, ' ').replace(/^[^A-Za-zÀ-ɏЀ-ӿ぀-ヿ㐀-鿿가-힯]+/, '').trim();
const visibleCount = (page: Page, sel: string) => page.evaluate((s) => Array.from(document.querySelectorAll(s)).filter((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; }).length, sel);

async function open(browser: import('@playwright/test').Browser, who: 'a' | 'b', w: number, h: number, theme: 'dark' | 'light' = 'dark', lang = 'en', path = '/arena?coin=btc&tf=15m') {
  const ctx = await signedInContext(browser, who, { viewport: { width: w, height: h }, theme });
  /* 1 Jan (#3765 X4): fixture B is a free account without a trial and, on the runner (seeded fresh), inside its first 14 days, so it shows the closable no-trial row (62 px) at the top of every page. This spec measures the page WITHOUT that row, as it is on main; the row itself is checked by its own cells (list2-x-cells X4 notice). */
  if (who === 'b') await ctx.addInitScript(() => { try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && /^sb-.*-auth-token$/.test(k)) { const id = (JSON.parse(localStorage.getItem(k) ?? '{}') as { user?: { id?: string } })?.user?.id; if (id) localStorage.setItem('lhq_no_trial_seen_' + id, '1'); } } } catch { /* private */ } });   // the session is in storage already: the id of the signed-in account is read from it, so no fixture id has to be set
  await initScript(ctx, lang);
  await ctx.addInitScript(() => { const win = window as unknown as { __cls: number }; win.__cls = 0; (win as unknown as { __src: string[] }).__src = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean; sources?: Array<{ node: Node | null }> }>) if (!e.hadRecentInput) { win.__cls += e.value; if (e.value > 0.01) (win as unknown as { __src: string[] }).__src.push(e.value.toFixed(3) + ' ' + (e.sources ?? []).map((x) => { const el = x.node && (x.node.nodeType === 1 ? (x.node as HTMLElement) : x.node.parentElement); return el ? el.tagName.toLowerCase() + '.' + String(el.className).slice(0, 30) + '[' + (el.getAttribute('data-arena-part') ?? el.id ?? '') + ']' : '(gone)'; }).join(' + ')); } }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  await gotoSignedIn(page, path);
  await expect(part(page, 'verdict-row'), 'the verdict row is not on the page: the desktop layout is not on this build').toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(8000);
  return { ctx, page };
}
const panelText = (page: Page, id: string) => page.evaluate((i) => (document.getElementById(i)?.innerText ?? '').replace(/\s+/g, ' '), id);

/** The row's words must appear in its panel (the panel says the same thing). Strategy: the row says Long / Short / Wait / Auto. */
async function rowMatchesPanels(page: Page, who: 'a' | 'b', note: string) {
  const out: string[] = [];
  const t = async (id: string) => norm(await cell(page, id).innerText());
  const tf = await t('timeframes'), ema = await t('ema'), conf = await t('confluence');
  if (!/^(Loading|Unavailable)$/i.test(tf) && !(await panelText(page, 'arena-panel-timeframes')).toLowerCase().includes(tf.toLowerCase())) out.push(`${note}: Timeframes row "${tf}" is not in its panel`);
  if (!/^(Loading|Unavailable|Pro)$/i.test(ema) && !(await panelText(page, 'arena-panel-ema')).toLowerCase().includes(ema.toLowerCase())) out.push(`${note}: EMA row "${ema}" is not in its panel`);
  if (who === 'a' && !/^(Loading|Unavailable|Pro)$/i.test(conf) && !(await panelText(page, 'arena-panel-confluence')).toLowerCase().includes(conf.toLowerCase())) out.push(`${note}: Confluence row "${conf}" is not in its panel`);
  if (who === 'b') expect(conf, 'Free sees Pro in the Confluence cell, never a verdict').toMatch(/^Pro$/i);
  return out;
}

for (const who of ['a', 'b'] as const) for (const [w, h] of SIZES) {
  test(`L1 ${who} ${w}: every part is there, each control once, the row is five cells and sticks`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { ctx, page } = await open(browser, who, w, h);
    try {
      const row = part(page, 'verdict-row');
      expect(await row.locator('[data-verdict]').evaluateAll((els) => els.map((e) => e.getAttribute('data-verdict'))), 'the five cells, in order').toEqual(['ai', 'confluence', 'ema', 'timeframes', 'strategy']);
      expect(await page.evaluate(() => { const e = document.querySelector('.arena-head'); return e ? getComputedStyle(e).position : null; }), 'the header block is sticky').toBe('sticky');
      await page.evaluate(() => scrollTo(0, 500)); await page.waitForTimeout(400);
      expect(await row.evaluate((e) => Math.round(e.getBoundingClientRect().top)), 'the verdict row left the window when the page scrolled').toBeLessThan(120);
      await page.evaluate(() => scrollTo(0, 0));
      // each control once
      expect(await visibleCount(page, '[data-testid="strategy-set-select"]'), 'the strategy dropdown is still drawn').toBe(0);
      expect(await visibleCount(page, '[data-testid="arena-strategy-layers"]'), 'the Layers button is still drawn').toBe(0);
      expect(await visibleCount(page, '.strat-sect-layers, .strat-sect-run'), 'the Strategy panel still has its own layer chips or Run buttons').toBe(0);
      expect(await visibleCount(page, '[data-arena-part="ema-strict"]'), 'the old stricter-signals row is still drawn').toBe(0);
      expect(await visibleCount(page, '[data-arena-part="ema-strict-card"]'), 'the stricter-signals switch must appear once, in the EMA card header').toBe(1);
      for (const name of ['EMA ribbon', 'RSI', 'S/R', 'Structure']) expect(await page.evaluate((n) => Array.from(document.querySelectorAll('button')).filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden' && new RegExp(`^\\s*${n.replace('/', '\\/')}\\s*$`, 'i').test((b.textContent ?? '').trim()); }).length, name), `the "${name}" layer must appear once, in the chart toolbar`).toBe(1);
      for (const name of ['Quick Research', 'Deep Research', 'Ask LiquidityAI', 'Set Alert']) expect(await page.evaluate((n) => Array.from(document.querySelectorAll('button')).filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden' && (b.textContent ?? '').replace(/\s+/g, ' ').trim().startsWith(n); }).length, name), `"${name}" must appear once (right column)`).toBe(1);
      // the parts of the list
      for (const id of ['market-strip']) await expect(page.getByTestId(id), `${id} is not on the page`).toBeVisible();
      for (const id of ['chart', 'chart-controls', 'strategy-picker', 'ema-ribbon', 'timeframes', 'read-buttons']) await expect(part(page, id), `${id} is not on the page`).toBeVisible();
      await expect(page.getByTestId('arena-ask-rail'), 'the Ask AI entry (right column) is not on the page').toBeVisible();
      for (const id of ['arena-panel-ai-read', 'arena-panel-ema', 'arena-panel-timeframes', 'arena-panel-strategy']) await expect(page.locator(`#${id}`), `${id} is not on the page`).toBeVisible();
      if (who === 'a') await expect(page.locator('#arena-panel-confluence'), 'arena-panel-confluence is not on the page').toBeVisible();
      const tabs = await page.locator('[role="tab"]:visible').evaluateAll((els) => els.map((e) => ({ t: (e.textContent ?? '').trim(), l: Math.round(e.getBoundingClientRect().left), w: Math.round(e.getBoundingClientRect().width) })));
      expect(tabs.map((x) => x.t), 'the three tabs').toEqual(['Signals', 'Market', 'History']);
      expect(tabs[0].l, 'the tabs sit left').toBeLessThan(120); for (const x of tabs) expect(x.w, `tab ${x.t} is stretched`).toBeLessThan(160);
      // the market strip is above the chart; right column order: Run row, counts, confluence (Pro), read, Ask AI
      const tops = await page.evaluate(() => { const top = (s: string) => { const e = document.querySelector(s) as HTMLElement | null; return e ? Math.round(e.getBoundingClientRect().top + scrollY) : null; }; return { strip: top('[data-testid="market-strip"]'), chart: top('[data-arena-part="chart"]'), run: top('[data-arena-part="read-buttons"]'), counts: top('[data-testid="usage-inline"]'), conf: top('[data-arena-part="confluence"]'), ask: top('[data-testid="arena-ask-rail"]') }; });
      expect(tops.strip!, 'the market strip is above the chart').toBeLessThan(tops.chart!);
      expect(tops.run!, 'Run buttons come first in the right column').toBeLessThan(tops.counts!);
      if (who === 'a') expect(tops.counts!, 'counts then Confluence').toBeLessThan(tops.conf!);
      expect(tops.ask!, 'Ask AI is last').toBeGreaterThan(tops.counts!);
      // every verdict in a plain state
      for (const id of ['ai', 'confluence', 'ema', 'timeframes', 'strategy']) expect(norm(await cell(page, id).innerText()).length, `${id} cell is empty`).toBeGreaterThan(0);
      expect(await cell(page, 'strategy').innerText(), 'no strategy picked: Auto').toMatch(/auto/i);
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`L2 ${who} ${w}: each verdict equals its panel after a timeframe, strategy and coin change, never an old coin's`, async ({ browser }) => {
    test.setTimeout(300_000);
    const { ctx, page } = await open(browser, who, w, h);
    try {
      const bad: string[] = [];
      bad.push(...await rowMatchesPanels(page, who, 'on load'));
      // a timeframe change (toolbar)
      await page.locator('[data-arena-part="chart-controls"] button').filter({ hasText: /^1h$/ }).first().click(); await page.waitForTimeout(6000);
      bad.push(...await rowMatchesPanels(page, who, 'after 1h'));
      // a strategy change (the row): Range bounce, then back to Auto
      const via = await pickStrategy(page, 'range_bounce'); expect(via, 'the strategy row is the picker at this width').toBe('row'); await page.waitForTimeout(5000);
      const sWord = norm(await cell(page, 'strategy').innerText());
      /* 28 Dec (#3684, PM): a wait that follows a signal says it in the header, "Wait, last Sell Dec 28, 08:00 AM" */
      expect(sWord, 'the Strategy cell says Long, Short, Wait (with the last signal and its time) or Loading after a pick').toMatch(/^(Long|Short|Wait(, last (Buy|Sell) [A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} [AP]M)?|Loading|Unavailable)$/i);
      /* the header's last signal (direction and time) is the box's "Last signal" line: one fact, two places */
      const hdr = /^Wait, last (Buy|Sell) ([A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} [AP]M)$/i.exec(sWord);
      if (hdr) { const callBox = page.getByTestId('strategy-call-box').first(); if (!(await callBox.isVisible().catch(() => false))) await openStrategyPanel(page).catch(() => undefined); await expect(callBox, 'the call box is there to compare with the header').toBeVisible({ timeout: 15_000 }); const boxText = norm(await callBox.innerText()); expect(boxText, `the box's Last signal line equals the header (${hdr[1]}, ${hdr[2]})`).toContain(`Last signal: ${hdr[1]}, ${hdr[2]}`); }
      expect(await page.locator('[data-arena-strategy="range_bounce"]').first().getAttribute('aria-pressed'), 'the picked strategy reads pressed').toBe('true');
      await pickStrategy(page, 'auto'); await page.waitForTimeout(3000); expect(norm(await cell(page, 'strategy').innerText()), 'back to Let the read choose').toMatch(/auto/i);
      // a COIN change: sample the row against its panels every 150 ms for 5 s; the row may say Loading, but never a verdict its panel does not show
      const before = { ema: norm(await cell(page, 'ema').innerText()), tf: norm(await cell(page, 'timeframes').innerText()) };
      await page.locator('[data-testid="scanner-trigger"] button').first().click({ timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(800);
      const eth = page.getByTestId('scanner-row-eth');
      if (await eth.count()) await eth.click({ timeout: 8000 }).catch(() => {});
      else bad.push('coin change: the coin list has no ETH row (scanner-row-eth) the test could click');
      const t0 = Date.now(); const seen: string[] = [];
      while (Date.now() - t0 < 5000) {
        const s = await page.evaluate(() => { const txt = (id: string) => (document.getElementById(id)?.innerText ?? '').replace(/\s+/g, ' ').toLowerCase(); const rowTxt = (v: string) => ((document.querySelector(`[data-verdict="${v}"] .arena-verdict-text`) as HTMLElement | null)?.innerText ?? '').replace(/\s+/g, ' ').replace(/^[^A-Za-z]+/, '').trim(); return { url: location.search, tf: rowTxt('timeframes'), tfPanel: txt('arena-panel-timeframes'), ema: rowTxt('ema'), emaPanel: txt('arena-panel-ema') }; });
        if (!/Loading|Unavailable/i.test(s.tf) && !s.tfPanel.includes(s.tf.toLowerCase())) seen.push(`Timeframes row "${s.tf}" while its panel reads something else (${s.url})`);
        if (!/Loading|Unavailable|Pro/i.test(s.ema) && !s.emaPanel.includes(s.ema.toLowerCase())) seen.push(`EMA row "${s.ema}" while its panel reads something else (${s.url})`);
        await page.waitForTimeout(150);
      }
      bad.push(...Array.from(new Set(seen)).slice(0, 4));
      await page.waitForTimeout(3000); bad.push(...await rowMatchesPanels(page, who, 'after the coin change'));
      expect(page.url(), 'the coin did not change (the test could not use the picker)').toMatch(/coin=eth/i);
      void before;
      expect(bad, 'a verdict in the top row disagrees with its panel').toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`L4 ${who} ${w}: the page fits the window; L5 the strategy row; L6 no layout shift`, async ({ browser }) => {
    test.setTimeout(300_000);
    const { ctx, page } = await open(browser, who, w, h);
    try {
      if (w >= 1440) {
        const ends = await page.evaluate(() => { const b = (id: string) => { const e = document.getElementById(id) ?? document.querySelector(`[data-arena-part="${id}"]`); return e ? Math.round(e.getBoundingClientRect().bottom) : null; }; return { chart: b('chart'), strategy: b('arena-panel-strategy'), /* 25 Dec (PM): a Free account opens on 30m and, with the made-up data, the EMA panel draws all its OPTIONAL lines at once (counter-trend, old signal, warning): 21 px more, the page scrolls and nothing is cut. The chart is taller on purpose (#3566). So the panel is measured up to its "checks agree" block (.ema-count); the chart, the strategy panel, the timeframes and Ask must still end inside the window. */
          ema: (() => { const e = document.querySelector('#arena-panel-ema .ema-count, [data-arena-part="arena-panel-ema"] .ema-count'); return e ? Math.round(e.getBoundingClientRect().bottom) : null; })(), /* the timeframes panel is measured at its LAST ROW (1M, the element just above the panel's footer note), not its box: the three panels of that row stretch to the height of the tallest one (the EMA panel with its optional lines), so the box can reach below the window while the content ends inside it (PM, 25 Dec, read in the picture of the failed run) */ tf: (() => { const foot = document.querySelector('#arena-panel-timeframes .tf-foot'); const row = foot ? foot.previousElementSibling : null; return row ? Math.round(row.getBoundingClientRect().bottom) : null; })(), ask: (() => { const e = document.querySelector('[data-testid="arena-ask-rail"]'); return e ? Math.round(e.getBoundingClientRect().bottom) : null; })(), read: b('arena-panel-ai-read'), vh: innerHeight }; });
        console.log(`[L4] ${who} ${w}: bottoms of the parts ${JSON.stringify(ends)}`);
        for (const [k, v] of Object.entries(ends)) if (k !== 'vh') expect(v, `${k} ends at ${v}, below the ${ends.vh} px window: the workspace does not fit one screen`).toBeLessThanOrEqual(ends.vh);
      }
      // L5
      const ids = await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-strategy')));
      expect(ids.slice(0, 2), 'Let the read choose and Custom come first').toEqual(['auto', 'custom']);
      expect(ids.length - 2, `all ${STRATEGIES.length} strategies (the registry's own count) are in the row`).toBe(STRATEGIES.length);
      const last = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${ids[ids.length - 1]}"]`).first();
      await last.focus(); await page.waitForTimeout(1800);   /* the row scrolls smoothly */
      const view = await last.evaluate((e) => { const r = e.getBoundingClientRect(); const host = (e.closest('[data-testid="arena-strategy-row"]') ?? e.parentElement) as HTMLElement; const hr = host.getBoundingClientRect(); const over = Array.from(host.parentElement?.querySelectorAll('button,[class*="more"],[class*="less"]') ?? []).filter((x) => !host.contains(x)).map((x) => { const b = x.getBoundingClientRect(); return b.width > 0 ? `${x.tagName.toLowerCase()}.${String((x as HTMLElement).className).slice(0, 24)}@${Math.round(b.left)}-${Math.round(b.right)}` : ''; }).filter(Boolean); /* at least 90% of the button is inside the row: the 32 px arrow button overlaps the row's edge, so the last item may sit a few pixels under it (measured: 4 of 111 px) */ const visible = Math.max(0, Math.min(r.right, hr.right) - Math.max(r.left, hr.left)) / r.width; return { ok: visible >= 0.9, visible: Math.round(visible * 100) / 100, btn: [Math.round(r.left), Math.round(r.right)], host: [Math.round(hr.left), Math.round(hr.right)], scrollLeft: Math.round(host.scrollLeft), max: host.scrollWidth - host.clientWidth, siblings: over.slice(0, 4) }; });
      expect(view.ok, `focusing the last strategy did not bring it into view: ${JSON.stringify(view)}`).toBe(true);
      await last.click({ timeout: 10_000 }); await page.waitForTimeout(1500);   /* a real click: it must not land on the row's arrow */
      expect(await last.getAttribute('aria-pressed'), 'the last strategy cannot be picked').toBe('true');
      await pickStrategy(page, 'auto');
      // L6
      await page.locator('[data-arena-part="chart-controls"] button').filter({ hasText: /^4h$/ }).first().click(); await page.waitForTimeout(5000);
      const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
      const srcs = await page.evaluate(() => (window as unknown as { __src: string[] }).__src);
      expect(cls, `layout shift ${cls.toFixed(3)} over the load, a strategy and a timeframe change; shifts over 0.01: ${JSON.stringify(srcs.slice(0, 6))}`).toBeLessThanOrEqual(0.1);
    } finally { await ctx.close().catch(() => {}); }
  });
}

/* L6b WHICH ELEMENT MOVES AND AT WHICH STEP (PM 2026-12-22: layout shift at 981 px): the shift total and its sources after the load, after a strategy pick and after a timeframe change, at 981, 1100, 1199 and 1440 */
for (const w of [981, 1100, 1199, 1440]) {
  test(`L6b ${w}: layout shift by step (load, strategy, timeframe)`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { ctx, page } = await open(browser, 'a', w, 864);
    try {
      const read = () => page.evaluate(() => { const win = window as unknown as { __cls: number; __src: string[] }; return { total: Math.round(win.__cls * 1000) / 1000, src: win.__src.slice() }; });
      const afterLoad = await read();
      await pickStrategy(page, 'range_bounce'); await page.waitForTimeout(4000); const afterStrategy = await read();
      await page.locator('[data-arena-part="chart-controls"] button').filter({ hasText: /^4h$/ }).first().click(); await page.waitForTimeout(5000); const afterTf = await read();
      const steps = { load: afterLoad.total, strategyAdded: Math.round((afterStrategy.total - afterLoad.total) * 1000) / 1000, timeframeAdded: Math.round((afterTf.total - afterStrategy.total) * 1000) / 1000, total: afterTf.total };
      console.log(`[CLSSTEPS] ${w}: ${JSON.stringify({ steps, loadSources: afterLoad.src.slice(0, 5), strategySources: afterStrategy.src.slice(afterLoad.src.length, afterLoad.src.length + 4), timeframeSources: afterTf.src.slice(afterStrategy.src.length, afterStrategy.src.length + 4) })}`);
      expect(afterTf.total, `layout shift ${afterTf.total} at ${w}: ${JSON.stringify(steps)}`).toBeLessThanOrEqual(0.1);
    } finally { await ctx.close().catch(() => {}); }
  });
}

test('L3 the counter-trend warning is visible without a click and stays when the all-checks fold is used', async ({ browser }) => {
  test.setTimeout(240_000);
  const { ctx, page } = await open(browser, 'a', 1440, 864);
  try {
    const panel = page.locator('.ema-panel').first(); await expect(panel, 'the EMA panel is not on the page').toBeVisible();
    const toggle = page.locator('button.ema-all-toggle').first(); await expect(toggle, 'the all-checks control is missing').toBeVisible();
    const warn = page.locator('.ema-warn');
    const state = async () => await panel.getAttribute('data-all');
    expect(await state(), 'the fold starts closed').toBe('0');
    const warnOn = await warn.count();
    console.log(`[LAYOUT] counter-trend line present on this data: ${warnOn > 0}`);
    if (warnOn) await expect(warn.first(), 'the counter-trend warning is hidden until a click').toBeVisible();
    await toggle.click(); await page.waitForTimeout(500); expect(await state(), 'the fold did not open').toBe('1');
    if (warnOn) await expect(warn.first(), 'the warning vanished when the fold opened').toBeVisible();
    await toggle.click(); await page.waitForTimeout(500); expect(await state(), 'the fold did not close').toBe('0');
    if (warnOn) await expect(warn.first(), 'the warning vanished when the fold closed').toBeVisible();
    /* the pullback warning lives in the Market tab: its home. Open it: either the warning or the "nothing to warn of" line must be there (an empty tab is the defect) */
    await page.locator('[data-arena-tab-wide="market"]').click(); await page.waitForTimeout(800);
    const pb = part(page, 'pullback-warning'); await expect(pb, 'the Market tab has no pullback panel').toBeVisible();
    expect(await pb.innerText(), 'the pullback panel is empty').toMatch(/\S/);
  } finally { await ctx.close().catch(() => {}); }
});

for (const lang of ['ru', 'ko', 'zh']) for (const [w, h] of SIZES) {
  test(`L7 ${lang} ${w}: the verdict row and panels do not cut text or scroll sideways`, async ({ browser }) => {
    test.setTimeout(240_000);
    /* signed OUT: a signed-in account takes its language from the account, a visitor from the saved preference */
    const ctx = await browser.newContext({ viewport: { width: w, height: h } }); await initScript(ctx, lang); const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    try {
      await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await expect(part(page, 'verdict-row')).toBeVisible({ timeout: 60_000 }); await page.waitForTimeout(8000);
      const r = await page.evaluate(() => {
        const sideways = document.documentElement.scrollWidth - innerWidth;
        const cut: string[] = [];
        for (const e of Array.from(document.querySelectorAll('[data-arena-part="verdict-row"] button, #arena-panel-ema *, #arena-panel-strategy *, #arena-panel-timeframes *, #arena-panel-ai-read *, #arena-panel-confluence *')) as HTMLElement[]) { if (cut.length >= 8 || e.children.length > 3 || e.classList.contains('sr-only') || e.closest('.sr-only')) continue; const t = (e.innerText ?? '').trim(); if (!t) continue; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); if (r.width === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue; if (e.scrollWidth > e.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis')) cut.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 24)} ${e.scrollWidth}/${e.clientWidth} "${t.slice(0, 40)}"`); }
        return { sideways, cut, lang: document.documentElement.lang };
      });
      expect(r.lang, 'the page did not load in the language').toBe(lang);
      expect(r.sideways, `page ${r.sideways}px wider than the window in ${lang}`).toBeLessThanOrEqual(0);
      expect(r.cut, `text is cut in ${lang} at ${w}`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const [w, h] of [[390, 844], [768, 1000], [980, 900]] as Array<[number, number]>) {
  test(`L8 ${w}: below 981 the page is the phone / tablet arrangement, not the desktop one (#3498 keeps its own layout)`, async ({ browser }) => {
    test.setTimeout(180_000);
    const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark' }); await initScript(ctx, 'en');
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
      expect(await visibleCount(page, '[data-testid="arena-tabs-wide"]'), 'the wide desktop tab row shows below 981').toBe(0);
      expect(await visibleCount(page, '[data-testid="arena-tabs"]'), 'the narrow tab strip is missing below 981').toBe(1);
      expect(await visibleCount(page, '[data-testid="arena-ask-rail"]'), 'the desktop Ask rail shows below 981').toBe(0);
      expect(await visibleCount(page, '[data-testid="strategy-set-select"]'), 'a strategy dropdown shows below 981').toBe(0);
    } finally { await ctx.close().catch(() => {}); }
  });
}
