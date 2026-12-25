/* THE WHOLE-SITE PAGE SWEEP, SHARED PART (the spec files site-sweep-<group>.spec.ts hold the tests; PM list): every page, in every state that matters, in ONE table. READ-ONLY: GET requests, nothing typed, nothing clicked, no AI, no payment. DISPATCH-ONLY (needs E2E_BASE_URL); the signed-in groups also need the
 * fixture accounts and so run on a runner build, never on production.
 *
 * ONE LINE PER CELL, the table is these lines:   [SWEEP] <page>|<state>|<result>      result = "pass" or "finding: <what>; <what>"
 *   state = <who> <width> <theme> <language>      who: out (signed out), free (fixture B), pro (fixture A)
 * ONE SPEC FILE PER GROUP, so a dispatch names it:  -f spec=site-sweep-<group>  (the workflow takes a file-name substring, nothing else, and passes no env)
 *   site-sweep-public    the public pages signed out: /, /about, /accessibility, /changelog, /contact, /disclaimer, /faq, /forgot-password, /help, /learn, one learn term, /login, /offline, /privacy, /refund, /reset-password, /security, /status, /terms, /upgrade
 *   site-sweep-app-out   the app pages signed out: /alerts, /arena, /briefing, /correlation, /dashboard, /econ-calendar, /hours, /liq, /markets, /news, /playbook, /research, /settings
 *   site-sweep-app-free  the same app pages as the Free fixture (B)     site-sweep-app-pro  the same as the Pro fixture (A)     (skip when the sign-in fixtures are absent)
 *   site-sweep-intl      /, /ko, /zh, /ru at 390 (the language in the path), dark and light, plus /arena /news /alerts /upgrade /terms in ko, zh, ru at 390 through the language cookie
 *   site-sweep-hidden    /journal, /scanner, /calc, /funding, /backtest, /live-tracking: ONLY that each redirects (307 to /dashboard) and that nothing links to them (the pages a visitor and the sitemap show)
 *   site-sweep-ops       /ops and /admin as a normal (Free) account are turned away (skips without the fixtures)
 * WIDTHS 390, 768, 1280 in dark, and 390 in light. Optional env, none needed: SWEEP_W (one width), SWEEP_SHARD=i/n (a share of a group's pages), SWEEP_RUN=1 (run outside the workflows named above).
 * CHECKS per cell: served 200 or an INTENDED redirect (a sign-in step for a signed-out app page); no console error; no failed request of our own (same-site status >= 400, or a request that failed); no raw label key (WORD_WORD_WORD), "undefined", "NaN" or
 *   "[object Object]" in the visible text; no sideways scroll; nothing covered by a fixed bottom bar at the end of the page; nothing still loading after 15 s (skeleton, busy marker, progress bar); on a translated page no English sentence beyond the
 *   KNOWN list below; every internal link of the page answers (one GET per distinct address per run); no link to a hidden page.
 * REUSE, so the cells are not measured twice: the picture-level measures (images that did not load, clipped text, layout shift, the crawl of every href) stay in public-site-audit.spec.ts (signed out, 390 and 1280, dark and light, the public pages), the
 *   accessibility cells in audit-a11y.spec.ts, the Arena matrix in audit-matrix / audit-cells, and the release live check (release-live-check-2612) keeps the five-pages-by-four-languages cells of its SW group; this spec keeps the cells they do not have
 *   (768, Free and Pro, the other pages, the raw-key and NaN text checks, the bottom bar, the 15 s loading wait, the English leftovers, the link answers, the hidden pages). Where a cell is also in one of them the same fact is simply measured twice.
 * WHAT IT CANNOT PROVE: how a page LOOKS (colour, spacing: by eye, in the pictures), a screen reader, anything behind a purchase, the Ops pages' content. A pass is "none of the checks above fired", not "correct". */
import { expect, type Browser, type BrowserContext, type Page, type APIRequestContext } from '@playwright/test';

/** The sweep runs only where it is meant to: against a deployed site (E2E_BASE_URL), in the local-database workflow (its name is in GITHUB_WORKFLOW), or when asked (SWEEP_RUN=1). In the default suite every sweep file skips. */
export const SWEEP_ON = !!process.env.E2E_BASE_URL || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.SWEEP_RUN === '1';
export const SWEEP_SKIP_REASON = 'dispatch-only: the page sweep runs against a deployed site (E2E_BASE_URL) or in the local-database workflow; the default suite must not run it';
/** the address the run is served at, set by each file from the project's baseURL before its tests */
export const setOrigin = (baseURL: string | undefined) => { ORIGIN = new URL(baseURL ?? 'http://localhost:3000').origin; };
export const TAG = '[SWEEP]';
const ONLY_W = process.env.SWEEP_W ? Number(process.env.SWEEP_W) : null;
const [SHARD_I, SHARD_N] = (process.env.SWEEP_SHARD ?? '1/1').split('/').map(Number);
const shard = <T,>(items: readonly T[]): T[] => items.filter((_, i) => i % SHARD_N === SHARD_I - 1);

export const PUBLIC = ['/', '/about', '/accessibility', '/changelog', '/contact', '/disclaimer', '/faq', '/forgot-password', '/help', '/learn', '/learn/*term', '/login', '/offline', '/privacy', '/refund', '/reset-password', '/security', '/status', '/terms', '/upgrade'] as const;
export const APP = ['/alerts', '/arena', '/briefing', '/correlation', '/dashboard', '/econ-calendar', '/hours', '/liq', '/markets', '/news', '/playbook', '/research', '/settings'] as const;
export const HIDDEN = ['/journal', '/scanner', '/calc', '/funding', '/backtest', '/live-tracking'] as const;
export const HIDDEN_HREF = /^(?:https?:\/\/[^/]+)?\/(calc|journal|scanner|funding|backtest|live-tracking)(\/|\?|#|$)/i;
/** a signed-out visit to these pages is sent to the sign-in step on purpose */
const SIGN_IN_STEP = new Set<string>(['/settings', '/alerts']);
export const CELLS: Array<[number, number, 'dark' | 'light']> = [[390, 844, 'dark'], [768, 1024, 'dark'], [1280, 800, 'dark'], [390, 844, 'light']];
export const cellsToRun = () => CELLS.filter(([w]) => ONLY_W === null || w === ONLY_W);
/** English that is allowed on a translated page: names of products and venues, tickers, units, the legal strings that name the processor (OWNER-RULES 5) and the brand. Matched against a whole line. */
const KNOWN_ENGLISH = /^(?:.*\b(?:Liquidity ?HQ|Hyperliquid|Binance|Bybit|OKX|Coinglass|CoinGecko|Whop|Telegram|TradingView|Supabase|Render|Cloudflare|BTC|ETH|SOL|USDT|USD|API|AI|EMA|RSI|SMA|MACD|VWAP|CVD|OI|PnL|R:R|SL|TP|FVG|BOS|CHoCH|v20\d\d\.\d\d\.\d\d)\b.*)$/;

let ORIGIN = '';
const origin = () => ORIGIN;
const linkAnswers = new Map<string, string>();

export async function visitor(browser: Browser, o: { w: number; h: number; theme: 'dark' | 'light'; lang?: string }): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport: { width: o.w, height: o.h }, colorScheme: o.theme, ...(o.w < 600 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([th, l]) => { try { localStorage.setItem('theme', th); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, [o.theme, o.lang ?? 'en']);
  if (o.lang && o.lang !== 'en') await ctx.addCookies([{ name: 'lhq_lang', value: o.lang, url: ORIGIN }]);
  return ctx;
}
export async function signedIn(browser: Browser, who: 'a' | 'b', o: { w: number; h: number; theme: 'dark' | 'light' }): Promise<BrowserContext> {
  const auth = await import('./_auth');   // lazily: importing it on a site without fixtures refuses to load (it would stop the signed-out groups too)
  return auth.signedInContext(browser, who, { viewport: { width: o.w, height: o.h }, theme: o.theme });
}

interface Measured { text: string; over: number; coveredBy: number; loading: string[]; hrefs: string[]; english: string[] }
async function measure(page: Page, lang: string): Promise<Measured> {
  return page.evaluate((language) => {
    const vw = innerWidth; const text = (document.body.innerText ?? '');
    scrollTo(0, document.documentElement.scrollHeight);
    /* a fixed bar at the bottom: the last real content must end above its top edge */
    const bars = (Array.from(document.querySelectorAll('body *')) as HTMLElement[]).filter((e) => { const cs = getComputedStyle(e); if (cs.position !== 'fixed' && cs.position !== 'sticky') return false; const r = e.getBoundingClientRect(); return r.height > 24 && r.height < 140 && r.width > vw * 0.6 && Math.abs(r.bottom - innerHeight) < 3 && cs.visibility !== 'hidden' && cs.display !== 'none'; });
    const barTop = bars.length ? Math.min(...bars.map((b) => b.getBoundingClientRect().top)) : Infinity;
    const lastContent = (Array.from(document.querySelectorAll('main, [role="main"], body')) as HTMLElement[])[0];
    let lastBottom = 0; if (lastContent) for (const e of Array.from(lastContent.querySelectorAll('*')) as HTMLElement[]) { if (bars.some((b) => b.contains(e) || e.contains(b))) continue; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); if (r.height === 0 || r.width === 0 || cs.visibility === 'hidden' || cs.position === 'fixed') continue; if ((e.textContent ?? '').trim() === '' && e.children.length === 0) continue; lastBottom = Math.max(lastBottom, r.bottom); }
    const coveredBy = barTop === Infinity ? 0 : Math.round(lastBottom - barTop);
    const loading = Array.from(document.querySelectorAll('[aria-busy="true"], [role="progressbar"], .skeleton, [class*="skeleton"], [class*="Skeleton"], [data-loading="true"]')).filter((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).slice(0, 4).map((e) => `${e.tagName.toLowerCase()}${(e as HTMLElement).className ? '.' + String((e as HTMLElement).className).split(' ')[0] : ''}`);
    const hrefs = Array.from(new Set(Array.from(document.querySelectorAll('a[href]')).map((a) => (a as HTMLAnchorElement).href).filter((h) => h.startsWith(location.origin)).map((h) => h.split('#')[0])));
    const english: string[] = [];
    if (language !== 'en') for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) { const words = line.match(/[A-Za-z]{2,}/g) ?? []; if (words.length >= 4 && !/[Ѐ-ӿ぀-ヿ㐀-鿿가-힯]/.test(line)) english.push(line.slice(0, 90)); }
    return { text, over: document.documentElement.scrollWidth - vw, coveredBy, loading, hrefs, english };
  }, lang);
}

async function sweepPage(page: Page, request: APIRequestContext, path: string, ctx: { who: string; lang: string }): Promise<string[]> {
  const found: string[] = []; const consoleErr: string[] = []; const failed: string[] = []; const o = origin();
  const onCon = (m: { type(): string; text(): string }) => { if (m.type() === 'error') consoleErr.push(m.text().slice(0, 120)); };
  const onErr = (e: Error) => consoleErr.push(`PAGEERROR ${String(e.message).slice(0, 120)}`);
  const onFail = (r: { url(): string; failure(): { errorText: string } | null }) => { const u = r.url(); if (u.startsWith(o) && !/ERR_ABORTED/.test(r.failure()?.errorText ?? '')) failed.push(`${r.failure()?.errorText ?? 'failed'} ${u.slice(o.length, o.length + 80)}`); };
  const onResp = (r: { status(): number; url(): string }) => { if (r.url().startsWith(o) && r.status() >= 400) failed.push(`${r.status()} ${r.url().slice(o.length, o.length + 80)}`); };
  page.on('console', onCon); page.on('pageerror', onErr); page.on('requestfailed', onFail); page.on('response', onResp);
  try {
    const res = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page.waitForTimeout(15_000);                                                      // the loading wait: after this nothing should still be a skeleton
    const served = new URL(page.url()).pathname; const status = res?.status() ?? 0;
    const wantedPath = path.replace(/^\/(ko|zh|ru)(?=\/|$)/, '') || '/';
    if (status !== 200) found.push(`answered ${status}`);
    else if (served !== path && !(ctx.who === 'out' && SIGN_IN_STEP.has(path) && /^\/(login|)$/.test(served)) && served !== wantedPath) found.push(`served ${served} instead (not an intended redirect)`);
    const m = await measure(page, ctx.lang);
    if (consoleErr.length) found.push(`console: ${[...new Set(consoleErr)].slice(0, 2).join(' | ')}`);
    if (failed.length) found.push(`failed own requests: ${[...new Set(failed)].slice(0, 3).join(' | ')}`);
    const keys = [...new Set(m.text.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+){2,}\b/g) ?? [])].slice(0, 3); if (keys.length) found.push(`raw label key: ${keys.join(', ')}`);
    const junk = [...new Set(m.text.match(/\b(undefined|NaN|\[object Object\])\b/g) ?? [])]; if (junk.length) found.push(`text shows ${junk.join(', ')}`);
    if (m.over > 1) found.push(`sideways scroll ${m.over}px`);
    if (m.coveredBy > 4) found.push(`the bottom bar covers the end of the page by ${m.coveredBy}px`);
    if (m.loading.length) found.push(`still loading after 15 s: ${m.loading.join(', ')}`);
    const english = m.english.filter((l) => !KNOWN_ENGLISH.test(l)); if (english.length) found.push(`English on a ${ctx.lang} page (${english.length}): "${english[0]}"`);
    const hiddenLinks = m.hrefs.filter((h) => HIDDEN_HREF.test(h)); if (hiddenLinks.length) found.push(`links to a hidden page: ${hiddenLinks.slice(0, 3).map((h) => new URL(h).pathname).join(', ')}`);
    const broken: string[] = [];
    for (const h of m.hrefs.filter((x) => !HIDDEN_HREF.test(x)).slice(0, 60)) {
      const p = new URL(h).pathname + new URL(h).search; if (!linkAnswers.has(p)) { try { const r = await request.get(h, { maxRedirects: 5, timeout: 30_000 }); linkAnswers.set(p, r.status() >= 400 ? String(r.status()) : 'ok'); } catch (e) { linkAnswers.set(p, `error ${String((e as Error).message).slice(0, 40)}`); } }
      if (linkAnswers.get(p) !== 'ok') broken.push(`${p} ${linkAnswers.get(p)}`);
    }
    if (broken.length) found.push(`links that do not answer: ${broken.slice(0, 3).join(', ')}`);
  } catch (e) { found.push(`the visit failed: ${String((e as Error).message).slice(0, 120)}`); }
  finally { page.off('console', onCon); page.off('pageerror', onErr); page.off('requestfailed', onFail); page.off('response', onResp); }
  return found;
}

/** a learn term's address, found on the /learn page itself */
async function aTerm(page: Page): Promise<string> {
  await page.goto('/learn', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(3000);
  return (await page.evaluate(() => (Array.from(document.querySelectorAll('a[href^="/learn/"]')) as HTMLAnchorElement[]).map((a) => a.getAttribute('href') ?? '').find((h) => /^\/learn\/[^/]+$/.test(h)) ?? '')) || '/learn';
}

export async function runGroup(label: string, ctxFactory: () => Promise<BrowserContext>, pages: readonly string[], request: APIRequestContext, o: { who: string; w: number; theme: string; lang: string }) {
  const ctx = await ctxFactory(); const page = await ctx.newPage(); const all: string[] = [];
  try {
    const list: string[] = [];
    for (const p of shard(pages)) list.push(p === '/learn/*term' ? await aTerm(page) : p);
    for (const path of list) {
      const found = await sweepPage(page, request, path, { who: o.who, lang: o.lang });
      console.log(`${TAG} ${path}|${o.who} ${o.w} ${o.theme} ${o.lang}|${found.length ? 'finding: ' + found.join('; ') : 'pass'}`);
      if (found.length) all.push(`${path}: ${found.join('; ')}`);
    }
  } finally { await ctx.close().catch(() => {}); }
  expect(all, `findings (${label}):\n${all.join('\n')}`).toEqual([]);
}

