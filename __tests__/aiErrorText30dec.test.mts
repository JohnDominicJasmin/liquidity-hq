/* QA (30 Dec): batch item I (#3740), the Free AI limit lines tell the truth: lib/aiErrorText.ts run for real on a label stand-in that returns the key.
 *   I1  a 429 says which limit it is by x-ai-reason: pro_daily, pro_monthly, free_daily, fuse, free_monthly each get their own sentence (all five differ), global and pool are busy, anything else is the tool line
 *   I2  the sentences that promise a time carry {time}, the monthly free one carries {date}, in the English defaults (a raw "{time}" can never reach a reader through these keys)
 *   I3  a 503 says "nothing was charged" only when the route says so (refunded, or charged: false); a 401 asks to sign in; a code AI_INCOMPLETE keeps its own two lines
 * WHAT IT CANNOT PROVE: the pages that show these lines, the server's x-ai-reason values (aiBlockedResponse). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aiErrorText } from '../lib/aiErrorText.ts';

const EN = JSON.parse(readFileSync(new URL('../lib/labelDefaults.en.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n')) as Record<string, string>;
const t = (key: string, vars?: Record<string, string | number>) => `${key}${vars && Object.keys(vars).length ? ' ' + JSON.stringify(vars) : ''}`;
const say = (status: number, reason: string | null, body: object = {}) => { const w = console.warn; console.warn = () => undefined; try { return aiErrorText(t as never, { status, headers: { get: (n: string) => (n.toLowerCase() === 'x-ai-reason' ? reason : null) } }, body, 'AI_ERR_LIMIT_TOOL2' as never, 'en'); } finally { console.warn = w; } };
const keyOf = (s: string) => s.split(' ')[0];

test('I1. a 429 names its own limit by x-ai-reason; all five differ; none is the generic tool line', () => {
  const want: Record<string, string> = { pro_daily: 'AI_CAP_PRO_DAILY2', pro_monthly: 'AI_CAP_PRO_MONTHLY', free_daily: 'AI_CAP_FREE_DAILY2', fuse: 'AI_CAP_FUSE2', free_monthly: 'AI_CAP_FREE_MONTHLY' };
  for (const [reason, key] of Object.entries(want)) assert.equal(keyOf(say(429, reason)), key, `x-ai-reason ${reason}`);
  assert.equal(new Set(Object.keys(want).map((r) => keyOf(say(429, r)))).size, 5, 'the five limits must read five different ways');
  assert.equal(Object.keys(want).some((r) => keyOf(say(429, r)) === 'AI_ERR_LIMIT_TOOL2'), false, 'none of the five is the generic tool line');
  assert.equal(keyOf(say(429, 'global')), 'AI_ERR_BUSY2'); assert.equal(keyOf(say(429, 'pool')), 'AI_ERR_BUSY2');
  assert.equal(keyOf(say(429, 'something_new')), 'AI_ERR_LIMIT_TOOL2', 'CONTROL: an unknown reason still gets the tool line'); assert.equal(keyOf(say(429, null)), 'AI_ERR_LIMIT_TOOL2');
  const withVars = say(429, 'free_daily'); assert.match(withVars, /"time":"[^"]+"/, 'the reset time is passed'); assert.match(say(429, 'free_monthly'), /"date":"[^"]+"/, 'the day the monthly pool opens is passed');
});

test('I2. the English defaults carry the variable each sentence promises', () => {
  for (const k of ['AI_CAP_PRO_DAILY2', 'AI_CAP_FREE_DAILY2', 'AI_CAP_FUSE2', 'AI_ERR_LIMIT_TOOL2']) assert.match(EN[k] ?? '', /\{time\}/, `${k} must say when it resets`);
  assert.match(EN.AI_CAP_FREE_MONTHLY ?? '', /\{date\}/, 'the free monthly line names the day it starts again');
  assert.equal(/\{[a-z]+\}/.test(EN.AI_CAP_PRO_MONTHLY ?? ''), false, 'the Pro monthly line has no variable (it resets on the 1st)');
});

test('I3. 503: "nothing was charged" only when the route says so; 401 asks to sign in; AI_INCOMPLETE keeps its two lines', () => {
  assert.equal(keyOf(say(503, null, { charged: false })), 'AI_ERR_UNAVAILABLE'); assert.equal(keyOf(say(503, null, { refunded: true })), 'AI_ERR_UNAVAILABLE');
  assert.equal(keyOf(say(503, null, {})), 'AI_ERR_UNAVAILABLE_PLAIN'); assert.equal(keyOf(say(503, null, { refunded: false })), 'AI_ERR_UNAVAILABLE_PLAIN');
  assert.equal(keyOf(say(401, null)), 'ALERTS_ERR_SIGN_IN');
  assert.equal(keyOf(say(200, null, { code: 'AI_INCOMPLETE', refunded: true })), 'AI_ERR_INCOMPLETE_NOT_CHARGED'); assert.equal(keyOf(say(200, null, { code: 'AI_INCOMPLETE' })), 'AI_ERR_INCOMPLETE');
});
