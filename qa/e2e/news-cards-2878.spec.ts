/* #2878 (owner items #124, #126, QA): news cards without a usable photo, the layout shift when a picture fails, and the still ticker. The branch build, signed out; the
 * news table answer and the picture files are made up by the test, every other write is answered by it. Prints [NEWS] lines; the assertions are what the PR promises. */
import { test, expect, type Browser } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 180_000, retries: 0 });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkaPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
type Kind = 'ok' | 'logo' | 'none' | 'broken';
const image = (kind: Kind, i: number) => kind === 'ok' ? `https://img.qa.test/ok-${i}.png` : kind === 'logo' ? 'https://img.qa.test/logo/reuters_logo.jpeg' : kind === 'broken' ? `https://img.qa.test/gone-${i}.png` : null;
/* Seven different stories: near-identical headlines are merged into one by the app. Each carries a market keyword, so it reaches the list. */
const HEADLINES = ['Bitcoin ETF inflows jump to a monthly record', 'Federal Reserve signals a rate cut in March', 'SEC approves Ethereum staking for two exchanges', 'Tether mints one billion USDT on Tron', 'US inflation data comes in below forecasts', 'Binance reports a hack of a hot wallet', 'China tariffs hit semiconductor stocks and crypto miners'];
const rows = (kinds: Kind[]) => kinds.map((kind, i) => ({ dedup_key: `qa-${i}`, headline: HEADLINES[i], source: 'Reuters', published_at: new Date(Date.now() - (i + 1) * 60_000).toISOString(), severity: 'red', cat: 'crypto', link: `https://example.test/${i}`, image: image(kind, i) }));

async function open(browser: Browser, width: number, theme: string, list: ReturnType<typeof rows>) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: theme as 'light' | 'dark', serviceWorkers: 'block' });
  await ctx.addInitScript((t) => {
    try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  }, theme);
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => {
    const r = route.request();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method())) return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    if (/\/rest\/v1\/lhq_(dev_)?news\b/.test(r.url())) return route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify(list) });
    return route.fallback();
  });
  await ctx.route('https://img.qa.test/**', async (route) => {
    const url = route.request().url();
    await new Promise((ok) => setTimeout(ok, 2_500)); /* after the cards have been drawn, as a slow publisher would be */
    return /gone-/.test(url) ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
  });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}

const SETS: Record<string, Kind[]> = { allPhotos: Array(7).fill('ok'), mixed: ['ok', 'logo', 'none', 'ok', 'broken', 'ok', 'ok'], allBroken: Array(7).fill('broken') };

for (const [name, kinds] of Object.entries(SETS)) for (const width of [390, 1280] as const) for (const theme of ['dark', 'light'] as const) {
  test(`NEWS ${name} ${width} ${theme}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width, theme, rows(kinds));
    try {
      await page.goto('/news', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.locator('article.ncard-grid').first().waitFor({ state: 'visible', timeout: 60_000 });
      const before = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
      await page.waitForTimeout(7_000);
      const found = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll<HTMLElement>('article.ncard-grid'));
        const box = cards.map((c) => c.getBoundingClientRect());
        const gaps = box.filter((b, i) => box.some((o, j) => j !== i && Math.abs(o.top - b.top) < 2 && o.height - b.height > 4)).length;
        const textOnly = box.filter((b, i) => { const img = cards[i].querySelector('img'); return (!img || img.offsetParent === null || img.naturalWidth === 0) && box.some((o, j) => j !== i && Math.abs(o.top - b.top) < 2 && o.height - b.height > 4); }).length;
        return { textCardShorter: textOnly, cards: cards.length, withPicture: cards.filter((c) => c.querySelector('.ncard-grid-img-wrap')).length, logoShown: Array.from(document.images).filter((i) => /reuters_logo/.test(i.src)).length, shorterThanRowMate: gaps, cls: (window as unknown as { __cls: number }).__cls, sideways: document.documentElement.scrollWidth - window.innerWidth };
      });
      await page.screenshot({ path: `qa/.shots/news-${name}-${width}-${theme}.png` });
      console.log(`[NEWS] ${name} ${width} ${theme}: ${JSON.stringify({ ...found, cls: Number(found.cls.toFixed(3)), clsAtFirstCard: Number(before.toFixed(3)) })}`);
      /* A photo that fails to load keeps its box (Dev, 0aebc074): only logo and no-image stories are text cards. */
      const expected = kinds.filter((k) => k === 'ok' || k === 'broken').length;
      expect.soft(found.cards, 'CONTROL: not every made-up story was drawn').toBe(kinds.length);
      expect.soft(found.withPicture, 'a card kept a picture block without a usable photo, or lost one with a photo').toBe(expected);
      expect.soft(found.logoShown).toBe(0);
      expect.soft(found.shorterThanRowMate, 'a card leaves a hole beside its row mate').toBe(0);
      expect.soft(found.sideways).toBe(0);
      expect.soft(found.cls, 'layout shift over the good-layout limit of 0.1').toBeLessThanOrEqual(0.1);
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const [name, count, width] of [['one short headline', 1, 1280], ['one headline on a phone', 1, 390], ['many headlines', 7, 1280]] as const) {
  test(`NEWS ticker: ${name}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width, 'dark', rows(Array(count).fill('none')));
    try {
      await page.goto('/news', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.locator('.news-ticker').waitFor({ state: 'visible', timeout: 60_000 }); await page.waitForTimeout(3_000);
      const read = () => page.evaluate(() => { const c = document.querySelector<HTMLElement>('.news-ticker .ticker-content')!; const spans = Array.from(c.children) as HTMLElement[]; return { isStatic: !!document.querySelector('.news-ticker.ticker-static'), animation: getComputedStyle(c).animationName, copiesShown: spans.filter((s) => getComputedStyle(s).display !== 'none').length, x: Math.round(spans[0].getBoundingClientRect().left), textWidth: spans[0].offsetWidth, room: c.parentElement!.clientWidth }; });
      const a = await read(); await page.waitForTimeout(2_000); const b = await read();
      console.log(`[NEWS] ticker ${name} ${width}: ${JSON.stringify({ ...a, movedIn2s: b.x - a.x })}`);
      const fits = a.textWidth <= a.room;
      expect.soft(a.isStatic, `text ${a.textWidth}px in ${a.room}px`).toBe(fits);
      expect.soft(a.copiesShown).toBe(fits ? 1 : 2);
      if (fits) expect.soft(Math.abs(b.x - a.x)).toBe(0); else expect.soft(Math.abs(b.x - a.x)).toBeGreaterThan(5);
    } finally { await ctx.close().catch(() => {}); }
  });
}
