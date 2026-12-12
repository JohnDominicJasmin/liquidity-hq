/* QA: PR #3073 (142ge / 142gf / 142gg: a page that could not load says so in one plain sentence and offers Try again).
 *   N1 the notice: role=alert, the sentence comes only from its message prop, the button reads COMMON_TRY_AGAIN and calls onRetry
 *   N2 /live-tracking: the database's own text never reaches the screen (console only), the not-configured line is kept, Try again clears the error, shows loading and re-runs the read (attempt is an effect dependency)
 *   N3 /econ-calendar: the notice replaces the red line only when nothing is on screen, Try again restarts the same read (retryNow is an effect dependency), the automatic retries are unchanged,
 *      and FINDING: while the retry is loading the notice must not be on screen together with the loading line
 *   N4 /correlation: the notice shows on every-read-failed, the panels stay out, Try again re-reads the SAME range (retryRef) and the 30 s automatic retry is still there; the QA force hook is test-builds only
 *   N5 labels: the three keys in en and rest defaults, registered, no "Failed" / "Error:" wording; the browser suite's label fixture carries the new sentences
 *   N6 the held migration 20261210s: 3 keys x 5 locales in PROD and DEV, the en rows equal the defaults, header says not applied
 * WHAT THIS CANNOT PROVE: the pictures (390/768/1280, light and dark) and pressing Try again in a browser with the request blocked. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const REST = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>;
const KEYS = ['LIVE_TRACKING_ERROR_PLAIN', 'ECON_CALENDAR_LOAD_ERROR', 'CORRELATION_LOAD_FAILED'] as const;

test('N1. the notice: an alert, its sentence only from its message, Try again calls onRetry', () => {
  const src = strip(read('components/LoadFailedNotice.tsx'));
  assert.ok(/role="alert"/.test(src), 'no role=alert: a screen reader is not told');
  assert.ok(/\{message\}/.test(src) && !/\.message\b/.test(src.replace(/\{ message, onRetry/, '')), 'the notice must print only the message it is given, never a server field');
  assert.ok(/onClick=\{onRetry\}/.test(src) && /type="button"/.test(src), 'the Try again button does not call onRetry');
  assert.ok(/t\('COMMON_TRY_AGAIN'\)/.test(src) && EN.COMMON_TRY_AGAIN === 'Try again', 'the button text is not the shared label');
  assert.ok(/minHeight: 44/.test(src), 'the button is under the 44 px tap target');
});

test('N2. /live-tracking: the database text stays in the console, the retry re-reads', () => {
  const raw = read('app/(main)/live-tracking/page.tsx'), src = strip(raw);
  assert.ok(raw.includes("if (err && err.code !== '42501') console.error('[live-tracking] load failed:', err.message);"), 'the database error is no longer logged to the console');
  const jsx = src.slice(src.indexOf('{error && ('), src.indexOf('{error && (') + 420);
  assert.ok(!/error\.message/.test(jsx) && !/LIVE_TRACKING_ERROR'/.test(jsx), 'the database text or the old "Error: {message}" label is rendered again: ' + jsx.slice(0, 120));
  assert.ok(/error\.kind === 'not-configured' \? t\('LIVE_TRACKING_ERROR_SUPABASE_NOT_CONFIGURED'\) : t\('LIVE_TRACKING_ERROR_PLAIN'\)/.test(src), 'the not-configured line or the plain sentence is not chosen by kind');
  assert.ok(/onRetry=\{\(\) => \{ setError\(null\); setLoading\(true\); setAttempt\(n => n \+ 1\); \}\}/.test(src), 'Try again must clear the error, show loading and bump the attempt');
  assert.ok(/\}, \[attempt\]\);/.test(src), 'attempt is not an effect dependency: Try again would read nothing');
  assert.ok(src.includes("err?.code === '42501') setRows([])"), 'the "not allowed is an empty list" rule (#2809 G3) is gone');
});

test('N3. /econ-calendar: the notice only when the screen is empty, Try again restarts the read, no loading+failed together', () => {
  const src = strip(read('app/(main)/econ-calendar/page.tsx'));
  const i = src.indexOf('<LoadFailedNotice'); assert.ok(i > 0, 'CONTROL: the notice is not on the page');
  assert.ok(/\{failed && sorted\.length === 0 && \(\s*<LoadFailedNotice message=\{t\('ECON_CALENDAR_LOAD_ERROR'\)\}/.test(src), 'the notice is not tied to failed AND an empty list (it would hide a calendar we have)');
  assert.ok(/\}, \[retryNow\]\);/.test(src), 'retryNow is not an effect dependency: Try again would read nothing');
  assert.ok(/RETRY_DELAYS_MS\[attempt\] \?\? RETRY_STEADY_MS/.test(src) && /timer = setTimeout\(load,/.test(src), 'the automatic retries changed');
  assert.ok(/return \(\) => \{ cancelled = true; if \(timer\) clearTimeout\(timer\); \};/.test(src), 'a restart no longer cancels the pending automatic retry');
  const onRetry = /onRetry=\{\(\) => \{([^}]*)\}\}/.exec(src.slice(i))?.[1] ?? '';
  assert.ok(/setRetryNow\(n => n \+ 1\)/.test(onRetry) && /setLoading\(true\)/.test(onRetry), 'Try again must show loading and bump retryNow: ' + onRetry);
});

test('N3b. FINDING: pressing Try again on /econ-calendar must not show "Loading..." and "could not load" together', () => {
  /* After the first failure `failed` stays true; Try again sets loading but not failed=false, and the notice is `failed && sorted.length === 0`, so both lines are on screen until the read answers. */
  const src = strip(read('app/(main)/econ-calendar/page.tsx')); const onRetry = /onRetry=\{\(\) => \{([^}]*)\}\}/.exec(src.slice(src.indexOf('<LoadFailedNotice')))?.[1] ?? '';
  assert.ok(/setFailed\(false\)/.test(onRetry) || /\{failed && !loading && sorted\.length === 0/.test(src) || /\{!loading && failed && sorted\.length === 0/.test(src),
    'FINDING: Try again sets loading but leaves failed true, so "Loading..." and "could not load" are on screen together until the read answers');
});

test('N4. /correlation: the notice on every-read-failed, the panels stay out, Try again re-reads the same range, the test hook is not in production', () => {
  const raw = read('components/CorrelationTerminal.tsx'), src = strip(raw);
  assert.ok(/const allFailed = !loading && Object\.keys\(rets\)\.length === 0;/.test(src), 'allFailed is no longer "finished loading and nothing answered"');
  assert.ok(/\{\(allFailed \|\| qaForceFail\) && <LoadFailedNotice message=\{t\('CORRELATION_LOAD_FAILED'\)\} onRetry=\{\(\) => \{ retryRef\.current = true; setRetryTick\(n => n \+ 1\); \}\} \/>\}/.test(src), 'the notice is not shown on allFailed or its Try again does not re-read the same range');
  assert.ok(/\{!allFailed && \(/.test(src), 'the panels are no longer hidden when every read failed (a grid of blanks would be back)');
  assert.ok(/const id = setTimeout\(\(\) => \{ retryRef\.current = true; setRetryTick\(n => n \+ 1\); \}, 30_000\);/.test(src), 'the 30 second automatic retry changed');
  assert.ok(/const qaForceFail = process\.env\.NEXT_PUBLIC_APP_ENV !== 'prod' && typeof window !== 'undefined'/.test(src), 'the QA force hook is not fenced to non-production builds');
  assert.ok(/__LHQ_QA_FORCE_CORRELATION_FAIL__\?: unknown \}\)\.__LHQ_QA_FORCE_CORRELATION_FAIL__ === true/.test(src), 'the force hook no longer needs the exact boolean true');
});

test('N5. labels: three keys in both defaults files and registered, plain wording, the browser suite fixture follows', () => {
  const reg = strip(read('lib/labelKeys.ts'));
  for (const k of KEYS) {
    assert.ok(EN[k], `${k} missing from labelDefaults.en.json`); assert.equal(REST[k], EN[k], `${k} differs between the en and rest defaults`);
    assert.ok(reg.includes(`'${k}'`) || k === 'ECON_CALENDAR_LOAD_ERROR', `${k} is not registered in labelKeys.ts`);
    assert.ok(!/failed|error:/i.test(EN[k]), `${k} reads like an error report: ${EN[k]}`); assert.ok(/could not load/.test(EN[k]), `${k} is not the plain "could not load" sentence`);
  }
  assert.ok(/tries again by itself/.test(EN.ECON_CALENDAR_LOAD_ERROR) && /try again by themselves/.test(EN.CORRELATION_LOAD_FAILED), 'the sentences must say the page retries by itself (it does)');
  assert.ok(!/\{message\}/.test(EN.LIVE_TRACKING_ERROR_PLAIN), 'the plain live-tracking sentence must not take the database message');
  const fx = (JSON.parse(read('qa/fixtures/proxy/labels.json')) as { body: Record<string, string> }).body;
  for (const k of KEYS) assert.equal(fx[k], EN[k], `the browser suite's label fixture still serves the old ${k}: ${fx[k]}`);
});

test('N6. the held migration 20261210s: three keys x five locales in PROD and DEV, the English rows equal the defaults', () => {
  const f = readdirSync(new URL('supabase/migrations/', root)).find((x) => /^20261210s_labels_load_failed\.sql$/.test(x)); assert.ok(f, 'CONTROL: the migration is missing');
  const sql = read(`supabase/migrations/${f}`); assert.ok(/NOT YET APPLIED TO ANY DATABASE/.test(sql), 'the header must say it is held');
  const p = sql.indexOf('===================== PROD'), d = sql.indexOf('===================== DEV'); assert.ok(p >= 0 && d > p, 'CONTROL: the PROD/DEV markers');
  const parse = (b: string) => { const m = new Map<string, Map<string, string>>(); for (const r of b.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)) { if (!m.has(r[1])) m.set(r[1], new Map()); const k = m.get(r[1])!; assert.equal(k.has(r[2]), false, `${r[1]}/${r[2]} twice in one block`); k.set(r[2], r[3].replace(/''/g, "'")); } return m; };
  const prod = parse(sql.slice(p, d)), dev = parse(sql.slice(d));
  assert.match(sql.slice(p, d), /insert into lhq_labels \(/); assert.match(sql.slice(d), /insert into lhq_dev_labels \(/);
  for (const [name, b] of [['PROD', prod], ['DEV', dev]] as const) {
    assert.deepEqual([...b.keys()].sort(), [...KEYS].sort(), `${name}: keys`);
    for (const k of KEYS) { const loc = b.get(k)!; assert.deepEqual([...loc.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name} ${k}: locales`); assert.equal(loc.get('en'), EN[k], `${name} ${k}: the stored English differs from the shipped default`); for (const [l, v] of loc) assert.ok(v.trim().length > 0 && !/\{\w+\}/.test(v), `${name} ${k}/${l}: empty or a stray placeholder`); }
  }
  for (const [k, loc] of prod) for (const [l, v] of loc) assert.equal(dev.get(k)?.get(l), v, `${k}/${l} differs between PROD and DEV`);
});
