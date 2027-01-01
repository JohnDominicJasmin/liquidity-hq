/* ROW 370 / #3798 (PM, 1 Jan 2027): THE COIN RULE COVERS THE PICKED STRATEGY. A trial account (fixture T; the Free fixture B when T is not there, the ladder is the same) on AERO 15m with the EMA stack picked: the call box shows the plan's lock line and "Pro", the top row says "Pro", the chart draws no Buy or Sell mark and no trade box. The same account on BTC 15m: not locked (control).
 * Desktop 1440 px. Prints "[CR3798] ..." lines. Dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, FIXTURES, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installSyntheticSocket } from './_fixtures';
import { readFileSync } from 'node:fs';

/* BTC 15m on stored candles (qa/data/ema3793), so the marks of the control coin do not depend on an exchange the runner cannot reach */
type Cn = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
const BTC15 = (JSON.parse(readFileSync('qa/data/ema3793/BTCUSDT-15m.json', 'utf8')) as Cn[]);
const FORMING: Cn = { timestamp: Math.floor(Date.now() / 900_000) * 900_000, open: BTC15[BTC15.length - 1].close, high: BTC15[BTC15.length - 1].close, low: BTC15[BTC15.length - 1].close, close: BTC15[BTC15.length - 1].close, volume: 1 };
const BTC_ROWS = FORMING.timestamp > BTC15[BTC15.length - 1].timestamp ? [...BTC15, FORMING] : BTC15;
async function stubBtc(page: Page) {
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (q.get('symbol') !== 'BTCUSDT' || (q.get('interval') !== '15m' && q.get('interval') !== '15')) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = BTC_ROWS.filter((x) => x.timestamp <= end).slice(-Number(q.get('limit') ?? 1000));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'BTCUSDT', list: slice.slice().reverse().map((x) => [String(x.timestamp), String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), '0']) } }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice.map((x) => [x.timestamp, String(x.open), String(x.high), String(x.low), String(x.close), String(x.volume), x.timestamp + 899_999])) });
  });
}

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const say = (s: string) => console.log(`[CR3798] ${s}`);
type Ov = { name: string; extendData?: { past?: boolean; forming?: boolean } };
const snap = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<{ overlays: Ov[]; coin: string; tf: string } | null>;
type Snap = { overlays: Ov[]; coin: string; tf: string };
const cell = (page: Page, id: string) => page.locator(`[data-arena-part="verdict-row"] [data-verdict="${id}"] .arena-verdict-text`).first();

test('a trial account on AERO 15m: the lock line in the call box, "Pro" in the top row, no mark and no trade box; BTC is not locked', async ({ browser }) => {
  const who = FIXTURES.tEmail && FIXTURES.tPassword ? 't' : 'b'; say(`account: ${who === 't' ? 'trial (T)' : 'Free (B), T is not in this environment'}`);
  const ctx = await signedInContext(browser, who, { viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installSyntheticSocket(page); await stubBtc(page); const problems: string[] = [];
  try {
    await gotoSignedIn(page, '/arena?coin=aero&tf=15m'); await page.waitForTimeout(6000); await pickStrategy(page, 'auto'); await page.waitForTimeout(1500); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(8000);
    const lock = page.locator('[data-testid="strategy-call-locked"]').first(); const lockText = ((await lock.innerText({ timeout: 4000 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim();
    const verdictText = ((await page.locator('[data-testid="strategy-call-verdict"]').first().innerText({ timeout: 4000 }).catch(() => '')) || '').trim(); const rowText = ((await cell(page, 'strategy').innerText({ timeout: 4000 }).catch(() => '')) || '').trim();
    const s = await snap(page); const marks = (s?.overlays ?? []).filter((o) => o.name === 'strategyMarker').length; const box = (s?.overlays ?? []).some((o) => o.name === 'positionBox');
    say(`AERO 15m: lock line "${lockText}"; box verdict "${verdictText}"; top row strategy cell "${rowText}"; strategy marks ${marks}; trade box ${box}; chart on ${s?.coin} ${s?.tf}`);
    if (!lockText) problems.push('AERO: no lock line in the call box'); else if (!/AERO/i.test(lockText) && who === 't') problems.push(`AERO: the lock line does not name the coin: "${lockText}"`);
    if (!/pro/i.test(verdictText)) problems.push(`AERO: the box's verdict line does not say Pro ("${verdictText}")`); if (!/pro/i.test(rowText)) problems.push(`AERO: the top row does not say Pro ("${rowText}")`);
    if (marks > 0) problems.push(`AERO: ${marks} strategy marks on a locked coin`); if (box) problems.push('AERO: a trade box on a locked coin');
    /* the lock is a link to the plan: pressing it opens the plan's sheet (a visible dialog that names the coin), not nothing */
    if (await lock.count()) {
      await lock.click({ timeout: 8000 }).catch(() => undefined); const dlg = page.locator('[role="dialog"]:visible').first(); await dlg.waitFor({ state: 'visible', timeout: 6000 }).catch(() => undefined);
      const dlgText = ((await dlg.innerText({ timeout: 4000 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim(); say(`pressing the lock line opened a dialog: "${dlgText.slice(0, 160)}"`);
      if (!dlgText) problems.push('AERO: the lock line opens no dialog'); else if (!/AERO/i.test(dlgText)) problems.push(`AERO: the dialog does not name the coin: "${dlgText.slice(0, 120)}"`);
      await page.keyboard.press('Escape').catch(() => undefined); await page.locator('[role="dialog"]:visible').first().waitFor({ state: 'hidden', timeout: 6000 }).catch(() => undefined); await page.waitForTimeout(1000);   // a closed sheet goes back in history: wait before the next navigation
    }
    /* control: the same account on BTC */
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(6000); await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(6000);
    const btcLock = await page.locator('[data-testid="strategy-call-locked"]').count(); const btcVerdict = ((await page.locator('[data-testid="strategy-call-verdict"]').first().innerText({ timeout: 4000 }).catch(() => '')) || '').trim(); say(`BTC 15m: lock line ${btcLock}; box verdict "${btcVerdict}"`);
    if (btcLock) problems.push('BTC: the lock line shows on BTC, a coin every plan sees'); if (/^pro$/i.test(btcVerdict)) problems.push('BTC: the box says Pro on BTC');
    await page.screenshot({ path: 'qa/pictures/coinrule3798-btc.png', fullPage: false }).catch(() => undefined);
    /* THE COIN SWITCH ON ONE PAGE, NO RELOAD: BTC with the strategy, then AERO through the coin picker, then BTC again. On AERO within 8 s no BTC mark, no trade box and no BTC price is left and the lock shows; back on BTC the same marks return and the lock is gone. */
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(7000);
    const head = () => page.locator('.arena-head-price').first().innerText({ timeout: 4000 }).then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
    const marksNow = async () => { const sn = await snap(page); return { coin: sn?.coin ?? '?', marks: (sn?.overlays ?? []).filter((o) => o.name === 'strategyMarker').length, box: (sn?.overlays ?? []).some((o) => o.name === 'positionBox') }; };
    const pickCoin = async (name: string) => { await page.locator('[data-arena-part="coin-picker"]').first().click({ timeout: 8000 }); await page.waitForTimeout(800); const search = page.locator('input[type="search"], input[placeholder*="earch" i]').first(); if (await search.count()) { await search.fill(name, { timeout: 4000 }).catch(() => undefined); await page.waitForTimeout(600); } await page.getByText(new RegExp(`^${name}$`, 'i')).first().click({ timeout: 8000 }); };
    const btc0 = await marksNow(); const price0 = await head(); say(`same page, BTC first: chart coin ${btc0.coin}, marks ${btc0.marks}, trade box ${btc0.box}, price "${price0}"`); if (btc0.marks < 1) problems.push('switch: BTC shows no strategy mark to start from');
    await pickCoin('AERO'); const t0 = Date.now(); let aero = await marksNow(); while (Date.now() - t0 < 8000 && (aero.coin !== 'aero' || aero.marks > 0 || aero.box)) { await page.waitForTimeout(500); aero = await marksNow(); }
    const priceA = await head(); const lockA = await page.locator('[data-testid="strategy-call-locked"]').count(); say(`same page, AERO: chart coin ${aero.coin}, marks ${aero.marks}, trade box ${aero.box}, price "${priceA}", lock line ${lockA}`);
    if (aero.coin !== 'aero') problems.push(`switch: after 8 s the chart is on ${aero.coin}, not AERO`); if (aero.marks > 0) problems.push(`switch: ${aero.marks} BTC marks are left on AERO`); if (aero.box) problems.push('switch: a trade box is left on AERO'); if (price0 && priceA === price0) problems.push(`switch: the BTC price "${price0}" is left at the top on AERO`); if (!lockA) problems.push('switch: the lock line is not shown on AERO');
    await pickCoin('BTC'); await page.waitForTimeout(7000); const btc1 = await marksNow(); const lockB = await page.locator('[data-testid="strategy-call-locked"]').count(); say(`same page, BTC again: chart coin ${btc1.coin}, marks ${btc1.marks}, lock line ${lockB}`);
    if (btc1.coin !== 'btc' || btc1.marks !== btc0.marks) problems.push(`switch: back on BTC the marks are ${btc1.marks} on ${btc1.coin}, they were ${btc0.marks}`); if (lockB) problems.push('switch: the lock is still shown on BTC');
  } finally { await ctx.close(); }
  expect(problems, problems.join('\n')).toEqual([]);
});
