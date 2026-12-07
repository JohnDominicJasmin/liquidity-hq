/* #2871 (QA): the redesigned landing page from the branch's own build, signed out. /, /ko, /zh, /ru at 1280 and 390, dark and light: a full-page picture and a [LP]
 * line with sideways scroll, pictures that did not load, elements poking past the screen, page title, headings and console errors. Nothing is signed in or written. */
import { test } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 240_000, retries: 0 });

for (const [path, lang] of [['/', 'en'], ['/ko', 'ko'], ['/zh', 'zh'], ['/ru', 'ru']] as const) for (const width of [1280, 390] as const) for (const theme of ['dark', 'light'] as const) {
  test(`LP ${lang} ${width} ${theme}`, async ({ browser }) => {
    const height = width === 390 ? 844 : 800;
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: theme, reducedMotion: 'reduce' });
    await ctx.addInitScript(([t, l]) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', t); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('blocked by the test')); } catch { /* private */ } }, [theme, lang]);
    await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 120))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 120)); });
    try {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(4_000);
      const total = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < total; y += height - 100) { await page.evaluate((to) => window.scrollTo(0, to), y); await page.waitForTimeout(350); }
      await page.waitForTimeout(2_000); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(800);
      const found = await page.evaluate((w) => {
        const imgs = Array.from(document.images).filter((i) => i.offsetParent !== null);
        const clipped = (e: Element) => { for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { const s = getComputedStyle(n); if (s.overflowX !== 'visible') return true; } return false; };
        const out = Array.from(document.querySelectorAll('main *, header *, footer *, section *')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > w + 1 && r.left < w && !clipped(e); }).slice(0, 3).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} right=${Math.round(e.getBoundingClientRect().right)}`);
        const cut = Array.from(document.querySelectorAll('a, button, h1, h2, h3, p, li, figcaption, span')).filter((e) => { const h = e as HTMLElement; const s = getComputedStyle(h); return h.clientWidth > 0 && h.scrollWidth > h.clientWidth + 1 && s.overflowX === 'hidden' && !!h.innerText.trim(); }).slice(0, 3).map((e) => `${e.tagName.toLowerCase()} "${(e as HTMLElement).innerText.trim().slice(0, 40)}"`);
        return { sideways: document.documentElement.scrollWidth - w, pictures: imgs.map((i) => i.currentSrc.split('/').pop()), broken: imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.currentSrc.split('/').pop()), pastEdge: out, cutText: cut, title: document.title, h: Array.from(document.querySelectorAll('h1, h2')).map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 60)), theme: document.documentElement.getAttribute('data-theme'), height: document.documentElement.scrollHeight };
      }, width);
      await page.screenshot({ path: `qa/.shots/lp-${lang}-${width}-${theme}.png`, fullPage: true });
      console.log(`[LP] ${lang} ${width} ${theme}: ${JSON.stringify({ ...found, errors: Array.from(new Set(errors)).slice(0, 4) })}`);
    } finally { await ctx.close().catch(() => {}); }
  });
}
