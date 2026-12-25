import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, activeStrategy, setLayer, AUTH_READY, AUTH_SKIP_REASON, type ChartLayer } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

/* ARENA LAUNCH GATE A7 and A9 (#1413; owner: "focus on testing the Arena page, that's what we sell"). Runner build, dispatch-only, signed in as the Pro fixture (A).
 *  A7 STATE SURVIVES LEAVING: at 1280 the Arena is set to ETH, 4h, one strategy and one chart layer; each of Back, Forward, reload and "leave and return through the menu" is then checked for coin, timeframe, strategy and layers. Every field prints its own line; the cell fails when any promised field changed.
 *  A9 THE FIRST SCREEN AT EVERY SIZE: 390, 768, 1280, 1920 x dark and light: the verdict row is on screen without scrolling, every tab can be clicked and takes the selection, nothing overlaps nothing, the page does not scroll sideways, and no page error or console error appears.
 * Nothing is written to the server; the paid AI is fenced. */
test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL or QA_SWEEP');
test.describe.configure({ retries: 0, timeout: 300_000 });
const say = (c: string, ok: boolean, what: string) => console.log(`[${c}] ${ok ? 'PASS' : 'FAIL'} ${what}`);
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* storage may be blocked */ } };
const LAYERS: ChartLayer[] = ['ema', 'rsi', 'sr', 'structure', 'liq'];
type Win = { w: number; h: number; theme: 'dark' | 'light'; touch: boolean };
async function open(browser: import('@playwright/test').Browser, win: Win) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: win.w, height: win.h }, theme: win.theme, context: win.touch ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(init); const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page, {}); return { ctx, page };
}
const layersState = (page: Page) => page.evaluate((labels) => {
  const out: Record<string, string> = {}; const re: Record<string, RegExp> = { ema: /^\s*EMA ribbon/i, rsi: /^\s*RSI/i, sr: /^\s*S\/R/i, structure: /^\s*Structure/i, liq: /^\s*Liq/i };
  for (const k of labels) { const b = Array.from(document.querySelectorAll('[data-arena-part="chart-controls"] button, .klc-tool-btn')).find((e) => re[k].test(e.textContent ?? '')); out[k] = b ? (b.getAttribute('aria-pressed') ?? 'none') : 'absent'; }
  return out;
}, LAYERS);
const coinTf = (page: Page) => { const u = new URL(page.url()); return `${u.searchParams.get('coin') ?? ''}/${u.searchParams.get('tf') ?? ''}`; };
/** the saved Arena choices (layers, indicators and the like): every localStorage entry of the Arena, as one comparable text */
const savedArena = (page: Page) => page.evaluate(() => JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter((k) => /^lhq_arena/.test(k)).sort().map((k) => [k, localStorage.getItem(k)]))));
const savedDiff = (a: string, b: string): string[] => { const x = JSON.parse(a) as Record<string, string | null>, y = JSON.parse(b) as Record<string, string | null>; return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => x[k] !== y[k]).map((k) => `${k}: ${x[k]} -> ${y[k]}`); };
async function readState(page: Page) { return { coinTf: coinTf(page), strategy: await activeStrategy(page).catch(() => null), layers: JSON.stringify(await layersState(page)) }; }

test('A7 1280: coin, timeframe, strategy and layers through Back, Forward, reload and return', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, { w: 1280, h: 900, theme: 'dark', touch: false });
  try {
    await gotoSignedIn(page, '/arena?coin=eth&tf=4h'); await page.waitForTimeout(6000);
    await pickStrategy(page, 'ema_cross'); await page.waitForTimeout(1500);
    const setL = await setLayer(page, 'rsi', true); await setLayer(page, 'sr', false); await page.waitForTimeout(800);   /* sr OFF is a change from the default, so the Arena SAVES it (the saved-choices comparison below must have something to compare) */
    let savedBeforeCheck = ''; const base = await readState(page); console.log(`[A7] set: ${JSON.stringify(base)} (layer control on ${setL})`);
    expect(base.coinTf, 'CONTROL: coin and timeframe not set').toBe('eth/4h'); expect(base.strategy, 'CONTROL: the strategy was not picked').toBe('ema_cross'); expect(Object.keys(JSON.parse(savedBeforeCheck = await savedArena(page))).length, 'CONTROL: the Arena saved no layer choice, the saved-choices comparison would compare nothing').toBeGreaterThan(0);
    const check = async (name: string) => {
      await page.waitForTimeout(5000); const now = await readState(page); const bad: string[] = [];
      for (const k of ['coinTf', 'strategy', 'layers'] as const) { const ok = now[k] === base[k]; say(`A7 ${name} ${k}`, ok, `${base[k]} -> ${now[k]}`); if (!ok) bad.push(k); }
      return bad;
    };
    const failures: string[] = []; const savedBase = await savedArena(page);
    /* Back: leave by a link to News, then Back */
    await page.locator('a[href="/news"]:visible').first().click(); await page.waitForURL(/\/news/, { timeout: 30_000 }); await page.waitForTimeout(1500);
    await page.goBack(); await page.waitForURL(/\/arena/, { timeout: 30_000 }); failures.push(...(await check('Back')).map((k) => `Back ${k}`));
    /* Forward and Back again */
    await page.goForward(); await page.waitForURL(/\/news/, { timeout: 30_000 }); await page.waitForTimeout(1000); await page.goBack(); await page.waitForURL(/\/arena/, { timeout: 30_000 }); failures.push(...(await check('Forward then Back')).map((k) => `Forward ${k}`));
    /* reload */
    await page.reload(); failures.push(...(await check('reload')).map((k) => `reload ${k}`));
    /* return: leave by a link, come back by the Arena link of the menu (no coin or timeframe in the address) */
    await page.locator('a[href="/news"]:visible').first().click(); await page.waitForURL(/\/news/, { timeout: 30_000 }); await page.waitForTimeout(1500);
    await page.locator('a[href="/arena"]:visible, a[href^="/arena?"]:visible').first().click(); await page.waitForURL(/\/arena/, { timeout: 30_000 }); /* the Arena link of the menu carries no coin or timeframe: what a visitor gets on return is a PRODUCT decision (25 Dec: the screen opens on BTC / 15m while the strategy and layers stay), so coin and timeframe on return are REPORTED, not failed; strategy and layers must stay */
    /* THE RETURN (PM, 25 Dec): the screen opens on its own default coin (BTC 15m), where the Liq button is drawn only when that coin has liquidation data or a loading or unavailable status (KLineProChart liqButtonShown). So: (1) the SAVED layer choices must be the same before and after the return; (2) on the returned page a layer is compared only where its button exists there (absent on another coin is REPORTED, not compared); (3) then eth 4h is opened again and every layer is compared there, absent included: on the same coin a missing button is red. */
    await page.waitForTimeout(5000); const savedAfter = await savedArena(page); const sd = savedDiff(savedBase, savedAfter); say('A7 return saved layer choices', sd.length === 0, sd.length ? sd.join(' ; ') : 'unchanged'); if (sd.length) failures.push(`return saved choices changed: ${sd.join(' ; ')}`);
    { const now = await readState(page); const bs = JSON.parse(base.layers) as Record<string, string>, ns = JSON.parse(now.layers) as Record<string, string>; const rep: string[] = []; for (const k of Object.keys(bs)) { if (ns[k] === 'absent' || bs[k] === 'absent') { rep.push(`${k} ${bs[k]} -> ${ns[k]} (button absent on ${coinTf(page)}: reported, not compared)`); continue; } if (ns[k] !== bs[k]) { failures.push(`return layer ${k}: ${bs[k]} -> ${ns[k]}`); say(`A7 return layer ${k}`, false, `${bs[k]} -> ${ns[k]}`); } else say(`A7 return layer ${k}`, true, `${bs[k]}`); } console.log(`[A7] return, reported only: ${rep.join(' | ') || 'none'}`); const st = now.strategy === base.strategy; say('A7 return strategy', st, `${base.strategy} -> ${now.strategy}`); if (!st) failures.push('return strategy'); }
    await gotoSignedIn(page, '/arena?coin=eth&tf=4h'); failures.push(...(await check('return, then eth 4h again')).filter((k) => k !== 'coinTf').map((k) => `eth 4h again ${k}`));
    expect(failures, 'Arena state changed after leaving and coming back (A7)').toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});

const WINDOWS: Win[] = [];
for (const [w, h, touch] of [[390, 844, true], [768, 1024, true], [1280, 900, false], [1920, 1080, false]] as Array<[number, number, boolean]>) for (const theme of ['dark', 'light'] as const) WINDOWS.push({ w, h, theme, touch });
for (const win of WINDOWS) test(`A9 ${win.w} ${win.theme}: the first screen of the Arena`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, win); const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e.message).slice(0, 160)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR|ResizeObserver/i.test(m.text())) errors.push(`console: ${m.text().slice(0, 160)}`); });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(7000);
    const problems: string[] = [];
    /* verdict on screen without scrolling */
    const v = await page.locator('[data-arena-part="verdict-row"]').first().boundingBox().catch(() => null);
    const onScreen = !!v && v.width > 0 && v.height > 0 && v.y >= 0 && v.y + v.height <= win.h + 1; if (!onScreen) problems.push(`the verdict row is not fully on the first screen (${v ? `top ${Math.round(v.y)}, bottom ${Math.round(v.y + v.height)} of ${win.h}` : 'absent'})`);
    /* sideways scroll */
    const sw = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); if (sw.sw > win.w + 1) problems.push(`the page scrolls sideways: scrollWidth ${sw.sw} on a ${win.w} window`);
    /* overlap between the named parts that sit side by side or stacked */
    const parts = ['verdict-row', 'timeframes', 'strategy-picker', 'coin-picker', 'market-strip'];
    const rects = await page.evaluate((names) => names.flatMap((n) => Array.from(document.querySelectorAll(`[data-arena-part="${n}"]`)).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }).slice(0, 1).map((e) => { const r = e.getBoundingClientRect(); return { n, l: r.left, t: r.top, r: r.right, b: r.bottom }; })), parts);
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], b = rects[j]; const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t); const nested = (a.l <= b.l && a.r >= b.r && a.t <= b.t && a.b >= b.b) || (b.l <= a.l && b.r >= a.r && b.t <= a.t && b.b >= a.b); if (ox > 2 && oy > 2 && !nested) problems.push(`${a.n} and ${b.n} overlap by ${Math.round(ox)} x ${Math.round(oy)}`); }
    /* tabs: each visible tab can be clicked and takes the selection */
    const tabs = page.locator('[role="tab"]:visible'); const n = await tabs.count(); let tabsOk = 0;
    for (let i = 0; i < n; i++) { const t = tabs.nth(i); const label = ((await t.textContent()) ?? '').trim().slice(0, 24); try { await t.scrollIntoViewIfNeeded({ timeout: 4000 }); await t.click({ timeout: 6000 }); await page.waitForTimeout(500); const sel = await t.getAttribute('aria-selected'); if (sel === 'true') tabsOk++; else problems.push(`tab "${label}" did not take the selection after a click`); } catch { problems.push(`tab "${label}" could not be clicked`); } }
    if (errors.length) problems.push(...errors.slice(0, 4));
    say(`A9 ${win.w} ${win.theme}`, problems.length === 0, `verdict on first screen ${onScreen}; scrollWidth ${sw.sw}/${win.w}; ${rects.length} parts checked for overlap; tabs ${tabsOk}/${n} take the selection; errors ${errors.length}${problems.length ? ' :: ' + problems.join(' ; ') : ''}`);
    expect(problems, 'first screen problems (A9)').toEqual([]); expect(n, 'CONTROL: no tab found on the page').toBeGreaterThan(0);
  } finally { await ctx.close().catch(() => {}); }
});

test('A7 control: a changed saved layer choice on the return is caught (the comparison can fail)', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, { w: 1280, h: 900, theme: 'dark', touch: false });
  try {
    await gotoSignedIn(page, '/arena?coin=eth&tf=4h'); await page.waitForTimeout(5000); await setLayer(page, 'sr', false); await page.waitForTimeout(800);
    const before = await savedArena(page); expect(Object.keys(JSON.parse(before)).length, 'CONTROL: the Arena saved no layer choice at all').toBeGreaterThan(0);
    expect(savedDiff(before, await savedArena(page)), 'CONTROL: an unchanged page must give no difference').toEqual([]);
    /* the planted change: a saved choice is rewritten on the way back */
    await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^lhq_arena/.test(x))!; localStorage.setItem(k, localStorage.getItem(k) === '1' ? '0' : '1'); });
    const d = savedDiff(before, await savedArena(page)); console.log(`[A7] control: planted change seen as ${JSON.stringify(d)}`); expect(d.length, 'a rewritten saved choice was not seen by the comparison').toBeGreaterThan(0);
  } finally { await ctx.close().catch(() => {}); }
});
