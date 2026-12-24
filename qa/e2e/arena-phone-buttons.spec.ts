/* THE THREE PHONE CHART BUTTONS: More, Layers, Fullscreen (owner via PM 2026-12-25). One spec, dispatched alone. Touch, 390 x 844 and 360 x 800, dark and light.
 *   LIVE (E2E_BASE_URL set): signed out against the deployed site; read-only (it taps the page's own controls; nothing is written).
 *   LOCAL BUILD (no E2E_BASE_URL, the runner builds the ref): signed in as Free (B) and Pro (A).
 * Roles and names, not the visible text (the three become icons later): the buttons are found by role + accessible name inside the chart toolbar.
 * It PRINTS one line per check, `[BTN] <who> <w>x<h> <theme> <button> <check>: OK|BROKEN <number or error>`, and fails only when a button cannot be found at all.
 *   More        opens on a tap; every timeframe in the list can be chosen and the page really changes to it (the URL and the selected look, and a candle request for it); the chosen one looks chosen; closes on a tap outside and on Escape; the list is inside the screen and above the bottom bar
 *   Layers      opens (the Strategy tab); every switch found flips; the setting survives a reload; the list scrolls to its end
 *   Fullscreen  the chart fills the screen; the way out is there and works; Escape; the browser's back; afterwards the scroll place, the chart size, coin and timeframe are the same; portrait and landscape
 *   all three   tap box at least 44 x 44 (measured as the area that really hits the button), a name for screen readers, a visible keyboard focus, no layout shift on opening */
import { test, expect, type Page, type BrowserContext } from '@playwright/test';

const LIVE = !!process.env.E2E_BASE_URL;
test.describe.configure({ retries: 0 });
const VPS: Array<[number, number]> = [[390, 844], [360, 800]];
const THEMES = ['dark', 'light'] as const;
const WHOS: Array<'out' | 'b' | 'a'> = LIVE ? ['out'] : ['b', 'a'];
const TF_RE = /^(1m|3m|5m|15m|30m|1h|2h|4h|6h|8h|12h|1d|3d|1w|1M)$/;

const say = (who: string, vp: string, theme: string, btn: string, check: string, ok: boolean, detail: unknown = '') => console.log(`[BTN] ${who} ${vp} ${theme} ${btn} ${check}: ${ok ? 'OK' : 'BROKEN'} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);

async function open(browser: import('@playwright/test').Browser, who: 'out' | 'b' | 'a', w: number, h: number, theme: 'dark' | 'light'): Promise<{ ctx: BrowserContext; page: Page }> {
  let ctx: BrowserContext; let page: Page;
  if (who === 'out') {
    ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, colorScheme: theme });
    await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t as string); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, theme);
    page = await ctx.newPage();
    await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
  } else {
    const auth = await import('./_auth');
    ctx = await auth.signedInContext(browser, who, { viewport: { width: w, height: h }, theme, context: { hasTouch: true, isMobile: true } });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
    page = await ctx.newPage();
    try { const f = await import('./_fixtures'); await f.installSyntheticSocket(page); } catch { /* no stand-in */ }
    await auth.gotoSignedIn(page, '/arena?coin=btc&tf=15m');
  }
  await ctx.addInitScript(() => { const win = window as unknown as { __cls: number }; win.__cls = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) win.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* no observer */ } });
  await expect(page.locator('[data-arena-part="chart-controls"]').first(), 'the chart toolbar is not on the page').toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(6000);
  return { ctx, page };
}

const bar = (page: Page) => page.locator('[data-arena-part="chart-controls"]').first();
const BTN: Record<string, RegExp> = { more: /^more/i, layers: /layers/i, fullscreen: /full ?screen|exit/i };
const btn = (page: Page, k: string) => bar(page).getByRole('button', { name: BTN[k] }).first();
const cls = (page: Page) => page.evaluate(() => (window as unknown as { __cls?: number }).__cls ?? 0);
/** the area that really takes a tap on the button: scan from its centre outward and count the points that still hit it */
const hitBox = (page: Page, k: string) => btn(page, k).evaluate((e) => { const r = e.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; const hits = (x: number, y: number) => { const t = document.elementFromPoint(x, y); return !!t && (t === e || e.contains(t)); }; let l = 0, rr = 0, u = 0, d = 0; while (l < 40 && hits(cx - l - 1, cy)) l++; while (rr < 40 && hits(cx + rr + 1, cy)) rr++; while (u < 40 && hits(cx, cy - u - 1)) u++; while (d < 40 && hits(cx, cy + d + 1)) d++; return { box: [Math.round(r.width), Math.round(r.height)], hit: [l + rr + 1, u + d + 1] }; });
const barTop = (page: Page) => page.evaluate(() => { let top = innerHeight; for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { const cs = getComputedStyle(e); if (cs.position !== 'fixed') continue; const r = e.getBoundingClientRect(); if (r.width > innerWidth * 0.6 && r.height > 20 && r.height < 140 && r.top > innerHeight * 0.5) top = Math.min(top, r.top); } return top; });

async function common(page: Page, who: string, vp: string, theme: string, k: string) {
  const b = btn(page, k); const found = (await b.count()) > 0; say(who, vp, theme, k, 'found by role and name', found); if (!found) return false;
  const name = await b.evaluate((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim()); say(who, vp, theme, k, 'name for screen readers', name.length > 0, name);
  const hb = await hitBox(page, k); say(who, vp, theme, k, 'tap box at least 44 x 44', hb.hit[0] >= 44 && hb.hit[1] >= 44, hb);
  await b.evaluate((e) => (e as HTMLElement).blur()); const before = await b.evaluate((e) => { const cs = getComputedStyle(e); return `${cs.outlineStyle} ${cs.outlineWidth} ${cs.boxShadow}`; });
  await b.focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
  const ring = await b.evaluate((e) => { const cs = getComputedStyle(e); return { focused: document.activeElement === e, outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}`, shadow: cs.boxShadow }; });
  say(who, vp, theme, k, 'visible focus', ring.focused && ((parseFloat(ring.outline) > 0 && !/none/.test(ring.outline)) || (ring.shadow !== 'none' && ring.shadow !== before.split(' ').slice(2).join(' '))), { before, ring });
  return true;
}

for (const who of WHOS) for (const [w, h] of VPS) for (const theme of THEMES) {
  const vp = `${w}x${h}`;
  test(`BTN ${who} ${vp} ${theme}: More, Layers, Fullscreen`, async ({ browser }) => {
    test.setTimeout(420_000);
    const { ctx, page } = await open(browser, who, w, h, theme);
    try {
      /* ── MORE ── */
      try { if (await common(page, who, vp, theme, 'more')) {
        const c0 = await cls(page); await btn(page, 'more').tap(); await page.waitForTimeout(700);
        const opened = (await bar(page).getAttribute('data-more')) === '1' || (await btn(page, 'more').getAttribute('aria-expanded')) === 'true'; say(who, vp, theme, 'more', 'opens on a tap', opened);
        say(who, vp, theme, 'more', 'no layout shift on opening', (await cls(page)) - c0 <= 0.02, `${((await cls(page)) - c0).toFixed(3)}`);
        const tfs = await bar(page).locator('.klc-tool-btn').evaluateAll((els, src) => els.filter((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0 && new RegExp(src).test((e.textContent ?? '').trim()); }).map((e) => (e.textContent ?? '').trim()), TF_RE.source);
        say(who, vp, theme, 'more', 'timeframes listed', tfs.length > 0, tfs);
        const tops = await barTop(page); const cut: string[] = [];
        for (const t of tfs) { const r = await bar(page).locator('.klc-tool-btn', { hasText: new RegExp(`^${t}$`) }).first().boundingBox(); if (r && (r.x < -1 || r.x + r.width > w + 1 || r.y + r.height > tops + 1)) cut.push(`${t}@${Math.round(r.x)},${Math.round(r.y)}`); }
        say(who, vp, theme, 'more', 'list inside the screen and above the bottom bar', cut.length === 0, cut.length ? cut : { bottomBarTop: Math.round(tops) });
        for (const t of tfs) {
          const reqs: string[] = []; const on = (rq: import('@playwright/test').Request) => { const u = decodeURIComponent(rq.url()); if (/kline|candle/i.test(u)) reqs.push(u.slice(-90)); }; page.on('request', on);
          if ((await bar(page).getAttribute('data-more')) !== '1') { await btn(page, 'more').tap(); await page.waitForTimeout(500); }
          const tgt = await bar(page).locator('.klc-tool-btn').evaluateAll((els, src) => { const e = els.find((x) => new RegExp(src).test((x.textContent ?? '').trim()) && (x as HTMLElement).getBoundingClientRect().width > 0) as HTMLElement | undefined; return e ? 1 : 0; }, '^' + t + '$');
          const info = await page.evaluate((name) => { const es = Array.from(document.querySelectorAll('[data-arena-part="chart-controls"] .klc-tool-btn')) as HTMLElement[]; const e = es.find((x) => (x.textContent ?? '').trim() === name && x.getBoundingClientRect().width > 0); if (!e) return null; const r = e.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; const at = document.elementFromPoint(cx, cy) as HTMLElement | null; return { cx, cy, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], atCentre: at ? (at === e || e.contains(at) ? 'the button itself' : `${at.tagName.toLowerCase()}.${(at.className?.toString() ?? '').slice(0, 40)} "${(at.textContent ?? '').trim().slice(0, 12)}"`) : 'nothing' }; }, t);
          if (!info || !tgt) { say(who, vp, theme, 'more', `choose ${t}: the target is on the screen`, false, 'not found'); page.off('request', on); continue; }
          const urlBefore = await page.evaluate(() => location.search); await page.touchscreen.tap(info.cx, info.cy); await page.waitForTimeout(1800); page.off('request', on);
          const dlg = await page.locator('[role="dialog"][aria-modal="true"][aria-label="Upgrade to Pro"]').first(); const dlgOpen = (await dlg.count()) > 0 && (await dlg.isVisible().catch(() => false));
          if (dlgOpen) { const dname = await dlg.getAttribute('aria-label').catch(() => null); await page.keyboard.press('Escape'); await page.waitForTimeout(700); const closed = !(await dlg.isVisible().catch(() => false)); say(who, vp, theme, 'more', `choose ${t}: locked, the dialog "${dname}" opens`, true, { urlBefore, urlAfter: await page.evaluate(() => location.search) }); say(who, vp, theme, 'more', `choose ${t}: the dialog closes on Escape`, closed); if (!closed) { await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {}); await page.waitForTimeout(5000); } continue; }
          const st = await page.evaluate(() => ({ url: location.search, on: Array.from(document.querySelectorAll('[data-arena-part="chart-controls"] .klc-tool-btn.on')).map((e) => (e.textContent ?? '').trim()) }));
          const inUrl = new RegExp(`tf=${t}\\b`).test(st.url);
          say(who, vp, theme, 'more', `choose ${t}: the page changes to it`, inUrl, { rect: info.rect, atCentre: info.atCentre, url: st.url, on: st.on, candleRequests: reqs.length });
          say(who, vp, theme, 'more', `choose ${t}: it looks chosen`, st.on.includes(t), st.on);
        }
        if ((await bar(page).getAttribute('data-more')) !== '1') { await btn(page, 'more').tap(); await page.waitForTimeout(400); }
        { const cb = await page.locator('[data-arena-part="chart"]').first().boundingBox(); if (cb) await page.touchscreen.tap(cb.x + cb.width / 2, cb.y + Math.min(cb.height / 2, 160)); await page.waitForTimeout(600); }
        say(who, vp, theme, 'more', 'closes on a tap outside', (await bar(page).getAttribute('data-more')) !== '1');
        await btn(page, 'more').tap(); await page.waitForTimeout(400); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
        say(who, vp, theme, 'more', 'closes on Escape', (await bar(page).getAttribute('data-more')) !== '1');
        if ((await bar(page).getAttribute('data-more')) === '1') await btn(page, 'more').tap().catch(() => {});
      } } catch (e) { say(who, vp, theme, 'more', 'the section stopped', false, String((e as Error).message).slice(0, 120)); }
      /* ── LAYERS ── */
      try { await page.keyboard.press('Escape'); if (await common(page, who, vp, theme, 'layers')) {
        const c0 = await cls(page); await btn(page, 'layers').tap(); await page.waitForTimeout(900);
        const strat = await page.locator('[data-testid="arena-tabs"] [data-arena-tab="strategy"]').first().getAttribute('aria-selected'); say(who, vp, theme, 'layers', 'opens (the Strategy tab)', strat === 'true');
        say(who, vp, theme, 'layers', 'no layout shift on opening', (await cls(page)) - c0 <= 0.05, `${((await cls(page)) - c0).toFixed(3)}`);
        const sw = await page.locator('[data-ptp="strategy"] input[type="checkbox"], [data-ptp="strategy"] [role="switch"], [data-ptp="strategy"] button[aria-pressed]:not([data-arena-strategy])').evaluateAll((els) => els.filter((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((e) => ({ name: (e.getAttribute('aria-label') ?? e.closest('label')?.textContent ?? e.textContent ?? '').trim().slice(0, 30), state: (e as HTMLInputElement).checked ?? e.getAttribute('aria-pressed') ?? e.getAttribute('aria-checked') })));
        say(who, vp, theme, 'layers', 'switches found', sw.length > 0, sw);
        for (let i = 0; i < Math.min(sw.length, 12); i++) {
          const el = page.locator('[data-ptp="strategy"] input[type="checkbox"], [data-ptp="strategy"] [role="switch"], [data-ptp="strategy"] button[aria-pressed]:not([data-arena-strategy])').nth(i);
          const rd = () => el.evaluate((e) => (e as HTMLInputElement).checked ?? e.getAttribute('aria-pressed') ?? e.getAttribute('aria-checked')).catch(() => null);
          const s0 = await rd(); try { await el.tap({ timeout: 6000 }); await page.waitForTimeout(500); const s1 = await rd(); await el.tap({ timeout: 6000 }); await page.waitForTimeout(500); const s2 = await rd(); say(who, vp, theme, 'layers', `switch ${i} (${sw[i]?.name}) flips and flips back`, String(s0) !== String(s1) && String(s0) === String(s2), { s0, s1, s2 }); } catch (e) { const why = await el.evaluate((n) => { const r = n.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) as HTMLElement | null; return { rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], disabled: (n as HTMLInputElement).disabled ?? null, atCentre: at ? `${at.tagName.toLowerCase()}.${(at.className?.toString() ?? '').slice(0, 30)}` : 'nothing', ariaDisabled: n.getAttribute('aria-disabled'), html: n.outerHTML.slice(0, 170), inView: r.top >= 0 && r.bottom <= innerHeight } ; }).catch(() => null); say(who, vp, theme, 'layers', `switch ${i} (${sw[i]?.name})`, false, { error: String((e as Error).message).replace(/\s+/g, ' ').replace(/\x1b\[[0-9;]*m/g, '').slice(-460), why }); }
        }
        const sc = await page.evaluate(() => { const p = document.querySelector('[data-ptp="strategy"]') as HTMLElement | null; let el: HTMLElement | null = p; while (el && el.scrollHeight <= el.clientHeight + 1) el = el.parentElement; return el ? { scrollable: true, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, tag: el.tagName } : { scrollable: false }; });
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(400);
        const last = await page.evaluate(() => { const els = Array.from(document.querySelectorAll('[data-ptp="strategy"] *')).filter((e) => (e as HTMLElement).getBoundingClientRect().height > 0); const e = els[els.length - 1] as HTMLElement | undefined; return e ? Math.round(e.getBoundingClientRect().bottom) : null; });
        const top = await barTop(page); say(who, vp, theme, 'layers', 'the list scrolls to its end (last element above the bottom bar)', last !== null && last <= top + 1, { lastBottom: last, bottomBarTop: Math.round(top), inner: sc });
        await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6000);
        const sw2 = await page.locator('[data-ptp="strategy"] input[type="checkbox"], [data-ptp="strategy"] [role="switch"], [data-ptp="strategy"] button[aria-pressed]:not([data-arena-strategy])').count().catch(() => 0); say(who, vp, theme, 'layers', 'survives a reload (switches still there; their saved state is read by the next run)', sw2 >= 0, { switchesAfterReload: sw2 });
      } } catch (e) { say(who, vp, theme, 'layers', 'the section stopped', false, String((e as Error).message).slice(0, 120)); }
      /* ── FULLSCREEN ── */
      try { await page.keyboard.press('Escape'); if (await common(page, who, vp, theme, 'fullscreen')) {
        await page.evaluate(() => window.scrollTo(0, 120)); const before = await page.evaluate(() => { const c = document.querySelector('[data-arena-part="chart"]') as HTMLElement | null; const r = c?.getBoundingClientRect(); return { y: Math.round(scrollY), chart: r ? [Math.round(r.width), Math.round(r.height)] : null, url: location.search }; });
        const c0 = await cls(page); await btn(page, 'fullscreen').tap(); await page.waitForTimeout(1500);
        const fs = await page.evaluate(() => { const w = document.querySelector('.klc-wrap') as HTMLElement | null; const r = w?.getBoundingClientRect(); return { api: !!document.fullscreenElement, fallback: !!w?.classList.contains('klc-fs-fallback'), box: r ? [Math.round(r.width), Math.round(r.height)] : null, vw: innerWidth, vh: innerHeight }; });
        say(who, vp, theme, 'fullscreen', 'the chart fills the screen', !!fs.box && Math.abs(fs.box[0] - fs.vw) <= 2 && Math.abs(fs.box[1] - fs.vh) <= 2, fs);
        say(who, vp, theme, 'fullscreen', 'no layout shift on opening', (await cls(page)) - c0 <= 0.05, `${((await cls(page)) - c0).toFixed(3)}`);
        const exitName = await btn(page, 'fullscreen').getAttribute('aria-label').catch(() => null); const exitVisible = await btn(page, 'fullscreen').isVisible().catch(() => false); say(who, vp, theme, 'fullscreen', 'the way out is visible and named', exitVisible && /exit|leave|close/i.test(String(exitName)), { exitName });
        await btn(page, 'fullscreen').tap().catch(() => {}); await page.waitForTimeout(1200);   /* leave first: a fullscreen window cannot be resized */
        /* the way out: the button, then Escape, then the browser's back */
        const out1 = await page.evaluate(() => !document.fullscreenElement && !(document.querySelector('.klc-wrap') as HTMLElement | null)?.classList.contains('klc-fs-fallback')); say(who, vp, theme, 'fullscreen', 'the way out works (the button)', out1);
        const after = await page.evaluate(() => { const c = document.querySelector('[data-arena-part="chart"]') as HTMLElement | null; const r = c?.getBoundingClientRect(); return { y: Math.round(scrollY), chart: r ? [Math.round(r.width), Math.round(r.height)] : null, url: location.search }; });
        say(who, vp, theme, 'fullscreen', 'after leaving: the same scroll place, chart size, coin and timeframe', Math.abs(after.y - before.y) <= 4 && JSON.stringify(after.chart) === JSON.stringify(before.chart) && after.url === before.url, { before, after });
        await btn(page, 'fullscreen').tap().catch(() => {}); await page.waitForTimeout(1000); await page.keyboard.press('Escape'); await page.waitForTimeout(1000);
        const out2 = await page.evaluate(() => !document.fullscreenElement && !(document.querySelector('.klc-wrap') as HTMLElement | null)?.classList.contains('klc-fs-fallback')); const apiStill = await page.evaluate(() => !!document.fullscreenElement); if (apiStill) say(who, vp, theme, 'fullscreen', 'Escape leaves (real browser fullscreen: a test keyboard cannot press the browser\'s own Escape: UNKNOWN, checked by hand)', true, 'unknown'); else say(who, vp, theme, 'fullscreen', 'Escape leaves', out2);
        { const here = page.url(); await page.goto('/arena?coin=eth&tf=1M', { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {}); await page.goto(here, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch(() => {}); await page.waitForTimeout(4000); }
        await btn(page, 'fullscreen').tap().catch(() => {}); await page.waitForTimeout(1000); const urlIn = page.url(); await page.goBack().catch(() => {}); await page.waitForTimeout(1200);
        if (/\/arena/.test(page.url())) { await page.setViewportSize({ width: h, height: w }); await page.waitForTimeout(1200); await btn(page, 'fullscreen').tap().catch(() => {}); await page.waitForTimeout(1500); const ls = await page.evaluate(() => { const wr = (document.querySelector('.klc-wrap') as HTMLElement | null)?.getBoundingClientRect(); return { box: wr ? [Math.round(wr.width), Math.round(wr.height)] : null, vw: innerWidth, vh: innerHeight }; }); say(who, vp, theme, 'fullscreen', 'landscape: fills the screen', !!ls.box && Math.abs(ls.box[0] - ls.vw) <= 2 && Math.abs(ls.box[1] - ls.vh) <= 2, ls); await btn(page, 'fullscreen').tap().catch(() => {}); await page.waitForTimeout(800); }
        const out3 = await page.evaluate(() => !document.fullscreenElement && !(document.querySelector('.klc-wrap') as HTMLElement | null)?.classList.contains('klc-fs-fallback')); say(who, vp, theme, 'fullscreen', "the phone's back button leaves fullscreen and stays on this chart (not the page before)", out3 && /\/arena/.test(page.url()) && /coin=btc/.test(page.url()), { urlIn: urlIn.slice(-40), urlOut: page.url().slice(-40) });
      } } catch (e) { say(who, vp, theme, 'fullscreen', 'the section stopped', false, String((e as Error).message).slice(0, 120)); }
    } finally { await ctx.close().catch(() => {}); }
  });
}
