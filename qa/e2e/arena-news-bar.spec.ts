/* PIN: THE NEWS BAR AND THE PAGE UNDER IT (PM 2026-12-24, two faults in the new Arena that no test caught: the bar, 22 px high (24 on phones), lay over the top of the Arena at every width: at 390 half the price and the
 * tops of the four buttons, from 981 px the verdict names; the new Arena rules gave the page 8 / 10 px of top room where the bar needs 32). WHY NO TEST SAW IT: nothing under qa/ made the bar appear. Here it does:
 * installNewsBar() answers the news read with one red row published two minutes ago (nothing written anywhere), so the bar shows exactly as it does for a visitor when a red or amber headline is fresh.
 * PM's order to Dev: the Arena makes room for the bar only while it shows (body.ticker-on); no permanent band. So four things are pinned, signed out, at 390, 768, 981, 1024, 1100, 1280, 1366, 1440 and 1920 px (Arena in dark and light; the control pages at 390, 981, 1440):
 *   N1  BAR OPEN: no visible content of the page lies under the bar or under the fixed top bar, at scroll 0 AND after scrolling (a sticky header must stop BELOW the bar); then the bar is closed with its X and the same
 *       is checked again (scrolled: only STICKY content is checked, ordinary content scrolls under the fixed bar by design). The control pages (/dashboard, /news, /briefing) have always made room: they must stay green, which shows the check does not cry wolf.
 *   N2  BAR ABSENT: the Arena's first content starts where it starts today (the verdict row's top: 92 at 390, 80 at 981, 54 at 1280, read on the live site 284ca1c with no bar), so there is no empty band.
 *   N3  BAR ARRIVES AFTER THE PAGE HAS PAINTED (the news read answered 3 s late): the content moves ONCE, by the bar's own height (+- 1.5 px), and the page's total layout shift is under 0.1.
 *   N4  BAR CLOSED WITH ITS X: the space is given back: the verdict row is back at its no-bar top (+- 1 px).
 * "UNDER THE BAR" is not guessed from boxes: for each visible leaf of the page content that overlaps a fixed top element by 6 x 2 px or more, document.elementFromPoint at the middle of the overlap must return that fixed
 * element (the content is really covered). Content inside fixed elements, aria-hidden and sr-only text are not counted.
 * Local build only: the interception needs the database's REST host (NEXT_PUBLIC_SUPABASE_URL); a deployed site skips it. Runs in the default suite (signed out, no AI read, nothing written). */
import { test, expect, type Page } from '@playwright/test';
/* not imported from ./_auth: that module refuses to load when a deployed site is named without the fixtures' sign-in variables (this spec signs nobody in) */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
import { installNewsBar } from './_fixtures';

/* On a runner build the database host comes from the environment; on a deployed site (E2E_BASE_URL) the page reads its own host, and the stand-in matches the table's path (/rest/v1/lhq_news) on any host, so the bar can be made to show there too (a read answered inside the browser; nothing is sent anywhere). */
test.skip(!SUPABASE_URL && !process.env.E2E_BASE_URL, 'NEXT_PUBLIC_SUPABASE_URL is unset and no site is named (E2E_BASE_URL): the news read cannot be intercepted, so the bar cannot be made to show');
test.describe.configure({ retries: 0 });

const WIDTHS: Array<[number, number]> = [[390, 844], [768, 900], [981, 800], [1024, 800], [1100, 800], [1280, 900], [1366, 800], [1440, 900], [1920, 1080]];
/* The control pages are read at three widths: they exist to show the check does not cry wolf where the page has always made room. */
const CONTROL_WIDTHS = [390, 981, 1440];
const PAGES: Array<{ path: string; name: string; control: boolean }> = [
  { path: '/arena?coin=btc&tf=15m', name: 'arena', control: false },
  { path: '/dashboard', name: 'dashboard', control: true },
  { path: '/news', name: 'news', control: true },
  { path: '/briefing', name: 'briefing', control: true },
];
/* The verdict row's top with NO bar, signed out, dark, read on the live site 284ca1c (run 51549394948). Other widths are printed, not asserted. */
const VERDICT_TOP_NO_BAR: Record<number, number> = { 390: 92, 981: 80, 1280: 54 };

type Covered = { what: string; text: string; by: string; overlapPx: number };

/** Content covered by a fixed element at the top of the window (the bar, the app bar, a banner). Runs in the page. */
const COVERED = (stickyOnly: boolean) => {
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const cs = getComputedStyle(e); return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.02; };
  const stickyAncestor = (e: Element) => { for (let p: Element | null = e; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).position === 'sticky') return true; return false; };
  const fixedAncestor = (e: Element) => { for (let p: Element | null = e; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).position === 'fixed') return true; return false; };
  const name = (e: Element) => `${e.tagName.toLowerCase()}${typeof (e as HTMLElement).className === 'string' && (e as HTMLElement).className.trim() ? '.' + (e as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`;
  const chrome: Element[] = [];
  for (const e of Array.from(document.querySelectorAll('body *'))) {
    if (getComputedStyle(e).position !== 'fixed') continue;
    const r = e.getBoundingClientRect();
    if (r.top <= 100 && r.bottom > 0 && r.width >= innerWidth * 0.5 && r.height >= 10 && r.height <= 120 && vis(e)) chrome.push(e);
  }
  const out: Array<{ what: string; text: string; by: string; overlapPx: number }> = [];
  const main = document.querySelector('#main-content');
  if (!main) return { chrome: chrome.map(name), out, note: 'no #main-content' };
  const media = /^(IMG|SVG|CANVAS|VIDEO|INPUT|SELECT|TEXTAREA|BUTTON)$/i;
  for (const e of Array.from(main.querySelectorAll('*'))) {
    const leaf = media.test(e.tagName) || (e.children.length === 0 && (e.textContent ?? '').trim().length > 0);
    if (!leaf || !vis(e) || e.getAttribute('aria-hidden') === 'true' || e.closest('[hidden], [aria-hidden="true"], .sr-only') || fixedAncestor(e)) continue;
    if (stickyOnly && !stickyAncestor(e)) continue; /* scrolled: ordinary content scrolls under the fixed bar by design; only what is meant to STAY (sticky) is checked */
    const r = e.getBoundingClientRect();
    for (const c of chrome) {
      const cr = c.getBoundingClientRect();
      const iw = Math.min(r.right, cr.right) - Math.max(r.left, cr.left), ih = Math.min(r.bottom, cr.bottom) - Math.max(r.top, cr.top);
      if (iw < 6 || ih < 2) continue;
      const px = Math.max(r.left, cr.left) + iw / 2, py = Math.max(r.top, cr.top) + ih / 2;
      const top = document.elementFromPoint(px, py);
      if (top && c.contains(top) && !e.contains(top)) out.push({ what: name(e), text: (e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 28), by: name(c), overlapPx: Math.round(ih) });
    }
  }
  return { chrome: chrome.map(name), out: out.slice(0, 8), note: '' };
};

const settle = async (page: Page, isArena: boolean) => {
  if (isArena) { await page.locator('.arena-ws, .arena-term-wrap').first().waitFor({ state: 'attached', timeout: 60_000 }); await page.waitForTimeout(2500); }
  else await page.waitForTimeout(3000);
};
const verdictTop = (page: Page) => page.evaluate(() => { const e = document.querySelector('[data-arena-part="verdict-row"]') as HTMLElement | null; return e ? Math.round(e.getBoundingClientRect().top * 10) / 10 : null; });
const covered = (page: Page, stickyOnly = false): Promise<{ chrome: string[]; out: Covered[]; note: string }> => page.evaluate(COVERED, stickyOnly);
const quiet = async (page: Page, theme: 'dark' | 'light' = 'dark') => { await page.addInitScript((t) => { try { localStorage.setItem('theme', t as string); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, theme); };
const noBar = (page: Page) => page.route((u) => u.href.includes('/rest/v1/') && /\/(?:lhq_(?:dev_)?)?news$/.test(u.pathname), (route) => route.request().method() === 'GET' ? route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }) : route.continue());

for (const p of PAGES) for (const [w, h] of WIDTHS.filter(([x]) => !p.control || CONTROL_WIDTHS.includes(x))) for (const theme of (p.control ? ['dark'] : ['dark', 'light']) as Array<'dark' | 'light'>) {
  test(`N1 ${p.name} ${w} ${theme}: with the bar showing nothing is under it, at scroll 0, scrolled and after closing${p.control ? ' (control page)' : ''}`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme });
    const page = await ctx.newPage(); await quiet(page, theme); const hits = await installNewsBar(page);
    try {
      await page.goto(p.path, { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.locator('.news-ticker').first().waitFor({ state: 'visible', timeout: 30_000 }).catch((e) => { throw new Error(`the news bar never showed (news reads answered by the stand-in: ${hits()}): ${String(e).slice(0, 80)}`); });
      await settle(page, p.name === 'arena');
      const bar = await page.evaluate(() => { const b = document.querySelector('.news-ticker')!.getBoundingClientRect(); return { top: Math.round(b.top * 10) / 10, h: Math.round(b.height * 10) / 10 }; });
      const at0 = await covered(page);
      await page.evaluate(() => window.scrollTo(0, 600)); await page.waitForTimeout(600);
      const scrolled = await page.evaluate(() => Math.round(window.scrollY));
      const afterScroll = await covered(page, true);
      /* the sticky Arena head (>= 981 px) must stop at or below the bar's bottom edge while the bar shows */
      const stickyTop = await page.evaluate(() => { const e = document.querySelector('.arena-head') as HTMLElement | null; return e && getComputedStyle(e).position === 'sticky' ? Math.round(e.getBoundingClientRect().top * 10) / 10 : null; });
      await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
      await page.locator('.news-ticker .ticker-close:not(.ticker-pause)').first().click({ timeout: 10_000 });
      await page.locator('.news-ticker').first().waitFor({ state: 'detached', timeout: 10_000 });
      await page.waitForTimeout(800);
      const closed0 = await covered(page);
      await page.evaluate(() => window.scrollTo(0, 600)); await page.waitForTimeout(600);
      const closedScrolled = await covered(page, true);
      console.log(`[NEWSBAR] N1 ${p.name} ${w}: ${JSON.stringify({ bar, scrolled, scroll0: at0.out, scrolledOut: afterScroll.out, closed0: closed0.out, closedScrolled: closedScrolled.out, chrome: at0.chrome })}`);
      expect(at0.note, 'the page has no #main-content').toBe('');
      expect(at0.out, `content under the bar at scroll 0 (bar: top ${bar.top}, ${bar.h} px high)`).toEqual([]);
      if (p.name === 'arena' && w >= 981 && scrolled > 100 && stickyTop !== null) expect(stickyTop, `the sticky Arena head stopped at ${stickyTop} px, above the bar's bottom edge (${bar.top + bar.h})`).toBeGreaterThanOrEqual(bar.top + bar.h - 0.5);
      expect(afterScroll.out, `content under the bar after scrolling ${scrolled} px (a sticky header must stop below the bar)`).toEqual([]);
      expect(closed0.out, 'content under the fixed top bar after closing the news bar, scroll 0').toEqual([]);
      expect(closedScrolled.out, `content under the fixed top bar after closing the news bar, scrolled ${scrolled} px`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const [w, h] of WIDTHS) {
  test(`N2-N4 arena ${w}: no bar = no empty band; the bar arriving late moves the page once, by its height, under 0.1; closing it gives the space back`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(180_000);
    // N2: no bar
    const c1 = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' });
    const p1 = await c1.newPage(); await quiet(p1); await noBar(p1);
    let absentTop: number | null;
    try {
      await p1.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await settle(p1, true);
      expect(await p1.locator('.news-ticker').count(), 'the bar showed although the news read was answered empty').toBe(0);
      absentTop = await verdictTop(p1);
    } finally { await c1.close().catch(() => {}); }
    console.log(`[NEWSBAR] N2 arena ${w}: verdict row top with no bar = ${absentTop} (live 284ca1c: ${VERDICT_TOP_NO_BAR[w] ?? 'not read'})`);
    expect(absentTop, 'the verdict row is not on the page').not.toBeNull();
    if (VERDICT_TOP_NO_BAR[w] !== undefined) expect(Math.abs(absentTop! - VERDICT_TOP_NO_BAR[w]), `no bar: the verdict row's top is ${absentTop}, today it is ${VERDICT_TOP_NO_BAR[w]} (an empty band when no bar shows)`).toBeLessThanOrEqual(1);

    // N2b: the bar was closed on an earlier visit (dismissal stamp newer than the row): the data is there, the bar must not show, and the page is as with no bar
    const c3 = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' });
    const p3 = await c3.newPage(); await quiet(p3); await installNewsBar(p3, { dismissed: true });
    try {
      await p3.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await settle(p3, true);
      expect(await p3.locator('.news-ticker').count(), 'N2b: the bar showed although it was closed on an earlier visit').toBe(0);
      expect(await p3.evaluate(() => document.body.classList.contains('ticker-on')), 'N2b: body.ticker-on is set with no bar showing').toBe(false);
      const dTop = await verdictTop(p3);
      expect(Math.abs(dTop! - absentTop!), `N2b: with the bar closed earlier the verdict row is at ${dTop}, with no bar it is at ${absentTop}`).toBeLessThanOrEqual(1);
    } finally { await c3.close().catch(() => {}); }

    // N3 + N4: the bar arrives 3 s after the page has painted, then is closed
    const c2 = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark' });
    const p2 = await c2.newPage(); await quiet(p2); await installNewsBar(p2, { delayMs: 3000 });
    await p2.addInitScript(() => {
      const wd = window as unknown as { __ls: number[]; __vt: Array<{ t: number; top: number }> };
      wd.__ls = []; wd.__vt = [];
      try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) wd.__ls.push(e.value); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
      let last = NaN;
      const loop = () => { const e = document.querySelector('[data-arena-part="verdict-row"]'); if (e) { const top = Math.round(e.getBoundingClientRect().top * 10) / 10; if (top !== last) { last = top; wd.__vt.push({ t: Math.round(performance.now()), top }); } } requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    });
    try {
      await p2.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await settle(p2, true);
      await p2.locator('.news-ticker').first().waitFor({ state: 'visible', timeout: 30_000 });
      await p2.waitForTimeout(3000);
      const barH = await p2.evaluate(() => Math.round(document.querySelector('.news-ticker')!.getBoundingClientRect().height * 10) / 10);
      const r = await p2.evaluate(() => { const wd = window as unknown as { __ls: number[]; __vt: Array<{ t: number; top: number }> }; return { cls: Math.round(wd.__ls.reduce((a, b) => a + b, 0) * 1000) / 1000, vt: wd.__vt }; });
      const withBarTop = r.vt[r.vt.length - 1]?.top ?? null;
      await p2.locator('.news-ticker .ticker-close:not(.ticker-pause)').first().click({ timeout: 10_000 });
      await p2.locator('.news-ticker').first().waitFor({ state: 'detached', timeout: 10_000 });
      await p2.waitForTimeout(1200);
      const closedTop = await verdictTop(p2);
      /* the moves of the verdict row from the moment the bar was in the page: distinct tops after the no-bar top was first drawn */
      const tops = r.vt.map((x) => x.top);
      console.log(`[NEWSBAR] N3 arena ${w}: ${JSON.stringify({ barH, tops, withBarTop, closedTop, cls: r.cls, absentTop })}`);
      expect(withBarTop, 'the verdict row is not on the page').not.toBeNull();
      expect(Math.abs((withBarTop! - absentTop!) - barH), `N3: the bar arriving moved the verdict row by ${(withBarTop! - absentTop!).toFixed(1)} px, the bar is ${barH} px high`).toBeLessThanOrEqual(1.5);
      const firstNear = tops.findIndex((t) => Math.abs(t - absentTop!) <= 1);
      const movesAfter = firstNear < 0 ? tops.length : tops.length - 1 - firstNear;
      expect(movesAfter, `N3: the verdict row moved ${movesAfter} times after it first stood at the no-bar top ${absentTop}, the bar arriving should be ONE move (tops ${tops.join(' > ')})`).toBeLessThanOrEqual(1);
      expect(r.cls, 'N3: total layout shift with the bar arriving late').toBeLessThan(0.1);
      expect(Math.abs(closedTop! - absentTop!), `N4: after closing the bar the verdict row is at ${closedTop}, with no bar it is at ${absentTop}: the space was not given back`).toBeLessThanOrEqual(1);
    } finally { await c2.close().catch(() => {}); }
  });
}
