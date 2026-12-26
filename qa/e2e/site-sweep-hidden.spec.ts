/* SWEEP, the hidden pages: ONLY that each redirects (307 to /dashboard) and that nothing links to them (the sitemap, and the menus and footer of the main pages at 390 and 1280). Signed out. See qa/e2e/_sweep.ts for the table format. Dispatch: -f spec=site-sweep-hidden -f project=desktop. */
import { test, expect } from '@playwright/test';
import { SWEEP_ON, SWEEP_SKIP_REASON, setOrigin, TAG, visitor, HIDDEN, HIDDEN_HREF } from './_sweep';

test.skip(!SWEEP_ON, SWEEP_SKIP_REASON);
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own windows'); });

for (const path of HIDDEN) test(`SWEEP hidden ${path}: redirects to the dashboard`, async ({ request }) => {
  const res = await request.get(path, { maxRedirects: 0 });
  const location = res.headers().location ?? '';
  const ok = [307, 308].includes(res.status()) && /\/dashboard$/.test(location);
  console.log(`${TAG} ${path}|out redirect|${ok ? 'pass' : `finding: answered ${res.status()}, location "${location}"`}`);
  expect(ok, `${path} answered ${res.status()} location "${location}"`).toBe(true);
});

test('SWEEP hidden: nothing links to a hidden page (the sitemap, the menus and the footer of the main pages, 390 and 1280)', async ({ browser, request, baseURL }) => {
  test.setTimeout(20 * 60_000); setOrigin(baseURL);
  const bad: string[] = [];
  const map = await request.get('/sitemap.xml'); const locs = ((await map.text()).match(/<loc>[^<]+<\/loc>/g) ?? []).map((l) => l.replace(/<\/?loc>/g, ''));
  for (const l of locs) if (HIDDEN_HREF.test(new URL(l).pathname)) bad.push(`sitemap lists ${new URL(l).pathname}`);
  console.log(`${TAG} /sitemap.xml|out|${bad.length ? 'finding: ' + bad.join('; ') : `pass (${locs.length} addresses, none hidden)`}`);
  for (const [w, h] of [[390, 844], [1280, 800]] as const) {
    const ctx = await visitor(browser, { w, h, theme: 'dark' }); const page = await ctx.newPage();
    try {
      for (const path of ['/', '/dashboard', '/arena', '/help', '/learn', '/faq', '/about']) {
        await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(4000);
        const links = await page.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''));
        const hit = links.filter((h2) => HIDDEN_HREF.test(h2));
        console.log(`${TAG} ${path}|out ${w} dark en links to hidden pages|${hit.length ? 'finding: ' + [...new Set(hit)].join(', ') : 'pass'}`);
        if (hit.length) bad.push(`${path} at ${w} links to ${[...new Set(hit)].join(', ')}`);
      }
    } finally { await ctx.close().catch(() => {}); }
  }
  expect(bad, `links to hidden pages:\n${bad.join('\n')}`).toEqual([]);
});
