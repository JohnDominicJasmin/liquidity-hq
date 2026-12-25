/* THE FOUR RELEASE BLOCKERS FOUND IN THE PHONE CHART (#3570 and after), WRITTEN BEFORE THE FIX: RED ON DEV NOW, GREEN WHEN DEV'S FIX PR LANDS. Phone, 390 x 844 (history and fullscreen also at 360 x 800), dark.
 * Dispatch-only (E2E_BASE_URL set, or QA_SWEEP). H and F run signed out and write nothing; D and L sign in as the Pro fixture A (local-database runner), D with the AI answer FULFILLED in the browser (zero billed calls, the paid-AI fence is asserted).
 * Every check PRINTS `[FIX3570B] <case>: OK|BROKEN <what it saw>` before it is judged; a test fails when any check of it is BROKEN. The expectations are the statements of PM and the owner (below), never what the code does.
 *
 *   H1  HISTORY, PICKS: the Arena is opened from /about. Pick 30m, then 2h, then 1w from "More timeframes". After EACH pick the address holds ?tf=<the pick> and the chart shows it. ONE Back then leaves the Arena for /about: no dead step.
 *       THE MECHANISM (read in the code): the list adds one history step while it is open (lib/useBackCloses.ts, id chart-list) and takes it away again a moment after it closes, but only `if ours()`, that is, only while the entry's state still
 *       carries the step's mark. A timeframe change makes the Arena write `window.history.replaceState(null, ...)` (app/(main)/arena/page.tsx, "Sync coin + tf to URL"): state null, the mark is gone, the step is never taken away: one dead step per pick.
 *   H2  HISTORY, FULLSCREEN: a timeframe change INSIDE fullscreen (a toolbar button, and the More list), then leave fullscreen with the button, then ONE Back leaves the Arena. Same mechanism: the fullscreen step (id chart-full).
 *   F   FULLSCREEN AND LAYERS: in fullscreen open Layers, flip Market structure (client state only), close the list by (a) a tap outside, (b) Escape, (c) its own button, (d) Back: fullscreen STAYS each time and the list is closed; then ONE Back leaves fullscreen
 *       (the Arena stays), and ONE more Back leaves the page. THE MECHANISM: closing the list in any way but Back takes its step away with history.back(), and the popstate that causes is read by the fullscreen step's own listener as a Back: fullscreen is left too; and a real Back
 *       reaches BOTH listeners.
 *   D   DRAW STRUCTURE IN THE PHONE LAYERS LIST (Pro, 4h, the answer stubbed): D1 "Clear" clears (rows, panel, the chart's proposal overlays, the row's on-state); D2 the row collapses the panel and it STAYS closed (also across re-renders);
 *       D3 a FAILED read and D4 an EMPTY read are visible although the list was closed while the read was running (the message exists on screen, not only inside the closed list). THE MECHANISM: dsError / dsNone are drawn only inside the list's panel.
 *   L   THE LOOK: L1 Quick at its daily limit looks different from a live Quick (background, colour, opacity, icon opacity), also hovered; L2 Set Alert on a coin it cannot cover looks different from Set Alert on a coin it covers. The old arena-used-up U1 only
 *       compared a used-up button with a DISABLED one (and up to 980 px asked them to be equal), which is how both can look exactly like a live button and pass; this test compares each with the LIVE button in the same build, and prints the four numbers.
 *       Ways the old tests missed it: B1/B3 of arena-phone-toolbar-3570 open and close a list but never PICK a row (no tf change, so no replaceState), and never open a list inside fullscreen.
 * WHAT THIS CANNOT PROVE: the look to a person (it compares computed colours), a real phone's Back gesture (page.goBack is the browser's Back). */
import { test, expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence, assertNoUnstubbedPaidAi } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL (a deployed site) or QA_SWEEP (a runner build)');
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own phone windows'); });

const TAG = '[FIX3570B]';
const VPS: Array<[number, number]> = [[390, 844], [360, 800]];
type Say = (c: string, ok: boolean, detail?: unknown) => void;
function checks(label: string): { say: Say; info: (c: string, d: unknown) => void; bad: string[] } {
  const bad: string[] = []; const show = (d: unknown) => (typeof d === 'string' ? d : JSON.stringify(d));
  return {
    bad,
    say: (c, ok, detail = '') => { console.log(`${TAG} ${label} ${c}: ${ok ? 'OK' : 'BROKEN'} ${show(detail)}`); if (!ok) bad.push(`${c} ${show(detail)}`.slice(0, 420)); },
    info: (c, d) => { console.log(`${TAG} ${label} ${c}: INFO ${show(d)}`); },
  };
}
const done = (label: string, bad: string[]) => expect(bad, `checks BROKEN (${label}):\n${bad.join('\n')}`).toEqual([]);

const initScript = () => { try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } };
async function phone(browser: Browser, w: number, h: number): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, colorScheme: 'dark' });
  await ctx.addInitScript(initScript);
  return { ctx, page: await ctx.newPage() };
}
async function phonePro(browser: Browser, w: number, h: number): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark', context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript(initScript);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  return { ctx, page };
}
const bar = (page: Page) => page.locator('[data-arena-part="chart-controls"]').first();
const menuOf = (page: Page) => bar(page).locator('.klc-pmenu');
const moreBtn = (page: Page) => bar(page).locator('.klc-more-btn').first();
const layersBtn = (page: Page) => bar(page).locator('.klc-layers-btn').first();
const fsBtn = (page: Page) => bar(page).locator('.klc-fullscreen-btn').first();
const ARENA = (tf: string) => `/arena?coin=btc&tf=${tf}`;

/** a page before the Arena, so one Back has somewhere to go; then the Arena by a full load */
async function toArenaFromAbout(page: Page, tf = '1h', signedIn = false) {
  await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(800);
  if (signedIn) await gotoSignedIn(page, ARENA(tf)); else await page.goto(ARENA(tf), { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await expect(bar(page), 'the chart toolbar is not on the page').toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(6000);
}
/** a real tap at the centre of an element, by coordinates (what a finger does) */
async function tapCentre(page: Page, l: Locator) {
  await l.scrollIntoViewIfNeeded().catch(() => {});
  const b = await l.boundingBox(); if (!b) throw new Error('nothing to tap');
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
}
/** a tap on the chart's lower left corner: outside both lists and every button */
async function tapOutside(page: Page) {
  const c = await page.locator('[data-arena-part="chart"]').first().boundingBox(); if (!c) throw new Error('no chart box');
  await page.touchscreen.tap(c.x + 14, c.y + c.height - 26);
}
const isFull = (page: Page) => page.evaluate(() => !!document.fullscreenElement || !!document.querySelector('.klc-fs-fallback'));
const where = (page: Page) => page.evaluate(() => ({ path: location.pathname, tf: new URLSearchParams(location.search).get('tf'), length: history.length, state: JSON.stringify(history.state) }));
const chosenTf = (page: Page) => bar(page).locator('.klc-tf-btn.on').first().innerText().then((s) => s.trim()).catch(() => '');
async function back(page: Page) { await page.goBack({ timeout: 10_000 }).catch(() => null); await page.waitForTimeout(1500); }
async function openList(page: Page, which: 'tf' | 'layers') {
  await tapCentre(page, which === 'tf' ? moreBtn(page) : layersBtn(page));
  await expect(menuOf(page), `the ${which} list did not open`).toHaveCount(1, { timeout: 8000 }); await page.waitForTimeout(500);
}
/** a row of the "More timeframes" list by its short name (30m, 2h, 1w, 1M) */
const tfRow = (page: Page, t: string) => menuOf(page).locator('.klc-pmenu-row', { has: page.locator('b', { hasText: new RegExp(`^${t}$`) }) }).first();

/* ═════════════ H1 and H2: the history ═════════════ */
for (const [w, h] of VPS) {
  const vp = `${w}x${h}`;
  test(`H1 ${vp}: picks from More timeframes keep the address on the chart's timeframe and leave no dead step (one Back leaves the Arena)`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { say, info, bad } = checks(`H1 ${vp}`);
    const { ctx, page } = await phone(browser, w, h);
    try {
      await toArenaFromAbout(page);
      info('before any pick', await where(page));
      for (const pick of ['30m', '2h', '1w']) {
        await openList(page, 'tf');
        await tapCentre(page, tfRow(page, pick)); await page.waitForTimeout(1200);
        const at = await where(page);
        say(`after ${pick}: the address holds tf=${pick}`, at.tf === pick, at);
        say(`after ${pick}: the chart shows ${pick} as the chosen timeframe`, (await chosenTf(page)) === pick, { chosen: await chosenTf(page) });
        say(`after ${pick}: the list is closed`, (await menuOf(page).count()) === 0, { lists: await menuOf(page).count() });
      }
      await back(page);
      const after = await where(page);
      say('ONE Back after three picks leaves the Arena: the page before it (/about) is shown', after.path === '/about', { afterOneBack: after });
      if (after.path === '/arena') say('a Back that stays on the Arena: the address still holds the chart\'s CURRENT timeframe (it must never say one thing while the chart shows another)', after.tf === (await chosenTf(page)), { address: after.tf, chart: await chosenTf(page) });
      if (after.path !== '/about') {
        await back(page); const second = await where(page); info('what a SECOND Back does (how many dead steps there were)', second);
        if (second.path !== '/about') { await back(page); info('and a THIRD', await where(page)); }
      }
    } finally { await ctx.close().catch(() => {}); }
    done(`H1 ${vp}`, bad);
  });

  test(`H2 ${vp}: a timeframe change inside fullscreen (a toolbar button, then the More list), leaving fullscreen by its button, then ONE Back leaves the Arena`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { say, info, bad } = checks(`H2 ${vp}`);
    const { ctx, page } = await phone(browser, w, h);
    try {
      for (const how of ['a toolbar button (4h)', 'the More list (2h)'] as const) {
        await toArenaFromAbout(page);
        await tapCentre(page, fsBtn(page)); await page.waitForTimeout(1500);
        say(`${how}: fullscreen is on`, await isFull(page), await where(page));
        if (how.startsWith('a toolbar')) { await tapCentre(page, bar(page).locator('.klc-tf-btn', { hasText: /^4h$/ }).first()); }
        else { await openList(page, 'tf'); await tapCentre(page, tfRow(page, '2h')); }
        await page.waitForTimeout(1200);
        const want = how.includes('4h') ? '4h' : '2h'; const at = await where(page);
        say(`${how}: the address holds tf=${want} and the chart shows it`, at.tf === want && (await chosenTf(page)) === want, { address: at, chosen: await chosenTf(page) });
        say(`${how}: still in fullscreen after the change`, await isFull(page));
        await tapCentre(page, fsBtn(page)); await page.waitForTimeout(1500);
        say(`${how}: the fullscreen button leaves fullscreen`, !(await isFull(page)));
        await back(page);
        const after = await where(page);
        say(`${how}: ONE Back after leaving fullscreen leaves the Arena (no dead step)`, after.path === '/about', { afterOneBack: after });
      }
    } finally { await ctx.close().catch(() => {}); }
    done(`H2 ${vp}`, bad);
  });
}

/* ═════════════ F: fullscreen and the Layers list ═════════════ */
const CLOSERS: Array<[string, string, (p: Page) => Promise<void>]> = [
  ['a', 'a tap outside', async (p) => { await tapOutside(p); }],
  ['b', 'Escape', async (p) => { await p.keyboard.press('Escape'); }],
  ['c', 'its own button', async (p) => { await tapCentre(p, layersBtn(p)); }],
  ['d', 'Back', async (p) => { await p.goBack({ timeout: 10_000 }).catch(() => null); }],
];
for (const [w, h] of VPS) for (const [id, name, close] of CLOSERS) test(`F${id} ${w}x${h}: in fullscreen, a Layers list closed by ${name} leaves fullscreen on; then one Back leaves fullscreen and one more leaves the page`, async ({ browser }) => {
  test.setTimeout(240_000);
  const { say, info, bad } = checks(`F${id} ${w}x${h}`);
  const { ctx, page } = await phone(browser, w, h);
  try {
    await toArenaFromAbout(page);
    await tapCentre(page, fsBtn(page)); await page.waitForTimeout(1500);
    say('fullscreen is on', await isFull(page), await where(page));
    await openList(page, 'layers');
    const sw = menuOf(page).getByRole('switch', { name: /market structure/i }).first();
    const before = await sw.getAttribute('aria-checked');
    await tapCentre(page, sw); await page.waitForTimeout(700);
    const flipped = await sw.getAttribute('aria-checked');
    say('Market structure flips (client state only)', before !== null && flipped !== null && flipped !== before, { before, flipped });
    say('the list is still open after the flip, fullscreen still on', (await menuOf(page).count()) === 1 && (await isFull(page)));
    await close(page); await page.waitForTimeout(1500);
    const lists = await menuOf(page).count(); const full = await isFull(page); const at = await where(page);
    say(`the list is closed by ${name}`, lists === 0, { lists });
    say(`FULLSCREEN STAYS after the list is closed by ${name}`, full, { fullscreen: full, at });
    say('still on the Arena', at.path === '/arena', at);
    /* one Back leaves fullscreen, the Arena stays; one more leaves the page */
    await back(page);
    const afterFirst = await where(page); const fullAfterFirst = await isFull(page);
    say('ONE Back leaves fullscreen (it was on before this Back) and the Arena stays', full && !fullAfterFirst && afterFirst.path === '/arena', { fullscreenBefore: full, fullscreenAfter: fullAfterFirst, at: afterFirst });
    await back(page);
    const afterSecond = await where(page);
    say('ONE MORE Back leaves the page (to /about)', afterSecond.path === '/about', { at: afterSecond });
    if (afterSecond.path !== '/about') { await back(page); info('the next Back', await where(page)); }
  } finally { await ctx.close().catch(() => {}); }
  done(`F${id} ${w}x${h}`, bad);
});

/* ═════════════ D: Draw Structure in the phone Layers list (Pro, 4h, the AI answer stubbed) ═════════════ */
type DsMode = { kind: 'ok' | 'empty' | 'fail'; delay: number; calls: number };
async function drawStructureArena(browser: Browser, mode: DsMode) {
  const { ctx, page } = await phonePro(browser, 390, 844);
  await page.route('**/api/draw-structure', async (route) => {
    mode.calls += 1;
    if (mode.delay) await new Promise((r) => setTimeout(r, mode.delay));
    if (mode.kind === 'fail') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'QA_STUB', message: 'QA stub: the read failed' }) });
    if (mode.kind === 'empty') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ structures: [] }) });
    const HOUR = 4 * 3_600_000; const t0 = Math.floor(Date.now() / HOUR) * HOUR - 120 * HOUR;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ structures: ['trendline', 'channel', 'horizontal'].map((type, n) => ({ type, side: n % 2 ? 'high' : 'low', touchTimestamps: [t0 + n * 10 * HOUR, t0 + (n * 10 + 30) * HOUR, t0 + (n * 10 + 60) * HOUR], from: { timestamp: t0 + n * 10 * HOUR, price: 100 + n }, to: { timestamp: t0 + (n * 10 + 60) * HOUR, price: 110 + n } })) }) });
  });
  await gotoSignedIn(page, ARENA('4h'));
  await expect(bar(page), 'the chart toolbar is not on the page').toBeVisible({ timeout: 60_000 }); await page.waitForTimeout(6000);
  return { ctx, page };
}
const dsRow = (page: Page) => menuOf(page).locator('.klc-pmenu-action', { hasText: /draw structure|reading the chart/i }).first();
const proposalOverlays = (page: Page) => page.evaluate(() => { const s = (window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: Array<{ groupId: string | null }> } } }).__LHQ_QA_CHART__; return s ? s.get().overlays.filter((o) => o.groupId === 'structure_proposals').length : -1; });

test('D1 and D2 390x844: Draw Structure in the Layers list: Clear clears; the row collapses the panel and it stays collapsed', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); test.setTimeout(240_000);
  const { say, info, bad } = checks('D1 D2 390x844'); const mode: DsMode = { kind: 'ok', delay: 0, calls: 0 };
  const { ctx, page } = await drawStructureArena(browser, mode);
  try {
    await openList(page, 'layers');
    const row = dsRow(page); say('the Draw Structure row is in the list at 4h (Pro)', (await row.count()) === 1, { rows: await row.count() });
    await tapCentre(page, row); await page.waitForTimeout(2500);
    const sub = menuOf(page).locator('.klc-pmenu-sub').filter({ has: page.locator('.klc-draw-item') }).first();
    say('the read opens the panel in the list with the proposals and a Clear button', (await sub.locator('.klc-draw-item').count()) >= 2 && (await sub.locator('.klc-draw-clear').count()) === 1, { items: await sub.locator('.klc-draw-item').count(), requests: mode.calls });
    const overlays0 = await proposalOverlays(page); info('proposal overlays on the chart (the dev seam; -1 = no seam)', overlays0);
    say('the row says it is expanded and has proposals', (await row.getAttribute('aria-expanded')) === 'true' && /\bon\b/.test((await row.getAttribute('class')) ?? ''), { expanded: await row.getAttribute('aria-expanded'), cls: await row.getAttribute('class') });
    /* D2: the row collapses the panel (no new request), and it stays collapsed */
    await tapCentre(page, row); await page.waitForTimeout(800);
    say('D2 the row collapses the panel', (await row.getAttribute('aria-expanded')) === 'false' && (await menuOf(page).locator('.klc-pmenu-sub .klc-draw-item').count()) === 0, { expanded: await row.getAttribute('aria-expanded'), items: await menuOf(page).locator('.klc-pmenu-sub .klc-draw-item').count(), requests: mode.calls });
    say('D2 collapsing asked for nothing new', mode.calls === 1, { requests: mode.calls });
    const sw = menuOf(page).getByRole('switch', { name: /market structure/i }).first();
    await tapCentre(page, sw); await page.waitForTimeout(500); await tapCentre(page, sw); await page.waitForTimeout(3500);   /* two re-renders and the live feed's ticks */
    say('D2 the panel STAYS collapsed after re-renders (a flip of a switch twice and 3.5 s of ticks)', (await row.getAttribute('aria-expanded')) === 'false' && (await menuOf(page).locator('.klc-pmenu-sub .klc-draw-item').count()) === 0, { expanded: await row.getAttribute('aria-expanded'), items: await menuOf(page).locator('.klc-pmenu-sub .klc-draw-item').count() });
    /* D1: open it again (no new request), then Clear */
    await tapCentre(page, row); await page.waitForTimeout(800);
    say('D1 the row opens the panel again with no new request', (await row.getAttribute('aria-expanded')) === 'true' && mode.calls === 1, { requests: mode.calls });
    await tapCentre(page, menuOf(page).locator('.klc-draw-clear').first()); await page.waitForTimeout(1000);
    say('D1 Clear removes the proposals from the panel and closes it', (await menuOf(page).locator('.klc-pmenu-sub .klc-draw-item').count()) === 0 && (await row.getAttribute('aria-expanded')) === 'false', { items: await menuOf(page).locator('.klc-pmenu-sub .klc-draw-item').count(), expanded: await row.getAttribute('aria-expanded') });
    say('D1 Clear clears the row\'s on-state (no proposals left)', !/\bon\b/.test((await row.getAttribute('class')) ?? ''), { cls: await row.getAttribute('class') });
    if (overlays0 >= 0) say('D1 Clear removes the proposal lines from the chart', (await proposalOverlays(page)) === 0, { before: overlays0, after: await proposalOverlays(page) });
    say('the Layers list is still open after Clear', (await menuOf(page).count()) === 1);
    assertNoUnstubbedPaidAi(page, 'arena-phone-fixes-3570b D1 D2');
  } finally { await ctx.close().catch(() => {}); }
  done('D1 D2', bad);
});

for (const kind of ['fail', 'empty'] as const) test(`D${kind === 'fail' ? 3 : 4} 390x844: a ${kind === 'fail' ? 'FAILED' : 'EMPTY'} read is visible although the list was closed while it was running`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); test.setTimeout(240_000);
  const { say, info, bad } = checks(`D${kind === 'fail' ? 3 : 4} 390x844`); const mode: DsMode = { kind, delay: 0, calls: 0 };
  const { ctx, page } = await drawStructureArena(browser, mode);
  const text = kind === 'fail' ? 'QA stub: the read failed' : 'Nothing proposed on this window.';
  const visible = () => page.getByText(text, { exact: false }).evaluateAll((els) => els.filter((e) => { const r = (e as HTMLElement).getBoundingClientRect(); const cs = getComputedStyle(e as HTMLElement); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && r.bottom > 0 && r.top < innerHeight; }).length);
  try {
    /* CONTROL: with the list kept open the message is on screen (so the stub and the words are right) */
    await openList(page, 'layers'); await tapCentre(page, dsRow(page)); await page.waitForTimeout(2500);
    say(`CONTROL: with the list open the ${kind === 'fail' ? 'failure' : 'empty'} message "${text}" is visible`, (await visible()) >= 1, { visible: await visible(), requests: mode.calls });
    await page.keyboard.press('Escape'); await page.waitForTimeout(800);
    say('CONTROL: the list is closed', (await menuOf(page).count()) === 0);
    info('what is on screen when the list is closed again after that read', { visible: await visible() });
    /* THE CASE: the list is closed WHILE the read runs */
    await page.reload({ waitUntil: 'domcontentloaded' }); await expect(bar(page)).toBeVisible({ timeout: 60_000 }); await page.waitForTimeout(6000);
    mode.delay = 3000;
    await openList(page, 'layers'); await tapCentre(page, dsRow(page)); await page.waitForTimeout(600);
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    say('the list is closed while the read is still running', (await menuOf(page).count()) === 0 && mode.calls >= 2, { lists: await menuOf(page).count(), requests: mode.calls });
    await page.waitForTimeout(5000);
    const seen = await visible();
    say(`the ${kind === 'fail' ? 'failure' : 'empty'} message "${text}" is visible on the page after the read ended, with the list closed`, seen >= 1, { visibleElements: seen, listOpen: (await menuOf(page).count()) === 1 });
    assertNoUnstubbedPaidAi(page, `arena-phone-fixes-3570b D${kind}`);
  } finally { await ctx.close().catch(() => {}); }
  done(`D${kind === 'fail' ? 3 : 4}`, bad);
});

/* ═════════════ L: the look of a used-up Quick and of Set Alert on a coin it cannot cover ═════════════ */
const look = (loc: Locator) => loc.evaluate((el) => {
  const b = el as HTMLButtonElement; const s = getComputedStyle(b); const ico = b.querySelector('.arena-ico') as SVGElement | null;
  return { bg: s.backgroundColor, color: s.color, op: s.opacity, icoOp: ico ? getComputedStyle(ico).opacity : null, ariaDisabled: b.getAttribute('aria-disabled'), disabled: b.disabled, cls: b.className.slice(0, 80) };
});
type Look = Awaited<ReturnType<typeof look>>;
const same = (a: Look, b: Look) => a.bg === b.bg && a.color === b.color && a.op === b.op && a.icoOp === b.icoOp;
const key = (a: Look) => `${a.bg} | ${a.color} | op ${a.op} | icon ${a.icoOp}`;
async function lookAndHover(page: Page, loc: Locator): Promise<{ rest: Look; hover: Look }> {
  await page.mouse.move(2, 2); await page.waitForTimeout(300); const rest = await look(loc);
  await loc.hover({ timeout: 8_000 }).catch(() => {}); await page.waitForTimeout(400); const hover = await look(loc);
  await page.mouse.move(2, 2); return { rest, hover };
}
async function lookArena(browser: Browser, coin: string, usage: { qu: number; ql: number; du: number; dl: number }) {
  const { ctx, page } = await phonePro(browser, 390, 844); const posts: string[] = [];
  await page.route('**/api/grok', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: { quick_used: usage.qu, quick_limit: usage.ql, deep_used: usage.du, deep_limit: usage.dl } }) });
    posts.push(route.request().postData() ?? ''); return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ code: 'RATE_LIMIT', error: 'rate limited', usage: { quick_used: usage.ql, quick_limit: usage.ql, deep_used: usage.dl, deep_limit: usage.dl } }) });
  });
  await gotoSignedIn(page, `/arena?coin=${coin}&tf=1h`); await page.waitForTimeout(9000);
  return { ctx, page, posts };
}
test('L1 390x844: Quick at its daily limit looks different from a live Quick, at rest and hovered', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); test.setTimeout(300_000);
  const { say, info, bad } = checks('L1 390x844');
  const live = await lookArena(browser, 'btc', { qu: 3, ql: 50, du: 1, dl: 10 }); let used: Awaited<ReturnType<typeof lookArena>> | null = null;
  try {
    const liveQ = await lookAndHover(live.page, live.page.locator('button.arena-quick-btn').first());
    used = await lookArena(browser, 'btc', { qu: 50, ql: 50, du: 10, dl: 10 });
    const usedQ = await lookAndHover(used.page, used.page.locator('button.arena-quick-btn').first());
    info('live Quick, at rest', key(liveQ.rest)); info('live Quick, hovered', key(liveQ.hover)); info('used-up Quick, at rest', key(usedQ.rest)); info('used-up Quick, hovered', key(usedQ.hover));
    say('the used-up button is the used-up one (aria-disabled true, still tappable) and the live one is not', usedQ.rest.ariaDisabled === 'true' && !usedQ.rest.disabled && liveQ.rest.ariaDisabled !== 'true', { used: usedQ.rest.ariaDisabled, live: liveQ.rest.ariaDisabled });
    say('a used-up Quick looks DIFFERENT from a live Quick (background, colour, opacity or icon)', !same(usedQ.rest, liveQ.rest), { used: key(usedQ.rest), live: key(liveQ.rest) });
    say('a used-up Quick at rest looks different from a live Quick HOVERED (it must not read as a button about to be pressed)', !same(usedQ.rest, liveQ.hover), { used: key(usedQ.rest), liveHovered: key(liveQ.hover) });
    say('a used-up Quick hovered looks different from a live Quick hovered', !same(usedQ.hover, liveQ.hover), { used: key(usedQ.hover), live: key(liveQ.hover) });
    say('no request was made by looking', live.posts.length === 0 && used.posts.length === 0, { posts: live.posts.length + used.posts.length });
  } finally { await live.ctx.close().catch(() => {}); await used?.ctx.close().catch(() => {}); }
  done('L1', bad);
});

test('L2 390x844: Set Alert on a coin it cannot cover looks different from Set Alert on a coin it covers', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); test.setTimeout(300_000);
  const { say, info, bad } = checks('L2 390x844');
  const ok = await lookArena(browser, 'btc', { qu: 3, ql: 50, du: 1, dl: 10 }); let no: Awaited<ReturnType<typeof lookArena>> | null = null;
  /* found by its own (hidden on a phone) word: on a coin it cannot cover the button's accessible name is its title, "Price alerts cover the main coins only." */
  const setAlert = (p: Page) => p.locator('.arena-run-row > button', { has: p.locator('.arena-btn-txt', { hasText: /^\s*set alert\s*$/i }) }).first();
  try {
    const supported = await lookAndHover(ok.page, setAlert(ok.page));
    no = await lookArena(browser, 'hk0700', { qu: 3, ql: 50, du: 1, dl: 10 });
    const unsupported = await lookAndHover(no.page, setAlert(no.page));
    info('Set Alert on BTC (covered), at rest', key(supported.rest)); info('Set Alert on BTC, hovered', key(supported.hover)); info('Set Alert on HK0700 (not covered), at rest', key(unsupported.rest)); info('Set Alert on HK0700, hovered', key(unsupported.hover));
    say('the button is the disabled one on a coin it cannot cover (and the live one is not disabled)', unsupported.rest.disabled && !supported.rest.disabled, { unsupported: unsupported.rest.disabled, supported: supported.rest.disabled });
    say('Set Alert on a coin it cannot cover looks DIFFERENT from Set Alert on a coin it covers', !same(unsupported.rest, supported.rest), { unsupported: key(unsupported.rest), supported: key(supported.rest) });
    say('and different from the covered button hovered', !same(unsupported.rest, supported.hover), { unsupported: key(unsupported.rest), supportedHovered: key(supported.hover) });
  } finally { await ok.ctx.close().catch(() => {}); await no?.ctx.close().catch(() => {}); }
  done('L2', bad);
});
