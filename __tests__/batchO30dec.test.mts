/* QA (30 Dec): batch item O (#3747), failures say whose fault it is.
 *   O1  droppedReadKey (cut out of the Arena page and RUN): offline reads "dropped", online reads "cut off", no navigator reads "cut off"
 *   O2  the feed-down notice speaks only while the browser is online (offline is the offline notice's to say), and still names the exchanges and offers a retry
 *   O3  the set-up wizard: withRetry (cut out and RUN) stops at once when the stop says the session ended, and is not stopped when it does not; the stop asks the auth library, treats only 401/403/no session as an end, and a thrown network error is not an answer; the two save paths pass it and say "session" with the sign-in link, otherwise keep their own save-failed lines
 * WHAT IT CANNOT PROVE: the pages on screen; the real auth library's answers. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; const KEYS = read('lib/labelKeys.ts');

test('O1. droppedReadKey: offline is "dropped", online is "cut off"', () => {
  const page = read('app/(main)/arena/page.tsx'); const a = page.indexOf('const droppedReadKey = '); const b = page.indexOf('\n', a); assert.ok(a > 0 && b > a, 'CONTROL: droppedReadKey not found');
  const code = strip(page.slice(a, b).replace('const droppedReadKey = (): LabelKey =>', 'const droppedReadKey = () =>'));
  const run = (nav: unknown) => { const g = globalThis as unknown as { navigator?: unknown }; const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator'); Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true, writable: true });
    try { return (new Function(`${code}\nreturn droppedReadKey;`)() as () => string)(); } finally { if (saved) Object.defineProperty(globalThis, 'navigator', saved); else delete g.navigator; } };
  assert.equal(run({ onLine: false }), 'ARENA_READ_DROPPED'); assert.equal(run({ onLine: true }), 'ARENA_READ_CUT_OFF'); assert.equal(run(undefined), 'ARENA_READ_CUT_OFF');
  assert.ok(/setReadError\(t\(droppedReadKey\(\)\)\);/.test(page), 'the dropped branch must use droppedReadKey');
  for (const k of ['ARENA_READ_DROPPED', 'ARENA_READ_CUT_OFF']) { assert.ok(KEYS.includes(`'${k}'`), `${k} is not registered`); assert.ok((EN[k] ?? '').length > 0, `${k} has no English default`); }
  assert.notEqual(EN.ARENA_READ_DROPPED, EN.ARENA_READ_CUT_OFF, 'the two sentences must differ');
});

test('O2. the feed-down notice stays silent offline, and names the exchanges online', () => {
  const src = read('components/FeedDownNotice.tsx');
  assert.ok(src.includes('const sync = () => setOnline(navigator.onLine !== false);'), 'the notice does not follow navigator.onLine');
  assert.ok(src.includes("window.addEventListener('online', sync); window.addEventListener('offline', sync);"), 'the notice does not follow the online and offline events');
  assert.ok(src.includes('if (!down || !alsoEmpty || !online) return null;'), 'the notice speaks while offline');
  assert.ok(src.includes("t('MARKET_DATA_EXCHANGES_DOWN')") && src.includes("t('COMMON_TRY_AGAIN')"), 'the notice lost its sentence or its retry');
  assert.match(EN.MARKET_DATA_EXCHANGES_DOWN ?? '', /exchange/i, 'the sentence names the exchanges, not the reader\'s connection');
});

test('O3. the set-up wizard: a ended session stops the retries and says so; a network failure keeps them', async () => {
  const src = read('components/OnboardingFlow.tsx');
  const a = src.indexOf('async function withRetry('), b = src.indexOf('\n  async function finish()', a); assert.ok(a > 0 && b > a, 'CONTROL: withRetry not found');
  const code = strip(src.slice(a, b));
  const withRetry = new Function(`${code}\nreturn withRetry;`)() as (run: (s: AbortSignal) => Promise<boolean>, budget?: number, tryMs?: number, stop?: () => Promise<boolean>) => Promise<boolean>;
  let calls = 0; const failing = async () => { calls++; return false; };
  assert.equal(await withRetry(failing, 45_000, 15_000, async () => true), false); assert.equal(calls, 1, 'a ended session must stop after the first failed try (no retry, no wait)');
  calls = 0; assert.equal(await withRetry(async () => { calls++; return true; }, 45_000, 15_000, async () => true), true); assert.equal(calls, 1, 'a try that works is never asked about the session');
  const s = src.slice(src.indexOf('async function sessionEnded()'), a);
  assert.ok(/if \(!session\) return true;/.test(s), 'no session is an ended session'); assert.ok(/error\.status === 401 \|\| error\.status === 403 \|\| error\.name === 'AuthSessionMissingError'/.test(s), 'only 401, 403 and a missing session count as ended');
  assert.ok(/catch \{ return false; \}/.test(s), 'a thrown network error is not an answer'); assert.ok(/if \(!sb\) return false;/.test(s));
  assert.equal([...src.matchAll(/undefined, undefined, sessionEnded\)/g)].length, 2, 'both save paths pass sessionEnded as the stop');
  assert.ok(/setSaveError\(await sessionEnded\(\) \? 'session' : 'answers'\)/.test(src) && /setSaveError\(await sessionEnded\(\) \? 'session' : 'profile'\)/.test(src), 'both paths say "session" when the session ended');
  assert.ok(/<>\{t\('ONBOARDING_FLOW_SESSION_ENDED'\)\}<SignInAgainLink \/><\/>/.test(src), 'the ended-session line carries the sign-in link');
  assert.ok(/saveError === 'profile' \? t\('ONBOARDING_FLOW_FINISH_FAILED'\) : t\('ONBOARDING_FLOW_SAVE_FAILED'\)/.test(src), 'a network failure keeps its own save-failed lines');
});
