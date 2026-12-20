/* QA: #1651 DATA-1, "Telegram message when a Pro or trial ends" and "bot answers beyond /start and /stop". Dev's re-check said FIXED from the code;
 * these run the REAL functions (lib/planLapse.ts, lib/telegramBotText.ts), with every expected value worked out by hand from the rule in the file
 * header, not read back from the function.
 *   L1 who is owed the one message: free now, lapse in the past, inside the 7-day window, not yet told (or told before this lapse)
 *   L2 the lapse moment: the later of trial end and paid end, +48 h grace on a paid row that is not cancelling
 *   L3 "trial" vs "plan" wording follows what ended last; the message names the upgrade link and says alerts are paused
 *   L4 the bot's command list, help text and /status wording
 *   L5 planted defects in planLapse.ts, each turned red */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import * as real from '../lib/planLapse.ts';
import { planEndedText, botStatusText, BOT_COMMANDS, BOT_HELP, BOT_PLAN_FREE } from '../lib/telegramBotText.ts';

const H = 3_600_000, D = 24 * H;
const NOW = Date.parse('2026-12-18T12:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();

type Mod = Pick<typeof real, 'lapseMomentOf' | 'lapsedFromTrial' | 'lapseNoticeDue'>;

/* Each case: the row, when we last told them, the answer a person would give from the rule in the header. */
function checks(m: Mod): string[] {
  const bad: string[] = [];
  const eq = (name: string, got: unknown, want: unknown) => { if (got !== want) bad.push(`${name}: got ${String(got)}, want ${String(want)}`); };
  const trialEnded = (agoMs: number) => ({ role: 'free', trial_ends_at: iso(NOW - agoMs) });

  /* L1 trial that ended 1 day ago, never told: owed */
  eq('L1a trial ended 1 d ago, never told', m.lapseNoticeDue(trialEnded(D), null, NOW), true);
  /* told AFTER the lapse: not owed again */
  eq('L1b told after the lapse', m.lapseNoticeDue(trialEnded(D), iso(NOW - 12 * H), NOW), false);
  /* told BEFORE the lapse (an older trial): owed again */
  eq('L1c told before this lapse', m.lapseNoticeDue(trialEnded(D), iso(NOW - 3 * D), NOW), true);
  /* ended 8 days ago: outside the 7-day window, so the first deploy does not message old trials */
  eq('L1d 8 days ago is outside the window', m.lapseNoticeDue(trialEnded(8 * D), null, NOW), false);
  eq('L1e 6 days 23 h ago is inside the window', m.lapseNoticeDue(trialEnded(7 * D - H), null, NOW), true);
  /* trial still open: not a lapse */
  eq('L1f trial still open', m.lapseNoticeDue({ role: 'free', trial_ends_at: iso(NOW + D) }, null, NOW), false);
  /* never had anything */
  eq('L1g no trial, no paid period', m.lapseNoticeDue({ role: 'free' }, null, NOW), false);
  eq('L1h no row', m.lapseNoticeDue(null, null, NOW), false);
  /* a garbage notified_at counts as never told */
  eq('L1i unreadable notified_at', m.lapseNoticeDue(trialEnded(D), 'not a date', NOW), true);
  /* paid Pro, period ended 1 day ago, not cancelling: +48 h grace, so still Pro, nothing owed */
  const paid = (endAgo: number, cancel: boolean) => ({ role: 'pro', current_period_end: iso(NOW - endAgo), cancel_at_period_end: cancel });
  eq('L1j paid ended 1 d ago, grace not over', m.lapseNoticeDue(paid(D, false), null, NOW), false);
  /* paid ended 3 days ago, not cancelling: grace over 1 day ago, owed */
  eq('L1k paid ended 3 d ago, grace over', m.lapseNoticeDue(paid(3 * D, false), null, NOW), true);
  /* cancelling at period end has no grace: ended 1 day ago, owed */
  eq('L1l cancelling, ended 1 d ago, no grace', m.lapseNoticeDue(paid(D, true), null, NOW), true);
  /* still inside the paid period */
  eq('L1m paid period still running', m.lapseNoticeDue({ role: 'pro', current_period_end: iso(NOW + 5 * D) }, null, NOW), false);
  /* Pro with no period end (lifetime or admin-set): never lapses */
  eq('L1n lifetime Pro', m.lapseNoticeDue({ role: 'pro' }, null, NOW), false);
  /* a renewal that lapses again has a later lapse moment, so it is owed once more even though it was told for the first lapse */
  eq('L1o second lapse is owed again', m.lapseNoticeDue(paid(3 * D, false), iso(NOW - 40 * D), NOW), true);

  /* L2 the lapse moment */
  const t = NOW - 5 * D, p = NOW - 3 * D;
  eq('L2a later of trial and paid+48h (paid wins)', m.lapseMomentOf({ role: 'pro', trial_ends_at: iso(t), current_period_end: iso(p) }), p + 48 * H);
  eq('L2b trial later than paid', m.lapseMomentOf({ role: 'pro', trial_ends_at: iso(NOW - D), current_period_end: iso(p) }), NOW - D);
  eq('L2c grace is for role pro only', m.lapseMomentOf({ role: 'free', current_period_end: iso(p) }), p);
  eq('L2d cancelling has no grace', m.lapseMomentOf({ role: 'pro', current_period_end: iso(p), cancel_at_period_end: true }), p);
  eq('L2e nothing', m.lapseMomentOf({}), null);
  eq('L2f no row', m.lapseMomentOf(undefined), null);

  /* L3 trial or plan */
  eq('L3a trial ended last', m.lapsedFromTrial({ role: 'free', trial_ends_at: iso(NOW - D), current_period_end: iso(NOW - 6 * D) }), true);
  eq('L3b paid ended last', m.lapsedFromTrial({ role: 'pro', trial_ends_at: iso(NOW - 6 * D), current_period_end: iso(NOW - 3 * D) }), false);
  eq('L3c no trial at all', m.lapsedFromTrial({ role: 'pro', current_period_end: iso(NOW - 3 * D) }), false);
  eq('L3d no row', m.lapsedFromTrial(null), false);
  return bad;
}

test('L1-L3. the real lapse rules give the hand-worked answers', () => {
  assert.deepEqual(checks(real), []);
});

test('L3. the message wording', () => {
  const trial = planEndedText('https://example.test/upgrade', true);
  const plan = planEndedText('https://example.test/upgrade', false);
  assert.match(trial, /^Your Pro trial has ended, so Telegram alerts are paused\./);
  assert.match(plan, /^Your Pro plan has ended, so Telegram alerts are paused\./);
  for (const s of [trial, plan]) { assert.ok(s.endsWith('https://example.test/upgrade'), 'ends with the plan page link'); assert.ok(!/<|>/.test(s), 'plain text: nothing for the HTML parse mode to trip on'); }
});

test('L4. the bot answers beyond /start and /stop, and /help lists exactly what exists', () => {
  assert.deepEqual([...BOT_COMMANDS], ['/status', '/pause', '/resume', '/stop', '/help']);
  for (const c of BOT_COMMANDS) assert.ok(BOT_HELP.includes(c + ' - '), `help lists ${c}`);
  assert.equal(BOT_HELP.split('\n').length, BOT_COMMANDS.length + 1, 'one header line plus one line per command');
  const pro = botStatusText({ plan: 'pro', alerts: 'on', quiet: null });
  assert.equal(pro, '<b>Connected</b>\nAlerts: on\nQuiet hours: off\nPlan: Pro');
  assert.equal(botStatusText({ plan: 'trial', alerts: 'paused', quiet: { start: 22, end: 7, timeZone: 'Asia/Manila' } }),
    '<b>Connected</b>\nAlerts: paused (send /resume)\nQuiet hours: 22:00-07:00 (Asia/Manila)\nPlan: Pro trial');
  assert.match(botStatusText({ plan: 'pro', alerts: 'snoozed', snoozeUntil: '14:00', quiet: null }), /Alerts: snoozed until 14:00 \(\/resume\)/);
  /* a Free account is never told alerts are "on", whatever its pause says */
  for (const alerts of ['on', 'paused', 'snoozed'] as const) {
    const s = botStatusText({ plan: 'free', alerts, quiet: null });
    assert.match(s, /Alerts: off \(your plan does not include Telegram alerts\)/);
    assert.ok(s.includes(`Plan: ${BOT_PLAN_FREE}`));
  }
});

test('L5. planted defects in planLapse.ts are caught', () => {
  const src = readFileSync(new URL('../lib/planLapse.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/from '\.\/paidPeriod\.ts'/, "from '../../lib/paidPeriod.ts'");
  const dir = new URL('./.mut-planlapse/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  const muts: Array<[string, RegExp | string, string]> = [
    ['window ignored', 'nowMs - lapse > LAPSE_NOTICE_WINDOW_MS', 'false'],
    ['window is 8 days', '7 * 24 * 60 * 60 * 1000', '8 * 24 * 60 * 60 * 1000'],
    /* the two guards "plan reads free" and "lapse > nowMs" each cover the other (an open trial or paid period is neither free nor past), so one alone is an equivalent mutant: they are removed TOGETHER */
    ['told after the lapse is told again', 'sent == null || sent < lapse', 'true'],
    ['never told again after any send', 'sent == null || sent < lapse', 'sent == null'],
    ['grace dropped', "row.role === 'pro' && row.cancel_at_period_end !== true ? PAID_GRACE_MS : 0", '0'],
    ['grace applied when cancelling', "row.role === 'pro' && row.cancel_at_period_end !== true ? PAID_GRACE_MS : 0", "row.role === 'pro' ? PAID_GRACE_MS : 0"],
    ['earliest end instead of latest', 'Math.max(...ends)', 'Math.min(...ends)'],
    ['no future-lapse guard at all', "if (planKindOfRow(row, nowMs) !== 'free') return false;\n  const lapse = lapseMomentOf(row);\n  if (lapse == null || lapse > nowMs || ", "const lapse = lapseMomentOf(row);\n  if (lapse == null || "],
    ['trial wording always trial', 'trialEnd != null && trialEnd === lapseMomentOf(row)', 'trialEnd != null'],
  ];
  try {
    return (async () => {
      for (const [name, from, to] of muts) {
        const out = src.replace(from, () => to);
        assert.notEqual(out, src, `mutation did not apply: ${name}`);
        const f = new URL(`./m-${name.replace(/\W+/g, '-')}.mts`, dir);
        writeFileSync(f, out);
        const m = (await import(f.href)) as Mod;
        assert.notDeepEqual(checks(m), [], `NOT caught: ${name}`);
      }
    })().finally(() => rmSync(dir, { recursive: true, force: true }));
  } catch (e) { rmSync(dir, { recursive: true, force: true }); throw e; }
});
