/* #2946 (QA), runner build of the fix: the session pills at every session time in both themes (text colour against what is behind it), and the Markets heads at 390 and 360.
 * Signed out; writes answered by the test. Prints [S] lines; shots in test-results. */
import { test, expect, type Browser, type Page } from '@playwright/test';

test.describe.configure({ timeout: 900_000, retries: 0 });
const TIMES = { asia: '2026-12-08T01:00:00Z', london: '2026-12-08T08:00:00Z', prens: '2026-12-08T12:30:00Z', ny: '2026-12-08T14:00:00Z', prime: '2026-12-08T19:00:00Z', monday: '2026-12-07T12:30:00Z', god: '2026-12-13T16:00:00Z', quiet: '2026-12-08T05:00:00Z', late: '2026-12-08T22:00:00Z' };

async function open(browser: Browser, theme: 'light' | 'dark', width: number, lang = 'en', time?: string) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(([t, l]) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, [theme, lang] as const);
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  const page = await ctx.newPage();
  if (time) await page.clock.setFixedTime(new Date(time));
  return { ctx, page };
}

const pills = (page: Page) => page.evaluate(() => {
  const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
  const lum = (c: number[]) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const behind = (el: Element | null): number[] => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length === 3 || (c[3] ?? 0) > 0.5) return c; } return [255, 255, 255]; };
  return Array.from(document.querySelectorAll('.window-pill, .sc-badge')).filter((e) => e.getClientRects().length && (e.textContent ?? '').trim()).map((e) => {
    const color = rgb(getComputedStyle(e).color); const bg = behind(e); const [a, b] = [lum(color), lum(bg)].sort((x, y) => y - x);
    return { cls: e.className, text: (e.textContent ?? '').trim().slice(0, 28), ratio: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100 };
  });
});

for (const theme of ['light', 'dark'] as const) {
  test(`pills ${theme}`, async ({ browser }) => {
    for (const [name, time] of Object.entries(TIMES)) for (const path of ['/hours', '/briefing']) {
      const { ctx, page } = await open(browser, theme, 1280, 'en', time);
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(5_000);
      const m = await pills(page);
      const live = m.filter((p) => p.cls.includes('sc-badge') || !p.cls.includes('wp-'));
      console.log(`[S] ${theme} ${name} ${path}: ${live.map((p) => `${p.cls.includes('sc-badge') ? 'badge' : 'pill'} "${p.text}" ${p.ratio}`).join(' | ') || 'none'}; other pills worst ${Math.min(99, ...m.filter((p) => !live.includes(p)).map((p) => p.ratio))}`);
      for (const p of live) expect.soft(p.ratio, `${theme} ${name} ${path} ${p.text}`).toBeGreaterThanOrEqual(4.5);
      if (name === 'asia' || name === 'quiet') await page.screenshot({ path: `test-results/shots/${theme}-${name}-${path.slice(1)}.png` });
      await ctx.close();
    }
  });
}

test('markets heads', async ({ browser }) => {
  for (const lang of ['ru', 'en', 'ko', 'zh']) for (const width of [390, 360]) {
    const { ctx, page } = await open(browser, 'light', width, lang);
    await page.goto('/markets', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForSelector('.mkt-hdr-row', { timeout: 90_000 }); await page.waitForTimeout(9_000);
    const m = await page.evaluate(() => {
      const cells = Array.from(document.querySelector('.mkt-hdr-row')!.children).filter((e) => e.getClientRects().length) as HTMLElement[];
      const box = (e: Element) => { const parts = [e, ...Array.from(e.querySelectorAll('*'))].flatMap((n) => { const r = document.createRange(); r.selectNodeContents(n); return Array.from(r.getClientRects()); }).filter((r) => r.width > 0); return { l: Math.min(...parts.map((r) => r.left)), r: Math.max(...parts.map((r) => r.right)), t: Math.min(...parts.map((r) => r.top)), b: Math.max(...parts.map((r) => r.bottom)) }; };
      const heads = cells.filter((e) => (e.textContent ?? '').trim()).map((e) => ({ word: (e.textContent ?? '').trim(), ...box(e) }));
      const overlaps = heads.flatMap((a, i) => heads.slice(i + 1).filter((b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5).map((b) => `${a.word}/${b.word}`));
      return { grade: Math.round(heads[0].r), coin: Math.round(heads[1].l), overlaps, sideways: document.documentElement.scrollWidth - window.innerWidth };
    });
    console.log(`[S] markets ${lang} ${width}: grade ends ${m.grade}, coin starts ${m.coin}, overlaps ${JSON.stringify(m.overlaps)}, sideways ${m.sideways}`);
    expect.soft(m.overlaps, `${lang} ${width}`).toEqual([]); expect.soft(m.grade).toBeLessThan(m.coin);
    await page.screenshot({ path: `test-results/shots/markets-${lang}-${width}.png` });
    await ctx.close();
  }
});
