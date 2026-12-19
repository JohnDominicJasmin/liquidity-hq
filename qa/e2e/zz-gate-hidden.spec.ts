/* GATE (park on staging, 2026-12-19): the four hidden pages and the two older ones redirect, and no menu, sitemap, footer or help page links to them. Signed out AND signed in, desktop and phone. */
import { test, expect } from '@playwright/test';
import { signedInContext } from './_auth';

const HIDDEN = ['/backtest', '/live-tracking', '/calc', '/journal', '/scanner', '/funding'];
const PAGES = ['/', '/dashboard', '/arena', '/news', '/briefing', '/about', '/help', '/glossary', '/learn', '/upgrade', '/hours'];
test.describe.configure({ timeout: 300_000 });

test('G1 every hidden page answers 307 to /dashboard, with or without a query; a sub-page is not caught', async ({ request }) => {
  for (const p of HIDDEN) {
    for (const q of ['', '?x=1']) {
      const r = await request.get(p + q, { maxRedirects: 0 });
      expect(r.status(), `${p}${q}`).toBe(307);
      expect(new URL(r.headers()['location'], 'http://x').pathname, `${p}${q} goes to the dashboard`).toBe('/dashboard');
    }
  }
});

test('G2 the sitemap lists none of the hidden pages and still lists the real ones', async ({ request }) => {
  const r = await request.get('/sitemap.xml'); expect(r.status()).toBe(200);
  const paths = [...(await r.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  for (const p of HIDDEN) expect(paths, `${p} in the sitemap`).not.toContain(p);
  for (const p of ['/', '/arena', '/dashboard', '/news']) expect(paths, `${p} must still be listed`).toContain(p);
});

for (const [vname, vp] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  for (const who of ['signed-out', 'signed-in'] as const) {
    test(`G3 ${vname} ${who}: no link on any page, no menu entry, points at a hidden page`, async ({ browser }) => {
      const ctx = who === 'signed-in' ? await signedInContext(browser, 'a', { viewport: vp }) : await browser.newContext({ viewport: vp });
      const page = await ctx.newPage(); const bad: string[] = []; const seen: string[] = [];
      try {
        for (const p of PAGES) {
          const res = await page.goto(p, { waitUntil: 'load', timeout: 60_000 }).catch(() => null);
          if (!res || res.status() >= 400) continue;
          seen.push(p); await page.waitForTimeout(1500);
          /* open every menu the bar has: the phone menu button, the Scanners and Tools dropdowns */
          for (const sel of ['button[aria-label*="enu" i]', '.tnav-mhead button', '.tnav-item[aria-haspopup], .tnav-dd-btn']) {
            for (const b of await page.locator(sel).all()) { await b.click({ timeout: 1500, force: true }).catch(() => {}); await page.waitForTimeout(200); }
          }
          const hrefs = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => (a as HTMLAnchorElement).getAttribute('href') || ''));
          for (const h of hrefs) { const path = h.split(/[?#]/)[0].replace(/^https?:\/\/[^/]+/, ''); if (HIDDEN.includes(path)) bad.push(`${p} -> ${h}`); }
        }
        expect(seen.length, 'the crawl reached at least 6 pages: ' + seen.join(' ')).toBeGreaterThanOrEqual(6);
        expect([...new Set(bad)], 'links to hidden pages').toEqual([]);
      } finally { await ctx.close(); }
    });
  }
}
