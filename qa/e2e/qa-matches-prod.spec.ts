/* RELEASE CHECK (QA for PM): after the reverts, does the qa site look like production? /, /dashboard, /arena, /news, /scanner, /liq at 1280 and 390, light and dark, signed out.
 * Compares the SHAPE of each page, not its numbers: which styled elements are drawn (class names) and how a fixed list of text styles and boxes compute. The qa site is given
 * production's own news, calendar and liquidation rows. Pairs of pictures are saved. Every write is answered by the test. Prints [SAME] lines. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: -f base_url=<qa site>');
test.describe.configure({ timeout: 400_000, retries: 0 });

async function open(browser: Browser, width: number, theme: 'light' | 'dark', side: 'prod' | 'qa', rows: Record<string, string>) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 800 }, colorScheme: theme, serviceWorkers: 'block', ...(side === 'prod' ? { baseURL: PROD } : {}) });
  await ctx.addInitScript((t) => {
    try { localStorage.setItem('theme', t); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
    const add = () => { const s = document.createElement('style'); s.textContent = '.feed-status-region{display:none !important}'; (document.head ?? document.documentElement).appendChild(s); };
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add, { once: true });
  }, theme);
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => {
    const r = route.request();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method())) return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    const table = r.url().match(/\/rest\/v1\/lhq_(?:dev_)?(news|econ_snapshot|liq_events)\b/)?.[1];
    if (side === 'qa' && table && rows[table]) return route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: rows[table] });
    return route.fallback();
  });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  if (side === 'prod') page.on('response', async (res) => { const t = res.url().match(/\/rest\/v1\/lhq_(news|econ_snapshot|liq_events)\b/)?.[1]; if (t && res.request().method() === 'GET' && res.ok()) { const body = await res.text().catch(() => ''); if (body.length > 2) rows[t] = body; } });
  return { ctx, page };
}

const shape = (page: Page) => page.evaluate(() => {
  const shown = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const classes = new Set<string>(); const styles = new Set<string>();
  for (const e of Array.from(document.querySelectorAll('body *')).filter(shown)) {
    for (const c of Array.from(e.classList)) if (!/^(jsx-|__)|_[a-z0-9]{5,}$/i.test(c)) classes.add(c);
    if (/^(H1|H2|H3|BUTTON|A|LABEL|TH)$/.test(e.tagName)) { const s = getComputedStyle(e); styles.add(`${e.tagName.toLowerCase()}.${e.classList[0] ?? ''} ${s.fontSize} ${s.fontWeight} ${s.textTransform} ${s.letterSpacing} r${s.borderRadius}`); }
  }
  return { classes: Array.from(classes).sort(), styles: Array.from(styles).sort() };
});

for (const [name, path] of [['landing', '/'], ['dashboard', '/dashboard'], ['arena', '/arena'], ['news', '/news'], ['scanner', '/scanner'], ['liq', '/liq']] as const) for (const width of [1280, 390] as const) for (const theme of ['light', 'dark'] as const) {
  test(`SAME ${name} ${width} ${theme}`, async ({ browser }) => {
    const rows: Record<string, string> = {};
    const out: Record<'prod' | 'qa', Awaited<ReturnType<typeof shape>>> = {} as never;
    for (const side of ['prod', 'qa'] as const) {
      const { ctx, page } = await open(browser, width, theme, side, rows);
      try {
        await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(20_000);
        out[side] = await shape(page);
        await page.screenshot({ path: `qa/.shots/${name}-${width}-${theme}-${side}.png` });
      } finally { await ctx.close().catch(() => {}); }
    }
    const diff = (a: string[], b: string[]) => a.filter((x) => !b.includes(x));
    const found = { onlyProdClasses: diff(out.prod.classes, out.qa.classes).slice(0, 12), onlyQaClasses: diff(out.qa.classes, out.prod.classes).slice(0, 12), onlyProdStyles: diff(out.prod.styles, out.qa.styles).slice(0, 6), onlyQaStyles: diff(out.qa.styles, out.prod.styles).slice(0, 6), sizes: [out.prod.classes.length, out.qa.classes.length] };
    console.log(`[SAME] ${name} ${width} ${theme}: ${JSON.stringify(found)}`);
    expect(out.prod.classes.length, 'CONTROL: production drew almost nothing').toBeGreaterThan(20);
  });
}
