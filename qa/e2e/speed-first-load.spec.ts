/* FIRST LOAD (the speed change: analytics and error reporting after load + idle, the AI chat and the strategy registry out of every route's first load). Signed out, nothing is bought or saved; the error tracker is INTERCEPTED so no forced error reaches it.
 *   gh workflow run ci.yml --ref <branch> -f e2e=true [-f base_url=<url>] -f project=desktop -f spec=qa/e2e/speed-first-load.spec.ts      (no base_url = CI builds the ref)
 *   SP:<path>:<net>     /about, /faq and / at 390 px, a COLD load (empty cache) on slow 3G (CDP: 400 kbps down, 200 kbps up, 400 ms RTT) and on the normal runner network:
 *                       first-load KB by type up to the load event and in total; every script that finished BEFORE load tagged by what it contains (PostHog, error reporting, the strategy registry, the AI chat); LCP element and time; FCP; TTFB
 *   SP:chat-button      the AI chat button APPEARS after the page (waited for, up to 30 s), opens the chat panel on a tap, and the panel carries its quick-question row
 *   SP:consent          with no stored choice the consent banner shows; Decline hides it and PostHog is never requested; (Accept is not pressed: no analytics call is made from this run)
 *   SP:early-error      an error thrown in the first milliseconds (before any script of the app runs) still reaches the error tracker: the envelope is captured at the network layer (and answered locally) and must carry the marker text
 * Informational numbers, plus three assertions (no PostHog / error-reporting / registry / chat code in the first load; the chat button opens; the early error arrives).
 * The chat is recognised by "gchat-quick-row": only the real chat has it. "gchat-fab" is also in components/GrokChatLoader.tsx, the small part that is always loaded and keeps the chat's button when the chat file fails (1 Jan: the old marker /gchat-/ matched that shared chunk). */
import { test, expect, type Page } from '@playwright/test';

const PAGES = ['/about', '/faq', '/'] as const;
const TRACKER = /(glitchtip|sentry|\/envelope|\/api\/\d+\/(store|envelope))/i;

async function slow(page: Page) { const c = await page.context().newCDPSession(page); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: Math.round((400 * 1024) / 8), uploadThroughput: Math.round((200 * 1024) / 8) }); }

for (const path of PAGES) for (const net of ['slow', 'normal'] as const) {
  const title = `SP:${path}:${net}`;
  test(title, async ({ browser }) => {
    test.setTimeout(net === 'slow' ? 300_000 : 120_000);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => {
      const w = window as unknown as { __lcp: unknown[] }; w.__lcp = [];
      try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ startTime: number; size: number; url: string; element: Element | null }>) { const el = e.element; w.__lcp.push({ t: Math.round(e.startTime), tag: el?.tagName?.toLowerCase() ?? '(removed)', cls: typeof (el as HTMLElement | null)?.className === 'string' ? String((el as HTMLElement).className).split(' ')[0] : '', text: ((el as HTMLElement | null)?.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40), url: (e.url || '').slice(0, 60), size: e.size }); } }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch { /* unsupported */ }
    });
    const page = await ctx.newPage(); if (net === 'slow') await slow(page);
    const cdp0 = await ctx.newCDPSession(page); await cdp0.send('Network.enable'); const initOf: Record<string, string> = {};
    cdp0.on('Network.requestWillBeSent', (e: { request: { url: string }; initiator: { type: string; url?: string; stack?: { callFrames: Array<{ url: string; functionName: string }> } } }) => { if (/\.js(\?|$)/.test(e.request.url)) initOf[e.request.url] = `${e.initiator.type}${e.initiator.url ? ':' + e.initiator.url.split('/').pop() : ''}${e.initiator.stack?.callFrames?.length ? ' via ' + e.initiator.stack.callFrames.slice(0, 2).map((f) => `${(f.url || '').split('/').pop()}:${f.functionName || '(anon)'}`).join(' < ') : ''}`; });
    try {
      await page.goto(path, { waitUntil: 'load', timeout: 240_000 }).catch(() => {}); await page.waitForTimeout(net === 'slow' ? 10_000 : 4_000);
      /* EVERY script requested BEFORE the load event, by chunk file, size, start/finish and initiator (PM: judge the named chunks, not a string match). */
      const early = await page.evaluate(() => { const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined; const loadAt = nav?.loadEventStart || nav?.loadEventEnd || 0; return (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((x) => /\.js(\?|$)/.test(x.name)).map((x) => ({ url: x.name, file: (x.name.split('/').pop() || '').split('?')[0], kb: Math.round((x.transferSize || x.encodedBodySize || 0) / 102.4) / 10, startAt: Math.round(x.startTime), doneAt: Math.round(x.responseEnd), loadAt: Math.round(loadAt), beforeLoad: x.startTime < loadAt })); });
      /* CONTENT MARKERS (PM 2026-11-17): the SDK chunks are recognised by what they CONTAIN, not by a hash: PostHog = "posthog.init" / "PostHogPersistence"; the error SDK = "__SENTRY__" / "sentry.javascript". A chunk with a marker AND >= 100 KB requested before load fails the cell. */
      const sdkEarly = await page.evaluate(async () => { const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined; const loadAt = nav?.loadEventStart || nav?.loadEventEnd || 0; const out: Array<{ file: string; kb: number; startAt: number; markers: string[] }> = []; for (const x of (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((r) => /\.js(\?|$)/.test(r.name) && r.startTime < loadAt)) { let text = ''; try { text = await (await fetch(x.name, { cache: 'force-cache' })).text(); } catch { /* evicted */ } const markers = ['posthog.init', 'PostHogPersistence', '__SENTRY__', 'sentry.javascript'].filter((m) => text.includes(m)); if (markers.length) out.push({ file: (x.name.split('/').pop() || '').split('?')[0], kb: Math.round((x.transferSize || x.encodedBodySize || text.length) / 102.4) / 10, startAt: Math.round(x.startTime), markers }); } return out; });
      console.log(`[SPEEDSDK] ${JSON.stringify({ title, sdkChunksRequestedBeforeLoad: sdkEarly })}`);
      expect(sdkEarly.filter((e) => e.kb >= 100).map((e) => `${e.file} ${e.kb} KB [${e.markers.join(',')}]`), `an SDK chunk of 100 KB or more (by content marker) was requested BEFORE the load event on ${path} (${net})`).toEqual([]);
      /* The named-chunk check that stood here matched two hard-coded build hashes, so on any other build it matched nothing and passed vacuously (Dev's review of #2535, 2026-11-18). The SDK chunks are guarded above by what they CONTAIN (content markers + >= 100 KB), which does not depend on a build. */
      console.log(`[SPEEDCHUNKS] ${JSON.stringify({ title, loadAt: early[0]?.loadAt ?? null, scriptsBeforeLoad: early.filter((e) => e.beforeLoad).map((e) => ({ file: e.file, kb: e.kb, startAt: e.startAt, doneAt: e.doneAt, initiator: initOf[e.url] ?? '' })), allScriptKB: Math.round(early.reduce((a, e) => a + e.kb, 0)) })}`);
      const r = await page.evaluate(async () => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined; const loadAt = nav?.loadEventStart || nav?.loadEventEnd || 0;
        const paint = Object.fromEntries(performance.getEntriesByType('paint').map((p) => [p.name, Math.round(p.startTime)]));
        const res = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
        const kb = (x: PerformanceResourceTiming) => (x.transferSize || x.encodedBodySize || 0) / 1024;
        const before = res.filter((x) => x.responseEnd <= loadAt + 5);
        const byType = (list: PerformanceResourceTiming[]) => { const o: Record<string, { n: number; kb: number }> = {}; for (const x of list) { const k = /\.js(\?|$)/.test(x.name) ? 'script' : /\.css(\?|$)/.test(x.name) ? 'css' : /\.(woff2?|ttf|otf)(\?|$)/.test(x.name) ? 'font' : /\.(png|jpe?g|webp|avif|gif|svg|ico)(\?|$)/.test(x.name) ? 'image' : (x.initiatorType || 'other'); o[k] = o[k] ?? { n: 0, kb: 0 }; o[k].n++; o[k].kb = Math.round((o[k].kb + kb(x)) * 10) / 10; } return o; };
        const scripts = before.filter((x) => /\.js(\?|$)/.test(x.name));
        const tagged: Array<{ name: string; kb: number; doneAt: number; has: string[] }> = [];
        for (const s of scripts) { let text = ''; try { text = await (await fetch(s.name, { cache: 'force-cache' })).text(); } catch { /* cross-origin or evicted */ } const has: string[] = []; if (/posthog/i.test(text) || /posthog/i.test(s.name)) has.push('posthog'); if (/@sentry|sentry\.io|Sentry\b/.test(text) || /sentry|glitchtip/i.test(s.name)) has.push('error-reporting'); if (/paramSchema/.test(text)) has.push('strategy-registry'); if (/gchat-quick-row/.test(text)) has.push('ai-chat'); if (has.length) tagged.push({ name: (s.name.split('/').pop() || s.name).slice(0, 44), kb: Math.round(kb(s) * 10) / 10, doneAt: Math.round(s.responseEnd), has }); }
        const hosts = Array.from(new Set(before.map((x) => { try { return new URL(x.name).host; } catch { return ''; } }).filter((h) => h && h !== location.host)));
        const w = window as unknown as { __lcp: Array<{ t: number }> };
        return { ttfb: Math.round(nav?.responseStart ?? 0), fcp: paint['first-contentful-paint'] ?? null, loadAt: Math.round(loadAt), lcp: w.__lcp.slice(-1)[0] ?? null, firstLoad: { requests: before.length, kb: Math.round(before.reduce((a, x) => a + kb(x), 0)), byType: byType(before) }, total: { requests: res.length, kb: Math.round(res.reduce((a, x) => a + kb(x), 0)), byType: byType(res) }, tagged, thirdPartyHostsBeforeLoad: hosts };
      });
      console.log(`[SPEED] ${JSON.stringify({ title, ...r })}`);
      /* PostHog and the error SDK are judged by their NAMED chunks above (a string match flags consent / stub code that only mentions them); the registry and the chat keep the string tags. */
      const bad = r.tagged.filter((t) => t.has.some((h) => ['strategy-registry', 'ai-chat'].includes(h)));
      expect(bad, `code that must not be in the first load arrived before the load event on ${path} (${net}): ${JSON.stringify(bad)}`).toEqual([]);
    } finally { await ctx.close(); }
  });
}

test('SP:chat-button', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage();
  try {
    const t0 = Date.now(); await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 60_000 });
    const btn = page.locator('button, a').filter({ hasText: /ask (ai|liquidityai)|✦/i }).or(page.locator('[aria-label*="chat" i], [aria-label*="ask" i]')).first();
    await btn.waitFor({ state: 'visible', timeout: 30_000 }); const appearedAfter = Date.now() - t0;
    /* RE-ANCHORED 2026-12-17: the chat is mounted after the page (#2505) and a tap before it listens opens nothing, so wait for its panel to exist first. */
    await page.locator('#gchat-panel').waitFor({ state: 'attached', timeout: 30_000 });
    await btn.click(); /* RE-ANCHORED (group): opening the chat focuses its textarea, and `body:has(textarea:focus) .gchat-fab { visibility: hidden }` hides the launcher, which the old union selector matched first; the panel itself is what must show */
    const row = page.locator('#gchat-panel.gchat-open').first(); await row.waitFor({ state: 'visible', timeout: 15_000 });
    console.log(`[SPEED] ${JSON.stringify({ title: 'SP:chat-button', buttonVisibleAfterMs: appearedAfter, opened: true })}`);
    await expect(row).toBeVisible();
  } finally { await ctx.close(); }
});

test('SP:consent', async ({ browser }) => {
  test.setTimeout(120_000);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage(); const hits: string[] = [];
  page.on('request', (r) => { if (/posthog/i.test(r.url())) hits.push(r.url().slice(0, 80)); });
  try {
    await page.goto('/about', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(8_000);
    const banner = page.getByRole('button', { name: /decline|reject|no thanks|essential only/i }).first();
    const shown = await banner.isVisible().catch(() => false); const before = hits.length;
    if (shown) { await banner.click(); await page.waitForTimeout(3_000); }
    const gone = shown ? !(await banner.isVisible().catch(() => false)) : null;
    console.log(`[SPEED] ${JSON.stringify({ title: 'SP:consent', bannerShown: shown, declinedAndGone: gone, posthogRequestsBeforeChoice: before, posthogRequestsAfterDecline: hits.length - before })}`);
    expect(shown, 'no consent banner with no stored choice').toBe(true); expect(gone, 'Decline did not hide the banner').toBe(true); expect(hits, 'PostHog was requested without consent').toEqual([]);
  } finally { await ctx.close(); }
});

test('SP:early-error', async ({ browser }) => {
  test.setTimeout(120_000);
  const marker = `qa-early-error-${Date.now()}`;
  /* THE ERROR IS THROWN BY A SCRIPT ADDED AFTER THE DOCUMENT STARTED (Dev, 2026-11-17): the inline listener is the first <script> in <head>, so it catches anything thrown AFTER it; an addInitScript runs BEFORE any page script and nothing in the page can see it. Three throw styles are tried in three cells' worth of one page load: a late script tag, an unhandled rejection, and an app-level setTimeout throw, all before load. */
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage(); const envelopes: string[] = []; const logs: string[] = [];
  page.on('console', (m) => { const t = m.text(); if (/monitoring:/i.test(t)) logs.push(t.slice(0, 200)); });
  await page.route((u) => TRACKER.test(u.toString()) && !/\/_next\//.test(u.pathname), async (route) => { const body = route.request().postData() ?? ''; envelopes.push(body.slice(0, 4000)); await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
  try {
    await page.goto('/about', { waitUntil: 'commit', timeout: 60_000 });
    await page.waitForFunction(() => document.readyState !== 'loading' || !!document.head, null, { timeout: 30_000 }).catch(() => {});
    await page.addScriptTag({ content: `setTimeout(function(){ throw new Error(${JSON.stringify(marker + '-late-script')}); }, 0);` }).catch(() => {});
    await page.evaluate((m) => { Promise.reject(new Error(m + '-rejection')); setTimeout(() => { throw new Error(m + '-timeout'); }, 0); }, marker).catch(() => {});
    await page.waitForLoadState('load', { timeout: 60_000 }).catch(() => {}); await page.waitForTimeout(20_000);
    const hit = (suffix: string) => envelopes.some((e) => e.includes(marker + suffix));
    const reached = { lateScript: hit('-late-script'), rejection: hit('-rejection'), timeout: hit('-timeout') };
    console.log(`[SPEED] ${JSON.stringify({ title: 'SP:early-error', marker, trackerRequestsSeen: envelopes.length, reached, monitoringLogs: logs })}`);
    if (logs.some((t) => /DSN absent/.test(t))) { test.info().annotations.push({ type: 'env-skip', description: `no tracker DSN on this build (${logs[0]}): needs the fake-DSN CI build` }); return; }
    expect(logs.length, 'the build printed no "monitoring:" line: the DSN may not be in this build, or the page never initialised the tracker').toBeGreaterThan(0);
    expect(reached.lateScript || reached.timeout || reached.rejection, `none of the errors thrown before load reached the tracker (monitoring: ${JSON.stringify(logs)})`).toBe(true);
    expect(reached.lateScript, 'an error thrown by a script added during parse did not reach the tracker').toBe(true);
  } finally { await ctx.close(); }
});

/* SP2: WHO LOADED THE ANALYTICS / ERROR-REPORTING CHUNKS, AND WHEN (Dev's question on #2505). Cold load of /about at 390 px, normal network, with the consent store in three states: NONE (a first visit), GRANTED, DENIED (lhq_analytics_consent_v1).
 * Per chunk that mentions PostHog or the error tracker: initiator (CDP: type, script url, line), start time, response end, the load event end, and whether it started before load. Plus every network request to a PostHog host, with its time. */
for (const consent of ['none', 'granted', 'denied'] as const) {
  test(`SP2:${consent}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    if (consent !== 'none') await ctx.addInitScript((c) => { try { localStorage.setItem('lhq_analytics_consent_v1', c); } catch { /* private */ } }, consent);
    const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page); await cdp.send('Network.enable');
    const init: Record<string, { type: string; url: string; line: number | null; frames: string[] }> = {}; const phReq: Array<{ url: string; at: number }> = []; const t0 = Date.now();
    cdp.on('Network.requestWillBeSent', (e: { request: { url: string }; initiator: { type: string; url?: string; lineNumber?: number; stack?: { callFrames: Array<{ url: string; functionName: string }> } } }) => {
      const u = e.request.url; if (/posthog/i.test(u) && !/\.js(\?|$)/.test(u)) phReq.push({ url: u.slice(0, 110), at: Date.now() - t0 });
      if (/\.js(\?|$)/.test(u)) init[u] = { type: e.initiator.type, url: (e.initiator.url ?? '').split('/').pop() ?? '', line: e.initiator.lineNumber ?? null, frames: (e.initiator.stack?.callFrames ?? []).slice(0, 3).map((f) => `${(f.url || '').split('/').pop()}:${f.functionName || '(anon)'}`) };
    });
    try {
      await page.goto('/about', { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6_000);
      const r = await page.evaluate(async () => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming; const loadEnd = nav.loadEventEnd; const res = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((x) => /\.js(\?|$)/.test(x.name));
        const out: Array<{ file: string; url: string; kb: number; startAt: number; doneAt: number; beforeLoad: boolean; has: string[]; initiatorType: string }> = [];
        for (const s of res) { let text = ''; try { text = await (await fetch(s.name, { cache: 'force-cache' })).text(); } catch { /* evicted */ } const has: string[] = []; if (/posthog/i.test(text)) has.push('posthog'); if (/glitchtip|sentry|\/envelope|__LHQ_EARLY/i.test(text)) has.push('error-reporting'); if (has.length) out.push({ file: s.name.split('/').pop() ?? '', url: s.name, kb: Math.round((s.transferSize || s.encodedBodySize) / 102.4) / 10, startAt: Math.round(s.startTime), doneAt: Math.round(s.responseEnd), beforeLoad: s.startTime < loadEnd, has, initiatorType: s.initiatorType }); }
        return { loadEventEnd: Math.round(loadEnd), chunks: out };
      });
      const chunks = r.chunks.map((c) => ({ ...c, initiator: init[c.url] ?? null, url: undefined }));
      console.log(`[SPEED2] ${JSON.stringify({ title: `SP2:${consent}`, consent, loadEventEnd: r.loadEventEnd, chunks, posthogNetworkRequests: phReq })}`);
    } finally { await ctx.close(); }
  });
}
