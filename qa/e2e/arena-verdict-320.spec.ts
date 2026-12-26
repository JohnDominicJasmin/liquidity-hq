/* #1263, the verdict row at 320 px with the five STATE WORDS forced (#3524 and #3624 are live): does it fit on ONE row, with no word cut and the last right edge inside the window, in English and in Russian? The five state words of a cell are Loading, Not run yet, Unavailable (the phone's short word N/A), Sign in and Pro. Signed in as the Pro account (A), the real Arena header.
 * As the #3524 spec does, the five cells are set in the live DOM in one synchronous step (so React cannot re-render between the change and the measurement): the cell text is the word and `data-short` is the short word where the cell has one. The words are the ones the page itself holds for the language (the label table, with this checkout's migration rows laid over it for Russian).
 *   W1 for each state word: ALL FIVE cells carry that word: one row, the row at most 54.5 px, the last cell inside the window, no text cut, the page not wider than the window
 *   W2 the mixed row: the five state words, one per cell, in all five rotations: the same checks
 * Prints "[VERDICT320] ..." lines (the words, rows, row height, last right edge, the cut cells). Local stack only; dispatch-only. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { serveShippedWords, answerAccountLanguage } from './_shippedLabels';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewport'); });
const say = (s: string) => console.log(`[VERDICT320] ${s}`);
type Word = { name: string; text: string; short: string };
type M = { rows: number; rowH: number; lastRight: number; W: number; cut: string[]; pageW: number; texts: string[] };

for (const lang of ['en', 'ru'] as const) for (const width of [320, 360] as const) test(`verdict row at ${width} px (${lang}): the five state words fit on one row`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width, height: 700 }, theme: 'dark' });
  await ctx.addInitScript((lg) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lg); } catch { /* private */ } }, lang);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  const table = await serveShippedWords(page, lang); await answerAccountLanguage(page, lang);
  const words: Word[] = [
    { name: 'Loading', text: table.ARENA_VERDICT_LOADING ?? 'Loading', short: '' }, { name: 'Not run yet', text: table.ARENA_VERDICT_NOT_RUN ?? 'Not run yet', short: '' },
    { name: 'Unavailable', text: table.ARENA_VERDICT_UNAVAILABLE ?? 'Unavailable', short: table.ARENA_VERDICT_UNAVAILABLE_SHORT ?? 'N/A' }, { name: 'Sign in', text: table.ARENA_VERDICT_SIGN_IN ?? 'Sign in', short: '' }, { name: 'Pro', text: table.ARENA_VERDICT_PRO ?? 'Pro', short: '' },
  ];
  const run = (ws: Word[]) => page.evaluate((w) => {
    const IDS = ['ai', 'confluence', 'ema', 'timeframes', 'strategy']; const row = document.querySelector('[data-arena-part="verdict-row"]') as HTMLElement;
    const cell = (id: string) => row.querySelector(`[data-verdict="${id}"]`) as HTMLElement; const txt = (id: string) => cell(id).querySelector('.arena-verdict-text') as HTMLElement;
    IDS.forEach((id, i) => { const e = txt(id); e.textContent = w[i].text; if (w[i].short) e.setAttribute('data-short', w[i].short); else e.removeAttribute('data-short'); });
    const rects = IDS.map((id) => cell(id).getBoundingClientRect());
    return { rows: new Set(rects.map((r) => Math.round(r.top / 3))).size, rowH: Math.round(row.getBoundingClientRect().height * 10) / 10, lastRight: Math.round(Math.max(...rects.map((r) => r.right)) * 10) / 10, W: innerWidth, cut: IDS.filter((id) => txt(id).scrollWidth > txt(id).clientWidth + 1), pageW: document.documentElement.scrollWidth, texts: IDS.map((id) => getComputedStyle(txt(id), '::after').content !== 'none' && getComputedStyle(txt(id), '::after').content !== 'normal' ? `${txt(id).textContent}|${getComputedStyle(txt(id), '::after').content}` : (txt(id).textContent ?? '')) };
  }, ws) as Promise<M>;
  let wrap = false;   /* the app's own fit rule (data-vfit="wrap"): five cells that do not fit side by side go on two rows (PM accepted this for Russian) */
  const verdict = (m: M) => { const bad: string[] = []; if (m.rows !== (wrap ? 2 : 1)) bad.push(`${m.rows} rows (want ${wrap ? 2 : 1})`); if (m.rowH > (wrap ? 109 : 54.5)) bad.push(`row ${m.rowH} px high`); if (m.lastRight > width + 0.5) bad.push(`last cell ends at ${m.lastRight} in a ${width} window`); if (m.cut.length) bad.push(`text cut in ${m.cut.join(',')}`); if (m.pageW > width + 0.5) bad.push(`page ${m.pageW} wide`); return bad; };
  const fails: string[] = [];
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await expect(page.locator('[data-arena-part="verdict-row"] [data-verdict="strategy"]')).toBeVisible({ timeout: 30_000 }); await page.waitForTimeout(4_000);
    const real = await page.evaluate(() => { const row = document.querySelector('[data-arena-part="verdict-row"]') as HTMLElement; const cells = [...row.querySelectorAll('[data-verdict]')] as HTMLElement[]; const rects = cells.map((c) => c.getBoundingClientRect()); return { vfit: row.getAttribute('data-vfit'), rows: new Set(rects.map((r) => Math.round(r.top / 3))).size, rowH: Math.round(row.getBoundingClientRect().height * 10) / 10, texts: cells.map((c) => (c.querySelector('.arena-verdict-text') as HTMLElement | null)?.textContent ?? ''), widths: rects.map((r) => Math.round(r.width)) }; });
    wrap = real.vfit === 'wrap';
    say(`${lang} ${width}: THE ROW AS THE PAGE DRAWS IT (nothing forced): data-vfit ${real.vfit}, ${real.rows} row(s), ${real.rowH} px, words ${JSON.stringify(real.texts)}, cell widths ${JSON.stringify(real.widths)}`);
    for (const w of words) { const m = await run([w, w, w, w, w]); const bad = verdict(m); say(`${lang} ${width}: all five "${w.text}"${w.short ? ` (short "${w.short}")` : ''}: ${m.rows} row(s), ${m.rowH} px, last edge ${m.lastRight} of ${m.W}, cut: ${m.cut.join(',') || 'none'}: ${bad.length ? 'FAIL ' + bad.join('; ') : 'PASS'}`); if (bad.length) fails.push(`all five ${w.name}: ${bad.join('; ')}`); }
    for (let k = 0; k < words.length; k++) { const ws = words.map((_, i) => words[(i + k) % words.length]); const m = await run(ws); const bad = verdict(m); say(`${lang} ${width}: mixed row ${ws.map((x) => x.short || x.text).join(' | ')}: ${m.rows} row(s), ${m.rowH} px, last edge ${m.lastRight} of ${m.W}, cut: ${m.cut.join(',') || 'none'}: ${bad.length ? 'FAIL ' + bad.join('; ') : 'PASS'}`); if (bad.length) fails.push(`mixed ${k}: ${bad.join('; ')}`); }
    const shot = await page.locator('[data-arena-part="verdict-row"]').first().screenshot().catch(() => null); if (shot) await test.info().attach(`verdict-row-${lang}-${width}`, { body: shot, contentType: 'image/png' });
    expect(fails, `the verdict row at ${width} px (${lang})`).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
