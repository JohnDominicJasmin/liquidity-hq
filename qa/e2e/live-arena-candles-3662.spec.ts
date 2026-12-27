/* THE ARENA DRAWS CANDLES ON A DEPLOYED SITE (release v2026.12.27, PM 27 Dec: the first thing a rollback is decided on). READ-ONLY, signed out, GETs only (the Arena page and what it loads), 1280 x 900 and 390 x 844:
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=live-arena-candles-3662 -f base_url=https://liquidity-hq.com -f project=desktop
 * PRINTS "[LIVE3662] ..." per width: the answers of the klines routes (status, rows), the chart canvas size, how many candle columns the chart really painted (green or red body pixels read off the canvas), the page errors. FAILS when no klines
 * answer is 200 with rows, the chart canvas is not visible, fewer than 20 candle columns are painted, or the page throws. The picture is attached. */
import { test, expect } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (E2E_BASE_URL)');
test.describe.configure({ retries: 0 });

for (const [w, h] of [[1280, 900], [390, 844]] as const) {
  test(`LIVE3662 ${w} x ${h} signed out: BTC 15m draws candles`, async ({ browser }, ti) => {
    test.skip(ti.project.name !== 'desktop', 'sets its own viewport');
    test.setTimeout(180_000);
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const page = await ctx.newPage();
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
    const answers: Array<{ url: string; status: number; rows: number }> = [];
    page.on('response', async (r) => { const u = r.url(); if (!/\/api\/market\/klines\?/.test(u)) return; let rows = -1; try { const j = await r.json(); rows = Array.isArray(j) ? j.length : Array.isArray(j?.result?.list) ? j.result.list.length : -1; } catch { /* not json */ } answers.push({ url: u.replace(/^https?:\/\/[^/]+/, '').slice(0, 110), status: r.status(), rows }); });
    try {
      await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(15_000);
      const canvas = page.locator('.klc-canvas').first();
      const visible = await canvas.isVisible().catch(() => false);
      const box = visible ? await canvas.boundingBox() : null;
      const painted = await page.evaluate(() => {
        let best = 0; let nonblank = 0;
        for (const cv of Array.from(document.querySelectorAll('.klc-canvas canvas, canvas')) as HTMLCanvasElement[]) {
          if (cv.width < 200 || cv.height < 100) continue;
          try { const ctx = cv.getContext('2d'); if (!ctx) continue; const data = ctx.getImageData(0, 0, cv.width, Math.floor(cv.height * 0.8)).data; const cols = new Set<number>(); let nb = 0;
            for (let y = 0; y < Math.floor(cv.height * 0.8); y += 2) for (let x = 0; x < cv.width; x++) { const i = (y * cv.width + x) * 4; const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3]; if (a > 0 && (r + g + b) > 40) nb++; const green = g > 140 && r < 110 && b < 140, red = r > 200 && g < 120 && b < 130; if (green || red) cols.add(Math.floor(x / (window.devicePixelRatio || 1))); }
            if (cols.size > best) { best = cols.size; nonblank = nb; } } catch { /* tainted */ }
        }
        return { columns: best, nonblank };
      });
      const ok = answers.filter((a) => a.status === 200 && a.rows > 0);
      console.log(`[LIVE3662] ${w}x${h}: klines answers ${answers.length} (200 with rows: ${ok.length}) ${JSON.stringify(answers.slice(0, 4))}`);
      console.log(`[LIVE3662] ${w}x${h}: chart canvas visible ${visible}${box ? ` ${Math.round(box.width)} x ${Math.round(box.height)}` : ''}; candle columns painted ${painted.columns}; painted pixels ${painted.nonblank}; page errors ${errors.length}${errors.length ? ': ' + errors.join(' ; ') : ''}`);
      const shot = await page.locator('[data-arena-part="chart"]').first().screenshot().catch(() => null); if (shot) await ti.attach(`live-arena-${w}`, { body: shot, contentType: 'image/png' });
      expect(ok.length, 'a klines answer with rows').toBeGreaterThan(0);
      expect(visible, 'the chart canvas is visible').toBe(true);
      expect(painted.columns, 'candle columns painted').toBeGreaterThanOrEqual(20);
      expect(errors, 'page errors').toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}

/* CONTROL (planted fault): with every klines read blocked in the browser the same measure must FAIL its own conditions (no klines answer with rows, fewer than 20 candle columns), so the check can tell a chart that draws from one that does not. Client-side only: nothing is changed on the site, and the site's own error report and the error tracker are blocked as well. */
test('CONTROL LIVE3662: with the klines reads blocked the chart does not paint candles', async ({ browser }, ti) => {
  test.skip(ti.project.name !== 'desktop', 'sets its own viewport'); test.setTimeout(180_000);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await page.route(/\/api\/market\/(klines|kline-batch)/, (r) => r.abort()); await page.route(/\/api\/proxy/, (r) => r.abort());
  /* A PLANTED FAULT MUST NEVER LOOK LIKE A VISITOR'S ERROR IN THE SITE'S NUMBERS (PM, 27 Dec): the site's own error report (/api/shown-error) and the error tracker are blocked in this browser too; the blocked attempts are counted so the log shows the report was tried and stopped here. */
  let blockedReports = 0; await page.route((u) => /\/api\/shown-error/.test(u.pathname) || /sentry|ingest\./i.test(u.hostname) || /\/monitoring(\/|$)/.test(u.pathname), (r) => { blockedReports++; return r.abort(); });
  try {
    await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(15_000);
    const painted = await page.evaluate(() => { let best = 0; for (const cv of Array.from(document.querySelectorAll('canvas')) as HTMLCanvasElement[]) { if (cv.width < 200 || cv.height < 100) continue; try { const ctx2 = cv.getContext('2d'); if (!ctx2) continue; const h = Math.floor(cv.height * 0.8); const data = ctx2.getImageData(0, 0, cv.width, h).data; const cols = new Set<number>(); for (let y = 0; y < h; y += 2) for (let x = 0; x < cv.width; x++) { const i = (y * cv.width + x) * 4; const r = data[i], g = data[i + 1], b = data[i + 2]; const green = g > 140 && r < 110 && b < 140, red = r > 200 && g < 120 && b < 130; if (green || red) cols.add(Math.floor(x / (window.devicePixelRatio || 1))); } best = Math.max(best, cols.size); } catch { /* tainted */ } } return best; });
    console.log(`[LIVE3662] CONTROL: with the klines reads blocked the chart painted ${painted} candle columns; error reports (the site's own and the tracker) tried and blocked here: ${blockedReports}`); expect(painted, 'a chart with no data paints fewer than 20 candle columns').toBeLessThan(20);
  } finally { await ctx.close().catch(() => {}); }
});
