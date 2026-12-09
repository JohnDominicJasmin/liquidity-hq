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
const MAIN = 'main';
const lines = (page: Page) => page.locator(MAIN).first().innerText().then((t) => t.split('\n').map(clean).filter(Boolean)).catch(() => [] as string[]);
const buttons = (page: Page) => page.locator(`${MAIN} button:visible, ${MAIN} [role="tab"]:visible, ${MAIN} select:visible`).evaluateAll((els) => els.map((e) => ((e as HTMLElement).innerText || e.getAttribute('aria-label') || e.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 28)));
const emptyWords = (l: string[]) => l.filter((x) => /\bno\b|nothing|none|not found|0 results|0 coins|empty|try |clear|couldn|unavailable|not available/i.test(x)).slice(0, 5);
let n = 0;
const shot = (page: Page, name: string, width: number) => page.screenshot({ path: `qa/.shots/r8-${width}-${name}-${++n}.png` }).catch(() => {});

const PAGES = ['/markets', '/news', '/scanner', '/funding', '/correlation', '/playbook', '/learn', '/live-tracking', '/research', '/hours'];

for (const width of [390, 1280]) {
  test(`search and filters ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width);
    for (const path of PAGES) {
      try {
        await go(page, path);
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

  test(`alerts forms ${width}`, async ({ browser }) => {
    const rows = [{ id: 901, coin: 'BTC', target_price: 95000, direction: 'above', label: 'qa stand-in', active: true, triggered_at: null, created_at: new Date().toISOString() }];
    let post: { status: number; body: unknown } | 'abort' | 'slow' = { status: 500, body: { error: 'boom' } };
    let del = 200;
    const sent: string[] = [];
    const { ctx, page } = await open(browser, width, async (route, path, m) => {
      if (path !== '/api/price-alerts') return false;
      if (m === 'GET') { await json(route, 200, { alerts: rows }); return true; }
      sent.push(`${m} ${(route.request().postData() ?? '').slice(0, 140)}`);
      if (m === 'DELETE') { await json(route, del, del === 200 ? { ok: true } : { error: 'boom' }); return true; }
      if (post === 'abort') { await route.abort(); return true; }
      if (post === 'slow') { await new Promise((r) => setTimeout(r, 2_500)); await json(route, 200, { ok: true }); return true; }
      await json(route, post.status, post.body); return true;
    });
    const dialogs: string[] = []; page.on('dialog', (d) => { dialogs.push(d.message()); void d.dismiss(); });
    await go(page, '/alerts', 9_000);
    const add = page.getByRole('button', { name: /\+ Add Alert/ }).first();
    const price = page.locator('input[type="number"]').first();
    await price.scrollIntoViewIfNeeded();
    log('alerts', width, `buttons ${JSON.stringify([...new Set(await buttons(page))].slice(0, 30))}`);
    const said = async () => (await lines(page)).filter((x) => /fail|couldn|could not|invalid|enter|must|too |again|sign in|limit|error|required|check/i.test(x)).slice(0, 4);
    const before = await said();
    const attempt = async (label: string, value: string) => {
      await price.fill(value); const start = sent.length;
      const disabled = await add.isDisabled();
      if (!disabled) await add.click(); await page.waitForTimeout(1_500);
      log('alerts', width, `${label}: price "${value}" button disabled ${disabled}; requests ${JSON.stringify(sent.slice(start))}; said ${JSON.stringify((await said()).filter((x) => !before.includes(x)))}; box now "${await price.inputValue()}"`);
      await shot(page, `alerts-${label.replace(/\W+/g, '-')}`, width);
    };
    await attempt('empty', '');
    await attempt('server 500', '95000');
    post = 'abort'; await attempt('no answer', '95000');
    post = { status: 401, body: { error: 'unauthorized' } }; await attempt('401', '95000');
    post = { status: 429, body: { error: 'rate_limited' } }; await attempt('429', '95000');
    post = { status: 400, body: { error: 'Invalid price' } }; await attempt('negative', '-5');
    await attempt('zero', '0');
    post = 'slow'; await price.fill('95000'); const start = sent.length; await add.click(); await add.click({ timeout: 1_000 }).catch(() => {}); await price.press('Enter').catch(() => {}); await page.waitForTimeout(3_500);
    log('alerts', width, `double press: requests ${sent.length - start}; box after success "${await price.inputValue()}"; new text ${JSON.stringify((await lines(page)).filter((x) => /added|saved|created|set\b/i.test(x)).slice(0, 3))}`);
    await price.fill('96000'); const enterStart = sent.length; post = { status: 200, body: { ok: true } }; await price.press('Enter'); await page.waitForTimeout(1_500);
    log('alerts', width, `Enter key in the price box: requests ${sent.length - enterStart}`);
    /* delete */
    const row = page.getByText('qa stand-in').first();
    await row.scrollIntoViewIfNeeded().catch(() => {});
    const delButton = page.locator('button[aria-label*="emove" i]:visible, button[aria-label*="elete" i]:visible, button[title*="emove" i]:visible, button[title*="elete" i]:visible').first();
    if (await delButton.count()) {
      del = 500; await delButton.click(); await page.waitForTimeout(1_500);
      log('alerts', width, `delete fails: row still there ${await row.isVisible().catch(() => false)}; said ${JSON.stringify((await said()).filter((x) => !before.includes(x)))}`);
      del = 200; const label = clean(await delButton.getAttribute('aria-label') ?? await delButton.innerText()); const box = await delButton.boundingBox();
      await delButton.click(); await page.waitForTimeout(1_500);
      const undo = await page.getByRole('button', { name: /undo|restore|cancel|keep/i }).count();
      log('alerts', width, `delete "${label}" (${Math.round(box?.width ?? 0)}x${Math.round(box?.height ?? 0)}): row left ${await row.isVisible().catch(() => false)}; browser boxes ${dialogs.length}; undo/keep buttons ${undo}`);
      await shot(page, 'alerts-deleted', width);
    } else log('alerts', width, 'no delete button found');
    await ctx.close();
  });

  test(`install prompt ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width);
    const fire = () => page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt?: () => void; userChoice?: Promise<unknown> }; e.prompt = () => {}; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); });
    await go(page, '/dashboard', 5_000);
    await page.evaluate(() => { localStorage.setItem('lhq_visit_count', '5'); localStorage.removeItem('lhq_pwa_dismissed'); });
    await go(page, '/dashboard', 5_000); await fire(); await page.waitForTimeout(1_200);
    const box = page.locator('.pwa-install-prompt');
    log('install', width, `offer shown ${await box.count()}; text "${clean(await box.innerText().catch(() => ''))}"`); await shot(page, 'install', width);
    if (await box.count()) {
      await box.getByRole('button', { name: /install|add/i }).first().click().catch(() => {}); await page.waitForTimeout(1_000);
      log('install', width, `after Install then declining the browser box: offer shown ${await box.count()}; remembered as dismissed ${await page.evaluate(() => localStorage.getItem('lhq_pwa_dismissed'))}`);
    }
    await go(page, '/settings', 5_000);
    log('install', width, `Settings mentions installing: ${JSON.stringify((await lines(page)).filter((x) => /install|home screen|add to/i.test(x)).slice(0, 3))}`);
    await ctx.close();
  });
}
