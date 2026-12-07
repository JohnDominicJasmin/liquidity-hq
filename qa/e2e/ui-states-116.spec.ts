/* #116 (QA): what every screen shows in the data states, on a deployed site, signed out, at 390. LOADING (data requests held), ERROR (they answer 500, sockets closed),
 * EMPTY (they answer with nothing), OFFLINE (the connection is cut after the page loaded), SLOW (slow 3G, read at 6 s). Data requests = fetch/XHR and websockets; the page,
 * scripts, styles, pictures, labels and version are left alone. Read-only: nothing from the page reaches a write route. Prints [ST] lines; pictures st-<state>-<page>. */
import { test, type Browser, type Page } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (-f base_url=<site>)');
test.describe.configure({ timeout: 200_000, retries: 0 });

const PAGES = ['/dashboard', '/arena', '/markets', '/liq', '/scanner', '/funding', '/correlation', '/news', '/econ-calendar', '/briefing', '/hours', '/calc', '/playbook', '/upgrade', '/status', '/research', '/journal', '/alerts', '/settings', '/login', '/', '/learn', '/help', '/faq', '/contact'];
type State = 'loading' | 'error' | 'empty' | 'offline' | 'slow';

const read = (page: Page) => page.evaluate(() => {
  const root = (document.querySelector('main') ?? document.body) as HTMLElement;
  const shown = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const skip = Array.from(root.querySelectorAll<HTMLElement>('[data-testid^="seo-explainer"], footer, .consent-bar'));
  const hidden = skip.map((e) => { const was = e.style.display; e.style.display = 'none'; return () => { e.style.display = was; }; });
  const lines = (root.innerText || '').split('\n').map((l) => l.trim()).filter(Boolean);
  hidden.forEach((undo) => undo());
  const all = (document.body.innerText || '').split('\n').map((l) => l.trim()).filter(Boolean);
  return {
    chars: lines.join(' ').length,
    skeletons: Array.from(document.querySelectorAll('.skel-bar, [class*="skeleton"]')).filter(shown).length,
    spinners: Array.from(document.querySelectorAll('[class*="spinner"], [class*="spin-"]')).filter(shown).length,
    loading: all.filter((l) => /(loading|fetching|scanning|connecting|preparing)/i.test(l) && l.length < 90).slice(0, 2),
    failure: all.filter((l) => /(couldn.?t|could not|didn.?t load|unavailable|failed|something went wrong|try again|offline|no internet|no connection|check your connection)/i.test(l) && l.length < 130).slice(0, 4),
    nothing: all.filter((l) => /(^no |nothing |not enough|no .{1,30} yet|empty|0 results)/i.test(l) && l.length < 110).slice(0, 3),
    retry: Array.from(document.querySelectorAll('button, a')).filter((e) => shown(e) && /^(try again|retry|reload|refresh)$/i.test((e as HTMLElement).innerText.trim())).length,
    pill: Array.from(document.querySelectorAll('.feed-status-chip')).filter(shown).map((e) => (e as HTMLElement).innerText.slice(0, 30))[0] ?? '',
    dashes: lines.filter((l) => /^(—|–|-|…|\.\.\.)$/.test(l)).length,
    start: lines.slice(0, 10).join(' | ').slice(0, 200),
  };
});

async function run(browser: Browser, state: State, path: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  let held = 0;
  const data = (url: string, type: string) => (type === 'fetch' || type === 'xhr') && !/\/api\/(labels|version)\b|\/_next\/|\.(js|css|json\?_rsc)/.test(url) && !/[?&]_rsc=/.test(url);
  await page.route('**/*', async (route) => {
    const r = route.request();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method())) return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    if (!data(r.url(), r.resourceType()) || state === 'offline' || state === 'slow') return route.fallback();
    held++;
    if (state === 'loading') return new Promise<void>(() => {});
    if (state === 'error') return route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: '{"error":"blocked by the test"}' });
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: /\/rest\/v1\//.test(r.url()) ? '[]' : '{}' });
  });
  if (state === 'loading' || state === 'error' || state === 'empty') await page.routeWebSocket(/.*/, (ws) => { held++; if (state === 'error') void ws.close(); });
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 100)));
  try {
    if (state === 'slow') { const cdp = await ctx.newCDPSession(page); await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 50_000, uploadThroughput: 50_000 }); }
    await page.goto(path, { waitUntil: state === 'slow' ? 'commit' : 'domcontentloaded', timeout: 90_000 }).catch(() => {});
    if (state === 'loading') await page.waitForTimeout(4_000);
    else if (state === 'slow') await page.waitForTimeout(6_000);
    else if (state === 'offline') { await page.waitForTimeout(9_000); await ctx.setOffline(true); await page.evaluate(() => window.dispatchEvent(new Event('offline'))); await page.waitForTimeout(6_000); }
    else await page.waitForTimeout(24_000);
    const found = await read(page).catch((e) => ({ unreadable: String(e).slice(0, 80) }));
    await page.screenshot({ path: `qa/.shots/st-${state}-${path === '/' ? 'landing' : path.slice(1)}.png` }).catch(() => {});
    console.log(`[ST] ${JSON.stringify({ state, path, held, ...found, errors: errors.slice(0, 2) })}`);
  } finally { await ctx.close().catch(() => {}); }
}

for (const state of ['loading', 'error', 'empty', 'offline', 'slow'] as const) for (const path of PAGES) {
  test(`ST ${state} ${path}`, async ({ browser }) => { await run(browser, state, path); });
}
