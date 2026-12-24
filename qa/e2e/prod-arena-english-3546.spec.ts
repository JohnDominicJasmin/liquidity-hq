/* WHICH VISIBLE TEXT ON /arena IS STILL ENGLISH IN ko, zh, ru AND ar ON THE LIVE SITE AFTER THE v2026.12.24 DEPLOY (PM 2026-12-24: own-language share on /arena fell, ko 0.784 to 0.675, zh 0.739 to 0.628, ru 0.911 to 0.854;
 * is it missing translations, text written in the code, text drawn before the translations arrive, or only short words such as EMA / RSI / VWAP counted by the share formula? Names, not a share).
 * READ-ONLY page loads, signed out, nothing clicked, no AI read. Two ways to be a Russian visitor, 390 and 1280 px, dark:
 *   ls      the language only in localStorage (lhq_lang_v1), as the before/after table did: the server renders English and the page swaps the language in after it loads
 *   cookie  ALSO the lhq_lang cookie a visitor who picked the language carries: the server renders the page in that language from the first byte
 * Each cell is read twice, at 1.5 s after DOMContentLoaded ("early") and at 9 s ("late"): a string that is English early and translated late is text DRAWN BEFORE THE TRANSLATIONS ARRIVE; one that is English late too is text
 * written in the code or a missing translation.
 * Line:   [ENGLEFT] <lang> <width> <mode>: {docLang, early:[{t, part, n}], late:[...], tokens:[...]}   t = the exact string; part = the nearest data-arena-part, testid or class; tokens = all-caps/number short words (EMA, RSI, VWAP, 1h)
 * Asserts nothing: it is read by a person.
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=prod-arena-english-3546 -f base_url=https://liquidity-hq.com -f project=desktop */
import { test } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: measures a deployed site (E2E_BASE_URL)');
test.describe.configure({ retries: 0 });

const LANGS: Array<[string, RegExp]> = [['ko', /[\uAC00-\uD7AF\u1100-\u11FF]/], ['zh', /[\u4E00-\u9FFF]/], ['ru', /[\u0400-\u04FF]/], ['ar', /[\u0600-\u06FF]/]];
const WIDTHS = [390, 1280];
const MODES = ['ls', 'cookie'] as const;

const READ = (own: string) => {
  const ownRe = new RegExp(own);
  const vis = (e: Element) => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const cs = getComputedStyle(e); return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.02; };
  const part = (e: Element) => { const p = e.closest('[data-arena-part], [data-testid]'); if (p) return p.getAttribute('data-arena-part') ?? p.getAttribute('data-testid') ?? ''; return typeof (e as HTMLElement).className === 'string' ? (e as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.') : e.tagName.toLowerCase(); };
  const seen = new Map<string, { t: string; part: string; n: number }>();
  const tokens = new Set<string>();
  for (const e of Array.from(document.querySelectorAll('#main-content *, header *'))) {
    if (e.children.length > 0 && !(e.textContent ?? '').trim()) continue;
    const own = Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim();
    if (!own || !vis(e) || e.closest('script, style, noscript, [aria-hidden="true"], .sr-only')) continue;
    if (ownRe.test(own)) continue;
    const latin = (own.match(/[A-Za-z]/g) ?? []).length;
    if (latin < 2) continue;
    if (/^[A-Z0-9][A-Z0-9 .:/%+\-]{0,10}$/.test(own) || /^\d+[smhdwM]$/.test(own)) { tokens.add(own); continue; }
    const k = own;
    const cur = seen.get(k); if (cur) cur.n++; else seen.set(k, { t: own.slice(0, 90), part: part(e), n: 1 });
  }
  return { list: [...seen.values()].slice(0, 80), tokens: [...tokens].slice(0, 30), docLang: document.documentElement.lang };
};

for (const [lang, own] of LANGS) for (const w of WIDTHS) for (const mode of MODES) {
  test(`English left on /arena: ${lang} ${w} ${mode}`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(120_000);
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, colorScheme: 'dark' });
    await ctx.addInitScript((l) => { try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', l as string); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
    if (mode === 'cookie') await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: process.env.E2E_BASE_URL! }]);
    const page = await ctx.newPage();
    try {
      await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.waitForTimeout(1500);
      const early = await page.evaluate(READ, own.source);
      await page.waitForTimeout(7500);
      const late = await page.evaluate(READ, own.source);
      console.log(`[ENGLEFT] ${lang} ${w} ${mode}: ${JSON.stringify({ docLang: late.docLang, earlyN: early.list.length, lateN: late.list.length, early: early.list, late: late.list, tokens: late.tokens })}`);
    } finally { await ctx.close().catch(() => {}); }
    await new Promise((r) => setTimeout(r, 1500));
  });
}
