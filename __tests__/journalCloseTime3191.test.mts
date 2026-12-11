/* QA: PR #3191 (next batch): streaks follow the CLOSE time when it is known, trades without one fall back to the opening time and are counted; an average of nothing is not 0R; a missing column is told apart from any other refusal. Real functions. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeJournalStats, isMissingColumnError } from '../lib/journalStats.ts';

const t = (id: string, result: 'WIN' | 'LOSS', created_at: string, closed_at?: string | null) => ({ id, result, created_at, closed_at: closed_at ?? null, direction: 'LONG', entry_price: 100, stop_loss: 90, exit_price: result === 'WIN' ? 110 : 90, pnl_usd: result === 'WIN' ? 10 : -10 }) as never;

test('C1. streaks follow when trades CLOSED: opened first but closed last counts last', () => {
  // A opened 09:00 closes 12:00 (WIN); B opened 10:00 closes 11:00 (LOSS). By opening time the order is A, B (current streak: loss). By closing time it is B, A (current streak: win).
  const s = computeJournalStats([t('A', 'WIN', '2026-12-10T09:00:00Z', '2026-12-10T12:00:00Z'), t('B', 'LOSS', '2026-12-10T10:00:00Z', '2026-12-10T11:00:00Z')]);
  assert.deepEqual([s.streak.dir, s.streak.current], ['W', 1]);
  assert.equal(s.noCloseTime, 0);
});

test('C2. trades with no close time order by opening time and are counted', () => {
  const s = computeJournalStats([t('A', 'WIN', '2026-12-10T09:00:00Z'), t('B', 'LOSS', '2026-12-10T10:00:00Z')]);
  assert.deepEqual([s.streak.dir, s.streak.current], ['L', 1]);
  assert.equal(s.noCloseTime, 2);
});

test('C3. an average of nothing is null, not 0R', () => {
  assert.equal(computeJournalStats([]).avgR, null);
  assert.equal(computeJournalStats([t('A', 'WIN', '2026-12-10T09:00:00Z')]).avgR, 1);
});

test('C4. only a missing-column refusal retries without the column', () => {
  for (const e of [{ code: '42703' }, { code: 'PGRST204' }, { message: 'column trades.closed_at does not exist' }]) assert.equal(isMissingColumnError(e), true, JSON.stringify(e));
  for (const e of [null, undefined, {}, { code: '23505', message: 'duplicate key' }, { code: '42501', message: 'permission denied' }]) assert.equal(isMissingColumnError(e as never), false, JSON.stringify(e));
});
