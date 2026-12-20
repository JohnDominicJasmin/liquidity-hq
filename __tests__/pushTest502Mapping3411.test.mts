/* QA: PR #3411 (142ch on #2962), the test notification on Settings. The server answers 502 NOT_DELIVERED when no push service took the message; the page
 * used to read every status it did not know as "The test did not reach the server" (a false thing to say). The real mapping and the real wording are cut out
 * of the page and run over every status; nothing mocked.
 *   S1 status to reason: 429 rate, 404 no subscription, 503 down, 502 undelivered, anything else (500, 400, 401, 504) and no answer "other"; a good answer clears it
 *   S2 reason to wording: undelivered says "Nothing reached this device" and points at the device's notification settings; the others keep their own sentences; "other" is the only one that says it did not reach the server
 *   S3 the server really answers 502 NOT_DELIVERED when nothing was delivered, and 200 ok otherwise
 *   S4 planted defects, each turned red */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const PAGE = read('app/(main)/settings/page.tsx');
const ROUTE = read('app/api/push/test/route.ts');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const KEYS = read('lib/labelKeys.ts');

type Why = 'rate' | 'nosub' | 'down' | 'undelivered' | 'other' | null;

function load(src: string): { why: (res: { ok: boolean; status: number } | null) => Why; word: (w: Why) => string } {
  const m = src.match(/setTestWhy\((res\?\.ok \? null : [^;\n]*)\);\n/);
  const r = src.match(/\{t\((testWhy === 'rate' \? [^\n]*)\)\}\n/);
  if (!m) throw new Error('the status to reason mapping was not found in settings/page.tsx');
  if (!r) throw new Error('the reason to wording expression was not found in settings/page.tsx');
  const why = new Function('res', `return (${m[1]});`) as (res: { ok: boolean; status: number } | null) => Why;
  const word = new Function('testWhy', 't', `return (${r[1]});`) as (w: Why, t: (k: string) => string) => string;
  return { why, word: (w) => EN[word(w, (k) => k) as never] ?? (word(w, (k) => k) as string) };
}

function problems(pageSrc: string, routeSrc: string): string[] {
  const bad: string[] = [];
  let f: ReturnType<typeof load>;
  try { f = load(pageSrc); } catch (e) { return [(e as Error).message]; }
  const eq = (name: string, got: unknown, want: unknown) => { if (got !== want) bad.push(`${name}: got ${String(got)}, want ${String(want)}`); };
  eq('good answer', f.why({ ok: true, status: 200 }), null);
  eq('no answer (offline)', f.why(null), 'other');
  for (const [status, want] of [[429, 'rate'], [404, 'nosub'], [503, 'down'], [502, 'undelivered'], [500, 'other'], [400, 'other'], [401, 'other'], [504, 'other'], [403, 'other']] as const) eq(`status ${status}`, f.why({ ok: false, status }), want);
  const words: Array<[Why, RegExp]> = [
    ['undelivered', /^Nothing reached this device\. .*notifications are allowed .*device settings\.$/],
    ['rate', /^Too many tests/], ['nosub', /not subscribed any more/], ['down', /^Push is not available right now/], ['other', /^The test did not reach the server/],
  ];
  for (const [w, re] of words) if (!re.test(f.word(w))) bad.push(`wording for ${String(w)}: "${f.word(w)}"`);
  const said = ['undelivered', 'rate', 'nosub', 'down', 'other'].filter((w) => /did not reach the server/.test(f.word(w as Why)));
  if (said.join() !== 'other') bad.push(`"did not reach the server" is said for: ${said.join()}`);
  if (!/if \(delivered === 0\) return NextResponse\.json\(\{ ok: false, error: 'NOT_DELIVERED' \}, \{ status: 502 \}\);\n\s*return NextResponse\.json\(\{ ok: true, sent: delivered \}\);/.test(routeSrc)) bad.push('the server no longer answers 502 NOT_DELIVERED when nothing was delivered and ok otherwise');
  return bad;
}

test('S1-S3. the page maps every status to the right reason and wording, and the server answers 502 when nothing was delivered', () => {
  assert.deepEqual(problems(PAGE, ROUTE), []);
  assert.ok(EN.SETTINGS_TEST_PUSH_NOT_DELIVERED, 'the label has an English default');
  assert.ok(KEYS.includes("'SETTINGS_TEST_PUSH_NOT_DELIVERED'"), 'the label is registered');
});

test('S4. planted defects are caught', () => {
  const mutP = (from: string | RegExp, to: string) => { const o = PAGE.replace(from, () => to); assert.notEqual(o, PAGE, `mutation did not apply: ${String(from)}`); return o; };
  const mutR = (from: string, to: string) => { const o = ROUTE.replace(from, () => to); assert.notEqual(o, ROUTE, `mutation did not apply: ${from}`); return o; };
  const cases: Array<[string, string, string]> = [
    ['502 no longer mapped', mutP(" : res.status === 502 ? 'undelivered' : 'other');", " : 'other');"), ROUTE],
    ['502 read as down', mutP("res.status === 502 ? 'undelivered'", "res.status === 502 ? 'down'"), ROUTE],
    ['500 read as undelivered', mutP("res.status === 502 ? 'undelivered' : 'other'", "res.status >= 500 ? 'undelivered' : 'other'"), ROUTE],
    ['404 read as rate', mutP("res.status === 404 ? 'nosub'", "res.status === 404 ? 'rate'"), ROUTE],
    ['wording falls back to the old sentence', mutP("testWhy === 'undelivered' ? 'SETTINGS_TEST_PUSH_NOT_DELIVERED' : ", ''), ROUTE],
    ['good answer keeps a reason', mutP('setTestWhy(res?.ok ? null :', "setTestWhy(res?.ok ? 'other' :"), ROUTE],
    ['server answers 200 when nothing delivered', PAGE, mutR("if (delivered === 0) return NextResponse.json({ ok: false, error: 'NOT_DELIVERED' }, { status: 502 });", '')],
    ['server answers 500 not 502', PAGE, mutR("{ status: 502 }", '{ status: 500 }')],
  ];
  for (const [name, p, r] of cases) assert.notDeepEqual(problems(p, r), [], `NOT caught: ${name}`);
});
