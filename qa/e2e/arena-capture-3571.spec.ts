/* QA CAPTURES for Dev (PM, 26 Dec, #3571): two next-release rows that cannot be settled from the code. Dispatch-only (QA_SWEEP), project desktop. Nothing is asserted: it PRINTS.
 *   [CAPK7] form sign-in with storage that refuses sb-* writes, and the same with normal storage as the control: page errors, console errors, how often window.turnstile.render is called (container ids), the token callbacks,
 *           and a timeline of what is on the page (email field, "Use password instead", password field, the error text) from the load to Enter and after it.
 *   [CAPRU] the Arena at 390 in Russian, Pro, a real open-interest answer (+0.42 percent, 15m): every layout-shift entry (time, value, sources) and the small line (items: offsetTop, width; clientWidth) at the end of the load and at the
 *           moment it first has two rows. */
import { test } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext, gotoSignedIn, FIXTURES } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { newContext, signInThroughTheForm } from './_clock3530';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');
test.describe.configure({ retries: 0 });

for (const refuse of [true, false]) {
  test(`CAPK7 form sign-in, storage ${refuse ? 'REFUSES sb-* writes' : 'normal (control)'}`, async ({ browser }, ti) => {
    test.skip(ti.project.name !== 'desktop', 'one viewport');
    test.setTimeout(240_000);
    const ctx = await newContext(browser, refuse ? () => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k: string, v: string) { if (String(k).startsWith('sb-')) throw new DOMException('QuotaExceededError', 'QuotaExceededError'); return set.call(this, k, v); }; } : undefined);
    const label = refuse ? 'refused' : 'normal';
    try {
      /* the same stub as K7, with the render calls and callbacks COUNTED */
      await ctx.route(/challenges\.cloudflare\.com/, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: `(function(){var n=0;window.__ts={renders:[],callbacks:0,resets:0,removes:0};window.turnstile={render:function(el,o){var id=(typeof el==='string'?el:(el&&el.id)||'?');window.__ts.renders.push(id+'@'+Math.round(performance.now()));setTimeout(function(){try{window.__ts.callbacks++;o.callback&&o.callback('qa-captcha-token')}catch(e){}},30);return 'w'+(n++)},reset:function(){window.__ts.resets++},remove:function(){window.__ts.removes++},getResponse:function(){return 'qa-captcha-token'},isExpired:function(){return false},execute:function(){}};var cb=new URL(document.currentScript.src).searchParams.get('onload');if(cb&&window[cb])window[cb]();})();` }));
      const page = await ctx.newPage(); const errs: string[] = []; const cons: string[] = [];
      page.on('pageerror', (e) => errs.push(String(e).slice(0, 160))); page.on('console', (m) => { if (m.type() === 'error') cons.push(m.text().slice(0, 160)); });
      await page.addInitScript(() => {
        const w = window as unknown as { __tl: string[] }; w.__tl = []; let last = '';
        const snap = () => { const q = (s: string) => !!document.querySelector(s); const err = (document.querySelector('[role=alert], .form-error, .auth-error') as HTMLElement | null)?.innerText?.slice(0, 60) ?? ''; const s = `email=${q('[data-testid="login-email"]')} pwBtn=${[...document.querySelectorAll('button')].some((b) => /use password instead/i.test(b.textContent || ''))} pw=${q('input[type=password]')} err=${err ? JSON.stringify(err) : '-'}`; if (s !== last) { last = s; w.__tl.push(`${Math.round(performance.now())}ms ${s}`); } };
        const start = () => { snap(); new MutationObserver(snap).observe(document.documentElement, { childList: true, subtree: true, characterData: true }); };
        if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
      });
      await page.goto('/login', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="login-email"]', { state: 'visible', timeout: 40_000 }).catch(() => console.log(`[CAPK7] ${label}: the email field never showed`));
      await page.getByText('Use password instead', { exact: true }).click({ timeout: 15_000 }).catch(() => console.log(`[CAPK7] ${label}: no "Use password instead"`));
      await page.fill('[data-testid="login-email"]', FIXTURES.aEmail).catch(() => {}); await page.fill('input[type=password]', FIXTURES.aPassword).catch(() => {});
      await page.waitForTimeout(1500);
      const before = await page.evaluate(() => (window as unknown as { __ts?: { renders: string[]; callbacks: number } }).__ts ?? null);
      await page.evaluate(() => { (window as unknown as { __tl: string[] }).__tl.push(`${Math.round(performance.now())}ms ---- Enter pressed ----`); });
      await page.press('input[type=password]', 'Enter').catch(() => {});
      await page.waitForTimeout(6000);
      const after = await page.evaluate(() => ({ ts: (window as unknown as { __ts?: unknown }).__ts ?? null, tl: (window as unknown as { __tl: string[] }).__tl, url: location.pathname }));
      console.log(`[CAPK7] ${label}: url after ${after.url}; render calls before Enter ${JSON.stringify(before)}; at the end ${JSON.stringify(after.ts)}`);
      console.log(`[CAPK7] ${label}: page errors ${JSON.stringify(errs)}; console errors ${JSON.stringify(cons.slice(0, 8))}`);
      console.log(`[CAPK7] ${label}: timeline\n  ${after.tl.join('\n  ')}`);
    } finally { await ctx.close().catch(() => {}); }
  });
}

test('CAPRU Arena 390 Russian, Pro, real OI +0.42 percent 15m', async ({ browser }, ti) => {
  test.skip(ti.project.name !== 'desktop', 'sets its own viewport');
  test.setTimeout(240_000);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'ru'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  await ctx.addInitScript(() => {
    const w = window as unknown as { __ls: unknown[]; __rows: unknown[] }; w.__ls = []; w.__rows = [];
    const d = (n: Element | null) => (n ? `${n.nodeName.toLowerCase()}${n.id ? '#' + n.id : ''}${typeof (n as HTMLElement).className === 'string' && (n as HTMLElement).className ? '.' + (n as HTMLElement).className.trim().split(/\s+/).slice(0, 3).join('.') : ''}${n.getAttribute('data-arena-part') ? '[part=' + n.getAttribute('data-arena-part') + ']' : ''}` : 'removed');
    const r = (x: DOMRectReadOnly) => `${Math.round(x.x)},${Math.round(x.y)} ${Math.round(x.width)}x${Math.round(x.height)}`;
    try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ startTime: number; value: number; hadRecentInput: boolean; sources: Array<{ node: Element | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }> }>) w.__ls.push({ t: Math.round(e.startTime), v: Number(e.value.toFixed(4)), input: e.hadRecentInput, src: (e.sources || []).slice(0, 5).map((s) => `${d(s.node)} ${r(s.previousRect)} -> ${r(s.currentRect)}`) }); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ }
    const snap = (why: string) => { const strip = document.querySelector('[data-testid="market-strip"]') as HTMLElement | null; if (!strip) return; const items = ([...strip.querySelectorAll('.cms-strip-item')] as HTMLElement[]).filter((i) => i.getBoundingClientRect().width > 0).map((i) => ({ txt: i.innerText.replace(/\s+/g, ' ').slice(0, 24), top: i.offsetTop, w: Math.round(i.getBoundingClientRect().width) })); const part = document.querySelector('[data-arena-part="market-strip"]') as HTMLElement | null; w.__rows.push({ why, t: Math.round(performance.now()), cw: strip.clientWidth, sh: Math.round((part ?? strip).getBoundingClientRect().height), items }); };
    let two = false; const tick = () => { const part = document.querySelector('[data-arena-part="market-strip"]') as HTMLElement | null; const h = part ? part.getBoundingClientRect().height : 0; if (!two && h > 24) { two = true; snap('first time two rows'); } requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    (w as unknown as { __snap: typeof snap }).__snap = snap;
  });
  /* #3632: WHAT THE VERDICT ROW HOLDS EVERY FRAME for the first 5 s: its height, and the text and width of each cell whenever the height changes (which cell makes the row two lines, and what it says then) */
  await ctx.addInitScript(() => {
    const w = window as unknown as { __vr: string[] }; w.__vr = []; let last = -1; const t0 = performance.now();
    const loop = () => { const row = document.querySelector('[data-arena-part="verdict-row"]') as HTMLElement | null; if (row) { const h = Math.round(row.getBoundingClientRect().height); if (h !== last) { last = h; const cells = ([...row.querySelectorAll('[data-verdict]')] as HTMLElement[]).map((c) => { const lab = c.querySelector('.arena-verdict-label-full, .arena-verdict-label') as HTMLElement | null; const val = c.querySelector('.arena-verdict-text') as HTMLElement | null; const q = c.getBoundingClientRect(); return (c.getAttribute('data-verdict') || '?') + ':' + Math.round(q.width) + 'x' + Math.round(q.height) + ' "' + (lab?.innerText || '').trim().slice(0, 18) + '" "' + (val?.innerText || '').trim().slice(0, 28) + '" short=' + (val?.getAttribute('data-short') ?? (c as HTMLElement).dataset.short ?? ''); }); w.__vr.push(Math.round(performance.now() - t0) + 'ms row ' + h + ' px: ' + cells.join(' | ')); } } if (performance.now() - t0 < 5000) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  try {
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    await page.route(/\/api\/proxy\?type=oi-hist/, async (route) => { const u = new URL(route.request().url()); const period = u.searchParams.get('period') || '5m'; const limit = Number(u.searchParams.get('limit') || 4); const step = ({ '5m': 5, '15m': 15, '30m': 30, '1h': 60, '4h': 240, '1d': 1440 } as Record<string, number>)[period] * 60_000; const now = Date.now() - 30_000; const rows = Array.from({ length: limit }, (_, i) => { const frac = limit === 1 ? 1 : i / (limit - 1); const v = 1e9 * (1 + 0.0042 * frac); return { symbol: u.searchParams.get('symbol'), sumOpenInterest: String(v / 70000), sumOpenInterestValue: String(v), timestamp: now - (limit - 1 - i) * step }; }); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }); });
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
    await page.locator('[data-arena-part="verdict-row"]').first().waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(8000);
    await page.evaluate(() => (window as unknown as { __snap: (s: string) => void }).__snap('end of the load'));
    const m = await page.evaluate(() => ({ ls: (window as unknown as { __ls: unknown[] }).__ls, rows: (window as unknown as { __rows: unknown[] }).__rows }));
    const total = (m.ls as Array<{ v: number; input: boolean }>).filter((s) => !s.input).reduce((a, s) => a + s.v, 0);
    { const vr = await page.evaluate(() => (window as unknown as { __vr: string[] }).__vr); for (const l of vr) console.log(`[CAPVR] ${l}`); }
    console.log(`[CAPRU] layout-shift sum ${total.toFixed(3)}; entries ${m.ls.length}`);
    for (const e of m.ls as Array<{ t: number; v: number; src: string[] }>) console.log(`[CAPRU] shift t=${e.t}ms v=${e.v} sources: ${JSON.stringify(e.src)}`);
    for (const r of m.rows as Array<Record<string, unknown>>) console.log(`[CAPRU] small line ${JSON.stringify(r)}`);
  } finally { await ctx.close().catch(() => {}); }
});

test('CAPRU2 Arena 390 Russian, Pro: which element appears above the verdict row and goes again', async ({ browser }, ti) => {
  test.skip(ti.project.name !== 'desktop', 'sets its own viewport');
  test.setTimeout(240_000);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'ru'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  await ctx.addInitScript(() => {
    const w = window as unknown as { __ev: string[] }; w.__ev = [];
    const d = (n: Element) => `${n.nodeName.toLowerCase()}${n.id ? '#' + n.id : ''}${typeof (n as HTMLElement).className === 'string' && (n as HTMLElement).className ? '.' + (n as HTMLElement).className.trim().split(/\s+/).slice(0, 3).join('.') : ''}${n.getAttribute('data-arena-part') ? '[part=' + n.getAttribute('data-arena-part') + ']' : ''}${n.getAttribute('data-testid') ? '[testid=' + n.getAttribute('data-testid') + ']' : ''}`;
    const rec = (kind: string, n: Node) => { if (n.nodeType !== 1) return; const e = n as HTMLElement; const r = e.getBoundingClientRect(); if (kind === 'added' && (r.height < 20 || r.width < 60)) return; w.__ev.push(`${Math.round(performance.now())}ms ${kind} ${d(e)} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)} "${(e.innerText || '').replace(/\s+/g, ' ').slice(0, 50)}"`); };
    const start = () => new MutationObserver((ms) => { for (const m of ms) { m.addedNodes.forEach((n) => rec('added', n)); m.removedNodes.forEach((n) => { if (n.nodeType === 1) { const e = n as HTMLElement; if ((e.innerText || '').length > 0 && !/^(script|style|link|meta)$/i.test(e.nodeName)) w.__ev.push(`${Math.round(performance.now())}ms removed ${d(e)} "${(e.innerText || '').replace(/\s+/g, ' ').slice(0, 50)}"`); } }); } }).observe(document.documentElement, { childList: true, subtree: true });
    if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
    const tops: string[] = (w as unknown as { __tops: string[] }).__tops = []; let last = '';
    const tick = () => { const g = (s: string) => { const e = document.querySelector(s) as HTMLElement | null; return e ? Math.round(e.getBoundingClientRect().top) : -1; }; const s = `coin-picker ${g('[data-arena-part="coin-picker"]')} verdict-row ${g('[data-arena-part="verdict-row"]')} strip ${g('[data-arena-part="market-strip"]')} chart ${g('[data-arena-part="chart"]')}`; if (s !== last) { last = s; tops.push(`${Math.round(performance.now())}ms ${s}`); } if (!(w as unknown as { __who?: string }).__who && g('[data-arena-part="market-strip"]') > 190) { const hits = ([...document.querySelectorAll('body *')] as HTMLElement[]).filter((e) => { const r = e.getBoundingClientRect(); return r.top >= 140 && r.top <= 200 && r.height >= 20 && r.height <= 80 && r.width >= 100 && r.top + r.height <= 260; }).slice(0, 14).map((e) => `${d(e)} top=${Math.round(e.getBoundingClientRect().top)} h=${Math.round(e.getBoundingClientRect().height)} "${(e.innerText || '').replace(/\s+/g, ' ').slice(0, 50)}"`); (w as unknown as { __who: string }).__who = hits.join(' || '); } if (performance.now() < 6000) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  });
  try {
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
    await page.waitForTimeout(9000);
    const m = await page.evaluate(() => ({ who: (window as unknown as { __who?: string }).__who ?? 'none', ev: (window as unknown as { __ev: string[] }).__ev.filter((x) => !/^\d+ms added (div|span|button|canvas)\.?\S*\s\S+ \d+,\d+ \d+x\d+ ""/.test(x)).slice(0, 60), tops: (window as unknown as { __tops: string[] }).__tops }));
    console.log(`[CAPRU2] elements at y 140-200 while the strip was pushed down: ${m.who}`);
    console.log(`[CAPRU2] block tops over time:\n  ${m.tops.join('\n  ')}`);
    console.log(`[CAPRU2] big nodes added / text nodes removed (first 60):\n  ${m.ev.join('\n  ')}`);
  } finally { await ctx.close().catch(() => {}); }
});
