/* #3665: /news no longer says how many news sources are down, and the public route that answered it is gone (owner, 27 Dec). Runner build, signed out, stand-in news answers, nothing written.
 *   ONE   one source "failing" (the old route would have answered {total: 13, failing: 1}): the page says NOTHING about it, on screen or to a screen reader (no text, no title or aria-label, no status role about sources), makes NO request to /api/news/sources,
 *         "Stories loaded" stays, and at 390 nothing above the feed moves when the story count arrives late (layout shift under 0.1); 1280 and 390, dark and light, pictures attached
 *   ALL   no news can be loaded (the news answers fail): the failure message still shows
 *   GONE  GET /api/news/sources answers 404
 * Prints "[NEWS3665] ..." lines. Red on the build before #3665 (the route answers 200 and the page asks for it), green on the PR head. */
import { test, expect } from '@playwright/test';

test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const say = (s: string) => console.log(`[NEWS3665] ${s}`);
const SOURCES = ['CoinDesk', 'The Block', 'Decrypt', 'Cointelegraph', 'Bloomberg', 'Reuters', 'CNBC', 'Bitcoin Magazine', 'Blockworks', 'Axios'];
const rows = () => Array.from({ length: 20 }, (_, i) => ({ dedup_key: `qa-1185-${i}`, headline: `${['Bitcoin ETF flows turn positive', 'Fed minutes show split on rate path', 'Exchange reserves fall to a multi-year low', 'Solana network upgrade goes live on mainnet', 'Stablecoin supply passes a new record high'][i % 5]} (${i + 1})`, source: SOURCES[i % SOURCES.length], published_at: new Date(Date.now() - (2 + i * 7) * 60_000).toISOString(), severity: i % 6 === 0 ? 'amber' : null, cat: i % 3 === 0 ? 'markets' : 'crypto', link: null, image: null }));
const ABOUT_SOURCES = /(\d+\s+of\s+\d+\s+)?(news\s+)?sources?\s+(are\s+|is\s+)?(down|not available|unavailable|failing|offline)|sources? down/i;

for (const [w, h] of [[1280, 900], [390, 844]] as const) for (const theme of ['dark', 'light'] as const) test(`ONE ${w} ${theme}: one source failing, the page says nothing about it`, async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, baseURL: baseURL ?? undefined });
  await ctx.addInitScript(([t]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); } catch { /* private */ } const x = window as unknown as { __ls: number[] }; x.__ls = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) x.__ls.push(e.value); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ } }, [theme]);
  const page = await ctx.newPage(); const asked: string[] = []; page.on('request', (r) => { if (/\/api\/news\/sources/.test(r.url())) asked.push(r.url()); });
  /* the old page would have been told one source is down; whoever asks gets that answer, so a page that still reads it would show it */
  await page.route((u) => u.pathname === '/api/news/sources', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total: 13, failing: 1 }) }));
  await page.route((u) => u.pathname === '/api/news/recent', async (r) => { await new Promise((res) => setTimeout(res, 1500)); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: rows(), readAt: new Date().toISOString(), stale: false }) }); });
  await page.route((u) => u.href.includes('/rest/v1/') && /news\b/i.test(u.pathname), (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows()) }));
  try {
    await page.goto('/news', { waitUntil: 'commit' }); await page.waitForTimeout(9_000);
    const m = await page.evaluate(() => {
      const text = document.body.innerText.replace(/\s+/g, ' '); const attrs: string[] = [];
      for (const e of Array.from(document.querySelectorAll('[title], [aria-label], [aria-description], [role="status"], [aria-live]')) as HTMLElement[]) attrs.push([e.getAttribute('title'), e.getAttribute('aria-label'), e.getAttribute('aria-description'), e.getAttribute('role') === 'status' || e.hasAttribute('aria-live') ? e.innerText : ''].filter(Boolean).join(' | '));
      return { text, attrs, hasBox: !!document.querySelector('.news-status-sources'), shift: ((window as unknown as { __ls: number[] }).__ls ?? []).reduce((a, b) => a + b, 0), sw: document.documentElement.scrollWidth, vw: window.innerWidth };
    });
    say(`ONE ${w} ${theme}: the page asked /api/news/sources ${asked.length} time(s); the sources box exists: ${m.hasBox}; text about sources down: ${ABOUT_SOURCES.test(m.text)}; titles, labels and status texts naming it: ${JSON.stringify(m.attrs.filter((a) => ABOUT_SOURCES.test(a)))}; stories loaded text: ${/Stories loaded: \d+/.test(m.text)}; layout shift ${m.shift.toFixed(4)}; sideways ${m.sw - m.vw}`);
    const shot = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: w < 500 ? 640 : 720 } }).catch(() => null); if (shot) await test.info().attach(`news-${w}-${theme}`, { body: shot, contentType: 'image/png' });
    expect(asked, 'the page does not ask /api/news/sources').toEqual([]); expect(m.hasBox, 'no sources box').toBe(false);
    expect(ABOUT_SOURCES.test(m.text), 'no text about sources being down').toBe(false); expect(m.attrs.filter((a) => ABOUT_SOURCES.test(a)), 'no title, label or status text about it (screen reader)').toEqual([]);
    expect(/Stories loaded: \d+/.test(m.text), 'the stories-loaded count stays').toBe(true); expect(m.sw, 'no sideways scroll').toBeLessThanOrEqual(m.vw);
    if (w === 390) expect(m.shift, 'nothing moves when the story count arrives').toBeLessThan(0.1);
  } finally { await ctx.close().catch(() => {}); }
});

for (const [w, h] of [[1280, 900], [390, 844]] as const) test(`ALL ${w}: no news can be loaded, the failure message still shows`, async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark', baseURL: baseURL ?? undefined });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage();
  await page.route((u) => u.pathname === '/api/news/sources', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total: 13, failing: 13 }) }));
  await page.route((u) => u.pathname === '/api/news/recent', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'down' }) }));
  await page.route((u) => u.href.includes('/rest/v1/') && /news\b/i.test(u.pathname), (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'down' }) }));
  try {
    await page.goto('/news', { waitUntil: 'commit' }); await page.waitForTimeout(32_000);   /* the provider asks again twice by itself (after 4 s and 12 s) before the failure line is shown */
    const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
    say(`ALL ${w}: the failure message "Couldn't load the news feed" on the page: ${/Couldn.t load the news feed/i.test(text)}`);
    const shot = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: w < 500 ? 640 : 720 } }).catch(() => null); if (shot) await test.info().attach(`news-failed-${w}`, { body: shot, contentType: 'image/png' });
    expect(/Couldn.t load the news feed/i.test(text), 'the full failure message shows').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

test('GONE: GET /api/news/sources answers 404', async ({ request }) => {
  const r = await request.get('/api/news/sources'); say(`GONE: GET /api/news/sources answered ${r.status()}`); expect(r.status(), 'the removed address answers 404').toBe(404);
});
