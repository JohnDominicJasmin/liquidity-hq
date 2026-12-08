/* Item 141 (QA), production, signed out, 390 wide: fresh browser, open /ko or /zh, click into the app, time the words. Writes are answered by the test. Prints [L] lines.
 * All times are ms after the click. "first paint" = first frame of the destination showing text; "words" = first frame with 5 or more words in the visitor's script;
 * "scripts" = last script file finished; "hydrated" = first frame where React has taken over a button or link; "table" = /api/labels for that language finished. */
import { test, type Browser } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 900_000, retries: 0 });

type Sample = { t: number; doc: string; path: string; own: number; words: number; hydrated: boolean; text: string };

async function run(browser: Browser, lang: 'ko' | 'zh', dest: '/login' | '/dashboard', slow: boolean) {
  const ctx = await browser.newContext({ baseURL: PROD, viewport: { width: 390, height: 844 }, serviceWorkers: 'block', hasTouch: true, isMobile: true });
  const samples: Sample[] = []; let clickAt = 0;
  await ctx.exposeBinding('qaSample', (_s, v: Sample) => { samples.push(v); });
  await ctx.exposeBinding('qaClick', (_s, t: number) => { clickAt = t; });
  await ctx.addInitScript((l) => {
    try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
    const w = window as unknown as { qaSample: (v: unknown) => void; qaClick: (t: number) => void; qaDoc?: string };
    w.qaDoc = Math.random().toString(36).slice(2);
    document.addEventListener('click', () => w.qaClick(Date.now()), true);
    const own = l === 'ko' ? /[가-힣]/ : /[一-鿿]/;
    let last = '';
    const tick = () => {
      const body = document.body;
      if (body) {
        const text = body.innerText.replace(/\s+/g, ' ').trim();
        const words = text ? text.split(' ') : [];
        const mine = words.filter((x) => own.test(x)).length;
        const hydrated = Array.from(document.querySelectorAll('button, a')).slice(0, 12).some((e) => Object.keys(e).some((k) => k.startsWith('__reactProps')));
        const key = `${location.pathname}|${words.length}|${mine}|${hydrated}`;
        if (key !== last && words.length) { last = key; w.qaSample({ t: Date.now(), doc: w.qaDoc, path: location.pathname, own: mine, words: words.length, hydrated, text: text.slice(0, 700) }); }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, lang);
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  if (slow) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  await page.goto(`/${lang}`, { waitUntil: 'load', timeout: 150_000 }); await page.waitForTimeout(3_000);
  const before = await page.evaluate(() => ({ doc: (window as unknown as { qaDoc: string }).qaDoc, stored: localStorage.getItem('lhq_lang_v1'), cookie: /lhq_lang[^;]*/.exec(document.cookie)?.[0] ?? 'none', tableAlready: performance.getEntriesByType('resource').some((e) => e.name.includes('/api/labels')) }));
  const link = page.locator(`a[href="${dest}"]:visible`).first();
  const href = (await link.count()) ? dest : '/login?signup=1';
  const target = (await link.count()) ? link : page.locator(`a[href="${href}"]:visible`).first();
  if (!(await target.count())) { console.log(`[L] ${lang} ${dest}: no visible link on /${lang} at 390`); await ctx.close(); return; }
  samples.length = 0; clickAt = 0;
  await target.click();
  await page.waitForURL((u) => u.pathname === dest, { timeout: 90_000 });
  await page.waitForTimeout(slow ? 25_000 : 10_000);
  const after = await page.evaluate((l) => {
    const o = performance.timeOrigin; const res = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const table = res.find((e) => e.name.includes('/api/labels') && e.name.includes(`locale=${l}`));
    const scripts = res.filter((e) => e.initiatorType === 'script' || /\.js(\?|$)/.test(e.name)).filter((e) => new URL(e.name).origin === location.origin);
    return { doc: (window as unknown as { qaDoc: string }).qaDoc, fcp: o + (performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? NaN), table: table ? { end: o + table.responseEnd, start: o + table.startTime, bytes: table.transferSize } : null, scripts: scripts.length ? o + Math.max(...scripts.map((e) => e.responseEnd)) : null };
  }, lang);
  const fullLoad = after.doc !== before.doc;
  const there = samples.filter((s) => s.path === dest);
  const first = there[0]; const worded = there.find((s) => s.own >= 5); const hyd = there.find((s) => s.hydrated);
  const rel = (t: number | null | undefined) => (t == null || Number.isNaN(t) ? 'n/a' : String(Math.round(t - clickAt)));
  /* On a full load the browser's own first-contentful-paint is the paint figure; on an in-app move it is the first frame of the new address. */
  const paint = fullLoad ? after.fcp : first?.t;
  console.log(`[L] ${lang} ${dest}${slow ? ' SLOW-PHONE' : ''}: ${fullLoad ? 'FULL PAGE LOAD' : 'IN-APP MOVE'} via ${href} | first paint ${rel(paint)} | scripts ${fullLoad ? rel(after.scripts) : `${rel(after.scripts)} (already loaded on /${lang} unless later)`} | hydrated ${fullLoad ? rel(hyd?.t) : 'already'} | table ${after.table ? `${rel(after.table.start)} to ${rel(after.table.end)}, ${after.table.bytes} bytes` : `no request on this document (already on /${lang}: ${before.tableAlready})`} | words ${rel(worded?.t)} | GAP paint to words ${worded && paint ? Math.round(worded.t - paint) : 'n/a'} | stored ${before.stored}, cookie ${before.cookie}`);
  if (first) console.log(`[L] ${lang} ${dest} first frame (${first.own}/${first.words} own-script): ${first.text.slice(0, 420)}`);
  const final = there[there.length - 1];
  if (worded) console.log(`[L] ${lang} ${dest} frame with words (${worded.own}/${worded.words}): ${worded.text.slice(0, 200)} || end ${final.own}/${final.words}`);
  await ctx.close();
}

for (const dest of ['/login', '/dashboard'] as const) {
  test(`141 ${dest} ko three times, zh once`, async ({ browser }) => {
    for (let i = 0; i < 3; i++) await run(browser, 'ko', dest, false);
    await run(browser, 'zh', dest, false);
  });
  test(`141 ${dest} ko on a slow phone line`, async ({ browser }) => { await run(browser, 'ko', dest, true); });
}
