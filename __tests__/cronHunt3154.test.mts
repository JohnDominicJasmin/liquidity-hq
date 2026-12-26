/* QA: PR #3154 (cron hunt D9, D8, D11).
 * O1-O3 run the real price-at-target helpers and O4 the real resolver against a database double; S1 runs the catch-up floor; B1 pins the time budgets from source.
 * WHAT THIS CANNOT PROVE: the exchange candle calls, or a slow duty against Render's 30 s limit. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { outcomeTargetMs, intervalFor, closeAtOrBefore, STEP_MS } from '../lib/outcomePriceAt.ts';
import { catchUpFloor, CATCH_UP_CANDLES } from '../lib/signalCatchUp.ts';
import { resolveWindow } from '../app/api/alert-outcomes/resolve/route.ts';

const H = 3_600_000, M5 = 5 * 60_000;

test('O1. the target is fired_at plus the window; no time, no target', () => {
  assert.equal(outcomeTargetMs('2026-12-01T00:00:00Z', 24), Date.parse('2026-12-02T00:00:00Z'));
  assert.equal(outcomeTargetMs('2026-12-01T00:00:00Z', 48), Date.parse('2026-12-03T00:00:00Z'));
  for (const bad of [undefined, null, '', 'soon', 5]) assert.equal(outcomeTargetMs(bad, 24), null, String(bad));
});

test('O2. five-minute candles for three days back, hourly beyond', () => {
  assert.equal(intervalFor(100 * 24 * H, 97 * 24 * H), '5m');
  assert.equal(intervalFor(100 * 24 * H, 97 * 24 * H - 1), '1h');
  assert.deepEqual(STEP_MS, { '5m': M5, '1h': H });
});

test('O3. only a candle that had CLOSED by the target, and no more than one step before it, gives a price', () => {
  const t = 1_000 * M5;
  const k = (startMs: number, close: number) => ({ startMs, close });
  assert.equal(closeAtOrBefore([k(t - 2 * M5, 1), k(t - M5, 2), k(t, 3)], t, M5), 2, 'not the candle ending at the target');
  assert.equal(closeAtOrBefore([k(t - M5, 2)], t - 1, M5), null, 'a candle still open at the target was used');
  assert.equal(closeAtOrBefore([k(t - 3 * M5, 9)], t, M5), null, 'an older price stood in for the target');
  assert.equal(closeAtOrBefore([k(t - M5, 0)], t, M5), null, 'a zero price was accepted');
  assert.equal(closeAtOrBefore([], t, M5), null);
});

test('O4. the resolver stores the loader price, not the live one, and leaves a row with no price', async () => {
  const rows = [
    { id: 1, coin: 'BTC', dir: 'long', price_at_fire: 100, fired_at: '2026-12-01T00:00:00Z' },
    { id: 2, coin: 'ETH', dir: 'long', price_at_fire: 100, fired_at: '2026-12-01T00:00:00Z' },
  ];
  let sent: Array<{ id: number; price: number; pct: number }> = [];
  const db = {
    from: () => ({ select: (cols: string) => { assert.match(cols, /\bfired_at\b/, 'fired_at is not read'); return { eq: () => ({ gte: () => ({ lte: () => ({ order: () => ({ limit: () => Promise.resolve({ data: rows, error: null }) }) }) }) }) }; } }),
    rpc: (_fn: string, args: { p_rows: typeof sent }) => { sent = args.p_rows; return Promise.resolve({ data: args.p_rows.length, error: null }); },
  } as unknown as Parameters<typeof resolveWindow>[2];
  const out = await resolveWindow(24, { BTC: 999, ETH: 999 }, db, async () => (r) => (r.coin === 'BTC' ? 110 : null));
  assert.equal(out.resolved, 1);
  assert.deepEqual(sent.map((r) => [r.id, r.price]), [[1, 110]]);
  assert.ok(Math.abs(sent[0].pct - 10) < 1e-9, `pct ${sent[0].pct}`);
});

test('S1. the catch-up starts just after the last logged signal, never more than 48 candles back; two candles when none was logged', () => {
  const now = 1_000 * H;
  assert.equal(CATCH_UP_CANDLES, 48);
  assert.equal(catchUpFloor(now - 5 * H, now, H), now - 5 * H + 1);
  assert.equal(catchUpFloor(now - 500 * H, now, H), now - 48 * H);
  for (const none of [null, undefined, NaN]) assert.equal(catchUpFloor(none, now, H), now - 2 * H, String(none));
});

test('B1. the three hourly duties have their own caps and together stay under 30 s', () => {
  const src = readFileSync(new URL('../app/api/econ-calendar/ingest/route.ts', import.meta.url), 'utf8');
  const ms = (name: string) => Number(new RegExp(`const ${name} = ([\\d_]+);`).exec(src)?.[1].replace(/_/g, ''));
  const whop = ms('WHOP_RETRY_BUDGET_MS'), calendar = ms('CALENDAR_FETCH_MS'), health = ms('HEALTH_BUDGET_MS');
  assert.ok(Math.max(whop, calendar) + health < 30_000, `${whop} / ${calendar} / ${health}`);
  assert.ok(src.includes('AbortSignal.timeout(CALENDAR_FETCH_MS)'));
  assert.equal(src.split('withBudget<unknown>(healthAlertTick(), HEALTH_BUDGET_MS').length - 1, 2, 'a health sweep runs uncapped');
});
