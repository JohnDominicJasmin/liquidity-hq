/* THE LIVE SITE BEFORE AND AFTER THE RELEASE (PM, 2026-12-24, release PR #3546): the same measurement taken on https://liquidity-hq.com before the deploy and again after it, so the check
 * compares numbers and not impressions. READ-ONLY: page loads only (GET), signed out, nothing clicked, nothing typed, no form, no sign-in, no AI read. One page at a time (the workflow runs one worker),
 * 1.5 s between pages, 47 page loads in all.
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=prod-before-after-3546 -f base_url=https://liquidity-hq.com -f project=desktop
 * Cells (dark unless said):
 *   /  /arena  /dashboard  /news  /briefing  /learn  /changelog  /upgrade   at 390, 768, 1280          (English)
 *   /arena light                                                              at 390, 768, 1280
 *   the landing page in ko, zh and ru (/ko /zh /ru)                          at 390, 768, 1280
 *   Arabic: it has NO landing and no picker (owner decision #138), so its cell is "/" with the saved preference `ar`, at 390, 768, 1280
 *   /arena in ko, zh, ru and ar (saved preference)                           at 390 and 1280
 * One line per cell:   [PRODMEASURE] <path> <lang> <width> <theme>: {json}
 *   status, finalUrl   the HTTP status of the document and where it ended (a signed-out /dashboard is expected to move to the sign-in page)
 *   console, failed    console errors and uncaught page errors; same-site and third-party responses >= 400 and requests that failed
 *   cls, clsScroll     layout-shift total after the 8 s wait, and after a scroll to the bottom and back (shifts right after input excluded)
 *   lcpMs, lcpEl       time of the LAST largest-contentful-paint candidate from navigation start, and its element
 *   sideways           documentElement.scrollWidth - innerWidth (anything above 1 is sideways scroll)
 *   /arena only: candles    klines responses (status and number of candles), and how many saturated (candle-coloured) pixels the chart canvases hold; `drawn` is true above 400;
 *                           the probe carries its own control (a blank canvas and a canvas with rectangles drawn, run in the same page): the blank must read 0 and the drawn one above 400
 *   /arena only: words      visible text that is a label KEY and not a word (UPPER_CASE_WITH_UNDERSCORES), and the share of letters that are in the language's own script (ko Hangul, zh Han, ru Cyrillic, ar Arabic)
 * If Cloudflare refuses the runner (403 / 429 / 503 with a challenge page), one [PRODMEASURE-BLOCKED] line is printed and the rest of the run stops. Nothing works around it.
 * Asserts nothing about the numbers: the table is read by a person. */
import { test, type Page } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: measures a deployed site (E2E_BASE_URL); the default suite must not run it');

type Lang = 'en' | 'ko' | 'zh' | 'ru' | 'ar';
type Cell = { path: string; lang: Lang; width: number; theme: 'dark' | 'light' };

const PAGES = ['/', '/arena', '/dashboard', '/news', '/briefing', '/learn', '/changelog', '/upgrade'];
const WIDTHS = [390, 768, 1280];
const CELLS: Cell[] = [];
for (const path of PAGES) for (const width of WIDTHS) CELLS.push({ path, lang: 'en', width, theme: 'dark' });
for (const width of WIDTHS) CELLS.push({ path: '/arena', lang: 'en', width, theme: 'light' });
for (const lang of ['ko', 'zh', 'ru'] as const) for (const width of WIDTHS) CELLS.push({ path: `/${lang}`, lang, width, theme: 'dark' });
for (const width of WIDTHS) CELLS.push({ path: '/', lang: 'ar', width, theme: 'dark' });
for (const lang of ['ko', 'zh', 'ru', 'ar'] as const) for (const width of [390, 1280]) CELLS.push({ path: '/arena', lang, width, theme: 'dark' });

const SCRIPT: Record<Lang, RegExp | null> = { en: null, ko: /\p{Script=Hangul}/u, zh: /\p{Script=Han}/u, ru: /\p{Script=Cyrillic}/u, ar: /\p{Script=Arabic}/u };
let blocked = false;

/** The candle probe, run inside the page. Saturated = bright enough and far from grey: the up and down colours of the candles, never the grid or the text. */
const probeCandles = (page: Page) => page.evaluate(() => {
  const sat = (c: HTMLCanvasElement) => {
    const g = c.getContext('2d'); if (!g || c.width < 2 || c.height < 2) return 0;
    const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 8) { const r = d[i], gg = d[i + 1], b = d[i + 2], a = d[i + 3]; const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b); if (a > 128 && mx > 90 && (mx - mn) / mx > 0.4) n++; }
    return n;
  };
  const make = (draw: boolean) => { const c = document.createElement('canvas'); c.width = 400; c.height = 200; const g = c.getContext('2d')!; g.fillStyle = '#10141a'; g.fillRect(0, 0, 400, 200); if (draw) for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#26a69a' : '#ef5350'; g.fillRect(10 + i * 30, 40 + (i % 3) * 20, 14, 60); } return c; };
  const chart = Array.from(document.querySelectorAll('.klc-canvas-wrap canvas')) as HTMLCanvasElement[];
  const counts = chart.map(sat);
  return { canvases: chart.length, satPixels: counts.reduce((a, b) => a + b, 0), control: { blank: sat(make(false)), drawn: sat(make(true)) } };
});

const readWords = (page: Page, scriptSrc: string | null) => page.evaluate((src) => {
  const keys = new Set<string>(); let letters = 0, own = 0; const re = src ? new RegExp(src, 'u') : null;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n: Node | null;
  while ((n = walker.nextNode())) {
    const el = (n as Text).parentElement; if (!el || el.closest('script,style,noscript,svg,canvas')) continue;
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue;
    const t = (n.nodeValue ?? '').replace(/\s+/g, ' ').trim(); if (!t) continue;
    for (const m of t.matchAll(/\b[A-Z][A-Z0-9]+(?:_[A-Z0-9]+)+\b/g)) { if (keys.size < 12) keys.add(m[0]); }
    for (const ch of t) { if (/\p{L}/u.test(ch)) { letters++; if (re && re.test(ch)) own++; } }
  }
  return { keyNames: Array.from(keys), letters, ownScriptShare: re && letters ? Math.round((own / letters) * 1000) / 1000 : null };
}, scriptSrc);

test.describe.configure({ mode: 'serial' });

for (const cell of CELLS) {
  test(`PM ${cell.path} ${cell.lang} ${cell.width} ${cell.theme}`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.skip(blocked, 'the runner was refused earlier in this run; nothing works around it');
    test.setTimeout(150_000);
    const origin = new URL(process.env.E2E_BASE_URL!).origin;
    const ctx = await browser.newContext({ viewport: { width: cell.width, height: cell.width < 500 ? 844 : 900 }, colorScheme: cell.theme });
    await ctx.addInitScript(({ theme, lang }) => {
      try { localStorage.setItem('theme', theme); localStorage.setItem('lhq_lang_v1', lang); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
      const w = window as unknown as { __cls: number; __lcp: Array<{ t: number; el: string }> }; w.__cls = 0; w.__lcp = [];
      try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
      try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ startTime: number; element: Element | null }>) { const el = e.element; w.__lcp.push({ t: Math.round(e.startTime), el: el ? `${el.tagName.toLowerCase()}${typeof (el as HTMLElement).className === 'string' && (el as HTMLElement).className ? '.' + String((el as HTMLElement).className).split(' ')[0].slice(0, 30) : ''}` : '(removed)' }); } }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch { /* old engine */ }
    }, { theme: cell.theme, lang: cell.lang });
    const page = await ctx.newPage();
    const consoleErr: string[] = []; const failed: string[] = []; const klines: Array<{ status: number; candles: number | null }> = []; const pending: Array<Promise<void>> = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErr.push(`${m.text().slice(0, 140)}${m.location()?.url ? ' @' + m.location().url.slice(0, 70) : ''}`); });
    page.on('pageerror', (e) => consoleErr.push(`PAGEERROR ${String(e.message).slice(0, 140)}`));
    page.on('requestfailed', (r) => { const u = r.url(); if (!/^data:/.test(u)) failed.push(`${r.failure()?.errorText ?? 'failed'} ${u.slice(0, 110)}`); });
    page.on('response', (r) => {
      if (r.status() >= 400) failed.push(`${r.status()} ${r.url().slice(0, 110)}`);
      if (cell.path === '/arena' && /\/api\/market\/klines/.test(r.url())) pending.push(r.json().then((b) => { klines.push({ status: r.status(), candles: Array.isArray(b) ? b.length : null }); }, () => { klines.push({ status: r.status(), candles: null }); }));
    });
    try {
      const resp = await page.goto(cell.path, { waitUntil: 'domcontentloaded', timeout: 90_000 });
      const status = resp?.status() ?? 0; const title = await page.title().catch(() => '');
      if ([403, 429, 503].includes(status) && (resp?.headers()['cf-mitigated'] || /just a moment|attention required|access denied/i.test(title))) {
        blocked = true;
        console.log(`[PRODMEASURE-BLOCKED] ${cell.path} ${cell.lang} ${cell.width}: status ${status}, title ${JSON.stringify(title.slice(0, 60))}, cf-mitigated ${JSON.stringify(resp?.headers()['cf-mitigated'] ?? null)}; the run stops here`);
        return;
      }
      await page.waitForTimeout(cell.path === '/arena' ? 10_000 : 8000);
      const early = await page.evaluate(() => { const w = window as unknown as { __cls: number; __lcp: Array<{ t: number; el: string }> }; return { cls: w.__cls, lcp: w.__lcp.length ? w.__lcp[w.__lcp.length - 1] : null }; });
      await page.evaluate(async () => { const h = document.documentElement.scrollHeight; for (let y = 0; y < h; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); } scrollTo(0, h); await new Promise((r) => setTimeout(r, 800)); scrollTo(0, 0); await new Promise((r) => setTimeout(r, 500)); });
      const late = await page.evaluate(() => ({ cls: (window as unknown as { __cls: number }).__cls, over: document.documentElement.scrollWidth - innerWidth, lang: document.documentElement.lang, dir: document.documentElement.dir }));
      await Promise.all(pending);
      const row: Record<string, unknown> = {
        status, finalUrl: page.url().replace(origin, ''), title: title.slice(0, 60), docLang: late.lang, dir: late.dir,
        console: consoleErr.slice(0, 5), nConsole: consoleErr.length, failed: Array.from(new Set(failed)).slice(0, 6), nFailed: new Set(failed).size,
        cls: Math.round(early.cls * 1000) / 1000, clsScroll: Math.round(late.cls * 1000) / 1000, lcpMs: early.lcp?.t ?? null, lcpEl: early.lcp?.el ?? null, sideways: late.over,
      };
      if (cell.path === '/arena') {
        const c = await probeCandles(page); const w = await readWords(page, SCRIPT[cell.lang]?.source ?? null);
        row.candles = { klines, canvases: c.canvases, satPixels: c.satPixels, drawn: c.satPixels > 400, control: c.control, controlOk: c.control.blank === 0 && c.control.drawn > 400 };
        row.words = w;
      }
      console.log(`[PRODMEASURE] ${cell.path} ${cell.lang} ${cell.width} ${cell.theme}: ${JSON.stringify(row)}`);
    } finally { await ctx.close().catch(() => {}); await new Promise((r) => setTimeout(r, 1500)); }
  });
}
