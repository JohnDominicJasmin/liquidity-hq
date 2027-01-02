/* ROW 388 (e), "THE BUY OF ... IS OVER", ON CANDLES THE TEST MAKES (PM, 2 Jan 2027): a local build of Dev's head (b96fe598a / 496f79a39), Pro account A, BTC 1h, the EMA strategy picked. The series are made here (seeded noise, so the same every run) and the product's OWN rule (lib/strategyCore.ts detectEMASignals) is asked what it says for each cut; the page must say the same in BOTH places: the strategy box line (data-testid="strategy-call-last-signal", data-over="1") and the ribbon card line (data-testid="ema-signal-over"), with the right side ("The Buy of ... is over" when the trend turned down, "The Sell of ..." when it turned up).
 *   SERIES A  100 flat candles, 30 rising (+0.4% each: a Buy is given), ONE candle of -9% (the Sell it would give is hidden by the chase limit, 4 ATR), 6 flat, 40 rising (+0.7%).
 *       cut 134 (3 candles after the gap): the line STANDS (turned short); cut 145 (14 after): the trend turned up again with the Buy rule met: the line is GONE with NO new mark (the last mark is still the Buy).
 *   SERIES B  the same rise and gap, then 30 flat candles: cut 134: the line stands; cut 151: a Sell is GIVEN (a new mark): the line is gone WITH the mark.
 * Each cut with the strict switch ON and OFF, English at 1280 and at 390, and Korean at 1280 (the words differ from the English and the line is there). The two SERIES and their cuts are one case each with three or four moments. CONTROL in every moment: where the lib says nothing turned, neither place carries an over line. The seven real-candle cases of Dev's come later, on the qa site. Local build: Pro account, the price socket and the klines route are answered by the test. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, openStrategyPanel, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { detectEMASignals, DEFAULT_FILTER_PARAMS, STRICT_FILTER_PARAMS } from '../../lib/strategyCore';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only');
test.describe.configure({ retries: 0, timeout: 1_200_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[MADE388] ${s}`);
const IV = 3_600_000;
type C = { time: number; open: number; high: number; low: number; close: number; volume: number };
function series(spec: Array<[number, number]>): C[] { const out: C[] = []; let p = 100, t = 0, seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  for (const [n, pct] of spec) for (let i = 0; i < n; i++) { const o = p; const c = p * (1 + pct / 100 + rnd() * 0.0006); const h = Math.max(o, c) * (1 + 0.001 + Math.abs(rnd()) * 0.001); const l = Math.min(o, c) * (1 - 0.001 - Math.abs(rnd()) * 0.001); out.push({ time: t, open: o, high: h, low: l, close: c, volume: 100 }); p = c; t += IV; } return out; }
const A = series([[100, 0], [30, 0.4], [1, -9], [6, 0], [40, 0.7]]); const B = series([[100, 0], [30, 0.4], [1, -9], [30, 0]]);
type Moment = { name: string; s: C[]; n: number; want: 'stands' | 'gone-no-mark' | 'gone-with-mark' };
const MOMENTS: Moment[] = [{ name: 'A134', s: A, n: 134, want: 'stands' }, { name: 'A145', s: A, n: 145, want: 'gone-no-mark' }, { name: 'B134', s: B, n: 134, want: 'stands' }, { name: 'B151', s: B, n: 151, want: 'gone-with-mark' }];
/** what the product's own rule says for a cut, on the CLOSED candles (the last one is the forming candle) */
const lib = (m: Moment, strict: boolean) => { const d = detectEMASignals(m.s.slice(0, m.n - 1) as never, '1h', strict ? STRICT_FILTER_PARAMS : DEFAULT_FILTER_PARAMS); const marks = [...d.signalLongs, ...d.signalShorts].sort((a, b) => a.index - b.index); return { turned: d.turned ?? null, newest: marks[marks.length - 1] ?? null }; };
const norm = (t: string) => t.replace(/\s+/g, ' ').trim(); const table: string[] = []; const problems: string[] = [];
async function visit(browser: import('@playwright/test').Browser, m: Moment, strict: boolean, lang: 'en' | 'ko', width: number) {
  const label = `${m.name} switch ${strict ? 'ON ' : 'OFF'} ${lang} ${width}`; const want = lib(m, strict);
  const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width < 500 ? 844 : 900 }, theme: 'dark', ...(width < 500 ? { context: { hasTouch: true, isMobile: true } } : {}) });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); } catch { /* private */ } }, lang);
  if (lang !== 'en') await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000') }]);   /* the app reads the language from the lhq_lang cookie (lib/labels.ts saveLocaleCookie), not from a path */
  const page = await ctx.newPage(); await installPaidAiFence(page);
  if (lang !== 'en') await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (route) => { if (route.request().method() !== 'GET') return route.fallback(); const res = await route.fetch(); const body = await res.json().catch(() => null); if (body == null) return route.fulfill({ response: res }); const patch = (r: Record<string, unknown>) => ({ ...r, language: lang }); return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) }); });   /* the account row's language wins over the browser's: the row is read with the language the case names */
  const served = (end = Infinity, limit = 1000) => { const nowOpen = Math.floor(Date.now() / IV) * IV; const cut = m.s.slice(0, m.n); const shift = nowOpen - IV - cut[cut.length - 2].time; return cut.map((c) => [c.time + shift, String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume), c.time + shift + IV - 1] as const).filter((x) => x[0] <= end).slice(-limit); };
  await installSyntheticSocket(page, { priceOverride: (sym: string) => (sym === 'BTCUSDT' ? String(m.s[m.n - 1].close) : undefined), everyMs: 500 });
  await page.route(/\/api\/market\/klines\?/, async (r) => { const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || !['1h', '60'].includes(q.get('interval') ?? '')) return r.fallback(); const rows = served(q.get('end') ? Number(q.get('end')) : Infinity, Number(q.get('limit') ?? 1000)); if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: rows.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) } }) }); else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }); });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9000); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(5000);
    /* the strict switch is the one switch drawn with the 28 x 16 track (its name is in the page language) */ const strictSwitch = page.getByRole('switch', { name: /fewer, stricter (EMA )?signals/i }).or(page.locator('button[role="switch"]:has(span[style*="28px"][style*="16px"])')).first();
    if ((await strictSwitch.count()) === 0) { await openStrategyPanel(page).catch(() => undefined); await page.waitForTimeout(1500); }
    const htmlLang = await page.evaluate(() => document.documentElement.lang).catch(() => ''); if (lang !== 'en' && !htmlLang.startsWith(lang)) problems.push(`${label}: the page is not in ${lang} (html lang ${JSON.stringify(htmlLang)}, url ${page.url().slice(-40)})`);
    if ((await strictSwitch.count()) === 0) { problems.push(`${label}: the strict switch is not on the page`); return; } if (((await strictSwitch.getAttribute('aria-checked')) === 'true') !== strict) { await strictSwitch.click(); await page.waitForTimeout(6000); }
    const box = page.locator('[data-testid="strategy-call-last-signal"]').first(); const ribbon = page.locator('[data-testid="ema-signal-over"]').first();
    const boxOver = (await box.getAttribute('data-over').catch(() => null)) === '1'; const boxText = norm((await box.innerText().catch(() => '')) || ''); const ribbonOver = (await ribbon.count()) > 0; const ribbonText = ribbonOver ? norm((await ribbon.innerText().catch(() => '')) || '') : '';
    const turned = want.turned; const kind = turned ? `turned ${turned.dir}` : 'no turn'; table.push(`${label.padEnd(34)} lib: ${kind}, newest mark ${want.newest ? want.newest.dir + '@' + want.newest.index : 'none'} (wanted: ${m.want}); page: box over ${boxOver}, ribbon over ${ribbonOver}; box ${JSON.stringify(boxText.slice(0, 70))}`);
    if (m.want === 'stands' && !turned) problems.push(`${label}: CONTROL: the series no longer makes the line stand for the lib (turned null): the cell cannot judge it`);
    if (m.want !== 'stands' && turned) problems.push(`${label}: CONTROL: the series no longer makes the line go away for the lib (turned ${turned.dir})`);
    if (m.want === 'gone-with-mark' && !(want.newest && want.newest.dir === 'short')) problems.push(`${label}: CONTROL: no Sell was given at the last cut`); if (m.want === 'gone-no-mark' && !(want.newest && want.newest.dir === 'long')) problems.push(`${label}: CONTROL: the last mark is not the Buy`);
    if (turned) {
      const ended = turned.dir === 'short' ? 'Buy' : 'Sell'; const words = lang === 'en' ? new RegExp(`The ${ended} of .* is over`, 'i') : /\d/;
      if (!boxOver) problems.push(`${label}: the strategy box has no over line (lib: turned ${turned.dir}); box: ${JSON.stringify(boxText.slice(0, 90))}`); else if (!words.test(boxText)) problems.push(`${label}: the box line has the wrong words: ${JSON.stringify(boxText.slice(0, 90))}`);
      if (!ribbonOver) problems.push(`${label}: the ribbon card has no over line`); else if (!words.test(ribbonText)) problems.push(`${label}: the ribbon line has the wrong words: ${JSON.stringify(ribbonText.slice(0, 90))}`);
      if (lang !== 'en' && boxOver && /is over/i.test(boxText)) problems.push(`${label}: the ${lang} box line is in English: ${JSON.stringify(boxText.slice(0, 90))}`);
    } else { if (boxOver) problems.push(`${label}: the box says a signal is over but nothing turned (CONTROL)`); if (ribbonOver) problems.push(`${label}: the ribbon says a signal is over but nothing turned (CONTROL)`); }
  } finally { await ctx.close().catch(() => undefined); }
}
for (const m of MOMENTS) for (const strict of [true, false]) test(`O. ${m.name}: ${m.want}, switch ${strict ? 'ON' : 'OFF'}: English 1280 and 390, Korean 1280`, async ({ browser }) => { await visit(browser, m, strict, 'en', 1280); await visit(browser, m, strict, 'en', 390); await visit(browser, m, strict, 'ko', 1280); });
test('RESULT', async () => { say('TABLE:\n' + table.join('\n')); say(`problems: ${JSON.stringify([...new Set(problems)])}`); expect([...new Set(problems)], [...new Set(problems)].join('\n')).toEqual([]); });
