/* QA: PR #3527, the news ticker bar is 25 px so its pause and hide buttons are whole. The ticker shows when a red (2 h) or amber (1 h) news row exists: the news read is answered from a fixture row published two
 * minutes ago (the same interception news-feed-fixture.spec.ts uses), so nothing is written anywhere.
 * What is measured at 1440, 765 and 390 px, signed out:
 *   T1  the bar is 25 px high (the pause and hide buttons are 24 px high)
 *   T2  each button's rectangle lies inside the bar's (bottom edge not below the bar's bottom edge)
 *   T3  THE REAL CLIPPING TEST: the topmost element at the button's centre and at its LAST pixel (bottom - 0.5) is the button itself or inside it, so the bottom of the hit area is not cut off (its top pixel is printed as a note: the navbar menu button covers it at 765 px and below, on dev too)
 *   T4  the touch target keeps at least 24 x 24 px
 * On a bar of 22 px (today's dev) T3 fails at the last pixel: that is the control, run on the same spec against dev.
 * WHAT THIS CANNOT PROVE: how it looks (pictures are PM's), a real finger on a phone. */
import { test, expect, type Page } from '@playwright/test';
import { SUPABASE_URL } from './_auth';

const ROW = { dedup_key: 'qa-3527-fixture-1', headline: 'QA fixture: BTC breaks range on thin liquidity (#3527)', source: 'QA Fixture', published_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(), severity: 'red', cat: 'markets', link: null, image: null };
const WIDTHS: Array<[number, number]> = [[1440, 900], [765, 900], [390, 844]];

async function measure(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector('.news-ticker') as HTMLElement | null;
    if (!bar) return null;
    const b = bar.getBoundingClientRect();
    const btns = [...bar.querySelectorAll('.ticker-close')] as HTMLElement[];
    return {
      barH: Math.round(b.height * 100) / 100, barTop: b.top, barBottom: b.bottom,
      buttons: btns.map((el) => {
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const hit = (y: number) => { const e = document.elementFromPoint(cx, y); return !!e && (e === el || el.contains(e)); };
        const what = (y: number) => { const e = document.elementFromPoint(cx, y); return e ? `${e.tagName.toLowerCase()}.${String(e.className).split(' ').join('.')} [${Math.round(e.getBoundingClientRect().top * 10) / 10}-${Math.round(e.getBoundingClientRect().bottom * 10) / 10}]` : 'nothing'; };
        return { label: el.getAttribute('aria-label') ?? el.className, w: Math.round(r.width * 100) / 100, h: Math.round(r.height * 100) / 100, top: r.top, bottom: r.bottom, hitTop: hit(r.top + 1), hitMid: hit(r.top + r.height / 2), hitLast: hit(r.bottom - 0.5), topIs: hit(r.top + 1) ? '' : what(r.top + 1) };
      }),
    };
  });
}

for (const [w, h] of WIDTHS) test(`T ${w} px: the ticker buttons are whole inside the bar`, async ({ page }) => {
  test.skip(!SUPABASE_URL, 'NEXT_PUBLIC_SUPABASE_URL is unset: the news read cannot be intercepted');
  test.setTimeout(60_000);
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(() => { try { localStorage.removeItem('lhq_ticker_dismissed_ts'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  /* THE NEWS READ MOVED (#1651, egress): the app asks OUR /api/news/recent first and reads the table directly only when that fails; on a runner it answers an empty list, so the old stub of the direct read was never used and the bar never appeared (25 Dec: this spec went red on qa 53a9835e3 for that reason, not because the bar broke). Both reads are stood in. */
  await page.route((u) => u.pathname === '/api/news/recent', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: [ROW], readAt: new Date().toISOString(), stale: false }) }));
  await page.route((u) => u.href.includes('/rest/v1/') && /news\b/i.test(u.pathname), (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([ROW]) }));
  await page.goto('/news', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.news-ticker', { timeout: 30_000 });
  await page.waitForTimeout(1500);
  await test.info().attach(`news-bar-${w}px`, { body: await page.screenshot({ clip: { x: 0, y: 0, width: w, height: Math.min(h, 220) } }), contentType: 'image/png' });   // the picture of the top of the page with the bar
  const m = await measure(page);
  console.log(`[TICKER3527] ${w}px: ${JSON.stringify(m)}`);
  expect(m, 'no news ticker in the page: the fixture row did not reach it').not.toBeNull();
  expect(m!.buttons.length, 'the pause and hide buttons').toBe(2);
  const bad: string[] = [];
  if (m!.barH !== 25) bad.push(`the bar is ${m!.barH} px high, not 25`);
  for (const b of m!.buttons) {
    if (b.bottom > m!.barBottom + 0.01) bad.push(`${b.label}: its bottom (${b.bottom}) is below the bar's (${m!.barBottom}): ${Math.round((b.bottom - m!.barBottom) * 100) / 100} px cut off`);
    if (!b.hitMid || !b.hitLast) bad.push(`${b.label}: part of its hit area is not the button (middle ${b.hitMid}, last pixel ${b.hitLast})`);
    /* THE TOP PIXEL IS A FINDING, NOT THIS PR'S (same on dev, bar 22 px): at 765 px and below the navbar's "more" button (button.tnav-mmore) covers the top 1-4 px of the HIDE button, so a tap on that sliver opens the menu; it is printed, not asserted here */
    if (!b.hitTop) console.log(`[TICKER3527] NOTE ${w}px: the top pixel of "${b.label}" is covered by ${b.topIs}`);
    if (b.w < 24 || b.h < 24) bad.push(`${b.label}: touch target ${b.w} x ${b.h}, under 24 x 24`);
  }
  expect(bad, `ticker at ${w} px`).toEqual([]);
});

/* THE CUSTOMER'S FAILURE (PM, 25 Dec): our /api/news/recent answers 502 (its own read failed); NewsProvider must then read the table directly, so the bar and the /news cards still show the stories. The route is made to answer 502, the table read answers the fixture row, and both the ticker text and a news card must carry it. A planted fault (the fallback read removed) must turn this red. */
for (const [w, h] of [[390, 844], [1280, 900]] as Array<[number, number]>) test(`ROUTE 502 ${w} px: the route fails and the stories still show from the table read`, async ({ page }) => {
  test.skip(!SUPABASE_URL, 'NEXT_PUBLIC_SUPABASE_URL is unset: the news read cannot be intercepted');
  test.setTimeout(90_000);
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(() => { try { localStorage.removeItem('lhq_ticker_dismissed_ts'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  let routeAsked = 0, tableAsked = 0;
  await page.route((u) => u.pathname === '/api/news/recent', (route) => { routeAsked++; return route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'unavailable' }) }); });
  await page.route((u) => u.href.includes('/rest/v1/') && /news\b/i.test(u.pathname), (route) => { tableAsked++; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([ROW]) }); });
  await page.goto('/news', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.news-ticker', { timeout: 40_000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const ticker = await page.locator('.news-ticker').first().innerText().catch(() => '');
  const card = await page.locator('.ncard-grid-headline', { hasText: 'QA fixture' }).first().isVisible().catch(() => false);
  await test.info().attach(`news-route-502-${w}px`, { body: await page.screenshot({ clip: { x: 0, y: 0, width: w, height: Math.min(h, 520) } }), contentType: 'image/png' });
  console.log(`[ROUTE502] ${w}px: route asked ${routeAsked}, table asked ${tableAsked}; ticker text ${JSON.stringify(ticker.slice(0, 80))}; a news card shows the story ${card}`);
  expect(routeAsked, 'CONTROL: the page never asked our route').toBeGreaterThan(0);
  expect(tableAsked, 'the route failed and the page did not fall back to the table read').toBeGreaterThan(0);
  expect(ticker, 'the bar does not carry the story after the route failed').toContain('QA fixture');
  expect(card, 'no news card shows the story after the route failed').toBe(true);
});
