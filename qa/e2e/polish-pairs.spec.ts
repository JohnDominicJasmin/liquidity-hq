/* POLISH DRAFT, before and after (QA for the owner). BEFORE = production; AFTER = this pull request's own build on the runner, given the very answers production gave in the same
 * minute (app data, news, calendar, liquidations, labels), so the two differ only in style. Signed out, 1280x800 and 390x844, light and dark, first screen and full page.
 * Which pages: qa/e2e/polish-pages.json. Also measured: text cut off, sideways scroll, and words of the BEFORE page that are gone AFTER. Prints [P] lines. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
const { pages } = JSON.parse(readFileSync('qa/e2e/polish-pages.json', 'utf8')) as { pages: string[] };
test.describe.configure({ timeout: 400_000, retries: 0 });

type Recorded = Map<string, { status: number; type: string; body: Buffer }>;
const key = (url: string) => { const u = new URL(url); return u.hostname.endsWith('supabase.co') ? `db ${u.pathname.replace(/lhq_(dev_)?/, 'lhq_')}` : `${u.pathname}${u.search}`; };

async function open(browser: Browser, width: number, theme: 'light' | 'dark', side: 'before' | 'after', recorded: Recorded) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 800 }, colorScheme: theme, serviceWorkers: 'block', ...(side === 'before' ? { baseURL: PROD } : {}) });
  await ctx.addInitScript((t) => {
    try { localStorage.setItem('theme', t); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
    const add = () => { const s = document.createElement('style'); s.textContent = '.feed-status-region{display:none !important}'; (document.head ?? document.documentElement).appendChild(s); };
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add, { once: true });
  }, theme);
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => {
    const r = route.request();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method())) return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    const hit = side === 'after' && r.method() === 'GET' ? recorded.get(key(r.url())) : undefined;
    /* labels: this branch may add keys, so the branch keeps its own answer */
    if (hit && !/\/api\/labels|\/api\/version/.test(r.url())) return route.fulfill({ status: hit.status, headers: { 'content-type': hit.type, 'access-control-allow-origin': '*' }, body: hit.body });
    return route.fallback();
  });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  if (side === 'before') page.on('response', async (res) => { if (res.request().method() === 'GET' && /\/(rest\/v1|api)\//.test(res.url()) && res.ok()) { const body = await res.body().catch(() => null); if (body && body.length > 2) recorded.set(key(res.url()), { status: res.status(), type: res.headers()['content-type'] ?? 'application/json', body }); } });
  return { ctx, page };
}

const measure = (page: Page) => page.evaluate(() => {
  const shown = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const cut = Array.from(document.querySelectorAll<HTMLElement>('a, button, h1, h2, h3, th, td, span, p, label, div')).filter((e) => { const s = getComputedStyle(e); return e.children.length === 0 && shown(e) && !!e.innerText.trim() && e.scrollWidth > e.clientWidth + 1 && s.overflowX !== 'visible'; }).map((e) => e.innerText.trim().slice(0, 30));
  const words = ((document.querySelector('main') ?? document.body) as HTMLElement).innerText.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  return { cut: Array.from(new Set(cut)).slice(0, 8), sideways: document.documentElement.scrollWidth - window.innerWidth, words: Array.from(new Set(words)) };
});

for (const path of pages) for (const width of [1280, 390] as const) for (const theme of ['light', 'dark'] as const) {
  const name = path === '/' ? 'landing' : path.slice(1);
  test(`P ${name} ${width} ${theme}`, async ({ browser }) => {
    const recorded: Recorded = new Map();
    const got: Record<string, Awaited<ReturnType<typeof measure>>> = {};
    for (const side of ['before', 'after'] as const) {
      const { ctx, page } = await open(browser, width, theme, side, recorded);
      try {
        await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(18_000);
        got[side] = await measure(page);
        await page.screenshot({ path: `qa/.shots/${name}-${width}-${theme}-${side}.png` });
        await page.screenshot({ path: `qa/.shots/${name}-${width}-${theme}-${side}-fullpage.png`, fullPage: true });
      } finally { await ctx.close().catch(() => {}); }
    }
    const gone = got.before.words.filter((w) => !got.after.words.includes(w));
    console.log(`[P] ${name} ${width} ${theme}: ${JSON.stringify({ cutBefore: got.before.cut, cutAfter: got.after.cut.filter((c) => !got.before.cut.includes(c)), sidewaysAfter: got.after.sideways, wordsGone: gone.length, sample: gone.slice(0, 12), replayed: recorded.size })}`);
    expect.soft(got.after.sideways).toBe(0);
  });
}
