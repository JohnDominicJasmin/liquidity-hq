/* THE QUESTION BEHIND arena-verdict-nodata-3524 V1 (PM, 2 Jan 2027): at 320, 360 and 390 the row measured 86, 70 and 70 px against the test's 54.5. Signed in WITHOUT a strategy the phone row must be 54 again once the settings are read; WITH a strategy it may be as high as its tallest real phrase and no higher. Fixture A, the account row answered by the test in both states (arena_strategy null / 'ema_stack'), so no earlier test can have left a strategy behind. Printed for every width and state: the row's height, its --vrow-h and data-vfit, whether a strategy is set (the account row and the browser's copy), the phrase of the Strategy cell that needs the most height, and every cell's own height with that phrase in it.
 * JUDGED: no strategy: the row is at most 54.5 px (a taller row is a fault of the row's own reserve: the numbers name it). With a strategy: the row is at most the tallest phrase's height + 1 px, and no text is cut. Local database run; nothing is written. Proves no unit test. */
import { test, expect } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext, gotoSignedIn } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 600_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[VROW3524] ${s}`);
const problems: string[] = []; const table: string[] = [];
type Read = { rowH: number; vrowH: string; vfit: string | null; kids: number; heights: number[]; cut: number; strategySet: string; tallest: { text: string; h: number } | null; phrases: Array<{ text: string; h: number }>; strategyCellText: string };
for (const width of [320, 360, 390]) for (const strategy of [null, 'ema_stack'] as const) test(`R. ${width} px, ${strategy ? 'WITH the EMA strategy' : 'WITHOUT a strategy'}: the phone row's height and the tallest phrase`, async ({ browser }) => {
  const label = `${width} ${strategy ?? 'no strategy'}`; const ctx = await signedInContext(browser, 'a', { viewport: { width, height: 740 }, theme: 'dark', context: { hasTouch: true, isMobile: true } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await page.setViewportSize({ width, height: 740 });
  await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (route) => { if (route.request().method() !== 'GET') return route.fallback(); const res = await route.fetch(); const body = await res.json().catch(() => null); if (body == null) return route.fulfill({ response: res }); const patch = (r: Record<string, unknown>) => ({ ...r, arena_strategy: strategy }); return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) }); });
  await page.route(/\/api\/settings(\?|$)/, async (route) => { const q = route.request(); if (q.method() === 'GET') return route.fallback(); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: Object.keys((q.postDataJSON() ?? {}) as object).filter((k) => k !== 'knownAsOf'), rejected: [], settings: null }) }); });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(12_000);
    const r: Read | null = await page.evaluate(() => {
      const row = document.querySelector('.arena-head > .arena-verdicts') as HTMLElement | null; if (!row) return null;
      const kids = Array.from(row.children) as HTMLElement[]; const cell = kids[kids.length - 1]; const textEl = (cell?.querySelector('.arena-verdict-text') as HTMLElement | null) ?? null;
      const phrases = ['Wait', 'Long', 'Short', 'Wait, last Buy Dec 31, 11:59 PM', 'Wait, last Sell Dec 31, 11:59 PM', 'Wait, last Buy 12/31/2027, 11:59:59 PM'].map((text) => { if (!textEl) return { text, h: 0 }; const keep = textEl.textContent; textEl.textContent = text; const h = Math.round(cell.scrollHeight * 10) / 10; textEl.textContent = keep; return { text, h }; });
      const tallest = phrases.length ? phrases.reduce((a, b) => (b.h > a.h ? b : a)) : null;
      let browserCopy = ''; try { browserCopy = String((JSON.parse(localStorage.getItem('lhq_settings_v1') ?? '{}') as { arena_strategy?: unknown }).arena_strategy ?? null); } catch { /* none */ }
      const cut = kids.filter((k) => k.scrollWidth > k.clientWidth + 1 || k.scrollHeight > k.clientHeight + 1).length;
      return { rowH: Math.round(row.getBoundingClientRect().height * 10) / 10, vrowH: row.style.getPropertyValue('--vrow-h') || getComputedStyle(row).getPropertyValue('--vrow-h') || '(none)', vfit: row.getAttribute('data-vfit'), kids: kids.length, heights: kids.map((k) => Math.round(k.scrollHeight * 10) / 10), cut, strategySet: `account row ${'STRAT'}; browser copy ${browserCopy}`, tallest, phrases, strategyCellText: textEl?.textContent ?? '' };
    });
    if (!r) { problems.push(`${label}: no .arena-head > .arena-verdicts on the page (the phone row is not drawn at this width)`); return; }
    table.push(`${label}: row ${r.rowH} px, --vrow-h ${r.vrowH}, data-vfit ${r.vfit}, ${r.kids} cells with heights ${JSON.stringify(r.heights)}, cut ${r.cut}; set by the test: ${strategy ?? 'null'}; ${r.strategySet.replace('STRAT', String(strategy))}; tallest phrase "${r.tallest?.text}" needs ${r.tallest?.h} px; the Strategy cell says "${r.strategyCellText}"; phrases ${JSON.stringify(r.phrases)}`);
    if (!strategy) { if (r.rowH > 54.5) problems.push(`${label}: WITHOUT a strategy the row is ${r.rowH} px high (must be 54 again once the settings are read): --vrow-h ${r.vrowH}, vfit ${r.vfit}`); }
    else { const limit = Math.max(54, r.tallest?.h ?? 0, ...r.heights) + 1; if (r.rowH > limit) problems.push(`${label}: WITH a strategy the row is ${r.rowH} px, more than its tallest real phrase needs (${limit - 1} px)`); }
    if (r.cut > 0) problems.push(`${label}: ${r.cut} cell(s) cut their text`);
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT VROW', async () => { say('TABLE:\n' + table.join('\n')); const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(u, u.join('\n')).toEqual([]); });
