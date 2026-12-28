/* #3668: A READ THAT ONLY BYBIT CAN SERVE WAITS OUT BYBIT'S SHORT PAUSE, on the runner's own build (PM, 28 Dec). The Bybit candle read is answered from a stand-in
 * (qa/server-intercept.mjs, QA_BYBIT_PAUSE_STANDIN): the next N reads get a 429 with a Retry-After, then the normal synthetic candles. The real exchange guard, the real
 * cache and the real route run, so this measures what a visitor gets in the seconds after a five-minute mark:
 *   B1  one refused read with a short Retry-After: the answer is 200 with candles, after about the pause (not at once), and the pause was used up
 *   B2  the Arena chart of a coin only Bybit serves (gold) still draws its candles when the first read is refused
 *   B3  a real ban (a stop of 30 s, longer than the wait allows): 502 AT ONCE for that read and for the next, no waiting
 * B3 runs last because the ban stops every Bybit call of this server for its 30 s. Skips unless the runner started the build with the stand-in AND this spec was asked for
 * by name (QA_BYBIT_PAUSE_ARMED), so no other spec of a full run meets the ban. Never against a hosted site. */
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';

const FILE = process.env.QA_BYBIT_PAUSE_FILE || 'qa/.bybit-pause.json';
const ON = process.env.QA_BYBIT_PAUSE_STANDIN === '1' && process.env.QA_BYBIT_PAUSE_ARMED === '1';
const say = (s: string) => console.log(`[BYBITWAIT] ${s}`);
test.skip(!ON, 'runner-only: needs QA_BYBIT_PAUSE_STANDIN=1 and QA_BYBIT_PAUSE_ARMED=1 (local-db-e2e.yml sets them when the spec input names bybit-pause)');
test.describe.configure({ retries: 0, timeout: 240_000 });   /* in file order, one worker; a red cell does not skip the next (B3 stays last) */
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
test.afterAll(() => { try { rmSync(FILE, { force: true }); } catch { /* none */ } });

const arm = (refuse: number, retryAfter: number) => writeFileSync(FILE, JSON.stringify({ refuse, retryAfter }));
const state = (): { refuse: number; refused?: number } => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { refuse: -1 });
const klines = (sym: string) => `/api/market/klines?source=bybit&symbol=${sym}&interval=15&limit=60`;

test('B1: one refused read with a short Retry-After: 200 with candles after the pause', async ({ request }) => {
  arm(1, 3);
  const t0 = Date.now(); const r = await request.get(klines('ADAUSDT'), { timeout: 60_000 }); const ms = Date.now() - t0;
  const j = await r.json().catch(() => null) as unknown; const size = JSON.stringify(j ?? "").length;
  const n = Array.isArray(j) ? j.length : size;
  say(`B1 status ${r.status()} in ${ms} ms, ${Array.isArray(j) ? "array of " + n : "object, " + size + " characters"}, control file ${JSON.stringify(state())}`);
  expect(state().refuse, 'CONTROL: the stand-in refused the first read (the pause really happened)').toBe(0);
  expect(r.status(), 'the answer after the pause is a success').toBe(200);
  expect(size, 'with candles in the body').toBeGreaterThan(200);
  expect(ms, 'it waited for the pause to end (about 5 s), it did not answer at once').toBeGreaterThanOrEqual(4_000);
  expect(ms, 'and it did not wait beyond the 6 s limit plus the read').toBeLessThanOrEqual(12_000);
});

test('B2: the Arena chart of a gold coin draws its candles although the first read was refused', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const ctx = await signedInContext(browser, 'a'); const page = await ctx.newPage(); await page.setViewportSize({ width: 390, height: 844 });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });   /* the cookie bar is answered: it does not cover the chart */
  const reads: string[] = [];
  page.on('response', (r) => { if (/\/api\/market\/klines/.test(r.url()) && /source=bybit/.test(r.url())) reads.push(`${r.status()} ${new URL(r.url()).searchParams.get('symbol')} ${new URL(r.url()).searchParams.get('interval')}`); });
  arm(1, 3);
  await gotoSignedIn(page, '/arena?coin=xau&tf=15m');
  await page.waitForTimeout(12_000);
  /* the picture is taken once the VWAP and the candles stand (or after 40 s more, whatever stands then) */
  await page.waitForFunction(() => /VWAP\s*\$\s*[\d,]{3,}/.test(document.body.innerText), null, { timeout: 40_000 }).catch(() => undefined);
  await page.waitForTimeout(2_500);
  /* the picture first: it is taken whatever the checks below say */
  await page.screenshot({ path: test.info().outputPath('gold-15m.png') }); await test.info().attach('gold-15m.png', { path: test.info().outputPath('gold-15m.png'), contentType: 'image/png' });
  say(`B2 bybit reads seen by the page: ${JSON.stringify(reads)}; control file ${JSON.stringify(state())}`);
  expect(state().refuse, 'CONTROL: a candle read was refused while the page loaded').toBe(0);
  expect(reads.some((x) => x.startsWith('200')), 'the page got a 200 for its Bybit candles').toBe(true);
  expect(reads.filter((x) => x.startsWith('502')).length, 'no read of the page was answered 502').toBe(0);
  await expect(page.getByText(/Loading 15M/i), 'the chart is no longer on "Loading 15M"').toHaveCount(0);
  await ctx.close();
});

test('B3: a real ban is refused at once, no waiting (runs last: it stops Bybit for 30 s)', async ({ request }) => {
  arm(1, 30);
  const t0 = Date.now(); const r = await request.get(klines('SOLUSDT'), { timeout: 60_000 }); const ms = Date.now() - t0;
  const t1 = Date.now(); const r2 = await request.get(klines('XRPUSDT'), { timeout: 60_000 }); const ms2 = Date.now() - t1;
  say(`B3 first ${r.status()} in ${ms} ms, next ${r2.status()} in ${ms2} ms, control file ${JSON.stringify(state())}`);
  expect(state().refuse, 'CONTROL: the stand-in refused the read (the ban really started)').toBe(0);
  expect(r.status(), 'the read that met the ban is refused').toBe(502);
  expect(ms, 'at once: no wait for a stop of 30 s').toBeLessThan(3_000);
  expect(r2.status(), 'the next read is refused too (the guard is stopped)').toBe(502);
  expect(ms2, 'at once, without touching the network').toBeLessThan(3_000);
});
