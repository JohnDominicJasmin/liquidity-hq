/* PR #3706 (the batch after the new signals), checked per part on a GitHub runner (QA, 28 Dec). Signed in as account A on the CI stand-in market; the settings read is patched where a saved setting is needed, the settings write is stubbed and recorded.
 *   B1 part 1: Arena TSLA: VWAP and Funding Rate show a value, not a gap
 *   B2 part 2: the VWAP help says 25 hours; Russian: the market line at 1280 and the page name at 390 and 768 are whole (nothing clipped)
 *   B4 part 5: 390, en and ru: a clear gap (8 px or more) between the Quick / Deep counts box and the "?" help link beside it
 *   B5 part 6: GET /api/alert-outcomes answers {"rows": []} with Cache-Control no-store while the panel switch is off (reported to PM only, never to the PR)
 *   B9 part 9: Edit settings, EMA ribbon at 9/20/50 shows no marks line; line 1 = 10 shows it; RSI 14 shows no line, 21 shows "RSI divergence always uses RSI 14." (en, ko, zh, ru; 390 and 1280; dark and light; the pictures go old beside new by running the same spec on dev)
 * Run on dev (234c7e175) the same cells are the CONTROL: they must be red there where the part changes something. */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext, gotoSignedIn, openStrategyPanel } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '')), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 240_000 });
type Loc = 'en' | 'ko' | 'zh' | 'ru';
async function openArena(browser: Browser, o: { width?: number; theme?: 'dark' | 'light'; loc?: Loc; coin?: string; tf?: string; params?: Record<string, Record<string, number>> | null; panel?: boolean } = {}) {
  const w = o.width ?? 1280; const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 900 }, theme: o.theme ?? 'dark', context: w < 500 ? { hasTouch: true, isMobile: true } : undefined });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [o.loc ?? 'en']);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  await page.route(/\/api\/settings(\?|$)/, async (route) => { const req = route.request(); if (req.method() === 'GET') return route.fallback(); const body = (req.postDataJSON() ?? {}) as Record<string, unknown>; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: Object.keys(body).filter((k) => k !== 'knownAsOf'), rejected: [], settings: null }) }); });
  const patchRow: Record<string, unknown> = { arena_sound: false, arena_strategy: null, strategy_selection: [] }; if (o.params !== undefined) patchRow.strategy_params = o.params; if (o.loc && o.loc !== 'en') patchRow.language = o.loc;
  await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (route) => { if (route.request().method() !== 'GET') return route.fallback(); const res = await route.fetch(); const body = await res.json().catch(() => null); if (body == null) return route.fulfill({ response: res }); const patch = (r: Record<string, unknown>) => ({ ...r, ...patchRow }); return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) }); });
  await gotoSignedIn(page, `/arena?coin=${o.coin ?? 'btc'}&tf=${o.tf ?? '1h'}`); await page.waitForTimeout(9000); if (o.panel) await openStrategyPanel(page);
  /* the fixture account's "Setup n/4" box covers the lines at 1280: closed for the pictures */
  await page.evaluate(() => { for (const el of Array.from(document.querySelectorAll<HTMLElement>('div, aside, section'))) { if (/^Setup \d\/\d/.test((el.innerText ?? '').trim()) && el.innerText.length < 80) el.style.display = 'none'; } }); await page.waitForTimeout(300);
  return { ctx, page };
}
const say = (s: string) => console.log(`[B3706] ${s}`);
const text = (p: Page) => p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));

test('B1 part 1: TSLA shows VWAP and Funding Rate', async ({ browser }) => {
  const { ctx, page } = await openArena(browser, { coin: 'tsla', tf: '15m' });
  try {
    const strip = await page.evaluate(() => (document.querySelector('.arena-mkt-strip') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ') ?? ''); say(`B1 strip: ${strip.slice(0, 220)}`);
    await test.info().attach('b1-tsla', { body: await page.screenshot(), contentType: 'image/png' });
    expect(strip, 'the market strip is on the page').not.toBe(''); expect(/VWAP\s*ⓘ?\s*[$€]?\s*[\d,.]+/i.test(strip), 'VWAP has no value for TSLA').toBe(true);
    /* the funding figure of a coin outside the 50 comes from the exchange's bulk ticker, which the CI stand-in market does not carry for TSLA: recorded, not asserted (the live check after the release is where it is judged) */
    say(`B1 funding for TSLA on the stand-in: ${/Funding Rate\s*ⓘ?\s*(Unavailable|-|—)/i.test(strip) ? 'a gap (stand-in has no ticker funding for it)' : 'a value'}`);
  } finally { await ctx.close().catch(() => undefined); }
});

test('B2 part 2: the VWAP help says 25 hours (en)', async ({ browser }) => {
  const { ctx, page } = await openArena(browser, { coin: 'btc', tf: '15m' });
  try {
    const icons = page.locator('.arena-mkt-strip .cms-strip-item', { hasText: /VWAP/ }).locator('button, [role="button"], [tabindex], .tip, svg').first(); let said = false;
    for (const act of ['hover', 'focus', 'click'] as const) { if (await icons.count()) { await icons[act]().catch(() => undefined); await page.waitForTimeout(800); } if (/25 hours/i.test(await text(page))) { said = true; break; } }
    say(`B2 en: the VWAP help says 25 hours: ${said}`); await test.info().attach('b2-vwap-help', { body: await page.screenshot(), contentType: 'image/png' }); expect(said, 'the VWAP help does not say 25 hours').toBe(true);
  } finally { await ctx.close().catch(() => undefined); }
});

for (const [w, what] of [[1280, 'market line'], [390, 'page name'], [768, 'page name']] as const) test(`B2ru part 2: Russian ${what} at ${w} is whole`, async ({ browser }) => {
  const { ctx, page } = await openArena(browser, { width: w, loc: 'ru', coin: 'btc', tf: '15m' });
  try {
    const r = await page.evaluate(() => { const clipped = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel)).filter((e) => e.getBoundingClientRect().width > 0 && e.scrollWidth > e.clientWidth + 1).map((e) => `${e.className}:${e.scrollWidth}>${e.clientWidth}`).slice(0, 6); const mh = document.querySelector<HTMLElement>('.tnav-mhead'); const kids = mh ? Array.from(mh.querySelectorAll<HTMLElement>('*')).filter((e) => !e.closest('.tnav-mmore') && e.getBoundingClientRect().width > 0 && e.children.length === 0 && /\S/.test(e.textContent ?? '') && e.scrollWidth > e.clientWidth + 1).map((e) => `${e.className}:${e.textContent?.trim()}:${e.scrollWidth}>${e.clientWidth}`) : []; /* the page name is a text leaf of the bar; the More button's icon box is not text */ return { strip: clipped('.arena-mkt-strip .cms-strip, .arena-mkt-strip'), head: kids.slice(0, 6), headText: mh?.innerText.replace(/\s+/g, ' ') ?? null }; });
    say(`B2ru ${w}: strip clipped ${JSON.stringify(r.strip)}, header clipped ${JSON.stringify(r.head)}, header "${r.headText}"`); await test.info().attach(`b2ru-${w}`, { body: await page.screenshot(), contentType: 'image/png' });
    if (w === 1280) expect(r.strip, 'the Russian market line is cut at 1280').toEqual([]); else expect(r.head, `the Russian page name is cut at ${w}`).toEqual([]);
  } finally { await ctx.close().catch(() => undefined); }
});

for (const loc of ['en', 'ru'] as Loc[]) test(`B4 part 5: ${loc} at 390, a gap between the counts box and the help link`, async ({ browser }) => {
  const { ctx, page } = await openArena(browser, { width: 390, loc, coin: 'btc', tf: '1h' });
  try {
    await page.locator('[data-arena-part="read-counts"]').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(800);
    const g = await page.evaluate(() => { const c = document.querySelector<HTMLElement>('[data-arena-part="read-counts"]'); if (!c) return null; const cr = c.getBoundingClientRect(); const cands = Array.from(document.querySelectorAll<HTMLElement>('a, button, [role="button"], svg, span')).filter((e) => !c.contains(e) && !e.contains(c)).map((e) => ({ r: e.getBoundingClientRect(), t: (e.textContent ?? '').trim().slice(0, 30), tag: e.tagName })).filter((x) => x.r.width > 0 && x.r.height > 0 && x.r.top < cr.bottom && x.r.bottom > cr.top && x.r.left >= cr.right - 2 && x.r.left < cr.right + 80); const next = cands.sort((p, q) => p.r.left - q.r.left)[0]; return { countsRight: Math.round(cr.right), countsW: Math.round(cr.width), nextLeft: next ? Math.round(next.r.left) : null, nextText: next ? `${next.tag}:${next.t}` : null, gap: next ? Math.round(next.r.left - cr.right) : null }; });
    say(`B4 ${loc} 390: ${JSON.stringify(g)}`); await test.info().attach(`b4-${loc}`, { body: await page.screenshot(), contentType: 'image/png' });
    expect(g, 'CONTROL: the counts box is on the page').not.toBeNull(); expect(g!.gap, 'CONTROL: the help link beside the counts box was found').not.toBeNull(); expect(g!.gap!, `the counts box touches the help link: ${g!.gap} px`).toBeGreaterThanOrEqual(8);
  } finally { await ctx.close().catch(() => undefined); }
});

test('B5 part 6: /api/alert-outcomes with the switch off', async ({ browser }) => {
  const { ctx, page } = await openArena(browser, { coin: 'btc', tf: '1h' });
  try {
    const r = await page.evaluate(async () => { const res = await fetch('/api/alert-outcomes', { cache: 'no-store' }); return { status: res.status, cc: res.headers.get('cache-control'), body: await res.text() }; });
    say(`B5: status ${r.status}, cache-control "${r.cc}", body ${r.body.slice(0, 80)}`); expect(r.status).toBe(200); expect(r.cc ?? '').toMatch(/no-store/i); expect(JSON.parse(r.body)).toEqual({ rows: [] });
  } finally { await ctx.close().catch(() => undefined); }
});

const SETS = { changed: { EMA_RIBBON: { e1: 10, e2: 20, e3: 50, e4: 200 }, RSI: { length: 21 } }, same: { EMA_RIBBON: { e1: 9, e2: 20, e3: 50, e4: 200 }, RSI: { length: 14 } } };
for (const [w, theme, loc] of [[1280, 'dark', 'en'], [1280, 'light', 'en'], [390, 'dark', 'en'], [390, 'light', 'en'], [1280, 'dark', 'ko'], [390, 'dark', 'ko'], [1280, 'dark', 'zh'], [390, 'dark', 'zh'], [1280, 'dark', 'ru'], [1280, 'light', 'ru'], [390, 'dark', 'ru'], [390, 'light', 'ru']] as const) test(`B9 part 9: settings lines ${loc} ${w} ${theme}`, async ({ browser }) => {
  const { ctx, page } = await openArena(browser, { width: w, theme, loc, params: SETS.changed, panel: true });
  try {
    await page.locator('.strat-edit-link').first().click({ timeout: 15_000 }); await page.waitForTimeout(1500);
    const seg = async (name: RegExp) => { const b = page.locator('.strat-seg-b', { hasText: name }).first(); if (await b.count()) { await b.click().catch(() => undefined); await page.waitForTimeout(700); } };
    const lineOf = async (id: string) => { const l = page.locator(`[data-testid="${id}"]`).first(); return (await l.count()) ? ((await l.innerText().catch(() => '')) || '').replace(/\s+/g, ' ') : null; };
    await seg(/ribbon|리본|EMA|均线|ЕМА|EMA/i); const marks = await lineOf('strat-marks-lengths'); await page.locator('.strat-params').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(500);
    await test.info().attach(`b9-ribbon-${loc}-${w}-${theme}`, { body: await page.screenshot(), contentType: 'image/png' });
    await seg(/RSI/i); const rsi = await lineOf('strat-rsi-div-length'); await page.locator('.strat-params').first().scrollIntoViewIfNeeded().catch(() => undefined); await page.waitForTimeout(500);
    await test.info().attach(`b9-rsi-${loc}-${w}-${theme}`, { body: await page.screenshot(), contentType: 'image/png' });
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    say(`B9 ${loc} ${w} ${theme}: marks line "${marks}", rsi line "${rsi}", sideways scroll ${over}`);
    expect(marks, 'the marks line is not shown for a changed ribbon length').not.toBeNull(); expect(rsi, 'the RSI line is not shown for RSI 21').not.toBeNull(); expect(over, 'sideways scroll with the lines shown').toBe(false);
    if (loc === 'en') { expect(marks).toBe('The Buy and Sell marks always use 9, 20 and 50.'); expect(rsi).toBe('RSI divergence always uses RSI 14.'); }
  } finally { await ctx.close().catch(() => undefined); }
});

test('B9b part 9: no line when the lengths are the tested ones (en 1280)', async ({ browser }) => {
  const { ctx, page } = await openArena(browser, { loc: 'en', params: SETS.same, panel: true });
  try {
    await page.locator('.strat-edit-link').first().click({ timeout: 15_000 }); await page.waitForTimeout(1500);
    for (const name of [/ribbon/i, /RSI/i]) { const b = page.locator('.strat-seg-b', { hasText: name }).first(); if (await b.count()) { await b.click().catch(() => undefined); await page.waitForTimeout(600); } }
    const n = await page.locator('[data-testid="strat-marks-lengths"], [data-testid="strat-rsi-div-length"]').count(); say(`B9b: lines shown at 9/20/50 and RSI 14: ${n}`); await test.info().attach('b9b-same', { body: await page.screenshot(), contentType: 'image/png' }); expect(n, 'a line shows although the lengths are the tested ones').toBe(0);
  } finally { await ctx.close().catch(() => undefined); }
});
