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
import { outletNames, isOutletLine } from './_outletLine';
import { consoleLeftOver } from './_sweepConsole';
import { expect, type Browser, type BrowserContext, type Page, type APIRequestContext } from '@playwright/test';
import { judgeMarketRefusals, loadTouchedBybitWindow, type MarketRead } from './_upstreamBlip';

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
/** On a runner build (no E2E_BASE_URL) these own addresses answer an error BY DESIGN: no CoinMarketCap key and a region that blocks Binance. Exact addresses, so any other failed request still fails the cell. */
const RUNNER = !process.env.E2E_BASE_URL;
let lastFailedResponses: string[] = [];   // every response of 400 or more of the page just swept, any host (named in the log, whatever the verdict)
const ALLOWED_EXACT = new Set(['support@liquidity-hq.com']);
const OUTLETS = outletNames();   /* the /news header names the outlets (brand names, the same in every language): a line of nothing but those is allowed */
const RUNNER_EXPECTED: RegExp[] = [/^500 \/api\/cmc\?type=(global|altseason)$/, /^502 \/api\/market\/open-interest\?intervalTime=5min&limit=13$/, /^502 \/api\/market\/account-ratio\?period=1h$/, /^502 \/api\/forex\/jpy$/, /^503 \/api\/telegram\/bot-info$/, /^503 \/api\/macro-context\?locale=en$/];   // jpy: no forex key on the runner; bot-info: no Telegram token; macro-context: the paid AI is fenced
export async function measure(page: Page, lang: string): Promise<Measured> {
  return page.evaluate((language) => {
    const vw = innerWidth; const text = (document.body.innerText ?? '');
    scrollTo(0, document.documentElement.scrollHeight);
    /* a fixed bar at the bottom: the last real content must end above its top edge */
    const bars = (Array.from(document.querySelectorAll('body *')) as HTMLElement[]).filter((e) => { const cs = getComputedStyle(e); if (cs.position !== 'fixed' && cs.position !== 'sticky') return false; const r = e.getBoundingClientRect(); return r.height > 24 && r.height < 140 && r.width > vw * 0.6 && Math.abs(r.bottom - innerHeight) < 3 && cs.visibility !== 'hidden' && cs.display !== 'none'; });
    const barTop = bars.length ? Math.min(...bars.map((b) => b.getBoundingClientRect().top)) : Infinity;
    const lastContent = (Array.from(document.querySelectorAll('main, [role="main"], body')) as HTMLElement[])[0];
    /* ONLY WHAT A PERSON READS OR TAPS (PM, 25 Dec: the first version took every element, so a wrapper whose reserved padding lies under the bar on purpose counted as covered): the boxes of text nodes (a Range), links, buttons, inputs, images, video and canvas, none of them inside a fixed or sticky ancestor or the bar itself */
    const skipped = (el: Element) => { for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.visibility === 'hidden' || cs.display === 'none' || cs.position === 'fixed' || cs.position === 'sticky') return true; } return false; };
    let lastBottom = 0; const consider = (r: DOMRect) => { if (r.width > 0 && r.height > 0) lastBottom = Math.max(lastBottom, r.bottom); };
    if (lastContent) {
      const tw = document.createTreeWalker(lastContent, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) { if (!(n.textContent ?? '').trim() || !n.parentElement || skipped(n.parentElement) || bars.some((b) => b.contains(n))) continue; const rg = document.createRange(); rg.selectNodeContents(n); consider(rg.getBoundingClientRect()); }
      for (const el of Array.from(lastContent.querySelectorAll('a[href], button, input, select, textarea, img, video, canvas'))) { if (skipped(el) || bars.some((b) => b.contains(el))) continue; consider(el.getBoundingClientRect()); }
    }
    const coveredBy = barTop === Infinity ? 0 : Math.round(lastBottom - barTop);
    const loading = Array.from(document.querySelectorAll('[aria-busy="true"], [role="progressbar"], .skeleton, [class*="skeleton"], [class*="Skeleton"], [data-loading="true"]')).filter((e) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).slice(0, 4).map((e) => `${e.tagName.toLowerCase()}${(e as HTMLElement).className ? '.' + String((e as HTMLElement).className).split(' ')[0] : ''}`);
    const hrefs = Array.from(new Set(Array.from(document.querySelectorAll('a[href]')).map((a) => (a as HTMLAnchorElement).href).filter((h) => h.startsWith(location.origin)).map((h) => h.split('#')[0])));
    const english: string[] = [];
    /* THE NEWS FEED'S STORY TITLES ARE THE SOURCES' OWN WORDS (an English outlet's headline), not text the site wrote: they are not judged as untranslated site text */
    const feedLines = new Set(((document.querySelector('.nfeed') as HTMLElement | null)?.innerText ?? '').split('\n').map((l) => l.trim()).filter(Boolean));
    if (language !== 'en') for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) { if (feedLines.has(line)) continue; const words = line.match(/[A-Za-z]{2,}/g) ?? []; if (words.length >= 4 && !/[Ѐ-ӿ぀-ヿ㐀-鿿가-힯]/.test(line)) english.push(line.slice(0, 400)); }
    return { text, over: document.documentElement.scrollWidth - vw, coveredBy, loading, hrefs, english };
  }, lang);
}

/** ONE LOAD OF A PAGE, and what refusals of the market routes it saw (PM, 27 Dec: Bybit refuses the server, and the server pauses its Bybit reads, in the seconds after every five-minute mark, so a load that fell into that window and shows refusals is loaded once more after 30 s) */
async function sweepPage(page: Page, request: APIRequestContext, path: string, ctx: { who: string; lang: string }): Promise<string[]> {
  const first = await sweepPageOnce(page, request, path, ctx);
  if (first.refused.length && loadTouchedBybitWindow(first.t0, first.t1)) {
    console.log(`[SWEEP] ${ctx.who} ${path}: the first load (${new Date(first.t0).toISOString().slice(11, 19)} to ${new Date(first.t1).toISOString().slice(11, 19)}Z) fell into the seconds after a five-minute mark and shows refusals; first load: ${first.refused.join(" | ")}${first.found.length ? ` ; its other findings: ${first.found.join(" ; ")}` : ""}. Loading once more after 30 s.`);
    await page.waitForTimeout(30_000);
    return (await sweepPageOnce(page, request, path, ctx)).found;
  }
  return first.found;
}

async function sweepPageOnce(page: Page, request: APIRequestContext, path: string, ctx: { who: string; lang: string }): Promise<{ found: string[]; refused: string[]; t0: number; t1: number }> {
  lastFailedResponses = []; const t0 = Date.now(); let refused: string[] = [];
  const found: string[] = []; const consoleErr: string[] = []; const failed: string[] = []; const o = origin();
  const onCon = (m: { type(): string; text(): string }) => { if (m.type() === 'error') consoleErr.push(m.text().slice(0, 120)); };
  const onErr = (e: Error) => consoleErr.push(`PAGEERROR ${String(e.message).slice(0, 120)}`);
  const onFail = (r: { url(): string; failure(): { errorText: string } | null }) => { const u = r.url(); if (u.startsWith(o) && !/ERR_ABORTED/.test(r.failure()?.errorText ?? '')) failed.push(`${r.failure()?.errorText ?? 'failed'} ${u.slice(o.length, o.length + 80)}`); };
  const foreign: string[] = [];   // failed requests to OTHER hosts: named in the finding, so an unexplained console error says which request it was
  const reads: MarketRead[] = [];   // every answer of the two market routes, in order, with the full address: the judge of a refusal needs the later answers too
  const onResp = (r: { status(): number; url(): string }) => { if (r.url().startsWith(o)) { const t = r.url().slice(o.length); if (/^\/api\/(market\/klines|proxy)(\?|$)/.test(t)) reads.push({ status: r.status(), target: t }); } if (r.status() < 400) return; if (r.url().startsWith(o)) failed.push(`${r.status()} ${r.url().slice(o.length, o.length + 80)}`); else foreign.push(`${r.status()} ${r.url().slice(0, 90)}`); };
  const expectedOnRunner = (f: string) => RUNNER && RUNNER_EXPECTED.some((re) => re.test(f));
  page.on('console', onCon); page.on('pageerror', onErr); page.on('requestfailed', onFail); page.on('response', onResp);
  try {
    const res = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page.waitForTimeout(15_000);                                                      // the loading wait: after this nothing should still be a skeleton
    const served = new URL(page.url()).pathname; const status = res?.status() ?? 0;
    const wantedPath = path.replace(/^\/(ko|zh|ru)(?=\/|$)/, '') || '/';
    if (status !== 200) found.push(`answered ${status}`);
    else if (served !== path && !(ctx.who === 'out' && SIGN_IN_STEP.has(path) && /^\/(login|)$/.test(served)) && served !== wantedPath) found.push(`served ${served} instead (not an intended redirect)`);
    const m = await measure(page, ctx.lang);
    lastFailedResponses = [...new Set([...failed, ...foreign])].slice(0, 8);
    /* on the runner: the listed addresses and the Binance socket fail by design (no key, blocked region); any OTHER failed request, console error or socket still fails the cell */
    /* an exchange refusing ONE market read is an upstream refusal the app covers with its later try (#3635); a refusal is accepted only when the same read answered 200 later on this page, or as the one allowed unanswered refusal per page (qa/e2e/_upstreamBlip.ts, unit-tested); the rest stays a finding. The accepted ones are printed. */
    const blip = judgeMarketRefusals(reads); refused = [...blip.accepted, ...blip.findings]; if (blip.accepted.length) console.log(`[SWEEP] ${ctx.who} ${path}: accepted upstream refusals: ${blip.accepted.join(" | ")}`);
    const isMarketRefusal = (f: string) => /^(502|503) \/api\/(market\/klines|proxy)(\?|$)/.test(f);
    const unexpected = [...failed.filter((f) => !expectedOnRunner(f) && !isMarketRefusal(f)), ...blip.findings]; const explained = failed.length - failed.filter((f) => !expectedOnRunner(f) && !isMarketRefusal(f)).length - blip.findings.length;
    const consoleLeft = consoleLeftOver(consoleErr, { path, runnerLocalBuild: RUNNER, foreign, explainedFailures: explained });   // the rule and its two exceptions live in _sweepConsole.ts (unit-tested)
    if (consoleLeft.length) found.push(`console: ${[...new Set(consoleLeft)].slice(0, 2).join(' | ')}${foreign.length ? ` (failed requests to other hosts: ${[...new Set(foreign)].slice(0, 3).join(' | ')})` : ''}`);
    if (unexpected.length) found.push(`failed own requests: ${[...new Set(unexpected)].slice(0, 3).join(' | ')}`);
    const keys = [...new Set(m.text.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+){2,}\b/g) ?? [])].slice(0, 3); if (keys.length) found.push(`raw label key: ${keys.join(', ')}`);
    const junk = [...new Set(m.text.match(/\b(undefined|NaN|\[object Object\])\b/g) ?? [])]; if (junk.length) found.push(`text shows ${junk.join(', ')}`);
    if (m.over > 1) found.push(`sideways scroll ${m.over}px`);
    if (m.coveredBy > 4) found.push(`the bottom bar covers the end of the page by ${m.coveredBy}px`);
    if (m.loading.length) found.push(`still loading after 15 s: ${m.loading.join(', ')}`);
    /* the support address is an address, not a sentence: allowed by exact match (PM, 25 Dec). EVERY other English line is printed, not the first only. */
    const english = m.english.filter((l) => !KNOWN_ENGLISH.test(l) && !ALLOWED_EXACT.has(l.trim()) && !isOutletLine(l, OUTLETS)); if (english.length) found.push(`English on a ${ctx.lang} page (${english.length}): ${english.slice(0, 6).map((l) => `"${l.slice(0, 200)}"`).join(' || ')}`);
    const hiddenLinks = m.hrefs.filter((h) => HIDDEN_HREF.test(h)); if (hiddenLinks.length) found.push(`links to a hidden page: ${hiddenLinks.slice(0, 3).map((h) => new URL(h).pathname).join(', ')}`);
    const broken: string[] = [];
    for (const h of m.hrefs.filter((x) => !HIDDEN_HREF.test(x)).slice(0, 60)) {
      const p = new URL(h).pathname + new URL(h).search; if (!linkAnswers.has(p)) { try { const r = await request.get(h, { maxRedirects: 5, timeout: 30_000 }); linkAnswers.set(p, r.status() >= 400 ? String(r.status()) : 'ok'); } catch (e) { linkAnswers.set(p, `error ${String((e as Error).message).slice(0, 40)}`); } }
      if (linkAnswers.get(p) !== 'ok') broken.push(`${p} ${linkAnswers.get(p)}`);
    }
    if (broken.length) found.push(`links that do not answer: ${broken.slice(0, 3).join(', ')}`);
  } catch (e) { found.push(`the visit failed: ${String((e as Error).message).slice(0, 120)}`); }
  finally { page.off('console', onCon); page.off('pageerror', onErr); page.off('requestfailed', onFail); page.off('response', onResp); }
  return { found, refused, t0, t1: Date.now() };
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
      if (lastFailedResponses.length) console.log(`${TAG} note ${path}|${o.who} ${o.w} ${o.theme} ${o.lang}|every failed response of this page, any host: ${lastFailedResponses.join(' ; ')}`);
      if (found.length) all.push(`${path}: ${found.join('; ')}`);
    }
  } finally { await ctx.close().catch(() => {}); }
  expect(all, `findings (${label}):\n${all.join('\n')}`).toEqual([]);
}

