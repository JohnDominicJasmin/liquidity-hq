/* #3659 past marks: do not shrink at a candle close; a switch starts clean (see late-marks-3659 header in the PR; prints "[LM3659] ..." lines, no figure about signals). Dispatch-only; local stack. */
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { openStrategyPanel, pickStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { session, say, REC, TFMS, PUMP_K } from './_late3659';
mkdirSync('qa/.shots', { recursive: true });
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_500_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

const periodStart = (tfMs: number) => Math.floor(Date.now() / tfMs) * tfMs;
test('M1: past marks do not shrink at a candle close', async ({ browser }) => {
  const s = await session(browser, 1280, 900); const bad: string[] = [];
  try {
    const K = 900; await s.load('btc', '15m', K, 'sr_flip'); await s.settle(45_000);
    const before = await s.marks(); const base = REC.BTCUSDT['15m']; const cutoff = base[K - 5][0];
    const stable = before.filter((m) => m.ts <= cutoff); say(`before the close: marks drawn ${before.length ? 'yes' : 'NO'}; marks older than 5 candles ${stable.length ? 'yes' : 'NO'}`);
    expect(stable.length > 0, 'CONTROL: the chart held past marks before the close').toBe(true);
    /* the candle closes: the next candle starts, the clock moves one period, the series with one more candle is served */
    const sh2 = periodStart(TFMS['15m']) + TFMS['15m'] - base[K + 1][0]; s.setCur({ sym: 'BTCUSDT', tf: '15m', last: K + 1, sh: sh2 });
    await s.page.evaluate((ms) => { const w = window as unknown as { __skew: number }; w.__skew += ms; }, TFMS['15m']);
    s.push(s.frame(K + 1));
    const t0 = Date.now(); let samples = 0; let sawNew = false;
    while (Date.now() - t0 < 40_000) {
      const snap = await s.snap(); const have = (await s.marks()); samples++;
      const lastBar = snap?.candles.at(-1)?.timestamp ?? 0; if (lastBar - sh2 >= base[K + 1][0]) sawNew = true;
      const missing = stable.filter((m) => !have.some((h) => h.ts === m.ts && h.dir === m.dir));
      if (sawNew && missing.length) bad.push(`a past mark older than 5 candles that stood before the close was gone at a sample ${Math.round((Date.now() - t0) / 100) / 10} s after it`);
      await s.page.waitForTimeout(150);
    }
    say(`after the close: the new candle arrived ${sawNew ? 'yes' : 'NO'}; samples taken ${samples > 20 ? 'many' : 'few'}`);
    expect(sawNew, 'CONTROL: the page received the candle that closed the previous one').toBe(true);
  } finally { await s.close(); }
  expect([...new Set(bad)], 'a mark vanished during the re-read after a candle close').toEqual([]);
});

test('SW: a timeframe switch and a strategy switch start clean', async ({ browser }) => {
  const bad: string[] = [];
  /* what a fresh load of the target holds */
  const fresh = async (tf: string, id: string, k: number) => { const f = await session(browser, 1280, 900); try { await f.load('btc', tf, k, id); await f.settle(45_000); return await f.marks(); } finally { await f.close(); } };
  const s = await session(browser, 1280, 900);
  try {
    /* strategy switch: sr_flip -> fvg on the same chart */
    const fvgFresh = await fresh('15m', 'fvg', 999); const srFresh = await fresh('15m', 'sr_flip', 999);
    await s.load('btc', '15m', 999, 'sr_flip'); await s.settle(45_000);
    const onlySr = (await s.marks()).filter((m) => !fvgFresh.some((f) => f.ts === m.ts && f.dir === m.dir));
    say(`strategy switch: marks the first strategy holds that the second does not: ${onlySr.length ? 'some' : 'NONE (the cell cannot tell a stale mark)'}`);
    expect(onlySr.length > 0, 'CONTROL: the two strategies hold different marks').toBe(true);
    await openStrategyPanel(s.page); await pickStrategy(s.page, 'fvg');
    const t0 = Date.now(); let seenStale = false; while (Date.now() - t0 < 30_000) { const have = await s.marks(); if (have.some((m) => onlySr.some((o) => o.ts === m.ts && o.dir === m.dir) && !fvgFresh.some((f) => f.ts === m.ts && f.dir === m.dir))) seenStale = true; await s.page.waitForTimeout(150); }
    if (seenStale) bad.push('after the strategy switch a mark of the first strategy showed that the second does not hold');
    /* timeframe switch: 15m -> 1h by the timeframe button; the 1h chart's marks are on other candle times */
    const t1h = REC.BTCUSDT['1h']; const sh = periodStart(TFMS['1h']) - t1h[t1h.length - 1][0]; s.setCur({ sym: 'BTCUSDT', tf: '1h', last: t1h.length - 1, sh });
    const old15 = await s.marks(); void srFresh;
    await s.page.locator('button.klc-tf-btn', { hasText: /^1h$/ }).first().click();
    const t2 = Date.now(); let stale15 = false; const times1h = new Set(t1h.map((r) => r[0]));
    while (Date.now() - t2 < 30_000) { const have = await s.marks(); if (have.some((m) => !times1h.has(m.ts) && old15.some((o) => o.ts === m.ts))) stale15 = true; await s.page.waitForTimeout(150); }
    if (stale15) bad.push('after the timeframe switch a mark of the 15m chart showed on the 1h chart');
    say(`switches: strategy ${seenStale ? 'STALE MARK SEEN' : 'clean'}; timeframe ${stale15 ? 'STALE MARK SEEN' : 'clean'}`);
  } finally { await s.close(); }
  expect(bad, 'a switch did not start clean').toEqual([]);
});

