/* QA (1 Jan): the dashboard's economic-calendar card says so when its read failed and there is nothing to show (#3778, row 309 of #3767). The card's own rules for what it shows (the shared-calendar fallback and the two `if` conditions) are cut out of
 * components/EconCalendarWidget.tsx and RUN on a table of states; the rest is wiring.
 *   C1  the card has four outcomes: failed with nothing at all = the error panel; failed but the shared calendar has rows = the card with those rows; a failed refresh after a good read (events, even none) = the card; a shared calendar that is all in the past and stale = nothing at all, also when the read failed
 *   C2  the error panel: data-testid econ-widget-error, the card title, the calendar page's own line (ECON_CALENDAR_LOAD_ERROR) in a LoadFailedNotice whose Try again clears the error and bumps the retry counter
 *   C3  Try again reads at once: the counter is the load effect's dependency, the effect starts its read directly (not on a timer), and its cleanup stops the pending timer; a failed read sets the error, a good read clears it
 *   C4  the two labels exist: ECON_CALENDAR_LOAD_ERROR (registered, plain English, no server text) and the shared COMMON_TRY_AGAIN button inside a role="alert" notice
 * WHAT IT CANNOT PROVE: the pixels of the panel at 390/768/1280 and in dark and light (the browser cells), the timers (the retry delay of 1 to 10 minutes). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const W = read('components/EconCalendarWidget.tsx');

const sharedM = /const fromShared = [^\n]*\n\s*const shown[^\n]*\n/.exec(W);
assert.ok(sharedM, 'CONTROL: the fromShared / shown lines were not found');
const staleM = /if \((fromShared && econStale && upcoming\.length === 0)\) return null;/.exec(W);
assert.ok(staleM, 'CONTROL: the stale-past-only rule was not found');
const failedM = /if \((shown === null && error)\) \{/.exec(W);
assert.ok(failedM, 'CONTROL: the failed-with-nothing rule was not found');

type Row = { name: string };
const decide = new Function('events', 'econRaw', 'econStale', 'upcoming', 'error',
  `${strip(sharedM![0])}\nif (${staleM![1]}) return 'nothing';\nif (${failedM![1]}) return 'error';\nreturn 'card:' + JSON.stringify(shown);`) as (events: Row[] | null, econRaw: Row[], econStale: boolean, upcoming: Row[], error: boolean) => string;
const ev = (name: string): Row => ({ name });

test('econWidgetFailed309 C1. failed with nothing = the error panel; failed with the shared calendar or after a good read = the card; stale past-only = nothing', () => {
  assert.equal(decide(null, [], false, [], true), 'error', 'a failed read and nothing else to show says so');
  assert.equal(decide(null, [], true, [], true), 'error', 'no shared calendar at all: the stale rule has nothing to judge, the error shows');
  assert.equal(decide(null, [], false, [], false), 'card:null', 'CONTROL: still loading (no error yet) is the card with its skeleton');
  assert.equal(decide(null, [ev('CPI')], false, [ev('CPI')], true), 'card:[{"name":"CPI"}]', 'a failed own read with the shared calendar\'s rows shows those rows');
  assert.equal(decide([], [], false, [], true), 'card:[]', 'a refresh that failed after a good read (no events) stays the card, which says there are none');
  assert.equal(decide([ev('NFP')], [], false, [ev('NFP')], true), 'card:[{"name":"NFP"}]', 'a refresh that failed after a good read keeps its events');
  assert.equal(decide(null, [ev('CPI')], true, [], true), 'nothing', 'a shared calendar that is all in the past and stale: nothing, also when the own read failed');
  assert.equal(decide(null, [ev('CPI')], true, [], false), 'nothing', 'the same without an error');
  assert.equal(decide(null, [ev('CPI')], true, [ev('CPI')], false), 'card:[{"name":"CPI"}]', 'CONTROL: stale but with something still coming is the card');
  assert.ok(W.indexOf(staleM![0]) < W.indexOf(failedM![0]), 'the stale-past-only rule must come before the error panel');
});

test('econWidgetFailed309 C2. the error panel: its test id, the card title, the calendar page\'s line, Try again clearing the error and bumping the counter', () => {
  const a = W.indexOf(failedM![0]); const z = W.indexOf('\n  }\n', a);
  assert.ok(a > 0 && z > a, 'CONTROL: the error branch was not found');
  const panel = W.slice(a, z);
  assert.ok(panel.includes('<div className="av-rail-panel" data-testid="econ-widget-error">'), 'the panel has no econ-widget-error test id in a rail panel');
  assert.ok(panel.includes("<div className=\"av-rail-panel-h\">{t('ECON_CALENDAR_WIDGET_TITLE')}</div>"), 'the panel does not keep the card title');
  assert.ok(panel.includes("<LoadFailedNotice message={t('ECON_CALENDAR_LOAD_ERROR')} onRetry={() => { setError(false); setRetryNow(n => n + 1); }} />"), 'the notice, its sentence or its Try again changed');
  assert.ok(W.includes("import LoadFailedNotice from '@/components/LoadFailedNotice';"), 'LoadFailedNotice is not the shared component');
  assert.ok(W.includes('const [retryNow, setRetryNow] = useState(0);'), 'the retry counter is not a counter starting at 0');
});

test('econWidgetFailed309 C3. Try again reads at once: the counter is the effect\'s dependency, the read starts directly, the cleanup stops the timer, failure sets the error and success clears it', () => {
  const load = W.indexOf('    load();\n    const offWake');
  const deps = W.indexOf('  }, [retryNow]);');
  assert.ok(load > 0 && deps > load, 'CONTROL: the effect no longer starts load() directly and ends with [retryNow]');
  const effectStart = W.lastIndexOf('useEffect(() => {', load); const effect = W.slice(effectStart, deps);
  assert.ok(effect.includes('return () => { cancelled = true; if (timer) clearTimeout(timer); offWake(); };'), 'the cleanup does not stop the pending retry timer');
  assert.ok(effect.includes('setEvents(cal.events); setLoadedAt(Date.now()); setError(false);'), 'a good read does not clear the error');
  assert.ok(/\.catch\(\(\) => \{\n\s*if \(cancelled\) return;\n\s*failures \+= 1;\n\s*reportShownError\('calendar', 'CALENDAR_LOAD_FAILED'\);\n\s*setError\(true\);/.test(effect), 'a failed read does not set the error (and report it)');
  assert.ok(effect.includes('const wait = Math.min(RETRY_MIN_MS * 2 ** (failures - 1), RETRY_MAX_MS);'), 'the automatic retry back-off changed');
});

test('econWidgetFailed309 C4. the labels: the calendar line is registered and plain, the button is the shared Try again inside an alert', () => {
  const KEYS = read('lib/labelKeys.ts'); const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  for (const k of ['ECON_CALENDAR_LOAD_ERROR', 'COMMON_TRY_AGAIN']) { assert.ok(KEYS.includes(`'${k}'`), `${k} is not registered`); assert.ok((EN[k] ?? '').length > 0, `${k} has no English default`); }
  assert.match(EN.ECON_CALENDAR_LOAD_ERROR, /could not load/i); assert.doesNotMatch(EN.ECON_CALENDAR_LOAD_ERROR, /\b(error|exception|undefined|HTTP|\d{3})\b/i, 'the line must say it plainly, with no server wording');
  const notice = read('components/LoadFailedNotice.tsx');
  assert.ok(notice.includes('role="alert"') && notice.includes("{t('COMMON_TRY_AGAIN')}") && notice.includes('onClick={onRetry}'), 'the notice is not an alert with a Try again that calls onRetry');
  assert.ok(notice.includes("testId = 'load-failed-notice'") && notice.includes('data-testid={`${testId}-retry`}'), 'the notice\'s test ids changed');
});
