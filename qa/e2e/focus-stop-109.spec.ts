/* #109 (QA): which Tab stop on /arena shows no focus mark. Signed out, read-only, every non-GET answered by the test.
 * Tabs through the page; for each stop with no outline and no box-shadow of its own, prints what it is and measures whether the
 * pixels around it change at all between focused and not focused (a mark can be drawn by a child, a parent or a pseudo-element).
 * A second unfocused picture is the control for areas that redraw by themselves. Prints [K109] lines. */
import { test, expect, type Page } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (-f base_url=<site>)');
test.describe.configure({ timeout: 600_000, retries: 0 });

async function changed(helper: Page, a: Buffer, b: Buffer): Promise<number> {
  return helper.evaluate(async ([x, y]) => {
    const load = (s: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = `data:image/png;base64,${s}`; });
    const [p, q] = await Promise.all([load(x), load(y)]);
    const pix = (i: HTMLImageElement) => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const m = pix(p), n = pix(q); let count = 0;
    for (let k = 0; k < Math.min(m.length, n.length); k += 4) if (Math.abs(m[k] - n[k]) + Math.abs(m[k + 1] - n[k + 1]) + Math.abs(m[k + 2] - n[k + 2]) > 24) count++;
    return count;
  }, [a.toString('base64'), b.toString('base64')] as const);
}

for (const theme of ['light', 'dark'] as const) for (const width of [1280, 390] as const) {
  test(`K109 /arena ${theme} ${width}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: theme, reducedMotion: 'reduce' });
    await ctx.addInitScript((t) => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('blocked by the test')); } catch { /* private */ } }, theme);
    await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    const helper = await (await browser.newContext()).newPage();
    try {
      await page.goto('/arena', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(20_000);
      await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur?.(); window.scrollTo(0, 0); });
      const seen = new Set<string>(); let stops = 0, bare = 0;
      for (let i = 0; i < 140; i++) {
        await page.keyboard.press('Tab'); stops++;
        const st = await page.evaluate(() => {
          const e = document.activeElement as HTMLElement | null; if (!e || e === document.body) return null;
          const cs = getComputedStyle(e);
          if ((cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none')) return null;
          const name = (n: Element) => `${n.tagName.toLowerCase()}${n.id ? '#' + n.id : ''}${typeof n.className === 'string' && n.className.trim() ? '.' + n.className.trim().split(/\s+/).join('.') : ''}`;
          const chain: string[] = []; for (let n: Element | null = e; n && n !== document.body && chain.length < 7; n = n.parentElement) chain.push(name(n));
          const r = e.getBoundingClientRect();
          return { chain: chain.join(' < '), tabindex: e.getAttribute('tabindex'), role: e.getAttribute('role'), label: e.getAttribute('aria-label'), scrolls: `${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight} ${cs.overflowX}/${cs.overflowY}`,
            focusVisible: e.matches(':focus-visible'), outline: `${cs.outlineStyle} ${cs.outlineWidth}`, html: e.outerHTML.replace(/\s+/g, ' ').slice(0, 220), text: (e.innerText || '').replace(/\s+/g, ' ').slice(0, 80), rect: { x: r.x, y: r.y, w: r.width, h: r.height } };
        });
        if (!st) continue;
        const key = st.chain; if (seen.has(key)) continue; seen.add(key); bare++;
        const clip = { x: Math.max(0, st.rect.x - 6), y: Math.max(0, st.rect.y - 6), width: 0, height: 0 };
        clip.width = Math.min(width - clip.x, st.rect.w + 12); clip.height = Math.min((width < 500 ? 844 : 900) - clip.y, st.rect.h + 12);
        let diff: number | string = 'off screen', noise: number | string = 'off screen';
        if (clip.width > 2 && clip.height > 2) {
          const focused = await page.screenshot({ clip });
          const handle = await page.evaluateHandle(() => document.activeElement as HTMLElement);
          await handle.evaluate((e) => (e as HTMLElement).blur()); await page.waitForTimeout(150);
          const plain = await page.screenshot({ clip }); await page.waitForTimeout(150); const plain2 = await page.screenshot({ clip });
          diff = await changed(helper, focused, plain); noise = await changed(helper, plain, plain2);
          await handle.evaluate((e) => (e as HTMLElement).focus({ preventScroll: true }));
        }
        console.log(`[K109] ${theme} ${width} stop ${stops}: ${JSON.stringify({ ...st, pixelsChangedByFocus: diff, pixelsChangedAlone: noise })}`);
      }
      console.log(`[K109] ${theme} ${width}: ${stops} Tab presses, ${bare} stops with no outline or shadow of their own`);
      expect(stops).toBe(140);
    } finally { await ctx.close().catch(() => {}); await helper.context().close().catch(() => {}); }
  });
}
