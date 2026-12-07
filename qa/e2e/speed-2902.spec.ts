/* #2902 items 10 and 15 (QA): production, signed out, read only. Item 10: how often React redraws on Dashboard, Arena and Markets over 30 idle seconds, and which parts.
 * Item 15: what a slow phone sees 1, 3 and 6 seconds after asking for a page. Every write is answered by the test; no AI call leaves. */
import { test } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 600_000, retries: 0 });

const quiet = async (ctx: import('@playwright/test').BrowserContext) => {
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
};

for (const path of ['/dashboard', '/arena', '/markets']) {
  test(`redraws ${path}`, async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: PROD, viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    await quiet(ctx);
    await ctx.addInitScript(() => {
      type Fiber = { tag: number; flags: number; alternate: Fiber | null; child: Fiber | null; sibling: Fiber | null; stateNode: unknown; type: unknown };
      const stats = { on: false, commits: 0, parts: {} as Record<string, number> };
      (window as unknown as { __qa: typeof stats }).__qa = stats;
      const where = (f: Fiber | null): string => { while (f) { if (f.tag === 5) { const el = f.stateNode as Element; const c = typeof el.className === 'string' ? el.className.split(/\s+/).filter(Boolean)[0] : ''; return c ? `.${c}` : el.id ? `#${el.id}` : el.tagName.toLowerCase(); } f = f.child; } return '(no element)'; };
      const walk = (f: Fiber | null) => {
        while (f) {
          const isComponent = f.tag === 0 || f.tag === 1 || f.tag === 11 || f.tag === 15;
          if (isComponent && f.alternate && (f.flags & 1)) { const k = where(f); stats.parts[k] = (stats.parts[k] ?? 0) + 1; }
          if (!f.alternate || f.child !== f.alternate.child) walk(f.child);
          f = f.sibling;
        }
      };
      (window as unknown as Record<string, unknown>).__REACT_DEVTOOLS_GLOBAL_HOOK__ = { supportsFiber: true, renderers: new Map(), inject: () => 1, checkDCE: () => {}, onScheduleFiberRoot: () => {}, onCommitFiberUnmount: () => {}, onPostCommitFiberRoot: () => {},
        onCommitFiberRoot: (_id: number, root: { current: Fiber }) => { if (!stats.on) return; stats.commits++; walk(root.current.child); } };
    });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    let frames = 0; const sockets: string[] = [];
    page.on('websocket', (ws) => { sockets.push(new URL(ws.url()).hostname); ws.on('framereceived', () => { frames++; }); });
    await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(20_000);
    const before = frames;
    await page.evaluate(() => { (window as unknown as { __qa: { on: boolean } }).__qa.on = true; });
    await page.waitForTimeout(30_000);
    const got = await page.evaluate(() => (window as unknown as { __qa: { commits: number; parts: Record<string, number> } }).__qa);
    const top = Object.entries(got.parts).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${k} x${v}`);
    console.log(`[S] ${path}: ${got.commits} redraws in 30 s, ${frames - before} live-feed messages in that time, sockets ${JSON.stringify([...new Set(sockets)])}`);
    console.log(`[S] ${path} most redrawn (first element inside): ${top.join(' | ')}`);
    await ctx.close();
  });
}

for (const path of ['/', '/dashboard', '/arena', '/markets', '/news', '/liq', '/funding', '/scanner', '/correlation', '/calc', '/briefing', '/econ-calendar']) {
  test(`slow phone ${path}`, async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: PROD, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'light', serviceWorkers: 'block' });
    await quiet(ctx);
    const page = await ctx.newPage(); await installPaidAiFence(page);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 95_000 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const start = Date.now();
    void page.goto(path, { waitUntil: 'commit', timeout: 150_000 }).catch(() => {});
    const name = path === '/' ? 'landing' : path.slice(1);
    for (const at of [1, 3, 6]) {
      await page.waitForTimeout(Math.max(0, at * 1000 - (Date.now() - start)));
      const m = await page.evaluate(() => { const main = (document.querySelector('main') ?? document.body) as HTMLElement | null; if (!main) return { chars: 0, spin: 0, skel: 0 }; return { chars: main.innerText.replace(/\s+/g, ' ').trim().length, spin: main.querySelectorAll('[class*="spin"], [class*="loader"], [role="progressbar"]').length, skel: main.querySelectorAll('[class*="skel"], [class*="shimmer"]').length }; }).catch(() => ({ chars: -1, spin: -1, skel: -1 }));
      await page.screenshot({ path: `qa/.shots/slow-${name}-${at}s.png` }).catch(() => {});
      console.log(`[S] slow ${path} at ${at}s: ${m.chars} characters, ${m.spin} spinners, ${m.skel} placeholders`);
    }
    await ctx.close();
  });
}
