/* QA: THE WORDS OF AN ENDED VWAP CALL FIT THE CARD AT 390 PX (PR #3564, line 5 of its "How to test (QA)": "390 px: the words fit the card (one line in English and Russian)").
 * The two unit tests the PR carries (vwapCallEnds, vwapCallEndedWords) pin the rule and the English words; they cannot see a screen. This is the one browser case: FIXED 5-minute candles, so there is no live data.
 *
 * THE CANDLES (BTC, 5m, answered at /api/market/klines the way arena-pick-stall.spec.ts answers 15m): the closed candles of the CURRENT UTC day (the strategy reads only its own day) are built so the VWAP reclaim has
 * a BUY (or, mirrored, a SELL) on the second-last closed candle and the LAST closed candle closes back through the signal candle's VWAP: the call has just ended. BUY day: closes fall from 110 by 0.03 per candle, then a signal
 * candle that closes at 125 (above the running VWAP after at least three closes below it), then a last candle that closes at 60 (below that VWAP). SELL day: the mirror (200 - close). Every price is scaled so the last close is
 * about the synthetic live price (70,000). The expected words are the PR's: "Buy ended: price closed back below VWAP." / "Sell ended: price closed back above VWAP." and, from the held migration in the PR (Russian rows), "Покупка завершена: закрытие ниже VWAP." / "Продажа завершена: закрытие выше VWAP.".
 * CLOCK LIMIT: the day needs at least 9 closed 5m candles, so the case SKIPS (and says so) in the first 45 minutes after 00:00 UTC.
 *
 * CASES (signed in as the Pro fixture A, 390x844 touch, BTC 5m, strategy VWAP reclaim picked from the strategy row): 2 sides x {en dark, en light, ru dark, ru light} = 8 tests. Each asserts
 *   V0 the page really is in the language under test (a signed-in account's saved language wins over localStorage, so the page's own settings read is answered with it: _shippedLabels.answerAccountLanguage; the run needs the held migration's DEV block in the runner database: qa/localdb/apply-label-migrations.mjs);
 *   V1 the call box shows WAIT (data-verdict="wait") with the PR's words IN THAT LANGUAGE (an English page the English words, a ru page the Russian words of the migration; English in a ru page is red);
 *   V2 the words are on ONE line (the text's line boxes share one top) and are not cut (the paragraph's scrollWidth <= its clientWidth, no ellipsis clamp);
 *   V3 the words stay inside the card: the paragraph's right edge is inside the call box and inside the window, and the page does not scroll sideways (scrollWidth <= innerWidth).
 * Prints `[ENDED3564] <side> <lang> <theme>: {...}`.
 *
 * PLANTED DEFECT (named from the PR diff): in lib/strategies/vwapReclaim.ts, `reasonKeyFor: r => (r.params.endedBuy ? 'STRAT_VWAP_ENDED_BUY' : ...)` returning null (or running on dev, which has no such rule): V1 goes red (the card shows
 * the generic "No fresh VWAP cross..." line, not the words), V2 and V3 are not reached. Making the Russian row longer than the card (the migration's ru value) turns V2 red in the ru tests only.
 * RUN (the lead dispatches it on the PR head and on dev, desktop project; red on dev, green on the head):
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=vwap-call-ended-fit-3564 -f project=desktop */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, openStrategyPanel, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { answerAccountLanguage } from './_shippedLabels';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

const TF = 300_000, DAY = 86_400_000;
const WORDS = {
  buy: { en: 'Buy ended: price closed back below VWAP.', ru: 'Покупка завершена: закрытие ниже VWAP.' },
  sell: { en: 'Sell ended: price closed back above VWAP.', ru: 'Продажа завершена: закрытие выше VWAP.' },
} as const;
const GENERIC_EN = 'No fresh VWAP cross';
const say = (s: string) => console.log(s);
const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** The closed 5m candles: 300 candles ending at the last closed bucket, the current UTC day built as described above. Rows are [open, high, low, close]. Returns null when the UTC day has fewer than 9 closed candles. */
function build(side: 'buy' | 'sell', now: number): { tEnd: number; rows: Array<[number, number, number, number]> } | null {
  const tEnd = Math.floor(now / TF) * TF - TF;
  const day0 = Math.floor(tEnd / DAY) * DAY;
  const n = Math.round((tEnd - day0) / TF) + 1;       // closed candles of this UTC day
  if (n < 9) return null;
  const N = 300;
  const dayCloses: number[] = [];
  for (let i = 0; i < n - 2; i++) dayCloses.push(110 - 0.03 * i);   // always under the running VWAP of the candles before it (a slow fall, so a long day stays above zero)
  dayCloses.push(125);                                          // the signal candle
  dayCloses.push(60);                                           // the last closed candle: closes back through the signal candle's VWAP
  const closes: number[] = [];
  for (let i = 0; i < N - n; i++) closes.push(100 + (i % 2) * 0.2);   // the day before: quiet
  closes.push(...dayCloses);
  const mirrored = side === 'sell' ? closes.map((c) => 200 - c) : closes;
  const scale = 70_000 / mirrored[mirrored.length - 1];
  let prev = mirrored[0];
  const rows = mirrored.map((c, i) => { const o = i === 0 ? c : prev; prev = c; return [o * scale, (Math.max(o, c) + 0.3) * scale, (Math.min(o, c) - 0.3) * scale, c * scale] as [number, number, number, number]; });
  return { tEnd, rows };
}

async function lines(page: Page) {
  return page.evaluate(() => {
    const p = document.querySelector('[data-testid="strategy-call-reason"]') as HTMLElement | null;
    const box = document.querySelector('[data-testid="strategy-call-box"]') as HTMLElement | null;
    const verdict = document.querySelector('[data-testid="strategy-call-verdict"]') as HTMLElement | null;
    if (!p || !box) return null;
    const range = document.createRange(); range.selectNodeContents(p);
    const tops = Array.from(new Set(Array.from(range.getClientRects()).filter((r) => r.width > 0).map((r) => Math.round(r.top))));
    const pr = p.getBoundingClientRect(); const br = box.getBoundingClientRect();
    return { text: (p.textContent ?? '').replace(/\s+/g, ' ').trim(), verdict: verdict?.getAttribute('data-verdict') ?? null, lineCount: tops.length, scrollWidth: p.scrollWidth, clientWidth: p.clientWidth,
      textRight: Math.max(...Array.from(range.getClientRects()).map((r) => r.right)), htmlLang: document.documentElement.lang, dataLang: document.documentElement.getAttribute('data-lang'), storedLang: (() => { try { return localStorage.getItem('lhq_lang_v1'); } catch { return null; } })(), pRight: pr.right, boxRight: br.right, boxLeft: br.left, innerWidth: window.innerWidth, docScrollWidth: document.documentElement.scrollWidth };
  });
}

for (const side of ['buy', 'sell'] as const) for (const [lang, theme] of [['en', 'dark'], ['en', 'light'], ['ru', 'dark'], ['ru', 'light']] as const) {
  test(`${side} ended, ${lang} ${theme}, 390x844: the words fit the card on one line`, async ({ browser }) => {
    test.setTimeout(240_000);
    const fixture = build(side, Date.now());
    test.skip(fixture === null, 'the UTC day has fewer than 9 closed 5-minute candles (before about 00:45 UTC): the ended call cannot be built from fixed candles');
    const { tEnd, rows } = fixture!; const last = rows.length - 1;
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme, context: { hasTouch: true, isMobile: true } });
    await ctx.addInitScript((lg) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lg); } catch { /* private */ } }, lang);
    const page = await ctx.newPage();
    try {
      await installPaidAiFence(page); await installSyntheticSocket(page);
      await answerAccountLanguage(page, lang);   // a signed-in account's saved language (en) wins over localStorage on arrival (components/LanguageSync.tsx): answer the page's own settings read with the language under test (response only, nothing written)
      await page.route('**/api/market/klines**', async (r) => {
        const u = new URL(r.request().url());
        if (u.searchParams.get('symbol') !== 'BTCUSDT' || u.searchParams.get('interval') !== '5') return r.fallback();
        const lim = Number(u.searchParams.get('limit') ?? 1000);
        const list = rows.map(([o, h, l, c], i) => [String(tEnd - (last - i) * TF), String(o), String(h), String(l), String(c), '100', String(100 * c)]).reverse().slice(0, lim);
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { symbol: 'BTCUSDT', category: 'linear', list }, retExtInfo: {}, time: Date.now() }) });
      });
      await gotoSignedIn(page, '/arena?coin=btc&tf=5m');
      await pickStrategy(page, 'vwap_reclaim');
      await openStrategyPanel(page);
      await expect(page.locator('[data-testid="strategy-call-reason"]').first(), 'no call box with a reason on screen after picking VWAP reclaim').toBeVisible({ timeout: 45_000 });
      await page.waitForTimeout(4000);
      const m = await lines(page);
      const api = await page.evaluate(async () => { const o: Record<string, string | null> = {}; for (const lc of ['en', 'ru']) { try { const j = await (await fetch('/api/labels?locale=' + lc, { cache: 'no-store' })).json(); const d = j.labels ?? j; o[lc + '.BUY'] = d.STRAT_VWAP_ENDED_BUY ?? null; o[lc + '.SELL'] = d.STRAT_VWAP_ENDED_SELL ?? null; } catch (e) { o[lc] = 'ERR ' + String(e); } } return o; });
      say(`[ENDED3564-API] ${side} ${lang} ${theme}: ${JSON.stringify(api)}`);
      expect(m, 'the call box could not be measured').not.toBeNull();
      const shown = norm(m!.text);
      const which = shown === WORDS[side].en ? 'en' : shown === WORDS[side].ru ? 'ru' : shown.startsWith(GENERIC_EN) ? 'generic' : 'other';
      say(`[ENDED3564] ${side} ${lang} ${theme}: ${JSON.stringify({ ...m, shown, which })}`);
      expect(m!.verdict, 'V1: the card is not on WAIT').toBe('wait');
      expect(m!.storedLang, `V0: the page is not in ${lang} (stored language ${m!.storedLang}, html data-lang ${m!.dataLang}): the language under test never took effect`).toBe(lang);
      expect(which, `V1: a ${lang} page must show the ${lang} words of the PR ("${WORDS[side][lang]}"), it shows "${shown}" (${which})`).toBe(lang);
      expect(m!.lineCount, `V2: the words take ${m!.lineCount} lines at 390 px`).toBe(1);
      expect(m!.scrollWidth, `V2: the words are cut (scrollWidth ${m!.scrollWidth} > clientWidth ${m!.clientWidth})`).toBeLessThanOrEqual(m!.clientWidth);
      expect(m!.textRight, `V3: the words run past the card (${m!.textRight} > ${m!.boxRight})`).toBeLessThanOrEqual(m!.boxRight + 0.5);
      expect(m!.textRight, `V3: the words run past the window (${m!.textRight} > ${m!.innerWidth})`).toBeLessThanOrEqual(m!.innerWidth);
      expect(m!.docScrollWidth, `V3: the page scrolls sideways (${m!.docScrollWidth} > ${m!.innerWidth})`).toBeLessThanOrEqual(m!.innerWidth);
    } finally { await ctx.close().catch(() => {}); }
  });
}
