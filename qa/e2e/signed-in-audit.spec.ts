/* THE SIGNED-IN AUDIT (PM, 2026-12-22): the pages a customer lives in, as the Pro fixture (A) and the Free fixture (B), at 390 and 1280, dark and light, on the RUNNER BUILD (local database, AI stubbed, a synthetic live exchange feed so the feed chip is not the thing measured).
 * Per cell one line:   [SIAUDIT] <who> <path> <width> <theme>: {json}
 *   console / failed / images / sideways / clipped / cls   as in public-site-audit.spec.ts
 *   hiddenText / hiddenLinks   visible text or links naming a hidden page (calculators, journal, scanner, backtest, live tracking; hrefs also /funding)
 *   locks   the visible text of anything that talks about a plan: upgrade, unlock, locked, Pro only, free plan, trial. Read by a person: a Pro account must show none that says it is locked; a Free account must show the lock where Pro content is, with wording that fits.
 * Env: AUDIT_W (390 | 1280), AUDIT_THEME (dark | light), AUDIT_WHO (a | b); each empty = both. Gated by QA_SWEEP (dispatch with a matrix_* input set) so the default suite never runs it.
 * Read-only: nothing is clicked or typed. The app writes only what a visit writes to the fixture's own rows (timezone sync, default mutes), on the throwaway local database. */
import { test } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only sweep (set a matrix_* input on local-db-e2e.yml)');

const PAGES = ['/dashboard', '/arena', '/alerts', '/settings', '/upgrade', '/briefing', '/news', '/liq', '/markets'];
const WIDTHS = process.env.AUDIT_W ? [Number(process.env.AUDIT_W)] : [390, 1280];
const THEMES = (process.env.AUDIT_THEME ? [process.env.AUDIT_THEME] : ['dark', 'light']) as Array<'dark' | 'light'>;
const WHOS = (process.env.AUDIT_WHO ? [process.env.AUDIT_WHO] : ['a', 'b']) as Array<'a' | 'b'>;
const HIDDEN_RE = /\b(calculators?|trading journal|journal|setup scanner|scanner|backtest(?:ing|er)?|live[ -]tracking)\b/gi;
const HIDDEN_HREF = /^\/(calc|journal|scanner|funding|backtest|live-tracking)(\/|\?|#|$)/i;
const LOCK_RE = /\b(upgrade|unlock(?:s|ed)?|locked|pro only|pro plan|free plan|trial|requires pro|go pro|pro feature)\b/i;

async function measure(page: import('@playwright/test').Page) {
  return page.evaluate(({ hiddenSrc, hiddenHrefSrc, lockSrc }) => {
    const vw = innerWidth; const out: Record<string, unknown> = {};
    out.sideways = { over: document.documentElement.scrollWidth - vw, bodyOver: document.body.scrollWidth - vw };
    const poke: string[] = [];
    for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (poke.length >= 5) break; const r = e.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue; const cs = getComputedStyle(e); if (cs.position === 'fixed' || cs.visibility === 'hidden' || cs.display === 'none') continue; if (r.right > vw + 1 && !e.closest('[aria-hidden="true"]')) { let p: HTMLElement | null = e.parentElement, clipped = false; while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if (o === 'hidden' || o === 'auto' || o === 'scroll' || o === 'clip') { clipped = true; break; } p = p.parentElement; } if (!clipped) poke.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 30)} right=${Math.round(r.right)} "${(e.textContent ?? '').trim().slice(0, 30)}"`); } }
    (out.sideways as Record<string, unknown>).poking = poke;
    const clipped: string[] = [];
    for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { if (clipped.length >= 8) break; if (e.children.length > 3) continue; const t = (e.innerText ?? '').trim(); if (!t) continue; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue; const cutX = e.scrollWidth > e.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis'); const cutY = cs.overflowY === 'hidden' && e.scrollHeight > e.clientHeight + 2 && /^(p|span|a|h[1-6]|div|li|button|label)$/i.test(e.tagName) && e.clientHeight > 0 && cs.webkitLineClamp === 'none'; if (cutX || cutY) clipped.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 28)} ${cutX ? 'x' : 'y'} ${e.scrollWidth}/${e.clientWidth} "${t.slice(0, 50).replace(/\s+/g, ' ')}"`); }
    out.clipped = clipped;
    const imgs: string[] = []; for (const i of Array.from(document.images)) { const r = i.getBoundingClientRect(); if (i.complete && i.naturalWidth === 0 && (r.width > 0 || i.loading === 'lazy' || i.currentSrc)) imgs.push((i.currentSrc || i.src || '(no src)').slice(0, 120)); } out.images = imgs;
    const scan = (srcRe: string, cap: number) => { const found: string[] = []; const re = new RegExp(srcRe, 'gi'); const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n: Node | null; while ((n = walker.nextNode())) { const el = (n as Text).parentElement; if (!el || el.closest('script,style,noscript')) continue; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue; const r = el.getBoundingClientRect(); if (r.width === 0 && r.height === 0) continue; const tx = (n.nodeValue ?? '').replace(/\s+/g, ' ').trim(); if (!tx) continue; re.lastIndex = 0; const m = re.exec(tx); if (m) { found.push(`"${tx.slice(Math.max(0, m.index - 40), m.index + m[0].length + 50)}" in ${el.tagName.toLowerCase()}${el.closest('button,a') ? ' (control)' : ''}`); if (found.length >= cap) break; } } return found; };
    out.hiddenText = scan(hiddenSrc, 8); out.locks = Array.from(new Set(scan(lockSrc, 14)));
    const hre = new RegExp(hiddenHrefSrc, 'i'); out.hiddenLinks = Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href') ?? '').filter((h) => hre.test(h)).slice(0, 8);
    return out;
  }, { hiddenSrc: HIDDEN_RE.source, hiddenHrefSrc: HIDDEN_HREF.source, lockSrc: LOCK_RE.source });
}

test.describe.configure({ mode: 'parallel' });
for (const who of WHOS) for (const theme of THEMES) for (const width of WIDTHS) for (const path of PAGES) {
  test(`SI ${who} ${path} ${width} ${theme}`, async ({ browser }) => {
    test.setTimeout(150_000);
    const ctx = await signedInContext(browser, who, { viewport: { width, height: width < 500 ? 844 : 900 }, theme });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } (window as unknown as { __cls: number }).__cls = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as Array<{ value: number; hadRecentInput: boolean }>) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* old engine */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    const consoleErr: string[] = []; const failed: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErr.push(`${m.text().slice(0, 160)}${m.location()?.url ? ' @' + m.location().url.slice(0, 80) : ''}`); });
    page.on('pageerror', (e) => consoleErr.push(`PAGEERROR ${String(e.message).slice(0, 160)}`));
    page.on('requestfailed', (r) => { const u = r.url(); if (!/^data:/.test(u)) failed.push(`${r.failure()?.errorText ?? 'failed'} ${u.slice(0, 120)}`); });
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url().slice(0, 120)}`); });
    try {
      await gotoSignedIn(page, path); await page.waitForTimeout(9000);
      await page.evaluate(async () => { const h = document.documentElement.scrollHeight; for (let y = 0; y < h; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, h); await new Promise((r) => setTimeout(r, 1200)); scrollTo(0, 0); await new Promise((r) => setTimeout(r, 800)); });
      const m = await measure(page); const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
      const row = { finalUrl: new URL(page.url()).pathname + new URL(page.url()).search.slice(0, 30), console: consoleErr.slice(0, 6), failed: Array.from(new Set(failed)).slice(0, 8), images: m.images, sideways: m.sideways, clipped: m.clipped, cls: Math.round(cls * 1000) / 1000, hiddenText: m.hiddenText, hiddenLinks: m.hiddenLinks, locks: m.locks, title: (await page.title()).slice(0, 60) };
      console.log(`[SIAUDIT] ${who} ${path} ${width} ${theme}: ${JSON.stringify(row)}`);
    } finally { await ctx.close().catch(() => {}); }
  });
}
