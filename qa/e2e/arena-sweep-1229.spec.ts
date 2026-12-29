/* THE ARENA SWEEP (QA, 29 Dec; PM's order after the finding on Arena, ru, 1280: "Изменить настройки" over "Пусть выбирает анализ"): the Arena page signed out, in en / ko / zh / ru at 390, 1024 and 1280, BTC 1h, with EVERY strategy a visitor can pick
 * (each enabled button of the strategy picker, and the state with none picked). After each pick: text that overlaps other text (lib: _overlap1229.ts, text-node rectangles, not leaf elements), text wider than its box, text outside the screen,
 * sideways scroll. The lower panel's tabs (Signals / Market / History) are walked in the none-picked state. A picture is attached for every state (JPEG, the strategy panel scrolled into view). Reads only; nothing is typed; a pick is kept in
 * the browser's own storage only (signed out: no account to save to). Needs the live address (E2E_BASE_URL=https://liquidity-hq.com). */
import { test, type Browser, type Page } from '@playwright/test';
import { textOverlaps } from './_overlap1229';
const BASE = process.env.E2E_BASE_URL ?? '';
const LANGS = ['en', 'ko', 'zh', 'ru'] as const; const WIDTHS = [390, 1024, 1280] as const;
const BLOCK = /(posthog|google-analytics|googletagmanager|doubleclick|facebook|sentry|hotjar|clarity\.ms)/i;
test.skip(!/^https:\/\/liquidity-hq\.com\/?$/.test(BASE), 'dispatch with base_url=https://liquidity-hq.com');
test.describe.configure({ retries: 0, timeout: 1_500_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });

const layout = (p: Page) => p.evaluate(() => {
  const vw = window.innerWidth; const leaves = Array.from(document.body.querySelectorAll<HTMLElement>('*')).filter((e) => e.children.length === 0 && /\S/.test(e.textContent ?? '') && !e.closest('script, style, svg, canvas, [class*="sr-only"]') && e.getBoundingClientRect().width >= 4 && e.getBoundingClientRect().height >= 4 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none');
  const inScroller = (e: Element) => { for (let a: Element | null = e.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if ((o === 'auto' || o === 'scroll') && a.scrollWidth > a.clientWidth + 1) return true; } return false; };
  const cut = leaves.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && getComputedStyle(e).textOverflow !== 'ellipsis').map((e) => `${(e.textContent ?? '').trim().slice(0, 40)} | ${e.tagName.toLowerCase()}.${e.className.toString().slice(0, 24)} scroll ${e.scrollWidth} client ${e.clientWidth}`).slice(0, 8);
  const outside = leaves.filter((e) => { const r = e.getBoundingClientRect(); return !inScroller(e) && (r.right > vw + 1 || r.left < -1); }).map((e) => (e.textContent ?? '').trim().slice(0, 40)).slice(0, 8);
  return { sideways: document.documentElement.scrollWidth > vw + 1, cut, outside };
});
async function openPanel(page: Page) { if (await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]').count()) return; const l = page.getByRole('button', { name: /layers|слои|레이어|图层|圖層/i }).first(); if (await l.count()) { await l.click().catch(() => undefined); await page.waitForTimeout(1500); } }

for (const lang of LANGS) for (const width of WIDTHS) test(`arena sweep ${lang} ${width}`, async ({ browser }: { browser: Browser }) => {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, baseURL: BASE, colorScheme: 'dark', ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_cookie_consent', 'denied'); localStorage.removeItem('lhq_arena_strategy'); } catch { /* private */ } }, [lang] as [string]);
  await ctx.route('**/*', (route) => { const u = new URL(route.request().url()); return BLOCK.test(u.hostname) ? route.abort() : route.continue(); });
  const page = await ctx.newPage(); const out: Array<Record<string, unknown>> = [];
  try {
    await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(9000); await openPanel(page);
    const ids = await page.$$eval('[data-arena-part="strategy-picker"] [data-arena-strategy]', (els) => els.filter((e) => !(e as HTMLButtonElement).disabled).map((e) => e.getAttribute('data-arena-strategy') ?? ''));
    const all = await page.$$eval('[data-arena-part="strategy-picker"] [data-arena-strategy]', (els) => els.map((e) => `${e.getAttribute('data-arena-strategy')}${(e as HTMLButtonElement).disabled ? ' (locked)' : ''}`));
    console.log(`[ARENASWEEP] ${lang} ${width}: strategies in the picker ${all.length}: ${all.join(', ')}`);
    const measureState = async (id: string, tab?: string) => {
      const rec: Record<string, unknown> = { lang, width, id, tab: tab ?? 'default' };
      try { Object.assign(rec, await layout(page)); rec.overlaps = (await textOverlaps(page)).map((o) => `${o.a} x ${o.b} @ ${o.at} (${o.shared}; A ${o.ax},${o.ay} ${o.aw}x${o.ah}; B ${o.bx},${o.by} ${o.bw}x${o.bh})`); } catch (e) { rec.error = String(e).slice(0, 160); }
      const edit = page.locator('.strat-edit-link').first(); if (await edit.count()) await edit.scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(300);
      await test.info().attach(`pic-${lang}-${width}-${id.replace(/[^a-z0-9_]/gi, '_')}${tab ? '-' + tab : ''}`, { body: await page.screenshot({ type: 'jpeg', quality: 55 }), contentType: 'image/jpeg' });
      out.push(rec); return rec;
    };
    await measureState('none');
    const tabs = await page.$$eval('[role="tablist"] [role="tab"]', (els) => els.map((e) => (e.textContent ?? '').trim()).filter(Boolean)).catch(() => [] as string[]);
    for (const tname of tabs.slice(0, 5)) { const t = page.getByRole('tab', { name: tname, exact: true }).first(); if (await t.count()) { await t.click().catch(() => undefined); await page.waitForTimeout(900); await measureState('none', tname.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 12) || 'tab'); } }
    for (const id of ids) {
      await openPanel(page); const b = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${id}"]`).first(); if (!(await b.count())) continue;
      await b.click().catch(() => undefined); await page.waitForTimeout(3000); await measureState(id);
    }
  } finally { await ctx.close().catch(() => undefined); }
  const bad = out.filter((r) => Array.isArray(r.overlaps) && r.overlaps.length);
  console.log(`[ARENASWEEP] ${lang} ${width}: ${out.length} states, overlap in ${bad.length}, cut in ${out.filter((r) => Array.isArray(r.cut) && r.cut.length).length}, sideways ${out.filter((r) => r.sideways).length}`);
  for (const r of out) { for (const o of (r.overlaps as string[] | undefined) ?? []) console.log(`[ARENASWEEP] OVERLAP ${lang} ${width} ${r.id}/${r.tab}: ${o}`); for (const c of (r.cut as string[] | undefined) ?? []) console.log(`[ARENASWEEP] CUT ${lang} ${width} ${r.id}/${r.tab}: ${c}`); }
  await test.info().attach(`sweep-${lang}-${width}`, { body: Buffer.from(JSON.stringify(out)), contentType: 'image/png' });
});
