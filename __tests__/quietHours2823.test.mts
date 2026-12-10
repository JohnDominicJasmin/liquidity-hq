/* QA: PR #2823 (#1185 owner item 44). The quiet period lists its next windows.
 *   Q1 on a weekday inside the quiet period the session rules answer: quiet, no active window, three windows ahead, London Open first at 07:00 UTC
 *   Q2 the page asks for them whenever no window is active, the quiet period included */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDead, getCurrentWindow, getUpcomingWindows } from '../lib/session';

/* RE-ANCHORED for #3188 (PM 2026-12-10): London Open is 08:00-11:00 on LONDON's clock, so it opens at 08:00 UTC in winter and 07:00 UTC in summer time. The quiet period before it ends an hour later in winter; both seasons are pinned, and 07:30 UTC is the pair that tells them apart (quiet in winter, London Open in summer). */
test('Q1. quiet period: no active window, three ahead, London Open first (winter 08:00 UTC, summer 07:00 UTC)', () => {
  const cases: Array<[string, string]> = [['2026-11-25T04:00:00Z', '08:00'], ['2026-11-25T05:00:00Z', '08:00'], ['2026-11-25T06:59:00Z', '08:00'], ['2026-07-08T04:00:00Z', '07:00'], ['2026-07-08T05:00:00Z', '07:00'], ['2026-07-08T06:59:00Z', '07:00']];
  for (const [at, opens] of cases) {
    const now = new Date(at);
    assert.equal(isDead(now), true, at);
    assert.equal(getCurrentWindow(now), null, at);
    const next = getUpcomingWindows(now, 3);
    assert.equal(next.length, 3, at);
    assert.equal(next[0].win.name, 'London Open', at);
    assert.equal(new Date(now.getTime() + next[0].diffMs).toISOString().slice(11, 16), opens, at);
  }
  /* 07:30 UTC is outside the Dead Zone (04:00-07:00 UTC, fixed: it belongs to no market) but before London opens in winter: no window yet, London Open next at 08:00 */
  const wq = new Date('2026-11-25T07:30:00Z');
  assert.equal(isDead(wq), false); assert.equal(getCurrentWindow(wq), null, 'winter: nothing is live at 07:30 UTC');
  assert.equal(new Date(wq.getTime() + getUpcomingWindows(wq, 3)[0].diffMs).toISOString().slice(11, 16), '08:00');
  assert.equal(getCurrentWindow(new Date('2026-11-25T08:00:00Z'))?.name, 'London Open', 'winter: London Open is live at 08:00 UTC');
  assert.equal(getCurrentWindow(new Date('2026-07-08T07:30:00Z'))?.name, 'London Open', 'summer: London Open is live at 07:30 UTC, the same instant that is quiet in winter');
});

test('Q2. the page lists them in the quiet period', () => {
  const page = readFileSync(new URL('../app/(main)/hours/page.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(page.includes('const upcoming = !win ? getUpcomingWindows(now, 3) : [];'));
  assert.equal(page.includes('(!win && !dead) ? getUpcomingWindows'), false);
});
