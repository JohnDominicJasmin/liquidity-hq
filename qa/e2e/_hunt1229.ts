/* THE PUBLIC-PAGE HUNT (QA, 29 Dec; PM's order): every public page of https://liquidity-hq.com as a first-time visitor, signed out, read-only, at 390 and 1280, dark and light, in en / ko / zh / ru.
 * One test = one language x one width x one theme; it walks the page list in ONE browser context and writes ONE json attachment: per page the final address, the status, the title, the headings, the whole visible text (innerText, so
 * the browser's own text-transform is applied: an all-caps label reads as all caps) and the layout flags measured in the page (sideways scroll, text cut off, empty panels, broken pictures, long English runs in a non-English page).
 * Pictures: one viewport picture per page in the DARK run only, at JPEG quality 40 (the analysis then asks for full-size pictures of the specific findings in a second, small run).
 * Nothing is typed, clicked or submitted; no account; analytics and ad hosts are refused so a visit is not counted. Needs the live address (E2E_BASE_URL=https://liquidity-hq.com). */
import { test, type Browser, type Page } from '@playwright/test';

export const LANGS = ['en', 'ko', 'zh', 'ru'] as const;
export type Lang = (typeof LANGS)[number];
const BASE = process.env.E2E_BASE_URL ?? '';
export const IS_LIVE = /^https:\/\/liquidity-hq\.com\/?$/.test(BASE);
const GLOSSARY = ['rsi', 'ema-ribbon', 'choppiness-index', 'vwap', 'open-interest', 'cvd', 'long-short-ratio', 'funding-rate', 'liquidation', 'squeeze-score', 'whale-trade', 'accumulation', 'distribution', 'carry-arb', 'fear-greed-index', 'btc-dominance', 'dxy', 'contrarian-signal', 'confluence', 'leverage', 'notional-value', 'maintenance-margin', 'risk-reward-ratio', 'expected-value', 'breakeven-win-rate', 'roe', 'raid-probability-meter', 'smart-money-score', 'session-windows'];
export const PAGES = ['/', '/learn', ...GLOSSARY.map((g) => `/learn/${g}`), '/about', '/contact', '/faq', '/upgrade', '/terms', '/privacy', '/refund', '/disclaimer', '/changelog', '/help', '/security', '/status', '/accessibility', '/arena', '/playbook', '/markets', '/liq', '/news', '/econ-calendar', '/correlation', '/hours'];
const LIVE_DATA = new Set(['/arena', '/markets', '/liq', '/news', '/correlation', '/econ-calendar', '/hours', '/playbook']);
const BLOCK = /(posthog|google-analytics|googletagmanager|doubleclick|facebook|sentry|hotjar|clarity\.ms)/i;

/** what is measured inside the page: pure DOM reads */
const measure = (p: Page, lang: Lang) => p.evaluate((l) => {
  const vw = window.innerWidth; const body = document.body;
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width >= 4 && r.height >= 4 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const leaves = Array.from(body.querySelectorAll<HTMLElement>('*')).filter((e) => e.children.length === 0 && /\S/.test(e.textContent ?? '') && vis(e) && !e.closest('script, style, noscript, svg, canvas, [class*="sr-only"]'));
  const inScroller = (e: Element) => { for (let a: Element | null = e.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if ((o === 'auto' || o === 'scroll') && a.scrollWidth > a.clientWidth + 1) return true; } return false; };
  const cut = leaves.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => `${(e.textContent ?? '').trim().slice(0, 50)} | ${e.tagName.toLowerCase()}.${e.className.toString().slice(0, 30)} scroll ${e.scrollWidth} client ${e.clientWidth}`).slice(0, 8);
  const outside = leaves.filter((e) => { const r = e.getBoundingClientRect(); return !inScroller(e) && (r.right > vw + 1 || r.left < -1); }).map((e) => (e.textContent ?? '').trim().slice(0, 60)).slice(0, 8);
  const empty = Array.from(body.querySelectorAll<HTMLElement>('section, [role="tabpanel"], [class*="panel"], [class*="card"], [class*="box"]')).filter((e) => { const r = e.getBoundingClientRect(); return r.height > 60 && r.width > 120 && vis(e) && !/\S/.test(e.innerText ?? '') && !e.querySelector('img, canvas, svg, video, iframe, input, button, a'); }).map((e) => e.className.toString().slice(0, 50)).slice(0, 6);
  const brokenImgs = Array.from(document.images).filter((i) => i.complete && i.naturalWidth === 0 && vis(i)).map((i) => i.src.slice(0, 100)).slice(0, 6);
  const headings = Array.from(body.querySelectorAll<HTMLElement>('h1, h2, h3')).filter(vis).map((h) => `${h.tagName.toLowerCase()}: ${(h.innerText ?? '').trim().slice(0, 140)}`).slice(0, 60);
  /* an English run (4 or more Latin words in a row) inside a non-English page, outside code-like or ticker text */
  const text = (body.innerText ?? '').replace(/\r/g, '');
  const runs = l === 'en' ? [] : (text.match(/(?:[A-Za-z][A-Za-z'’\-]{2,}[ ,.:;!?]+){4,}[A-Za-z][A-Za-z'’\-]{2,}/g) ?? []).map((s) => s.trim().slice(0, 140)).slice(0, 25);
  return { vw, sideways: document.documentElement.scrollWidth > vw + 1, scrollWidth: document.documentElement.scrollWidth, cut, outside, empty, brokenImgs, headings, runs, text: text.slice(0, 60_000), title: document.title };
}, lang);

export function huntLang(lang: Lang) {
  test.skip(!IS_LIVE, 'hunt: dispatch with base_url=https://liquidity-hq.com');
  test.describe.configure({ retries: 0, timeout: 1_800_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });
  for (const width of [390, 1280] as const) for (const theme of ['dark', 'light'] as const) test(`hunt ${lang} ${width} ${theme}`, async ({ browser }: { browser: Browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, baseURL: BASE, colorScheme: theme, ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) });
    await ctx.addInitScript(([l, t]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', t); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [lang, theme] as [string, string]);
    await ctx.route('**/*', (route) => { const u = new URL(route.request().url()); return BLOCK.test(u.hostname) ? route.abort() : route.continue(); });
    const page = await ctx.newPage(); const out: Array<Record<string, unknown>> = []; const own = lang === 'en' ? [] : [`/${lang}`];
    try {
      for (const path of [...PAGES, ...own]) {
        const rec: Record<string, unknown> = { lang, width, theme, path };
        try {
          const res = await page.goto(path, { waitUntil: 'load', timeout: 45_000 }); rec.status = res?.status() ?? null; rec.finalUrl = page.url().replace(BASE.replace(/\/$/, ''), '');
          await page.waitForTimeout(LIVE_DATA.has(path) ? 9000 : 3500);
          Object.assign(rec, await measure(page, lang));
          if (theme === 'dark') await test.info().attach(`pic-${lang}-${width}-${path === '/' ? 'home' : path.slice(1).replace(/\//g, '_')}`, { body: await page.screenshot({ type: 'jpeg', quality: 40 }), contentType: 'image/jpeg' });
        } catch (e) { rec.error = String(e).slice(0, 200); }
        out.push(rec);
      }
    } finally { await ctx.close().catch(() => undefined); }
    /* the report keeps image attachments only: the data is JSON text carried as image/png bytes (read back with a decoder, never viewed) */
    await test.info().attach(`hunt-${lang}-${width}-${theme}`, { body: Buffer.from(JSON.stringify(out)), contentType: 'image/png' });
    console.log(`[HUNT] ${lang} ${width} ${theme}: ${out.length} pages, ${out.filter((r) => r.error).length} errors, sideways ${out.filter((r) => r.sideways).length}, cut ${out.filter((r) => Array.isArray(r.cut) && r.cut.length).length}, empty ${out.filter((r) => Array.isArray(r.empty) && r.empty.length).length}`);
  });
}
