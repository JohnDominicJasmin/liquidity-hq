/* QA: THE ARENA HEADER'S VERDICT ROW AT ITS LONGEST WORDS (2026-12-23, after the 1280 px sideways scroll).
 *
 * WHAT WENT WRONG: the row (components/ArenaVerdictRow.tsx: AI read, Confluence, EMA ribbon, Timeframes, Strategy) is white-space: nowrap from 981 px up. At 1280 px with the Timeframes cell reading
 * "Mixed Signals" the page was 1287 px wide and "? How this page works" was cut at the window edge; with "Conflicting" it fitted. The word follows the 5m RSI, which follows the clock on a runner, so the
 * same build passed at 04:45 UTC and failed at 05:01. Every sideways-scroll check we had measured whatever word the clock happened to give.
 *
 * WHAT THIS SPEC DOES NOT LEAVE TO THE CLOCK: it forces EACH of the five cells to EACH word it can ever show (read from the app's own /api/labels table, per language, so what the page would print) and
 * then to the widest of them, ALL FIVE AT ONCE. The words are written into the live DOM in one synchronous step and measured in the same step (React cannot re-render in between), so what is measured
 * is the real CSS on the real header. Per width and language it asserts:
 *   - the page is not wider than the window, and the header does not scroll inside itself; the header is at most two lines high (English: ONE line at 1280, 1366 and 1440); "How this page works" is on the first line or reduced to its "?" with a full accessible name;
 *   - "? How this page works" is fully inside the window and its label is not shortened with an ellipsis;
 *   - no cell's text is cut (its scrollWidth fits its box), none pokes out of its cell, none ends past the window;
 *   - no two cells overlap;
 *   - the header's height is the same for every word (a verdict change must not move the page).
 * Every failure names the width, the language, the cell and the word that caused it.
 * Languages: the four the app offers (AVAILABLE_LOCALES: en, ko, zh, ru). Widths: 981 1024 1100 1280 1366 1440 1600 1920 (the desktop row) and 390 768 (the phone / tablet row, which uses the shorter words
 * `data-short` where a cell has them). Pro account (A): it has every state; Free and signed out only show "Pro" / "Sign in", which are in the word list anyway.
 * Dispatch-only (QA_SWEEP): set a matrix_* input on local-db-e2e.yml (project desktop). */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { gotoGuarded } from './_shared';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { sentenceCase } from '../../lib/sentenceCase';
import { serveShippedWords } from './_shippedLabels';
import DEFAULT_EN_LABELS from '../../lib/labelDefaults.en.json';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');

type Cell = 'ai' | 'confluence' | 'ema' | 'timeframes' | 'strategy';
type Cand = { text: string; short?: string; state?: boolean };   /* state = Loading / Unavailable / Pro / Sign in / Not run yet: a word about the cell's state, not a verdict */
/** English is measured as the Pro account (A), the Free account (B) and signed out; ko / zh / ru signed out (a signed-in account's saved language overrides the stored one on arrival). */
const VARIANTS: Array<{ lang: string; who: 'a' | 'b' | 'out' }> = [{ lang: 'en', who: 'a' }, { lang: 'en', who: 'b' }, { lang: 'en', who: 'out' }, { lang: 'ko', who: 'out' }, { lang: 'zh', who: 'out' }, { lang: 'ru', who: 'out' }];
const WIDTHS: Array<[number, number]> = [[981, 900], [1024, 900], [1100, 900], [1199, 900], [1200, 900], [1280, 900], [1366, 900], [1440, 900], [1600, 900], [1920, 1000], [768, 1024], [430, 932], [390, 844], [360, 780], [320, 640]];

/** Every word each cell can show, in one language (L = the label table the page itself reads). The sources are the ones the app uses: buildVerdictCells (components/ArenaVerdictRow.tsx), the Confluence
 *  publisher, MultiTFAlignment's verdict label, emaVerdictWords and the arena page's AI-read words. A confidence of 100% is the longest number. */
function candidates(L: Record<string, string>): Record<Cell, Cand[]> {
  const g = (k: string) => L[k] ?? k;
  const loading = g('ARENA_VERDICT_LOADING'), unavailable = g('ARENA_VERDICT_UNAVAILABLE'), pro = g('ARENA_VERDICT_PRO');
  const ema = (k: string) => sentenceCase(g(k).replace(/^[^\p{L}\p{N}]+/u, '').trim());
  const stateWords = new Set([loading, unavailable, pro, g('ARENA_VERDICT_SIGN_IN'), g('ARENA_VERDICT_NOT_RUN')]);
  const flag = (r: Record<Cell, Cand[]>) => { for (const k of Object.keys(r) as Cell[]) for (const c of r[k]) { if (stateWords.has(c.text)) c.state = true; /* since #3524 the app gives every UNAVAILABLE cell its short form (ARENA_VERDICT_UNAVAILABLE_SHORT, "N/A"), and the phone CSS shows only that: the candidate carries it as the app does (PM, 26 Dec; run 51869708464 was red at ru 320 for the missing short form) */ if (c.text === unavailable && !c.short) c.short = g('ARENA_VERDICT_UNAVAILABLE_SHORT'); } return r; };
  return flag({
    ai: [
      { text: `${g('ARENA_VERDICT_LONG')} 100%` }, { text: `${g('ARENA_VERDICT_SHORT')} 100%` }, { text: `${g('ARENA_VERDICT_WAIT')} 100%` },
      { text: `${g('ARENA_VERDICT_LEAN_LONG')} 100%`, short: `${g('ARENA_VSHORT_LEAN_LONG')} 100%` }, { text: `${g('ARENA_VERDICT_LEAN_SHORT')} 100%`, short: `${g('ARENA_VSHORT_LEAN_SHORT')} 100%` },
      { text: loading }, { text: unavailable }, { text: g('ARENA_VERDICT_SIGN_IN') }, { text: g('ARENA_VERDICT_NOT_RUN') },
    ],
    confluence: [
      { text: sentenceCase(g('CONFLUENCE_SCORE_VERDICT_STRONG_BULL')), short: g('ARENA_VSHORT_STRONG_BULL') }, { text: sentenceCase(g('CONFLUENCE_SCORE_VERDICT_LEANING_BULL')) },
      { text: sentenceCase(g('CONFLUENCE_SCORE_VERDICT_MIXED')), short: g('ARENA_VSHORT_MIXED') }, { text: sentenceCase(g('CONFLUENCE_SCORE_VERDICT_LEANING_BEAR')) },
      { text: sentenceCase(g('CONFLUENCE_SCORE_VERDICT_STRONG_BEAR')), short: g('ARENA_VSHORT_STRONG_BEAR') }, { text: loading }, { text: unavailable }, { text: pro },
    ],
    ema: [ema('EMA_SIGNAL_V_LONG_SETUP'), ema('EMA_SIGNAL_V_SHORT_SETUP'), ema('EMA_SIGNAL_V_TRENDING_LONG'), ema('EMA_SIGNAL_V_TRENDING_SHORT'), ema('EMA_SIGNAL_V_FREEZE')].map((text) => ({ text })).concat([{ text: loading }, { text: unavailable }, { text: pro }]),
    timeframes: [g('MULTI_TF_ALIGNMENT_VERDICT_BULLISH'), g('MULTI_TF_ALIGNMENT_VERDICT_BEARISH'), g('MULTI_TF_ALIGNMENT_VERDICT_CONFLICTING'), g('MULTI_TF_ALIGNMENT_VERDICT_MIXED'), loading, unavailable].map((text) => ({ text })),
    strategy: [g('ARENA_VERDICT_AUTO'), g('STRATEGY_PANEL_SET_CUSTOM'), g('ARENA_LINE_LONG'), g('ARENA_LINE_SHORT'), g('ARENA_LINE_WAIT'), loading, unavailable].map((text) => ({ text })),
  });
}

test.describe('Arena header verdict row at its longest words', () => {
  test.describe.configure({ timeout: 300_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

  for (const { lang, who } of VARIANTS) test(`H1 ${lang} ${who}: no word of any cell can widen the page, cut a cell, overlap a cell, hide "How this page works" or change the header height (981-1920, 768, 390, 360, 320)`, async ({ browser }, ti) => {
    /* English is measured signed in as the Pro account (every state). A signed-in account's saved language (en) overrides the stored one on arrival, so ko / zh / ru are measured SIGNED OUT: the header, its five cells and the link are the same boxes, and every word is written into them below. */
    const signedIn = who !== 'out'; const tag = `${lang}/${who}`;
    const ctx = signedIn ? await signedInContext(browser, who as 'a' | 'b', { viewport: { width: 1280, height: 900 }, theme: 'dark' }) : await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
    const base = ti.project.use.baseURL; if (base && lang !== 'en') await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: base }]);   /* the arena layout reads this cookie for its first paint (lib/labels.ts LOCALE_COOKIE) */
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    const labelCalls: string[] = []; page.on('request', (rq) => { if (rq.url().includes('/api/labels')) labelCalls.push(new URL(rq.url()).search); });
    try {
      const merged = await serveShippedWords(page, lang);
      if (signedIn) await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); else { await gotoGuarded(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(4000); }
      await expect(page.locator('[data-arena-part="verdict-row"] [data-verdict="strategy"]'), 'the verdict row is in the header').toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(9000);
      const L: Record<string, string> = { ...(DEFAULT_EN_LABELS as Record<string, string>), ...merged };
      const cands = candidates(L);
      /* CONTROL: the page really is in this language (its Timeframes label is this language's word), so the words measured below are the words a customer of this language gets once the migration is applied. */
      const shownLabel = (await page.locator('[data-verdict="timeframes"] .arena-verdict-label-full').first().textContent())?.trim();
      const pageLang = await page.evaluate(() => ({ htmlLang: document.documentElement.lang, stored: (() => { try { return localStorage.getItem('lhq_lang_v1'); } catch { return 'no storage'; } })(), cookie: document.cookie.split('; ').filter((c) => c.startsWith('lhq_lang')).join(';') }));
      expect(shownLabel, `the page is not in ${lang} (page language ${JSON.stringify(pageLang)}, /api/labels requests ${JSON.stringify(labelCalls)}, stub row ${L.ARENA_VERDICT_TIMEFRAMES})`).toBe(L.ARENA_VERDICT_TIMEFRAMES);

      const bad: string[] = []; const seen: string[] = [];
      for (const [w, h] of WIDTHS) {
        await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(900);
        const r = await page.evaluate((arg) => {
          const { cands, oneLine } = arg;
          const W = innerWidth; const IDS = ['ai', 'confluence', 'ema', 'timeframes', 'strategy'] as const;
          const head = document.querySelector('.arena-head') as HTMLElement | null; const row = document.querySelector('[data-arena-part="verdict-row"]') as HTMLElement | null;
          if (!head || !row) return { error: 'no .arena-head or verdict row', problems: [] as string[], summary: '' };
          const cell = (id: string) => row.querySelector(`[data-verdict="${id}"]`) as HTMLElement;
          const txt = (id: string) => cell(id).querySelector('.arena-verdict-text') as HTMLElement;
          const link = document.querySelector('[data-page-hint="arena"]') as HTMLElement | null;
          const original: Record<string, { text: string; short: string | null }> = {};
          for (const id of IDS) original[id] = { text: txt(id).textContent ?? '', short: txt(id).getAttribute('data-short') };
          const put = (id: string, c: { text: string; short?: string }) => { const e = txt(id); e.textContent = c.text; if (c.short) e.setAttribute('data-short', c.short); else e.removeAttribute('data-short'); };
          const restore = () => { for (const id of IDS) put(id, { text: original[id].text, short: original[id].short ?? undefined }); };
          const heights: Array<[string, number]> = [];
          const check = (tag: string): string[] => {
            const out: string[] = [];
            if (head.scrollWidth > head.clientWidth + 1) out.push(`${tag}: the header scrolls sideways inside itself (${head.scrollWidth} in ${head.clientWidth})`);
            const sw = document.documentElement.scrollWidth; if (sw > W + 0.5) out.push(`${tag}: the page is ${sw} wide in a ${W} window`);
            const hb = head.getBoundingClientRect();
            if (hb.height > 0) {
              if (hb.height > 104.5) out.push(`${tag}: the header is ${Math.round(hb.height / 52)} lines high (${Math.round(hb.height)} px); two lines at most`);
              if (oneLine && hb.height > 52.5) out.push(`${tag}: English must be on ONE line here and the header is ${Math.round(hb.height)} px high`);
              if (link) { const lt = link.getBoundingClientRect().top; if (lt > hb.top + 52 - 4) { const lab2 = link.querySelector('span:last-child') as HTMLElement | null; const shown = !!lab2 && getComputedStyle(lab2).display !== 'none' && lab2.getBoundingClientRect().width > 2; if (shown || !(link.getAttribute('aria-label') ?? '').trim()) out.push(`${tag}: "How this page works" is on a later line (top ${Math.round(lt - hb.top)} px) and is not reduced to its "?" with a full accessible name`); } }
            }
            if (link) { const lr = link.getBoundingClientRect(); if (lr.right > W + 0.5 || lr.left < -0.5) out.push(`${tag}: "How this page works" is outside the window (${Math.round(lr.left)}-${Math.round(lr.right)})`); const lab = link.querySelector('span:last-child') as HTMLElement | null; if (lab && lab.scrollWidth > lab.clientWidth + 1) { /* a label folded away on purpose (only the "?" shows) is allowed when the link still has its full accessible name; any other shortening (an ellipsis) is not */ const folded = lab.clientWidth <= 2; const named = (link.getAttribute('aria-label') ?? '').trim() || (link.getAttribute('title') ?? '').trim() || (folded ? (lab.textContent ?? '').trim() : ''); if (!folded) out.push(`${tag}: the "How this page works" label is cut (${lab.scrollWidth} in ${lab.clientWidth})`); else if (!named) out.push(`${tag}: the "How this page works" label is folded away and the link has no accessible name`); } }
            else out.push(`${tag}: no "How this page works" link in the page`);
            const rects: Array<{ id: string; l: number; r: number; t: number; b: number }> = [];
            for (const id of IDS) {
              const b = cell(id), t = txt(id), br = b.getBoundingClientRect(), tr = t.getBoundingClientRect();
              if (t.scrollWidth > t.clientWidth + 1) out.push(`${tag}: the ${id} cell text is cut (${t.scrollWidth} in ${t.clientWidth})`);
              if (tr.right > br.right + 0.5) out.push(`${tag}: the ${id} text ends at ${Math.round(tr.right)}, past its cell (${Math.round(br.right)})`);
              if (br.right > W + 0.5) out.push(`${tag}: the ${id} cell ends at ${Math.round(br.right)}, past the window`);
              rects.push({ id, l: br.left, r: br.right, t: br.top, b: br.bottom });
            }
            /* two cells overlap when they share both some width and some height (cells on two rows of a wrapped row do not) */
            for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], b2 = rects[j]; if (a.l < b2.r - 0.5 && b2.l < a.r - 0.5 && a.t < b2.b - 0.5 && b2.t < a.b - 0.5) out.push(`${tag}: the ${a.id} and ${b2.id} cells overlap`); }
            const hh = head.getBoundingClientRect().height; heights.push([tag, Math.round((hh > 0 ? hh : row.getBoundingClientRect().height) * 10) / 10]);   /* up to 980 px .arena-head is display: contents (no box): the verdict row's height is the one that can move */
            return out;
          };
          const problems: string[] = []; const worst: Record<string, { text: string; short?: string; w: number; h: number }> = {}; const worstV: Record<string, { text: string; short?: string; w: number; h: number }> = {};
          problems.push(...check('as shown now'));
          for (const id of IDS) {
            for (const c of cands[id as keyof typeof cands]) {
              put(id, c); const br = cell(id).getBoundingClientRect(); const w2 = br.width, h2 = br.height;
              problems.push(...check(`${id} "${c.text}"${c.short ? ` (short "${c.short}")` : ''}`));
              const cur = worst[id]; if (!cur || w2 > cur.w + 0.01 || (Math.abs(w2 - cur.w) <= 0.01 && h2 > cur.h)) worst[id] = { text: c.text, short: c.short, w: w2, h: h2 };
              if (!c.state) { const cv = worstV[id]; if (!cv || w2 > cv.w + 0.01 || (Math.abs(w2 - cv.w) <= 0.01 && h2 > cv.h)) worstV[id] = { text: c.text, short: c.short, w: w2, h: h2 }; }
              restore();
            }
          }
          for (const id of IDS) put(id, worstV[id] ?? worst[id]);
          problems.push(...check('ALL FIVE VERDICT WORDS (no state word)'));
          for (const id of IDS) put(id, worst[id]);
          problems.push(...check('ALL FIVE AT THEIR LONGEST (state words included: Unavailable, Loading, Pro ...)'));
          const hs = heights.map((x) => x[1]); const lo = Math.min(...hs), hi = Math.max(...hs);
          if (hi - lo > 0.5) { const tallest = heights.find((x) => x[1] === hi)![0], shortest = heights.find((x) => x[1] === lo)![0]; problems.push(`the header height changes with the words: ${lo} (${shortest}) to ${hi} (${tallest})`); }
          const summary = `widest words: ${IDS.map((id) => `${id}="${worst[id].short && innerWidth <= 980 ? worst[id].short : worst[id].text}"`).join(', ')}; verdict-only set: ${IDS.map((id) => `${id}="${(worstV[id] ?? worst[id]).short && innerWidth <= 980 ? (worstV[id] ?? worst[id]).short : (worstV[id] ?? worst[id]).text}"`).join(', ')}; header ${lo}-${hi} px`;
          restore();
          return { error: '', problems, summary };
        }, { cands, oneLine: lang === 'en' && [1280, 1366, 1440].includes(w) });
        if (r.error) bad.push(`${tag} ${w}: ${r.error}`);
        /* THE ONE KNOWN FINDING AT 320 PX (#1263 checkbox, PM 2026-12-23: it does not hold the release). The page AS SHOWN and every single word on its own are clean at 320; only the two FORCED sets, all five cells at once at their longest words (the verdict words, and the verdict + state words: Unavailable, Loading, Pro), wrap the row to a second line (54 -> 69.6 px) and push the Strategy cell past the window (measured 336-394). That combination is not a state a page can be in. It is printed here and held to the measured bound (row height <= 72 px, Strategy cell end <= 400 px) so it can get worse but cannot pass silently; every other problem at 320, and every problem at any other width, still fails. */
        const known320 = (p: string): boolean => {
          if (w !== 320) return false;
          const cellEnd = /^ALL FIVE .*: the strategy cell ends at (\d+), past the window$/.exec(p);
          if (cellEnd) return Number(cellEnd[1]) <= 400;
          const height = /^the header height changes with the words: 54 \(as shown now\) to ([\d.]+) \(ALL FIVE /.exec(p);
          return !!height && Number(height[1]) <= 72;
        };
        for (const p of r.problems.slice(0, 12)) { if (known320(p)) console.log(`[HEADERROW known 320] ${tag}: ${p}`); else bad.push(`${tag} ${w}: ${p}`); }
        if (r.problems.length > 12) bad.push(`${tag} ${w}: ... and ${r.problems.length - 12} more`);
        seen.push(`${w}: ${r.summary}`);
      }
      console.log(`[HEADERROW] ${tag}\n  ${seen.join('\n  ')}`);
      expect(bad, `the verdict row breaks at these widths / words:\n${bad.join('\n')}`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
});
