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
  test(`arena ${width}`, async ({ browser }) => {
    const { ctx, page, world, boxes } = await open(browser, width);
    await go(page, '/arena', 14_000);
    log('arena', width, `controls ${JSON.stringify((await names(page)).slice(0, 60))}`);
    for (const [label, ai] of [['502', { status: 502, body: { error: 'Request failed' } }], ['no answer', 'abort'], ['429', { status: 429, body: { error: 'rate_limited' } }]] as [string, Ai][]) {
      for (const mode of [/^\W*Quick/i, /^\W*Deep/i]) {
        world.ai = ai; const before = await lines(page); const start = world.asked.length;
        const found = await press(page, mode); await page.waitForTimeout(3_500);
        log('arena', width, `${mode.source.replace(/\W+/g, '')} with ${label}: pressed ${found}; asked ${JSON.stringify(world.asked.slice(start))}; new ${JSON.stringify(await fresh(page, before))}; new buttons ${JSON.stringify((await names(page)).filter((b) => /again|retry|try/i.test(b)))}`);
        await shot(page, `arena-${label.replace(/\W+/g, '')}`, width);
      }
      if (width === 1280 || label !== '502') await go(page, '/arena', 9_000);
    }
    let before = await lines(page);
    if (await press(page, /history|past reads|previous/i)) { await page.waitForTimeout(2_000); log('arena', width, `history: ${JSON.stringify(await fresh(page, before, 10))}`); await shot(page, 'arena-history', width); await page.keyboard.press('Escape'); }
    else log('arena', width, 'history: no button by that name');
    /* coin picker */
    await go(page, '/arena', 9_000); before = await lines(page);
    const picker = page.locator('main button:visible').filter({ hasText: /^\s*BTC\s*(▾|▼)?\s*$/ }).first();
    if (await picker.count()) {
      await picker.click(); await page.waitForTimeout(1_000);
      const search = page.locator('input[placeholder*="earch" i]:visible').last();
      if (await search.count()) { await search.fill('zzzzqx'); await page.waitForTimeout(800); log('arena', width, `coin picker search zzzzqx: ${JSON.stringify(await page.locator('body').innerText().then((t) => t.split('\n').map(clean).filter((x) => /no |match|found|zzzz/i.test(x)).slice(0, 4)))}`); await search.fill('bitcoin'); await page.waitForTimeout(800); log('arena', width, `coin picker search bitcoin: ${JSON.stringify(await page.locator('body').innerText().then((t) => t.split('\n').map(clean).filter((x) => /no coin|no match|nothing|BTC$/i.test(x)).slice(0, 4)))}`); await shot(page, 'arena-picker', width); await page.keyboard.press('Escape'); }
      else log('arena', width, 'coin picker: no search box');
    } else log('arena', width, 'coin picker not found by label');
    /* choices kept after reload? */
    await go(page, '/arena', 9_000);
    const tf = page.locator('main button:visible').filter({ hasText: /^4H$/i }).first();
    if (await tf.count()) {
      await tf.click(); await page.waitForTimeout(800); const cls = await tf.getAttribute('class'); await go(page, '/arena', 9_000);
      const again = page.locator('main button:visible').filter({ hasText: /^4H$/i }).first();
      log('arena', width, `timeframe 4H then reload: class before "${cls}" after "${await again.getAttribute('class')}"`);
    } else log('arena', width, 'no 4H button');
    log('arena', width, `browser boxes ${JSON.stringify(boxes)}`);
    await ctx.close();
  });

  test(`dashboard ${width}`, async ({ browser }) => {
    const { ctx, page, boxes } = await open(browser, width);
    await go(page, '/dashboard', 12_000);
    const all = await names(page);
    log('dashboard', width, `controls ${JSON.stringify(all.slice(0, 60))}`);
    log('dashboard', width, `labels ${JSON.stringify((await page.locator('main [aria-label]:visible').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('aria-label') ?? ''))])).filter((x) => /add|remove|watch|pin|hide|show|customi|edit|toggle|section|star/i.test(x)).slice(0, 25))}`);
    for (const name of [/customi|edit (layout|widgets|dashboard)|manage/i, /\+\s*add|add coin|add to watch/i, /more details|show more|details/i]) {
      const before = await lines(page);
      if (!(await press(page, name))) { log('dashboard', width, `no button ${name.source}`); continue; }
      await page.waitForTimeout(1_500);
      log('dashboard', width, `after ${name.source}: ${JSON.stringify(await fresh(page, before, 10))}; controls ${JSON.stringify((await names(page, 'body button:visible')).filter((b) => /remove|×|✕|done|save|cancel|reset|restore|hide|show/i.test(b)).slice(0, 12))}`);
      await shot(page, 'dashboard', width);
      await page.keyboard.press('Escape'); await go(page, '/dashboard', 7_000);
    }
    log('dashboard', width, `browser boxes ${JSON.stringify(boxes)}`);
    await ctx.close();
  });

  test(`briefing ${width}`, async ({ browser }) => {
    const { ctx, page, world } = await open(browser, width);
    for (const [label, ai] of [['502', { status: 502, body: { error: 'Request failed' } }], ['no answer', 'abort'], ['401', { status: 401, body: { error: 'Unauthorized' } }], ['429', { status: 429, body: { error: 'rate_limited' } }], ['daily limit', { status: 429, body: { error: 'LIMIT_REACHED' } }]] as [string, Ai][]) {
      world.ai = { status: 502, body: { error: 'Request failed' } };
      await go(page, '/briefing', 7_000);
      const before = await lines(page);
      if (label === '502') log('briefing', width, `page ${JSON.stringify(before.slice(0, 14))}; controls ${JSON.stringify(await names(page))}`);
      world.ai = ai; const start = world.asked.length;
      const found = await press(page, /generate|get (my )?briefing|run|refresh/i); await page.waitForTimeout(4_000);
      log('briefing', width, `${label}: pressed ${found}; asked ${JSON.stringify(world.asked.slice(start))}; new ${JSON.stringify(await fresh(page, before))}; buttons ${JSON.stringify((await names(page)).filter((b) => /generate|again|retry|try|sign|refresh|upgrade/i.test(b)))}`);
      await shot(page, `briefing-${label.replace(/\W+/g, '')}`, width);
    }
    await ctx.close();
  });

  test(`calculators ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width);
    await go(page, '/calc', 8_000);
    const tabs = page.locator('main button.ps-preset:visible');
    log('calc', width, `controls ${JSON.stringify((await names(page)).slice(0, 40))}`);
    const labels = ['Position', 'Liquidation', 'PnL|P&L|P/L', 'Risk', 'Funding', 'DCA'];
    for (const key of labels) {
      const tab = page.locator('main button:visible').filter({ hasText: new RegExp(`^\\W*(${key})`, 'i') }).first();
      if (!(await tab.count())) { log('calc', width, `${key}: tab not found (${await tabs.count()} presets)`); continue; }
      await tab.click(); await page.waitForTimeout(900);
      const inputs = page.locator('main input[type="number"]:visible, main input[inputmode="decimal"]:visible');
      const count = await inputs.count();
      const meta = await inputs.evaluateAll((els) => els.map((e) => { const i = e as HTMLInputElement; const id = i.id ? document.querySelector(`label[for="${i.id}"]`)?.textContent : ''; return `${(i.getAttribute('aria-label') || id || i.placeholder || i.name || '?').trim().slice(0, 24)}=${i.value}`; }));
      const before = await lines(page);
      log('calc', width, `${key}: inputs ${JSON.stringify(meta)}; reset buttons ${JSON.stringify((await names(page)).filter((b) => /reset|clear/i.test(b)))}`);
      for (const [label, value] of [['zeros', '0'], ['negatives', '-5'], ['huge', '999999999999'], ['ordinary', '100']] as const) {
        for (let i = 0; i < count; i++) await inputs.nth(i).fill(value).catch(() => {});
        await page.waitForTimeout(500);
        const now = await lines(page);
        const odd = now.filter((x) => /NaN|Infinity|undefined|∞/.test(x)).slice(0, 4);
        const said = now.filter((x) => !before.includes(x) && /enter|must|invalid|cannot|can't|should|above|below|check|positive|greater/i.test(x)).slice(0, 3);
        const neg = now.filter((x) => !before.includes(x) && /^-\$|\$-/.test(x)).slice(0, 3);
        log('calc', width, `${key} ${label}: odd ${JSON.stringify(odd)}; said ${JSON.stringify(said)}; negative money ${JSON.stringify(neg)}`);
        if (odd.length || neg.length) await shot(page, `calc-${key.slice(0, 4)}-${label}`, width);
      }
      for (let i = 0; i < count; i++) await inputs.nth(i).fill(String(111 + i)).catch(() => {});
      const other = page.locator('main button:visible').filter({ hasText: new RegExp(`^\\W*(${key === 'DCA' ? 'Position' : 'DCA'})`, 'i') }).first();
      await other.click().catch(() => {}); await page.waitForTimeout(400); await tab.click().catch(() => {}); await page.waitForTimeout(600);
      const kept = await inputs.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
      log('calc', width, `${key}: typed 111.. then another tab and back -> ${JSON.stringify(kept)}`);
    }
    await ctx.close();
  });

  test(`journal ${width}`, async ({ browser }) => {
    const { ctx, page, world, boxes } = await open(browser, width);
    await go(page, '/journal', 9_000);
    log('journal', width, `controls ${JSON.stringify((await names(page)).slice(0, 40))}`);
    for (const tabName of ['Stats', 'Shadow', 'Bias']) {
      await go(page, '/journal', 7_000);
      const tab = page.locator('main button:visible, main [role="tab"]:visible').filter({ hasText: new RegExp(tabName, 'i') }).first();
      if (!(await tab.count())) { log('journal', width, `${tabName}: tab not found`); continue; }
      await tab.click(); await page.waitForTimeout(2_500);
      const text = await lines(page);
      log('journal', width, `${tabName}: text ${JSON.stringify(text.slice(-18).map((x) => x.slice(0, 70)))}; controls ${JSON.stringify((await names(page)).slice(0, 30))}`);
      await shot(page, `journal-${tabName}`, width);
      const before = await lines(page); const start = world.asked.length; world.ai = { status: 502, body: { error: 'Request failed' } };
      if (await press(page, /generate|analy[sz]e|run|detect|build|create (my )?shadow/i)) { await page.waitForTimeout(3_500); log('journal', width, `${tabName} AI fails: asked ${JSON.stringify(world.asked.slice(start))}; new ${JSON.stringify(await fresh(page, before))}`); await shot(page, `journal-${tabName}-failed`, width); }
    }
    log('journal', width, `browser boxes ${JSON.stringify(boxes)}`);
    await ctx.close();
  });
}
