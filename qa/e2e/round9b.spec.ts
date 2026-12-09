/* Hand-off audit round 9, live half (QA). DEV-project Pro fixture on staging. Every write and every AI request is answered by the test; Whop is never contacted. Prints [R9] lines. */
import { test, type Browser, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';

test.describe.configure({ timeout: 600_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');

const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const log = (area: string, width: number, text: string) => console.log(`[R9] ${width} ${area} | ${text}`);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
let n = 0;
const shot = (page: Page, name: string, width: number) => page.screenshot({ path: `qa/.shots/r9-${width}-${name}-${++n}.png` }).catch(() => {});

type Ai = { status: number; body: unknown } | 'abort';
async function open(browser: Browser, width: number) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const world: { ai: Ai; asked: string[] } = { ai: { status: 502, body: { error: 'Request failed' } }, asked: [] };
  await ctx.route(/whop\.com/, (route) => route.abort());
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method(); const path = u.pathname;
    if (path.endsWith('/auth/v1/token')) return route.fallback();
    const ai = isPaidAiPath(path + u.search) || (m === 'POST' && /^\/api\/(grok|briefing|arena|analy|shadow|bias|journal|ai|draw)/.test(path));
    if (ai) { world.asked.push(`${m} ${path}`); return world.ai === 'abort' ? route.abort() : json(route, world.ai.status, world.ai.body); }
    if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return route.fallback();
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(6_000);
  const boxes: string[] = []; page.on('dialog', (d) => { boxes.push(d.message()); void d.dismiss(); });
  return { ctx, page, world, boxes };
}
const go = async (page: Page, path: string, wait = 8_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const lines = (page: Page) => page.locator('main').first().innerText().then((t) => t.split('\n').map(clean).filter(Boolean)).catch(() => [] as string[]);
const names = (page: Page, sel = 'main button:visible, main [role="tab"]:visible, main select:visible') => page.locator(sel).evaluateAll((els) => [...new Set(els.map((e) => ((e as HTMLElement).innerText || e.getAttribute('aria-label') || e.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 30)))].filter(Boolean));
const fresh = async (page: Page, before: string[], max = 6) => (await lines(page)).filter((x) => !before.includes(x) && !/Backup feed|Delayed ·|^\$?[-+]?[\d.,%]+$/.test(x)).slice(0, max);
const press = async (page: Page, name: RegExp) => { const b = page.locator('main').getByRole('button', { name }).first(); if (!(await b.count())) return false; await b.scrollIntoViewIfNeeded().catch(() => {}); await b.click().catch(() => {}); return true; };

for (const width of [390, 1280]) {
  test(`arena controls ${width}`, async ({ browser }) => {
    const { ctx, page, boxes } = await open(browser, width);
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('qa-seeded')) { sessionStorage.setItem('qa-seeded', '1'); sessionStorage.setItem('arena-session-history-v1', JSON.stringify([{ signal: 'BULLISH', confidence: 70, coin: 'btc', time: '10:00:00', reasoning: 'QA stand-in read one', session: 'Asia' }, { signal: 'BEARISH', confidence: 60, coin: 'eth', time: '10:05:00', reasoning: 'QA stand-in read two', session: 'Asia' }])); } } catch { /* private */ } });
    await go(page, '/arena', 14_000);
    const row = page.getByText('QA stand-in read one').first();
    const header = page.locator('main button:visible').filter({ hasText: /^\s*Clear( history| all)?\s*$/i }).first();
    log('arena', width, `history rows shown ${await page.locator('main').innerText().then((t) => /BTC/.test(t))}; clear button ${await header.count()}`);
    if (await header.count()) {
      await header.scrollIntoViewIfNeeded(); const box = await header.boundingBox(); await shot(page, 'arena-history', width);
      await header.click(); await page.waitForTimeout(1_200);
      log('arena', width, `Clear history (${Math.round(box?.width ?? 0)}x${Math.round(box?.height ?? 0)}): stored ${await page.evaluate(() => sessionStorage.getItem('arena-session-history-v1'))}; undo buttons ${await page.getByRole('button', { name: /undo|restore|keep|cancel/i }).count()}; browser boxes ${boxes.length}; row left ${await row.isVisible().catch(() => false)}`);
      await shot(page, 'arena-history-cleared', width);
    }
    const chips = page.locator('[data-testid^="strategy-indicator-"]:visible');
    const total = await chips.count();
    log('arena', width, `strategy chips ${total}; sets ${JSON.stringify(await page.locator('[data-testid="strategy-set-select"] option').allInnerTexts().catch(() => []))}`);
    for (let i = 0; i < Math.min(total, 6); i++) {
      const chip = chips.nth(i); const before = await lines(page); const was = await chip.getAttribute('aria-pressed');
      await chip.click().catch(() => {}); await page.waitForTimeout(900);
      log('arena', width, `chip ${await chip.getAttribute('data-testid')}: pressed ${was}>${await chip.getAttribute('aria-pressed').catch(() => 'gone')}; new ${JSON.stringify((await fresh(page, before, 4)).map((x) => x.slice(0, 90)))}`);
    }
    await go(page, '/arena', 10_000);
    const picker = page.locator('main button:visible').filter({ hasText: /^\s*(BTC|ETH|SOL)\b[\s\S]*(neutral|bull|bear|Grade|[A-F])\s*$/i }).first();
    if (await picker.count()) {
      await picker.click(); await page.waitForTimeout(1_500);
      const search = page.locator('input[placeholder*="earch" i]:visible, input[aria-label*="earch" i]:visible').last();
      log('arena', width, `coin picker opens; search box ${await search.count()}`);
      for (const q of ['zzzzqx', 'bitcoin']) if (await search.count()) { await search.fill(q); await page.waitForTimeout(800); log('arena', width, `coin picker ${q}: ${JSON.stringify(await page.locator('body').innerText().then((t) => t.split('\n').map(clean).filter((x) => /no coin|no match|no result|nothing|^BTC\b/i.test(x)).slice(0, 4)))}`); await shot(page, `arena-picker-${q}`, width); }
    } else log('arena', width, 'coin picker not found');
    await ctx.close();
  });

  test(`watchlist ${width}`, async ({ browser }) => {
    const { ctx, page, boxes } = await open(browser, width);
    await go(page, '/settings', 9_000);
    const section = page.locator('main').getByText(/^\s*Watchlist\s*$/i).first();
    await section.scrollIntoViewIfNeeded().catch(() => {});
    let before = await lines(page);
    const trigger = page.locator('main [aria-label="Watchlist"]:visible, main button[aria-haspopup]:visible').first();
    log('watchlist', width, `section ${await section.count()}; control ${await trigger.count()}; around ${JSON.stringify(before.slice(before.findIndex((x) => /^watchlist$/i.test(x)), before.findIndex((x) => /^watchlist$/i.test(x)) + 8))}`);
    if (await trigger.count()) {
      await trigger.click(); await page.waitForTimeout(1_000); await shot(page, 'watchlist-open', width);
      log('watchlist', width, `open: ${JSON.stringify((await fresh(page, before, 8)).map((x) => x.slice(0, 40)))}; clear/remove buttons ${JSON.stringify((await names(page, 'body button:visible')).filter((b) => /clear|remove|×|✕|all|done/i.test(b)).slice(0, 10))}`);
      const search = page.locator('input[placeholder*="earch" i]:visible').last();
      if (await search.count()) { await search.fill('zzzzqx'); await page.waitForTimeout(700); log('watchlist', width, `search zzzzqx: ${JSON.stringify(await page.locator('body').innerText().then((t) => t.split('\n').map(clean).filter((x) => /no coin|no match|no result|nothing/i.test(x)).slice(0, 3)))}`); }
    }
    log('watchlist', width, `browser boxes ${boxes.length}`);
    await ctx.close();
  });
}
