/* QA, #3642 (row 215), the places that say a use "was given back" / "nothing was charged": ONLY when the server says the use came back (refunded === true). The pure helpers run on tables; the routes and pages are pinned by their own source.
 *   B1 apiErrorText: cut short / empty / mismatch say the give-back sentence only with refunded true; refused, false, missing or the string "true" give the caller's plain line (or the generic one)
 *   B2 the 503 line: "Nothing was charged" only with refunded true; a 503 without the flag says the plain "AI is unavailable right now. Try again in a few minutes."
 *   B3 the chat route's empty / cut / mismatch reply carries refunded and refundState from the refund outcome     B4 the briefing: its routes carry refunded on cut short and mismatch, its page passes it, its plain line is "Something went wrong. Try again."     B5 the chat page: a 200 without text is the plain "not answered" line
 *   B6 the English of every line a refused refund may show promises nothing (no "given back", no "charged", no "refund")
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { apiErrorText } from '../lib/apiErrorText.ts';
import { aiErrorText } from '../lib/aiErrorText.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const defaults = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const t = (k: string, v?: Record<string, string | number>) => (v ? `${k}:${JSON.stringify(v)}` : k);
const PROMISE = /given back|charged|refund/i;

test('B1. cut short / empty / mismatch promise a give-back only with refunded true', () => {
  const lines: Array<[string, string]> = [['CUT_SHORT', 'API_ERR_CUT_SHORT'], ['EMPTY_ANSWER', 'API_ERR_EMPTY_ANSWER'], ['READ_MISMATCH', 'API_ERR_MISMATCH']];
  for (const [code, promise] of lines) for (const fallback of ['CHAT_NOT_ANSWERED', 'BRIEFING_UNKNOWN_ERROR', undefined] as const) {
    const plain = fallback ?? `API_ERR_GENERIC:{"code":"${code}"}`;
    assert.equal(apiErrorText(t as never, 502, code, undefined, fallback as never, true), promise, `${code}/${fallback}: refunded true says the give-back line`);
    for (const refunded of [false, undefined, 'true' as unknown as boolean, 1 as unknown as boolean]) assert.equal(apiErrorText(t as never, 502, code, undefined, fallback as never, refunded), plain, `${code}/${fallback}: refunded ${String(refunded)} must not promise`);
  }
  assert.equal(apiErrorText(t as never, 502, undefined, 'CUT_SHORT', 'CHAT_NOT_ANSWERED' as never, false), 'CHAT_NOT_ANSWERED', 'the code may also come in the error field');
  assert.equal(apiErrorText(t as never, 429, 'RATE_LIMIT'), 'API_ERR_RATE_LIMIT', 'CONTROL: other codes are unchanged');
});

test('B2. the 503 line says "nothing was charged" only with refunded true', () => {
  const line = (body: Record<string, unknown>) => aiErrorText(t as never, { status: 503 } as never, body as never, 'AI_ERR_UNAVAILABLE_PLAIN' as never);
  assert.equal(line({ refunded: true }), 'AI_ERR_UNAVAILABLE'); for (const b of [{ refunded: false }, {}, { refunded: 'true' }, { refunded: null }]) assert.equal(line(b), 'AI_ERR_UNAVAILABLE_PLAIN', `body ${JSON.stringify(b)} must not promise`);
  assert.match(defaults.AI_ERR_UNAVAILABLE, /nothing was charged/i, 'CONTROL: the refunded line is the promise'); assert.equal(defaults.AI_ERR_UNAVAILABLE_PLAIN, 'AI is unavailable right now. Try again in a few minutes.', 'the plain line');
});

test('B3. the chat route\'s empty / cut / mismatch reply says whether the use came back', () => {
  const route = read('app/api/grok-chat/route.ts');
  assert.match(route, /const refundOut = await refundUsageOutcome\(userId, column, today\);\n\s*const refunded = refundOut\.state === 'given' \? refundOut\.count : null;/, 'the refund is the outcome, not the old helper');
  assert.match(route, /code: cutOff \? 'CUT_SHORT' : mismatch \? 'READ_MISMATCH' : 'EMPTY_ANSWER',[\s\S]{0,400}refunded: refunded !== null, refundState: refundOut\.state,/, 'the reply carries refunded and refundState beside the code');
});

test('B4. the briefing: refunded on cut short and mismatch, passed by the page, a plain line without a promise', () => {
  const route = read('app/api/briefing/route.ts');
  assert.match(route, /code: 'CUT_SHORT', refunded: back !== null \}/); assert.match(route, /code: 'READ_MISMATCH', refunded: back !== null \}/);
  const page = read('components/BriefingTerminal.tsx'); assert.match(page, /apiErrorText\(t, res\.status, data\.code, data\.error, undefined, data\.refunded === true\)/, 'the briefing page passes the route\'s refunded as the sixth argument, with the mapper\'s own generic line as the plain one');
  /* what the briefing visitor reads, with the real English and the variables filled the way t() fills them: no promise, never a raw {code} */
  const real = (k: string, v?: Record<string, string | number>) => (defaults[k] ?? k).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? String(v[n]) : m));
  for (const [status, code] of [[502, 'CUT_SHORT'], [502, 'READ_MISMATCH'], [502, 'EMPTY_ANSWER'], [502, undefined], [500, undefined], [504, undefined], [400, undefined]] as const) for (const refunded of [false, true]) { const s = apiErrorText(real as never, status, code, undefined, undefined, refunded);
    assert.equal(/[{}]/.test(s), false, `a raw placeholder reached the briefing visitor (${status} ${code} refunded ${refunded}): ${s}`); assert.ok(s.trim().length > 8, `an empty line (${status} ${code})`); if (!refunded) assert.equal(PROMISE.test(s), false, `a refused refund promises: ${s}`); }
  assert.equal(apiErrorText(real as never, 502, 'CUT_SHORT', undefined, undefined, false), 'Something went wrong. Try again. (CUT_SHORT)', 'the briefing line for a refused cut-short read'); assert.equal(apiErrorText(real as never, 502, undefined, undefined, undefined, false), 'Something went wrong. Try again. (HTTP 502)', 'a code-less failure');
});

test('B5. the chat page: a 200 without text is the plain "not answered" line', () => {
  const chat = read('components/GrokChat.tsx');
  assert.match(chat, /if \(typeof j\.text !== 'string' \|\| !j\.text\) throw new LocalizedError\(t\('CHAT_NOT_ANSWERED'\)\);/, 'no promise on a reply the server counted');
  assert.match(chat, /apiErrorText\(t, res\.status, j\?\.code, j\?\.error, 'CHAT_NOT_ANSWERED', j\?\.refunded === true\)/, 'the chat passes the route\'s refunded');
});

test('B6. the English of every line a refused refund may show promises nothing', () => {
  for (const k of ['CHAT_NOT_ANSWERED', 'AI_ERR_UNAVAILABLE_PLAIN', 'ARENA_READ_FAILED', 'API_ERR_GENERIC']) { assert.ok(defaults[k], `${k} has an English default`); assert.equal(PROMISE.test(defaults[k]), false, `${k} promises something: ${defaults[k]}`); }
  for (const k of ['API_ERR_CUT_SHORT', 'API_ERR_EMPTY_ANSWER', 'API_ERR_MISMATCH', 'AI_ERR_UNAVAILABLE']) assert.match(defaults[k], PROMISE, `CONTROL: ${k} is a line that promises (said only with refunded true)`);
});
