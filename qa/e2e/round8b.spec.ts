/* Hand-off audit round 8, live half (QA). DEV-project Pro fixture on staging. Every write is answered by the test; AI and Whop are never contacted. Prints [R8] lines. */
import { test, type Browser, type Page, type Route } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';

test.describe.configure({ timeout: 600_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');

const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const log = (area: string, width: number, text: string) => console.log(`[R8] ${width} ${area} | ${text}`);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

type Stub = (route: Route, path: string, method: string) => Promise<boolean>;
async function open(browser: Browser, width: number, stub?: Stub) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.route(/whop\.com/, (route) => route.abort());
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => {
    const u = new URL(route.request().url()); const m = route.request().method();
    if (stub && await stub(route, u.pathname, m)) return;
    if (u.pathname.endsWith('/auth/v1/token')) return route.fallback();
    if (['GET', 'HEAD', 'OPTIONS'].includes(m)) return isPaidAiPath(u.pathname + u.search) ? json(route, 503, {}) : route.fallback();
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(6_000);
  return { ctx, page };
}
const go = async (page: Page, path: string, wait = 7_000) => { await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(wait); };
const MAIN = 'body';
const lines = (page: Page) => page.locator(MAIN).first().innerText().then((t) => t.split('\n').map(clean).filter(Boolean)).catch(() => [] as string[]);
const buttons = (page: Page) => page.locator(`${MAIN} button:visible, ${MAIN} [role="tab"]:visible, ${MAIN} select:visible`).evaluateAll((els) => els.map((e) => ((e as HTMLElement).innerText || e.getAttribute('aria-label') || e.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 28)));
const emptyWords = (l: string[]) => l.filter((x) => /\bno\b|nothing|none|not found|0 results|0 coins|empty|try |clear|couldn|unavailable|not available/i.test(x)).slice(0, 5);
let n = 0;
const shot = (page: Page, name: string, width: number) => page.screenshot({ path: `qa/.shots/r8-${width}-${name}-${++n}.png` }).catch(() => {});

const PAGES = ['/markets', '/news'];

for (const width of [390]) {
  test(`search and filters ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width);
    for (const path of PAGES) {
      try {
        await go(page, path, 15_000);
        log(path.slice(1), width, `main elements ${await page.locator('main').count()}; body "${clean(await page.locator('body').innerText()).slice(0, 700)}"`);
        const name = path.slice(1);
        const base = await lines(page);
        const all = await buttons(page);
        log(name, width, `opens at ${new URL(page.url()).pathname}; lines ${base.length}; top "${base.slice(0, 4).join(' / ').slice(0, 140)}"; buttons ${JSON.stringify([...new Set(all)].slice(0, 22))}`);
        const copy = await page.locator(`${MAIN} button:visible, ${MAIN} a:visible`).evaluateAll((els) => els.map((e) => `${(e as HTMLElement).innerText} ${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('title') ?? ''}`.replace(/\s+/g, ' ').trim()).filter((t) => /\b(copy|share|export|download)\b/i.test(t)).slice(0, 6));
        if (copy.length) log(name, width, `copy/share/export ${JSON.stringify(copy)}`);
        const boxes = page.locator(`${MAIN} input:visible:not([type="checkbox"]):not([type="radio"]):not([type="number"]):not([type="range"]), ${MAIN} textarea:visible`);
        const count = await boxes.count();
        for (let i = 0; i < Math.min(count, 2); i++) {
          const box = boxes.nth(i);
          const what = clean(`${await box.getAttribute('placeholder') ?? ''} ${await box.getAttribute('aria-label') ?? ''}`);
          if (!/search|find|filter|coin|symbol|term/i.test(what)) { log(name, width, `text box "${what}" (not a search, left alone)`); continue; }
          await box.fill('zzzzqx'); await page.waitForTimeout(1_500);
          const after = await lines(page);
          const fresh = after.filter((x) => !base.includes(x)).slice(0, 5);
          log(name, width, `search "${what}" = zzzzqx -> lines ${base.length}>${after.length}; new text ${JSON.stringify(fresh)}; empty words ${JSON.stringify(emptyWords(after))}; buttons now ${JSON.stringify([...new Set(await buttons(page))].filter((b) => /clear|reset|show all|×|✕/i.test(b)))}`);
          await shot(page, `${name}-search`, width);
          await box.fill('bitcoin'); await page.waitForTimeout(1_200);
          const named = await lines(page);
          log(name, width, `search = bitcoin -> lines ${named.length}; ${JSON.stringify(emptyWords(named))}`);
          await box.fill(''); await page.waitForTimeout(600);
        }
        /* chips and tabs: press each once, report only the ones that leave an empty-looking list */
        const chips = page.locator(`${MAIN} button:visible, ${MAIN} [role="tab"]:visible`);
        const total = Math.min(await chips.count(), 16);
        for (let i = 0; i < total; i++) {
          const chip = chips.nth(i);
          const label = clean(await chip.innerText().catch(() => '')).slice(0, 24);
          if (!label || /delete|remove|sign|upgrade|back|add|save|send|connect|disconnect|reset|clear|ask|refresh/i.test(label)) continue;
          await chip.click({ timeout: 2_500 }).catch(() => {}); await page.waitForTimeout(700);
          if (new URL(page.url()).pathname !== path) { await go(page, path, 4_000); continue; }
          const now = await lines(page);
          const said = now.filter((x) => !base.includes(x) && /\bno\b|nothing|none|0 results|0 coins|empty|couldn|unavailable|not available|failed/i.test(x)).slice(0, 3);
          if (said.length || now.length < base.length * 0.5) { log(name, width, `chip "${label}" -> lines ${now.length}; said ${JSON.stringify(said)}`); await shot(page, `${name}-chip`, width); }
        }
      } catch (e) { log(path.slice(1), width, `STOPPED ${clean((e as Error).message).slice(0, 200)}`); }
    }
    await ctx.close();
  });

}
