/* THE LANGUAGE AUDIT OF THE LIVE SITE (PM, 2026-12-22): signed out, read-only (GET only, nothing clicked or typed), the public pages in ko / zh / ru and in ar (the stored-preference state: Arabic is NOT offered in any picker, owner decision #138, and /ar has no landing, so it is reached by a saved preference only) at 390 and 1280.
 * Per cell one line:   [LANGAUDIT] <loc> <path> <width>: {json}
 *   lang / dir        the document's lang and dir
 *   untranslated      visible text that is word for word the ENGLISH page's text on the same page (the page is loaded twice: in the locale, then in en), minus names, tickers, providers, numbers
 *   englishSentences  visible text of 3+ words that is mostly Latin letters and carries English function words, even when it is not on the English page (a mix)
 *   mixedControls     buttons, links, tabs and inputs whose visible label is Latin-only in a non-Latin locale (a mixed-language button)
 *   sideways / clipped / poking   as in public-site-audit (long Russian strings that overflow or are cut)
 *   rtl (dir=rtl only)  header logo position against the English page (should flip to the right), paragraphs still aligned left, chart / number containers' direction, and a count of text-align:left elements
 * Env: AUDIT_LOC (ko | zh | ru | ar; empty = all four), AUDIT_W (390 | 1280; empty = both). Asserts nothing: read by a person. */
import { test, type Page } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: measures a deployed site (E2E_BASE_URL) or the runner build (a matrix_* input); the default suite must not run it');

const LOCS = (process.env.AUDIT_LOC ? [process.env.AUDIT_LOC] : ['ko', 'zh', 'ru', 'ar']);
const WIDTHS = process.env.AUDIT_W ? [Number(process.env.AUDIT_W)] : [390, 1280];
const PAGES = ['LANDING', '/', '/about', '/faq', '/learn', '/markets', '/news', '/hours', '/econ-calendar', '/playbook', '/arena', '/correlation', '/liq', '/research', '/briefing', '/upgrade', '/login', '/help', '/privacy', '/terms', '/security', '/status'];
const ALLOW = /^(LiquidityHQ|Liquidity HQ|LiquidityAI|Binance|Bybit|OKX|Hyperliquid|CoinGecko|CoinMarketCap|TradingView|Whop|Telegram|Google|Apple|GitHub|X|Twitter|Discord|Supabase|Render|Cloudflare|Turnstile|Brevo|Pro|Free|AI|API|BTC|ETH|SOL|XRP|BNB|HYPE|DOGE|ADA|AVAX|LINK|NEAR|TON|SUI|XAU|TSLA|OI|CVD|EMA|RSI|MACD|VWAP|SAR|ATR|USD|USDT|USDC|UTC|GMT|FOMC|CPI|PCE|NFP|GDP|BLS|BEA|Fed|ECB|BOJ|PMI|VIX|DXY|S&P 500|Nasdaq|Q&A|FAQ|OK|ID|URL|PDF|CSV|HTTP|HTTPS|SSL|Free plan|Pro plan)$/i;

async function collect(page: Page) {
  return page.evaluate((allowSrc) => {
    const allow = new RegExp(allowSrc, 'i'); const texts: Array<{ t: string; ctl: string; tag: string }> = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n: Node | null;
    while ((n = walker.nextNode())) { const el = (n as Text).parentElement; if (!el || el.closest('script,style,noscript,svg,canvas,[aria-hidden="true"]')) continue; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue; const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue; const t = (n.nodeValue ?? '').replace(/\s+/g, ' ').trim(); if (!t || t.length < 2) continue; const c = el.closest('button,a,[role="tab"],[role="button"],label,input,option,summary'); texts.push({ t, ctl: c ? c.tagName.toLowerCase() : '', tag: el.tagName.toLowerCase() }); }
    const latin = (s: string) => (s.match(/[A-Za-z]/g) ?? []).length; const letters = (s: string) => (s.match(/\p{L}/gu) ?? []).length;
    const out: Record<string, unknown> = { texts: Array.from(new Set(texts.map((x) => x.t))).filter((t) => !allow.test(t)).slice(0, 900) };
    out.controls = Array.from(new Set(texts.filter((x) => x.ctl).map((x) => x.t))).filter((t) => latin(t) >= 4 && latin(t) === letters(t) && !allow.test(t) && !/^[A-Z0-9.$%+\-/: ]+$/.test(t) && t.length <= 40).slice(0, 40);
    const stop = /\b(the|and|of|to|for|with|is|are|your|you|in|on|an|from|by|at|this|that|not|or|it|be|will|can|has|have|more|all|when|how|what|why)\b/i;
    out.sentences = Array.from(new Set(texts.map((x) => x.t))).filter((t) => t.split(' ').length >= 3 && letters(t) > 0 && latin(t) / letters(t) > 0.7 && stop.test(t) && !/^(Binance|Bybit|OKX|Hyperliquid)/.test(t)).slice(0, 40);
    const vw = innerWidth; out.sideways = { over: document.documentElement.scrollWidth - vw, bodyOver: document.body.scrollWidth - vw };
    const poke: string[] = []; const clipped: string[] = [];
    for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) { const r = e.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || e.closest('[aria-hidden="true"]')) continue;
      if (poke.length < 5 && cs.position !== 'fixed' && r.right > vw + 1 && e.children.length === 0) { let p: HTMLElement | null = e.parentElement, cut = false; while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if (o === 'hidden' || o === 'auto' || o === 'scroll' || o === 'clip') { cut = true; break; } p = p.parentElement; } if (!cut) poke.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 24)} right=${Math.round(r.right)} "${(e.textContent ?? '').trim().slice(0, 40)}"`); }
      if (clipped.length < 8 && e.children.length <= 3 && !e.classList.contains('sr-only') && !e.classList.contains('nav-drawer')) { const t = (e.innerText ?? '').trim(); if (t && ((e.scrollWidth > e.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis')) || (cs.overflowY === 'hidden' && e.scrollHeight > e.clientHeight + 2 && e.clientHeight > 0 && cs.webkitLineClamp === 'none' && /^(p|span|a|h[1-6]|li|button|label)$/i.test(e.tagName)))) clipped.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 24)} ${e.scrollWidth}/${e.clientWidth} "${t.slice(0, 50).replace(/\s+/g, ' ')}"`); } }
    out.poking = poke; out.clipped = clipped;
    const logo = document.querySelector('header a, nav a, .tnav-mhead a') as HTMLElement | null; const lr = logo?.getBoundingClientRect();
    out.docLang = document.documentElement.lang; out.docDir = document.documentElement.dir || getComputedStyle(document.documentElement).direction;
    out.logo = lr ? { left: Math.round(lr.left), right: Math.round(lr.right), w: Math.round(innerWidth) } : null;
    const paras = Array.from(document.querySelectorAll('p,li,h1,h2,h3')).filter((e) => (e as HTMLElement).getBoundingClientRect().width > 0 && (e.textContent ?? '').trim().length > 20);
    out.leftAligned = paras.filter((e) => getComputedStyle(e).textAlign === 'left').length; out.paras = paras.length;
    out.chartDirs = Array.from(document.querySelectorAll('canvas')).slice(0, 3).map((c) => getComputedStyle(c.parentElement as HTMLElement).direction);
    out.title = document.title.slice(0, 80);
    return out;
  }, ALLOW.source);
}

test.describe.configure({ mode: 'parallel' });
for (const loc of LOCS) for (const width of WIDTHS) for (const path of PAGES) {
  test(`LA ${loc} ${path} ${width}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const target = path === 'LANDING' ? (loc === 'ar' ? null : `/${loc}`) : path;
    const mk = async (l: string) => { const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 } }); await ctx.addInitScript((x) => { try { localStorage.setItem('lhq_lang_v1', x); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('theme', 'dark'); } catch { /* private */ } }, l); return ctx; };
    if (!target) { const ctx = await mk('en'); const page = await ctx.newPage(); try { const r = await page.goto('/ar', { waitUntil: 'domcontentloaded', timeout: 60_000 }); console.log(`[LANGAUDIT] ${loc} LANDING ${width}: ${JSON.stringify({ note: 'no /ar landing by design (#138)', status: r?.status() })}`); } finally { await ctx.close().catch(() => {}); } return; }
    const ctxL = await mk(loc); const pageL = await ctxL.newPage();
    try {
      const resp = await pageL.goto(target, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await pageL.waitForTimeout(9000);
      await pageL.evaluate(async () => { const h = document.documentElement.scrollHeight; for (let y = 0; y < h; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 500)); });
      const L = await collect(pageL) as Record<string, unknown> & { texts: string[]; controls: string[]; sentences: string[] };
      const enTarget = path === 'LANDING' ? '/' : path; const ctxE = await mk('en'); const pageE = await ctxE.newPage(); let E: { texts: string[]; logo: { left: number; right: number; w: number } | null } = { texts: [], logo: null };
      try { await pageE.goto(enTarget, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await pageE.waitForTimeout(8000); E = await collect(pageE) as typeof E; } finally { await ctxE.close().catch(() => {}); }
      const enSet = new Set(E.texts); const latin = (s: string) => (s.match(/[A-Za-z]/g) ?? []).length;
      const untranslated = L.texts.filter((t) => enSet.has(t) && latin(t) >= 3 && !/^[\d\s.,:%$+\-/()→←·|]+$/.test(t)).slice(0, 40);
      const rtl = L.docDir === 'rtl' ? { logo: L.logo, enLogo: E.logo, leftAligned: L.leftAligned, paras: L.paras, chartDirs: L.chartDirs } : undefined;
      const row = { status: resp?.status() ?? 0, finalUrl: new URL(pageL.url()).pathname, lang: L.docLang, dir: L.docDir, title: L.title, untranslated, nUntranslated: L.texts.filter((t) => enSet.has(t) && latin(t) >= 3).length, englishSentences: L.sentences.filter((s) => !enSet.has(s)).slice(0, 12), mixedControls: L.controls.slice(0, 25), sideways: L.sideways, poking: L.poking, clipped: L.clipped, rtl };
      console.log(`[LANGAUDIT] ${loc} ${path} ${width}: ${JSON.stringify(row)}`);
    } finally { await ctxL.close().catch(() => {}); }
  });
}
