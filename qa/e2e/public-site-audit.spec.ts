/* THE SIGNED-OUT AUDIT OF THE LIVE SITE (PM, 2026-12-22): every public page at 390 and 1280, dark and light, as a visitor. READ-ONLY: GET requests only, nothing clicked, nothing typed, no sign-in, no AI.
 * Per cell it prints one line:   [SITEAUDIT] <path> <width> <theme>: {json}
 *   console      console errors and uncaught page errors (text cut to 160 characters)
 *   failed       same-site responses with status >= 400 and requests that failed (url + status / reason)
 *   images       <img> elements that finished loading with no pixels (naturalWidth 0) after the page was scrolled end to end
 *   sideways     documentElement.scrollWidth - innerWidth (anything above 1 is sideways scroll) and up to five elements poking past the right edge
 *   clipped      elements whose text is cut off (overflow hidden / ellipsis and scrollWidth > clientWidth)
 *   cls          the layout-shift total over the load, an 8 s wait and a scroll to the bottom (shifts right after input excluded)
 *   hidden       visible text or links that name a hidden page (calc, journal, scanner, funding, backtest, live tracking), with the surrounding words
 * and once per page (the 1280 dark cell): every internal href on the page (the crawl list), and the raw server HTML checked for the same hidden-page words.
 * A final test GETs each distinct internal href found and prints [SITEAUDIT-LINKS].
 * Env: AUDIT_W (390 | 1280, default both), AUDIT_THEME (dark | light, default both). Asserts nothing: the table is read by a person.
 * WHAT IT CANNOT PROVE: anything behind a sign-in; third-party widgets' own errors beyond what the console reports. */
import { test, type Page } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: measures a deployed site (E2E_BASE_URL) or the runner build (a matrix_* input); the default suite must not run it');

const PAGES = ['/', '/about', '/login', '/forgot-password', '/faq', '/learn', '/disclaimer', '/privacy', '/terms', '/refund', '/upgrade', '/markets', '/news', '/hours', '/econ-calendar', '/playbook', '/arena', '/correlation', '/liq', '/research', '/briefing', '/help', '/changelog', '/security', '/status', '/accessibility'];
const WIDTHS = (process.env.AUDIT_W ? [Number(process.env.AUDIT_W)] : [390, 1280]);
const THEMES = (process.env.AUDIT_THEME ? [process.env.AUDIT_THEME] : ['dark', 'light']) as Array<'dark' | 'light'>;
const HIDDEN_RE = /\b(calculators?|trading journal|journal|setup scanner|scanner|funding|backtest(?:ing|er)?|live[ -]tracking)\b/gi;
const HIDDEN_HREF = /^\/(calc|journal|scanner|funding|backtest|live-tracking)(\/|\?|#|$)/i;
const origin = () => new URL(process.env.E2E_BASE_URL || 'http://localhost:3100').origin;
const hrefs = new Set<string>();

async function measure(page: Page) {
  return page.evaluate(({ hiddenSrc, hiddenHrefSrc }) => {
    const vw = innerWidth; const out: Record<string, unknown> = {};
    out.sideways = { over: document.documentElement.scrollWidth - vw, bodyOver: document.body.scrollWidth - vw };
    const poke: string[] = [];
    for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (poke.length >= 5) break; const r = e.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue; const cs = getComputedStyle(e); if (cs.position === 'fixed' || cs.visibility === 'hidden' || cs.display === 'none') continue; if (r.right > vw + 1 && !e.closest('[aria-hidden="true"]')) { let p: HTMLElement | null = e.parentElement, clipped = false; while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if (o === 'hidden' || o === 'auto' || o === 'scroll' || o === 'clip') { clipped = true; break; } p = p.parentElement; } if (!clipped) poke.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 30)} right=${Math.round(r.right)} "${(e.textContent ?? '').trim().slice(0, 30)}"`); } }
    (out.sideways as Record<string, unknown>).poking = poke;
    const clipped: string[] = [];
    for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (clipped.length >= 6) break; if (e.children.length > 3) continue; const t = (e.innerText ?? '').trim(); if (!t) continue; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue; const cutX = e.scrollWidth > e.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis'); const cutY = cs.overflowY === 'hidden' && e.scrollHeight > e.clientHeight + 2 && /^(p|span|a|h[1-6]|div|li|button|label)$/i.test(e.tagName) && e.clientHeight > 0 && cs.webkitLineClamp === 'none'; if (cutX || cutY) clipped.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 28)} ${cutX ? 'x' : 'y'} ${e.scrollWidth}/${e.clientWidth} "${t.slice(0, 50).replace(/\s+/g, ' ')}"`); }
    out.clipped = clipped;
    const imgs: string[] = []; for (const i of Array.from(document.images)) { const r = i.getBoundingClientRect(); if (i.complete && i.naturalWidth === 0 && (r.width > 0 || i.loading === 'lazy' || i.currentSrc)) imgs.push((i.currentSrc || i.src || '(no src)').slice(0, 120)); } out.images = imgs;
    const hidden: string[] = []; const re = new RegExp(hiddenSrc, 'gi'); const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n: Node | null; while ((n = walker.nextNode())) { const el = (n as Text).parentElement; if (!el || el.closest('script,style,noscript')) continue; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue; const tx = (n.nodeValue ?? '').replace(/\s+/g, ' '); let m: RegExpExecArray | null; re.lastIndex = 0; while ((m = re.exec(tx))) { hidden.push(`"${tx.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).trim()}" in ${el.tagName.toLowerCase()}`); if (hidden.length >= 8) break; } if (hidden.length >= 8) break; }
    out.hiddenText = hidden;
    const hre = new RegExp(hiddenHrefSrc, 'i'); out.hiddenLinks = Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href') ?? '').filter((h) => hre.test(h)).slice(0, 8);
    out.hrefs = Array.from(new Set(Array.from(document.querySelectorAll('a[href]')).map((a) => (a as HTMLAnchorElement).href).filter((h) => h.startsWith(location.origin)).map((h) => h.split('#')[0])));
    return out;
  }, { hiddenSrc: HIDDEN_RE.source, hiddenHrefSrc: HIDDEN_HREF.source });
}

test.describe.configure({ mode: 'parallel' });
for (const theme of THEMES) for (const width of WIDTHS) for (const path of PAGES) {
  test(`SA ${path} ${width} ${theme}`, async ({ browser }) => {
    test.setTimeout(150_000);
    const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: theme });
    await ctx.addInitScript((s) => { try { localStorage.setItem('theme', s); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } (window as unknown as { __cls: number }).__cls = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ } }, theme);
    const page = await ctx.newPage(); const consoleErr: string[] = []; const failed: string[] = []; const o = origin();
    page.on('console', (m) => { if (m.type() === 'error') consoleErr.push(`${m.text().slice(0, 160)}${m.location()?.url ? ' @' + m.location().url.slice(0, 80) : ''}`); });
    page.on('pageerror', (e) => consoleErr.push(`PAGEERROR ${String(e.message).slice(0, 160)}`));
    page.on('requestfailed', (r) => { const u = r.url(); if (!/^data:/.test(u)) failed.push(`${r.failure()?.errorText ?? 'failed'} ${u.slice(0, 120)}`); });
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url().slice(0, 120)}`); });
    try {
      const resp = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); const status = resp?.status() ?? 0;
      await page.waitForTimeout(8000);
      await page.evaluate(async () => { const h = document.documentElement.scrollHeight; for (let y = 0; y < h; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, h); await new Promise((r) => setTimeout(r, 1200)); scrollTo(0, 0); await new Promise((r) => setTimeout(r, 800)); });
      const m = await measure(page); const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
      for (const h of (m.hrefs as string[])) hrefs.add(h);
      const row = { status, finalUrl: page.url().replace(o, ''), console: consoleErr.slice(0, 6), failed: Array.from(new Set(failed)).slice(0, 8), images: m.images, sideways: m.sideways, clipped: m.clipped, cls: Math.round(cls * 1000) / 1000, hiddenText: m.hiddenText, hiddenLinks: m.hiddenLinks, nHrefs: (m.hrefs as string[]).length, title: (await page.title()).slice(0, 80) };
      console.log(`[SITEAUDIT] ${path} ${width} ${theme}: ${JSON.stringify(row)}`);
      if (width === 1280 && theme === 'dark') {
        const html = await (await page.request.get(path)).text(); const stripped = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' '); const hits: string[] = []; const re = new RegExp(HIDDEN_RE.source, 'gi'); let mm: RegExpExecArray | null; while ((mm = re.exec(stripped)) && hits.length < 8) hits.push(stripped.slice(Math.max(0, mm.index - 30), mm.index + mm[0].length + 30).replace(/\s+/g, ' ').trim());
        const scripts = (html.match(/<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi) ?? []).join(' '); const meta = (html.match(/<meta[^>]+(?:description|og:title|og:description)[^>]+>/gi) ?? []).join(' '); const inMeta = (meta + ' ' + scripts).match(new RegExp(HIDDEN_RE.source, 'gi')) ?? [];
        console.log(`[SITEAUDIT-RAW] ${path}: ${JSON.stringify({ serverHtmlHits: hits, inMetaOrJsonLd: inMeta.slice(0, 5) })}`);
      }
    } finally { await ctx.close().catch(() => {}); }
  });
}

test('SA-links every internal href found is answered (GET)', async ({ request }) => {
  test.setTimeout(240_000);
  const o = origin(); const seeds = PAGES.map((p) => o + p);
  const html = await Promise.all(seeds.map(async (u) => { try { return await (await request.get(u, { timeout: 30_000 })).text(); } catch { return ''; } }));
  const found = new Set<string>(seeds); for (const h of html) for (const m of h.matchAll(/href="(\/[^"#?]*)(?:\?[^"#]*)?"/g)) found.add(o + m[1]);
  const rows: string[] = []; const list = Array.from(found).filter((u) => !/\.(png|jpg|jpeg|svg|webp|ico|css|js|woff2?|xml|txt|json)$/i.test(u) && !u.includes('/_next/'));
  for (const u of list) { try { const r = await request.get(u, { timeout: 30_000, maxRedirects: 0 }); const s = r.status(); if (s >= 300) rows.push(`${s} ${u.replace(o, '')}${r.headers()['location'] ? ' -> ' + String(r.headers()['location']).replace(o, '') : ''}`); } catch (e) { rows.push(`ERR ${u.replace(o, '')} ${String(e).slice(0, 60)}`); } }
  console.log(`[SITEAUDIT-LINKS] checked ${list.length} distinct internal hrefs (server HTML of ${seeds.length} pages); not 2xx: ${JSON.stringify(rows)}`);
});
