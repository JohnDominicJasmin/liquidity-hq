import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { windowOpen } from './_nav';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { gotoGuarded } from './_shared';

/* THE BY-HAND CHECKS OF THE RELEASE ROWS THAT HAVE NO TEST OF THEIR OWN (PM, 26 Dec): each test does one thing a person does, in the runner's browser, and prints "[HAND] row N WxH: did ...; saw ...: PASS|FAIL". Rows: 3, 10, 53, 54, 55, 56, 58, 117, 122.
 * Row 57 (Back with the menu open) is proven by nav-windows V7-menu. Runner build, dispatch-only, nothing is written to the server (every write is stubbed). */
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
const say = (row: string, vp: string, ok: boolean, what: string) => console.log(`[HAND] row ${row} ${vp}: ${ok ? 'PASS' : 'FAIL'} ${what}`);
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
async function open(browser: import('@playwright/test').Browser, who: 'out' | 'a' | 'b', w: number, h: number, touch: boolean) {
  const ctx = who === 'out' ? await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }) : await signedInContext(browser, who, { viewport: { width: w, height: h }, theme: 'dark', context: touch ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(init); const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page); return { ctx, page };
}
const openChat = async (page: Page) => { await page.evaluate(() => window.dispatchEvent(new CustomEvent('grok-chat', { detail: {} }))); await page.waitForTimeout(1200); return page.locator('.gchat-panel').first(); };

for (const [w, h] of [[1280, 500], [390, 560]] as Array<[number, number]>) {
  test(`row 53 ${w}x${h}: the chat's close button is on screen in a short window`, async ({ browser }) => {
    test.skip(!AUTH_READY, AUTH_SKIP_REASON); const { ctx, page } = await open(browser, 'a', w, h, w < 700);
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(4000); const panel = await openChat(page);
      const close = panel.locator('button[aria-label][title], button.gchat-icon-btn').filter({ hasText: '✕' }).first(); await expect(close, 'no close button in the chat').toBeVisible({ timeout: 10_000 });
      const b = (await close.boundingBox())!; const ok = b.y >= 0 && b.y + b.height <= h && b.x >= 0 && b.x + b.width <= w;
      say('53', `${w}x${h}`, ok, `opened the chat in a ${w}x${h} window; the close button box is x ${b.x.toFixed(0)}-${(b.x + b.width).toFixed(0)}, y ${b.y.toFixed(0)}-${(b.y + b.height).toFixed(0)} (window ${w}x${h})`); expect(ok, 'the close button is off screen').toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });
}

test('row 54 390: the first tap on a help icon opens it and it stays open', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'out', 390, 844, true);
  try {
    await gotoGuarded(page, '/faq'); await page.waitForTimeout(1500); await gotoGuarded(page, '/dashboard'); await page.waitForTimeout(5000);
    const icon = page.locator('.tip-icon:visible').first(); await expect(icon, 'no help icon on the page').toBeVisible({ timeout: 20_000 });
    await icon.scrollIntoViewIfNeeded(); await icon.tap(); await page.waitForTimeout(900);
    const tip = page.locator('[role="tooltip"]:visible').first(); const open1 = await tip.isVisible().catch(() => false);
    say('54', '390x844', open1, `tapped one help icon once with a real touch; after 0.9 s the tooltip is ${open1 ? 'open' : 'closed'}`); expect(open1, 'the first tap opened and closed the tooltip').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

for (const [w, h] of [[1280, 500], [390, 560]] as Array<[number, number]>) {
  test(`row 55 ${w}x${h}: the upgrade window scrolls in a short window and its last button can be reached`, async ({ browser }) => {
    test.skip(!AUTH_READY, AUTH_SKIP_REASON); const { ctx, page } = await open(browser, 'b', w, h, w < 700);
    try {
      await gotoSignedIn(page, '/arena?coin=tsla&tf=1h'); await page.waitForTimeout(5000);
      await setLayer(page, 'sr', true).catch(() => undefined);   /* the same press a person makes: the toolbar button from 981 px, the Layers switch below that */
      const dlg = page.locator('[role="dialog"][aria-modal="true"]').first(); await expect(dlg, 'the upgrade window did not open').toBeVisible({ timeout: 8000 });
      const info = await dlg.evaluate((d) => { let p: HTMLElement | null = d as HTMLElement; let sc: HTMLElement | null = null; while (p) { const oy = getComputedStyle(p).overflowY; if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) { sc = p; break; } p = p.parentElement; } const r = d.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, vh: innerHeight, scrolls: !!sc, canScrollBy: sc ? sc.scrollHeight - sc.clientHeight : 0 }; });
      const fitsOrScrolls = (info.top >= -1 && info.bottom <= info.vh + 1) || info.scrolls;
      const last = dlg.locator('button, a').last(); await last.scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(300); const lb = (await last.boundingBox());
      const reachable = !!lb && lb.y >= 0 && lb.y + lb.height <= h + 1;
      say('55', `${w}x${h}`, fitsOrScrolls && reachable, `pressed S/R on a locked coin (Free): the upgrade window is ${info.top.toFixed(0)}..${info.bottom.toFixed(0)} of a ${info.vh} px window, it ${info.scrolls ? `scrolls (${info.canScrollBy} px more)` : 'does not scroll'}; after scrolling its last button is ${reachable ? 'inside' : 'OUTSIDE'} the window`);
      expect(fitsOrScrolls && reachable, 'the upgrade window is cut off and cannot be scrolled to its last button').toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });
}

test('row 56 1280: Escape with the coin list open inside the chat closes the list, a second Escape closes the chat', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); const { ctx, page } = await open(browser, 'a', 1280, 900, false);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(4000); const panel = await openChat(page);
    const trig = panel.locator('button:has(.cms-chevron), .cms-trigger').first(); await expect(trig, 'no coin list trigger inside the chat').toBeVisible({ timeout: 10_000 }); await trig.click(); await page.waitForTimeout(500);
    const list = page.locator('.cms-panel').first(); const listOpen = (await list.count()) > 0 && (await list.isVisible().catch(() => false));
    await page.keyboard.press('Escape'); await page.waitForTimeout(600); const listAfter1 = (await list.count()) > 0 && (await list.isVisible().catch(() => false)); const chatAfter1 = await windowOpen(panel).catch(() => false);
    await page.keyboard.press('Escape'); await page.waitForTimeout(800); const chatAfter2 = await windowOpen(panel).catch(() => false);
    const ok = listOpen && !listAfter1 && chatAfter1 && !chatAfter2;
    say('56', '1280x900', ok, `opened the chat and its coin list (list open ${listOpen}); Escape once: list ${listAfter1 ? 'still open' : 'closed'}, chat ${chatAfter1 ? 'open' : 'CLOSED'}; Escape twice: chat ${chatAfter2 ? 'still open' : 'closed'}`);
    expect(ok, 'Escape in the coin list did not behave: first Escape the list only, second the chat').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

test('row 58 390: the menu button closes the menu it opened', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'out', 390, 844, true);
  try {
    await gotoGuarded(page, '/faq'); await page.waitForTimeout(2500); const btn = page.getByRole('button', { name: /navigation menu/i }).first(); const dlg = page.locator('#nav-drawer');
    await btn.tap(); await page.waitForTimeout(900); const opened = await dlg.evaluate((e) => !(e as HTMLElement).hasAttribute('inert') && (e as HTMLElement).getAttribute('aria-hidden') !== 'true' && (e as HTMLElement).getBoundingClientRect().right > 20).catch(() => false);
    await btn.tap({ timeout: 8000 }).catch(() => {}); await page.waitForTimeout(900); const stillOpen = await dlg.evaluate((e) => !(e as HTMLElement).hasAttribute('inert') && (e as HTMLElement).getAttribute('aria-hidden') !== 'true' && (e as HTMLElement).getBoundingClientRect().right > 20).catch(() => false);
    say('58', '390x844', opened && !stillOpen, `tapped the menu button: menu ${opened ? 'open' : 'NOT open'}; tapped the same button again: menu ${stillOpen ? 'STILL OPEN' : 'closed'}`); expect(opened, 'CONTROL: the menu did not open').toBe(true); expect(stillOpen, 'the menu button did not close the menu').toBe(false);
  } finally { await ctx.close().catch(() => {}); }
});

for (const [w, h] of [[1280, 900], [390, 844]] as Array<[number, number]>) {
  test(`row 117 ${w}: the legal and help pages can be read during the setup; other pages still show the setup`, async ({ browser }) => {
    test.skip(!AUTH_READY, AUTH_SKIP_REASON); const { ctx, page } = await open(browser, 'b', w, h, w < 700);
    try {
      await page.route(/\/rest\/v1\/[a-z_]*user_onboarding/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }) : r.fulfill({ status: 201, contentType: 'application/json', body: '[]' })));   /* a new account: no onboarding row; writes stubbed */
      await gotoGuarded(page, '/dashboard'); await page.waitForTimeout(8000); const setup0 = (await page.locator('.obw-root').count()) > 0;
      const seen: string[] = []; let all = true;
      for (const p of ['/terms', '/privacy', '/disclaimer', '/faq', '/help']) { await gotoGuarded(page, p); await page.waitForTimeout(3500); const wiz = (await page.locator('.obw-root').count()) > 0; const heading = ((await page.locator('h1').first().innerText().catch(() => '')) || '').slice(0, 40); const ok = !wiz && heading.length > 2; if (!ok) all = false; seen.push(`${p}: ${ok ? `page "${heading}"` : wiz ? 'SETUP SHOWN' : 'blank'}`); }
      await gotoGuarded(page, '/arena'); await page.waitForTimeout(5000); const setupAgain = (await page.locator('.obw-root').count()) > 0;
      say('117', `${w}x${h}`, setup0 && all && setupAgain, `new account (no onboarding row): /dashboard shows the setup ${setup0}; ${seen.join('; ')}; /arena shows the setup again ${setupAgain}`); expect(setup0, 'CONTROL: the setup did not show for a new account').toBe(true); expect(all, 'a legal or help page showed the setup instead of the page').toBe(true); expect(setupAgain, 'another page did not show the setup').toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });
}

test('row 122 390: the Google button is ready again after the page comes back from the back/forward cache', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'out', 390, 844, true);
  try {
    await page.route(/accounts\.google\.com|\/auth\/v1\/authorize/, async (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>stubbed Google</body></html>' }));
    await gotoGuarded(page, '/login'); await page.waitForTimeout(2500); const g = page.getByRole('button', { name: /google/i }).first(); await expect(g, 'no Google button').toBeVisible({ timeout: 15_000 });
    const label0 = ((await g.innerText()) || '').trim();
    await g.tap(); await page.waitForTimeout(1500); const url1 = page.url();
    if (url1.includes('/login')) { /* the page stayed: it is the button's loading state we look at */ const during = (await g.innerText().catch(() => '')).trim(); console.log(`[HAND] row 122: after the tap the page stayed on /login and the button reads "${during}"`); }
    await page.goBack().catch(() => {}); await page.waitForTimeout(2500);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))); await page.waitForTimeout(800);   /* what a browser sends when the page is restored from its cache */
    const g2 = page.getByRole('button', { name: /google/i }).first(); const label2 = ((await g2.innerText().catch(() => '')) || '').trim(); const dis = await g2.isDisabled().catch(() => true);
    const ok = !dis && label2 === label0;
    say('122', '390x844', ok, `pressed Continue with Google ("${label0}"), then Back and a restored page: the button reads "${label2}" and is ${dis ? 'DISABLED' : 'enabled'}`); expect(ok, 'the Google button stayed stuck after coming back').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

/* ROW 10: THE STRATEGY PANEL'S "INDICATORS" SECTION. Measured by its label (.strat-lbl "Indicators"), which exists from the first paint. (a) a RETURNING visitor (second load in the same browser, settings cached): row 10 proper, must move 2 px or less. (b) the FIRST visit of a browser with no stored settings: printed, to be compared with live (PM decides). */
async function indicatorsTops(page: Page, ms: number): Promise<number[]> {
  const tops: number[] = []; const t0 = Date.now();
  while (Date.now() - t0 < ms) { const t = await page.evaluate(() => { const e = Array.from(document.querySelectorAll('.strat-lbl')).find((x) => /indicators/i.test(x.textContent ?? '')); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : null; }).catch(() => null); if (t != null) tops.push(t); await new Promise((r) => setTimeout(r, 100)); }
  return tops;
}
for (const w of [981, 1280, 1440]) test(`row 10 ${w}: the Indicators section does not move while the Arena loads (a returning visitor; first visit printed)`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); const { ctx, page } = await open(browser, 'a', w, 900, false);
  try {
    const goA = gotoSignedIn(page, '/arena?coin=btc&tf=1h'); const firstVisit = await indicatorsTops(page, 20_000); await goA.catch(() => {});
    const f = firstVisit.length ? `${Math.min(...firstVisit)}..${Math.max(...firstVisit)}, moved ${Math.max(...firstVisit) - Math.min(...firstVisit)} px (${firstVisit.length} readings, first reading at ${firstVisit[0]})` : 'no reading';
    console.log(`[HAND] row 10b ${w}x900: FIRST VISIT (new browser, no stored settings), signed in, /arena: Indicators label top ${f}`);
    const goB = gotoGuarded(page, '/arena?coin=btc&tf=1h'); const second = await indicatorsTops(page, 20_000); await goB.catch(() => {});
    const moved = second.length ? Math.max(...second) - Math.min(...second) : -1;
    say('10a', `${w}x900`, second.length > 10 && moved <= 2, `RETURNING visitor (second load in the same browser): Indicators label top ${second.length ? `${Math.min(...second)}..${Math.max(...second)}` : 'no reading'}, moved ${moved} px (${second.length} readings, first at ${second[0]})`);
    expect(second.length, 'CONTROL: the Indicators label was never found').toBeGreaterThan(10); expect(moved, 'row 10: the Indicators section moved for a returning visitor').toBeLessThanOrEqual(2);
  } finally { await ctx.close().catch(() => {}); }
});

test('row 3 390: Draw Structure in the phone Layers list: a press inside keeps the menu, Clear removes the lines, a result that arrives after the list was closed opens it again', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); const { ctx, page } = await open(browser, 'a', 390, 844, true);
  try {
    const gate: { held: boolean; release: (() => void) | null } = { held: false, release: null }; const calls = { n: 0 };
    await page.route('**/api/draw-structure', async (route) => { calls.n += 1; if (gate.held) await new Promise<void>((r) => { gate.release = r; }); const HOUR = 3_600_000, t0 = Math.floor(Date.now() / HOUR) * HOUR - 120 * HOUR;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ structures: ['trendline', 'channel', 'horizontal'].map((type, n) => ({ type, side: n % 2 ? 'high' : 'low', touchTimestamps: [t0 + n * 10 * HOUR, t0 + (n * 10 + 30) * HOUR, t0 + (n * 10 + 60) * HOUR], from: { timestamp: t0 + n * 10 * HOUR, price: 100 + n }, to: { timestamp: t0 + (n * 10 + 60) * HOUR, price: 110 + n } })) }) }); });
    await gotoSignedIn(page, '/arena?coin=btc&tf=4h'); await page.waitForTimeout(6000);
    const layers = page.getByRole('button', { name: /^layers/i }).first(); await expect(layers, 'no Layers button on the phone Arena').toBeVisible({ timeout: 10_000 });
    const pm = page.locator('.klc-pmenu'); const row = pm.locator('.klc-pmenu-row').filter({ hasText: /draw structure/i }).first(); const sub = pm.locator('.klc-pmenu-sub').first(); const clear = pm.locator('.klc-draw-clear:visible').first();
    await layers.tap(); await page.waitForTimeout(800); await expect(row, 'no Draw Structure row inside the Layers list').toBeVisible({ timeout: 8000 });
    /* 1: the read, the menu opens in the list */
    await row.tap(); await expect(clear, 'the menu with Clear did not open after the read').toBeVisible({ timeout: 20_000 });
    /* 2: a press INSIDE the list (the menu's own padding) keeps the menu */
    const sb = await sub.boundingBox(); if (sb) await page.touchscreen.tap(sb.x + 4, sb.y + 4); await page.waitForTimeout(600); const keptMenu = await clear.isVisible().catch(() => false);
    /* 3: Clear removes the lines */
    const onBefore = await row.evaluate((e) => /\bon\b/.test((e as HTMLElement).className)); if (await clear.isVisible().catch(() => false)) await clear.tap(); await page.waitForTimeout(1000);
    const onAfter = await row.evaluate((e) => /\bon\b/.test((e as HTMLElement).className)).catch(() => true); const menuAfterClear = await clear.isVisible().catch(() => false);
    /* 4: a result that arrives after the list was closed opens it again */
    gate.held = true; if (!(await row.isVisible().catch(() => false))) { await layers.tap(); await page.waitForTimeout(600); }
    await row.tap(); await page.waitForTimeout(800); await layers.tap().catch(() => {}); await page.waitForTimeout(800); const listClosed = !(await pm.isVisible().catch(() => false));
    gate.held = false; if (gate.release) gate.release(); await page.waitForTimeout(3500); const reopened = await clear.isVisible().catch(() => false);
    const ok = keptMenu && onBefore && !onAfter && !menuAfterClear && reopened;
    say('3', '390x844', ok, `Layers list, Draw Structure (stubbed read, ${calls.n} calls): a press inside the menu keeps it ${keptMenu}; before Clear the row is ON ${onBefore}, after Clear it is ${onAfter ? 'still ON' : 'off'} and the menu is ${menuAfterClear ? 'still open' : 'closed'}; second read held while the list was closed (closed: ${listClosed}), released: the list ${reopened ? 'opened again with the answer' : 'did NOT open again'}`);
    expect(keptMenu, 'a press inside the list closed the Draw Structure menu').toBe(true); expect(onBefore && !onAfter, 'Clear did not remove the lines').toBe(true); expect(reopened, 'a result that arrived after the list was closed did not open it again').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

for (const [w, h] of [[1280, 900], [390, 844]] as Array<[number, number]>) test(`row 78 ${w}: the liquidation page on PEPE shows prices with digits, never $0.0000`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON); const { ctx, page } = await open(browser, 'a', w, h, w < 700);
  try {
    /* the runner holds no PEPE or BONK liquidations: the stored-events read is answered with a few rows priced like the real ones (0.00000712) */
    await page.route(/\/rest\/v1\/[a-z_]*liq_events/, async (r) => { if (r.request().method() !== 'GET') return r.fallback(); const now = Date.now(); const rows = ['PEPE', 'BONK'].flatMap((coin) => Array.from({ length: 12 }, (_, i) => ({ coin, side: i % 2 ? 'SHORT' : 'LONG', usd: 4000 + i * 700, price: 0.00000712 * (1 + (i - 6) / 1000), source: 'binance', ts: now - (i + 1) * 90_000, per_token: true }))); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }); });
    /* the page's price fields (store price) come from the ticker reads, not from the stored events: the Bybit tickers are answered with entries for the two coins (raw per-1000 prices 0.00712 and 0.0112; the app divides by 1000) */
    await page.route(/\/api\/proxy\?type=bybit-tickers/, async (r) => { const mk = (symbol: string, px: string) => ({ symbol, lastPrice: px, markPrice: px, indexPrice: px, openInterest: '1000000000', openInterestValue: '7120000', fundingRate: '0.0001', fundingIntervalHour: '8', nextFundingTime: String(Date.now() + 3_600_000), price24hPcnt: '0.012', highPrice24h: px, lowPrice24h: px, volume24h: '900000000', turnover24h: '7000000' }); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, result: { list: [mk('1000PEPEUSDT', '0.00712'), mk('1000BONKUSDT', '0.0112')] } }) }); });
    await gotoSignedIn(page, '/liq'); await page.waitForTimeout(5000);
    const out: string[] = [];
    for (const coin of ['pepe', 'bonk']) {
      const sel = page.locator('select').filter({ has: page.locator(`option[value="${coin}"]`) }).first(); await expect(sel, `no coin list with ${coin} on /liq`).toBeVisible({ timeout: 15_000 }); await sel.selectOption(coin); await page.waitForTimeout(7000);
      const txt = (await page.locator('body').innerText().catch(() => '')) || ''; const zero = (txt.match(/\$0\.0000(?![0-9])/g) ?? []).length; const digits = (txt.match(/\$0\.0{2,6}[1-9][0-9]*/g) ?? []).slice(0, 3);
      const rowsTxt = await page.locator('.liq-row-price').allInnerTexts().catch(() => [] as string[]); const cur = ((await page.locator('.liq-current-price').first().innerText().catch(() => '')) || '').trim(); const fmtpSeen = rowsTxt.length + (cur ? 1 : 0);
      console.log(`[HAND] row 78 ${w}x${h} ${coin}: the page's own price fields (fmtP): current price "${cur}", ${rowsTxt.length} ladder rows e.g. ${rowsTxt.slice(0, 3).join(' ')}`);
      out.push(`${coin}: fmtP fields ${fmtpSeen}`); expect(fmtpSeen, `${coin}: CONTROL: no price field of the page (current price or ladder row) is on screen, so the formatter was not looked at`).toBeGreaterThan(0);
      say('78', `${w}x${h} ${coin}`, zero === 0 && digits.length > 0, `chose ${coin} in the coin list of the liquidation page; "$0.0000" shown ${zero} times; prices with digits: ${digits.join(' ') || 'none found'}`);
      expect(zero, `${coin}: the page still shows $0.0000`).toBe(0); expect(digits.length, `${coin}: no price with digits on the page (CONTROL)`).toBeGreaterThan(0);
    }
  } finally { await ctx.close().catch(() => {}); }
});
