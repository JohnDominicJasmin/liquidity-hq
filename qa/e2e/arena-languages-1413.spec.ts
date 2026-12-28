/* ARENA LIST #1413, ROW A10 (QA, 28 Dec): "The label languages (en, ko, zh, ru): no English left over in the Arena, no cut text at 390."
 * arena-language-fit.spec.ts proves "no cut text" for ru and ko, Pro, only. This runs, for EVERY one of the four languages and for the Pro account A, the Free account B and a SIGNED-OUT visitor (390 px, dark; and 1280 px for A):
 *   L1 the page is in the language (the verdict row's Timeframes label is the shipped word)   L2 the page is not wider than the window   L3 no visible text is cut (overflow hidden / clip / ellipsis, content wider than its box; scrolling rows not counted)
 *   L4 NO ENGLISH LEFT OVER: no visible text node equals an English label value of a key whose word in this language is different (a string the product has a translation for, shown in English)   - for en itself L4 is skipped
 * at 390: the page as it opens and each of its seven tabs; at 1280: as opened and each wide tab. Words: what ships (every label migration of this checkout laid over /api/labels, _shippedLabels.ts). Runner build, local database, synthetic candles and feed, paid AI fenced, nothing written.
 * Prints "[A10LANG] ..." lines: counts and the English strings that were found (label text only, no signal or strategy numbers). Dispatch-only (QA_SWEEP or a base_url), project desktop. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { serveShippedWords, answerAccountLanguage } from './_shippedLabels';

test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });
const say = (s: string) => console.log(`[A10LANG] ${s}`);
const LANGS = ['en', 'ko', 'zh', 'ru'] as const;
/** WORDS THAT ARE THE SAME IN EVERY LANGUAGE ON PURPOSE (written list, PM 28 Dec): the product's own names, tickers and the indicator names. A string on this list is not English left over. */
const SAME_ON_PURPOSE = new Set(['LiquidityAI', 'LiquidityHQ', 'Pro', 'PRO', 'Free', 'BTC', 'ETH', 'SOL', 'EMA', 'RSI', 'MACD', 'SMA', 'VWAP', 'OI', 'GEX', 'CVD', 'FVG', 'BOS', 'MSS', 'S/R', 'Quick', 'Deep']);

const measure = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) {
    if (out.length >= 12 || e.children.length > 3 || e.classList.contains('sr-only') || e.closest('.sr-only, .nav-drawer') || e.matches('[data-testid="strategy-call-desc"]') || e.matches('.strat-call-levels, .strat-call-reason-clamp'))   /* a line that ends in an ellipsis ON PURPOSE and opens in place (StrategyCallBox.tsx: the watched levels and the clamped reason) */ continue;
    const t = (e.innerText ?? '').trim(); if (!t) continue; const cs = getComputedStyle(e); const r = e.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2 || cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (e.scrollWidth > e.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis')) out.push(`${e.tagName.toLowerCase()}.${String(e.className).slice(0, 28)} ${e.scrollWidth}/${e.clientWidth} "${t.slice(0, 40)}"`);
  }
  return { cut: out, sideways: document.documentElement.scrollWidth - innerWidth, width: document.documentElement.scrollWidth };
});
/** the visible text nodes (leaf elements) that equal one of the English words given: the strings of this screen state that are English although the language has its own word */
const englishLeft = (page: Page, english: string[]) => page.evaluate((words) => {
  const set = new Set(words); const found = new Set<string>();
  for (const e of Array.from(document.querySelectorAll('body *')) as HTMLElement[]) {
    if (e.children.length > 0) continue; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); if (r.width <= 1 || r.height <= 1 || cs.visibility === 'hidden' || cs.display === 'none') continue;
    const t = (e.textContent ?? '').replace(/\s+/g, ' ').trim(); if (t.length >= 4 && set.has(t)) found.add(t);
  }
  return [...found].slice(0, 10);
}, english);

async function open(browser: Browser, who: 'a' | 'b' | 'out', lang: string, w: number, h: number) {
  const touch = w < 500;
  if (who === 'out') {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'dark', ...(touch ? { hasTouch: true, isMobile: true } : {}) });
    await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_cookie_consent', 'denied'); localStorage.setItem('theme', 'dark'); } catch { /* private */ } }, lang);
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page, {}); return { ctx, page };
  }
  const ctx = await signedInContext(browser, who, { viewport: { width: w, height: h }, theme: 'dark', context: touch ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, lang);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page, {}); return { ctx, page };
}

for (const who of ['a', 'b', 'out'] as const) for (const lang of LANGS) test(`A10 ${who === 'a' ? 'Pro' : who === 'b' ? 'Free' : 'signed out'} ${lang}: the Arena at 390 (and 1280 for Pro) in the language: no sideways scroll, no cut text, no English left over`, async ({ browser }) => {
  test.skip(who !== 'out' && !AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, who, lang, 1280, 900);
  try {
    const L = await serveShippedWords(page, lang); const EN = lang === 'en' ? L : await serveShippedWords(page, 'en');   /* the page asks for its own language; the English table is read for comparison only */
    if (who !== 'out') await answerAccountLanguage(page, lang);
    const english = lang === 'en' ? [] : Object.keys(L).filter((k) => typeof EN[k] === 'string' && EN[k].trim().length >= 4 && L[k] !== EN[k]).map((k) => EN[k].replace(/\s+/g, ' ').trim());
    if (who === 'out') await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 }); else await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
    await expect(page.locator('[data-arena-part="verdict-row"]').first(), 'the verdict row is in the header').toBeVisible({ timeout: 30_000 }); await page.waitForTimeout(9000);
    const shown = (await page.locator('[data-verdict="timeframes"] .arena-verdict-label-full').first().textContent())?.trim();
    expect(shown, `L1 the page is not in ${lang} (the label is ${JSON.stringify(shown)}, the shipped word ${JSON.stringify(L.ARENA_VERDICT_TIMEFRAMES)})`).toBe(L.ARENA_VERDICT_TIMEFRAMES);
    const bad: string[] = []; const states: string[] = []; const seenEnglish = new Set<string>();
    const check = async (tag: string) => {
      const m = await measure(page); const eng = lang === 'en' ? [] : (await englishLeft(page, english)).filter((w) => !SAME_ON_PURPOSE.has(w)); states.push(`${tag}: width ${m.width}, cut ${m.cut.length}, english ${eng.length}`);
      if (m.sideways > 0) bad.push(`L2 ${tag}: the page is ${m.width} wide in the window (${m.sideways} px sideways)`);
      for (const c of m.cut) bad.push(`L3 ${tag}: cut text: ${c}`);
      if (m.cut.length) await test.info().attach(`cut-${who}-${lang}-${tag.replace(/\W+/g, '_')}`, { body: await page.screenshot({ timeout: 8000 }).catch(() => Buffer.from('')), contentType: 'image/png' });
      for (const e of eng) if (!seenEnglish.has(e)) { seenEnglish.add(e); bad.push(`L4 ${tag}: English left over: "${e.slice(0, 60)}"`); }
    };
    if (who === 'a') {
      await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(900); await check('1280 as opened');
      const wide = page.locator('[data-arena-tab-wide]'); const nWide = await wide.count();
      for (let i = 0; i < nWide; i++) { const t = wide.nth(i); const name = ((await t.getAttribute('data-arena-tab-wide')) ?? String(i)); if (!(await t.isVisible())) continue; await t.click(); await page.waitForTimeout(900); await check(`1280 tab ${name}`); }
    }
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(1500); await check('390 as opened');
    const tabs = await page.locator('[data-testid="arena-tabs"] [data-arena-tab]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-tab') as string));
    expect(tabs.length, 'CONTROL: the seven tabs of the phone layout were not found').toBeGreaterThanOrEqual(5);
    for (const name of tabs) { const t = page.locator(`[data-testid="arena-tabs"] [data-arena-tab="${name}"]`).first(); try { await t.scrollIntoViewIfNeeded({ timeout: 4000 }); await t.tap({ timeout: 6000 }); } catch { await t.click({ timeout: 6000 }).catch(() => undefined); } await page.waitForTimeout(900); await check(`390 tab ${name}`); }
    /* L5 the line of watched levels ends in an ellipsis ON PURPOSE (excluded above); the chevron opens it in place: after one press at 390 in ru and ko the whole line can be read (no longer clamped, not wider than its box) */
    if (who === 'a' && (lang === 'ru' || lang === 'ko')) {
      await page.locator('[data-testid="arena-tabs"] [data-arena-tab="strategy"]').first().click({ timeout: 6000 }).catch(() => undefined); await page.waitForTimeout(800);
      const probe = () => page.evaluate(() => { const w = document.querySelector('[data-testid="strategy-call-watching"]'); const p = (w?.closest('p') ?? null) as HTMLElement | null; return p ? { cls: String(p.className), sw: p.scrollWidth, cw: p.clientWidth, h: Math.round(p.getBoundingClientRect().height), text: (p.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) } : null; });
      let before = null as Awaited<ReturnType<typeof probe>>;
      for (const id of ['ema_cross', 'range_bounce', 'ema_stack', 'sr_flip', 'fvg']) { await pickStrategy(page, id).catch(() => undefined); await page.waitForTimeout(4500); before = await probe(); if (before && before.sw > before.cw + 1) break; }
      if (!before) bad.push('L5 CONTROL: no strategy of the five shows a line of watched levels, the chevron cell could not run');
      else if (before.sw <= before.cw + 1) say(`${lang} L5: the watched-levels line fits at 390 for the strategies tried (nothing to open)`);
      else {
        await page.locator('[data-testid="strategy-call-desc-toggle"]').first().tap({ timeout: 6000 }).catch(async () => { await page.locator('[data-testid="strategy-call-desc-toggle"]').first().click({ timeout: 6000 }); }); await page.waitForTimeout(800);
        const after = await probe();
        if (!after) bad.push('L5 the watched-levels line is gone after pressing the chevron');
        else if (/strat-call-levels/.test(after.cls) || after.sw > after.cw + 1) bad.push(`L5 after the chevron the line is still clamped or wider than its box (${after.sw}/${after.cw}, class "${after.cls.slice(0, 30)}")`);
        else say(`${lang} L5: the line was ${before.sw}/${before.cw} and ${before.h} px, after the chevron ${after.sw}/${after.cw} and ${after.h} px: readable in full`);
        await page.locator('[data-testid="strategy-call-desc-toggle"]').first().click({ timeout: 6000 }).catch(() => undefined);
      }
    }
    say(`${who} ${lang}: ${states.length} states checked, English strings looked for: ${english.length}; ${bad.length} finding(s)${bad.length ? ': ' + bad.slice(0, 8).join(' | ') : ''}`);
    expect(bad, `${who} ${lang}: findings`).toEqual([]);
  } finally { await ctx.close().catch(() => undefined); }
});
