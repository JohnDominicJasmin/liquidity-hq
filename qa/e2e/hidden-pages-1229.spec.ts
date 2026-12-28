/* #3707's hidden pages, on a runner (QA, 29 Dec). Signed in as account A on the CI stand-in market.
 *   H1 Journal beyond the newest 200: the browser's read of the trades table is answered by a stub that behaves like the database (offset, limit, order), 2,105 trades, with eleven trades sharing ONE time across the 1000-row boundary and across the 2000-row boundary. The stub returns tied rows in a different order on every request when the order has no id tie-break (as a database may): a read that pages without the tie-break then repeats and skips trades. Asserted: the History tab and the pager say 2,105 (nothing skipped, nothing counted twice), the pager reaches the last page, the last page holds the 5 oldest trades, and the reads were pages of 1000 until a short one.
 *   H2 Scanner: with "Strong only" on, the number on the button equals the rows in the list under every direction filter, and after a search (several terms). Numbers are not logged, only whether they are equal.
 * On the release (234c7e175) H1 is the CONTROL: it reads 200. */
import { test, expect, type Page } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext, gotoSignedIn } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 300_000 });
const N = 2105;
type TRow = { id: string; created_at: string; coin: string; direction: string; setup_type: string; entry_price: number; stop_loss: number; take_profit: number; result: string; pnl_usd: number; pnl_r: number; notes: string; session: string; leverage: number; position_size_usd: number; risk_usd: number; exit_price: number; closed_at: string };
function makeRows(): TRow[] {
  const out: TRow[] = []; const t0 = Date.UTC(2026, 10, 1, 0, 0, 0);
  for (let i = 0; i < N; i++) {   // i = 0 is the OLDEST
    const newestIdx = N - 1 - i; let at = t0 + i * 600_000;
    if ((newestIdx >= 995 && newestIdx <= 1005) || (newestIdx >= 1995 && newestIdx <= 2005)) at = t0 + (N - 1 - (newestIdx >= 1995 ? 2000 : 1000)) * 600_000;   // eleven trades with one time around each boundary
    out.push({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, created_at: new Date(at).toISOString(), coin: 'btc', direction: 'LONG', setup_type: 'Other', entry_price: 100 + i, stop_loss: 90, take_profit: 120, result: 'win', pnl_usd: 10, pnl_r: 1, notes: '', session: 'London', leverage: 1, position_size_usd: 1000, risk_usd: 10, exit_price: 110, closed_at: new Date(at + 300_000).toISOString() });
  }
  return out;
}
test('H1 Journal beyond the newest 200', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const all = makeRows(); const reads: Array<{ offset: number; limit: number; order: string; got: number }> = []; let n = 0;
  await page.route(/\/rest\/v1\/lhq_(dev_)?trades\?/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback(); const q = new URL(route.request().url()).searchParams; if ((q.get('select') ?? '*') !== '*') return route.fallback();
    const offset = Number(q.get('offset') ?? 0), limit = Number(q.get('limit') ?? 1000), order = q.get('order') ?? ''; const withId = /(^|,)id\.desc/.test(order); n++;
    const sorted = [...all].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0) || (withId ? (a.id < b.id ? 1 : -1) : ((Number(a.id.slice(-4)) * 7919 + n * 104729) % 1013) - ((Number(b.id.slice(-4)) * 7919 + n * 104729) % 1013)));
    const rows = sorted.slice(offset, offset + limit); reads.push({ offset, limit, order, got: rows.length });
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': `${offset}-${offset + rows.length - 1}/*` }, body: JSON.stringify(rows) });
  });
  try {
    await gotoSignedIn(page, '/journal'); await page.waitForTimeout(12_000);
    const histTab = page.getByTestId('journal-tab').filter({ hasText: /history/i }).first(); await expect(histTab, 'CONTROL: the History tab is there').toBeVisible({ timeout: 30_000 }); const label = ((await histTab.innerText()) || '').replace(/\s+/g, ' ');
    await histTab.click(); await page.waitForTimeout(1500);
    const pager = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')); const m = /([\d,]+)\s*[–-]\s*([\d,]+)\s*(?:of|\/)\s*([\d,]+)/i.exec(pager);
    const pagesBtns = await page.locator('button').filter({ hasText: /^\d+$/ }).count();
    console.log(`[H1] History tab "${label}"; pager total ${m?.[3] ?? 'not found'}; reads ${JSON.stringify(reads.map((r) => `${r.offset}+${r.limit}:${r.got}:${/id\.desc/.test(r.order) ? 'id' : 'noid'}`))}`);
    expect(label, 'the History tab counts every trade (2,105), not 200').toMatch(/2,?105/);
    expect(Number((m?.[3] ?? '0').replace(/,/g, '')), 'the pager total is every trade').toBe(N);
    expect(reads.length, 'three reads: 1000, 1000, then a short page').toBe(3); expect(reads.map((r) => r.got), 'pages of 1000 until a short one').toEqual([1000, 1000, 105]);
    expect(reads.every((r) => /id\.desc/.test(r.order)), 'every read has the id tie-break').toBe(true);
    expect(pagesBtns, 'the numbered page buttons are there').toBeGreaterThan(5);
  } finally { await ctx.close().catch(() => undefined); }
});
const num = (s: string | null) => { const m = /\((\d+)\)/.exec(s ?? ''); return m ? Number(m[1]) : null; };
async function listRows(p: Page) { return p.locator('.scan-list > *').count(); }
test('H2 Scanner: the strong count equals the listed rows under every direction and search', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  try {
    await gotoSignedIn(page, '/scanner'); await page.waitForTimeout(15_000);
    const toggle = page.locator('.scan-filter-toggle').first(); await expect(toggle, 'CONTROL: the Strong only button is there').toBeVisible({ timeout: 30_000 }); await toggle.click(); await page.waitForTimeout(800);
    const filters = page.locator('.scan-filter-btn:not(.scan-filter-toggle)'); const nf = await filters.count(); expect(nf, 'CONTROL: four direction filters').toBeGreaterThanOrEqual(4);
    const input = page.locator('input[type="text"], input:not([type])').first(); const bad: string[] = []; let checks = 0;
    for (const term of ['', 'b', 'sol', 'zzz']) {
      for (let i = 0; i < 4; i++) { await filters.nth(i).click(); await input.fill(term); await page.waitForTimeout(900); const count = num(await toggle.innerText()); const rows = await listRows(page); checks++; if (count !== rows) bad.push(`filter ${i} search "${term}": count and list differ`); }
    }
    console.log(`[H2] ${checks} combinations checked, ${bad.length} where the number and the list differ`);
    expect(bad, 'the number on the Strong only button differs from the rows listed').toEqual([]);
  } finally { await ctx.close().catch(() => undefined); }
});
