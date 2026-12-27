/* QA: the AI stand-in for the server (qa/aiStandin.mjs, hooked in qa/server-intercept.mjs; PM's conditions 26 Dec). It must (1) answer in the shape the route reads (lib/xaiAnswer.ts), (2) FAIL CLOSED, (3) never touch the network.
 *   S1 Quick (chat/completions) and Deep (responses) answers are read by the app's own answerText / answerWasCutOff: ok has text and is not cut off, cut is cut off, empty has no text
 *   S2 FAILS CLOSED: an unknown x.ai path, a wrong method, an unknown mode and a host that is not api.x.ai are never answered with an AI answer (502, or null for another host); nothing is fetched
 *   S3 down is 503, netfail throws, slow waits and then answers; every request is logged and a refusal is logged as refused
 *   S4 the module never calls fetch (source) and the intercept's stand-in branch never reaches realFetch for an x.ai host */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { standinPlan, MODES, contradictionFrom } from '../qa/aiStandin.mjs';
import { extractReadInputs, dropContradictingClauses } from '../lib/readSanity.ts';
import { answerText, answerWasCutOff } from '../lib/xaiAnswer.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'standin-')); const file = path.join(dir, 'mode.json'); const setMode = (m: Record<string, unknown>) => writeFileSync(file, JSON.stringify(m));
const quick = (log?: (e: unknown) => void) => standinPlan('https://api.x.ai/v1/chat/completions', 'POST', file, log) as { status: number; body: string } & Record<string, unknown>;
const deep = (log?: (e: unknown) => void) => standinPlan('https://api.x.ai/v1/responses', 'POST', file, log) as { status: number; body: string } & Record<string, unknown>;

test('S1. the answers have the shape the route reads, for Quick and for Deep', () => {
  setMode({ mode: 'ok' });
  const q = JSON.parse(quick().body), d = JSON.parse(deep().body);
  assert.match(answerText(q, false), /^SIGNAL: BULLISH/); assert.equal(answerWasCutOff(q), false); assert.match(answerText(d, true), /^SIGNAL: BULLISH/); assert.equal(answerWasCutOff(d), false);
  setMode({ mode: 'cut' }); assert.equal(answerWasCutOff(JSON.parse(quick().body)), true, 'Quick: a cut answer is not cut off'); assert.equal(answerWasCutOff(JSON.parse(deep().body)), true, 'Deep: a cut answer is not cut off');
  setMode({ mode: 'empty' }); assert.equal(answerText(JSON.parse(quick().body), false), ''); assert.equal(answerText(JSON.parse(deep().body), true), '');
  setMode({ mode: 'contradict' }); assert.match(answerText(JSON.parse(quick().body), false), /bearish: 4/);
});

test('S2. it fails closed: unknown path, wrong method, unknown mode, another host', () => {
  setMode({ mode: 'ok' });
  for (const [url, method] of [['https://api.x.ai/v1/models', 'GET'], ['https://api.x.ai/v1/chat/completions', 'GET'], ['https://api.x.ai/v1/images/generations', 'POST'], ['https://api.x.ai/v2/chat/completions', 'POST']] as const) {
    const p = standinPlan(url, method, file) as { status: number; body: string }; assert.equal(p.status, 502, `${method} ${url} was answered`); assert.match(p.body, /refused/);
  }
  setMode({ mode: 'surprise' }); assert.equal(quick().status, 502, 'an unknown mode is answered with an AI answer'); assert.equal(deep().status, 502);
  setMode({ mode: 'ok' }); assert.equal(standinPlan('https://api.openai.com/v1/chat/completions', 'POST', file), null, 'another host is handled'); assert.equal(standinPlan('https://eu.api.x.ai/v1/chat/completions', 'POST', file), null, 'a sub-host of x.ai is handled here (the intercept answers it 502)');
  assert.ok(MODES.includes('ok') && !MODES.includes('surprise'));
});

test('S3. down is 503, netfail throws, slow waits, and every request is logged (a refusal as refused)', () => {
  const lines: Array<Record<string, unknown>> = []; const log = (e: unknown) => lines.push(e as Record<string, unknown>);
  setMode({ mode: 'down' }); assert.equal(quick(log).status, 503);
  setMode({ mode: 'netfail' }); assert.equal((quick(log) as { throws?: string }).throws, 'fetch failed');
  setMode({ mode: 'slow', delayMs: 1234 }); const s = quick(log) as { delay?: number; then?: { status: number } }; assert.equal(s.delay, 1234); assert.equal(s.then?.status, 200);
  setMode({ mode: 'surprise' }); quick(log);
  assert.deepEqual(lines.map((l) => [l.kind, l.mode]), [['request', 'down'], ['request', 'netfail'], ['request', 'slow'], ['refused', 'surprise']]);
});

test('S4. the module never fetches, and the intercept\'s stand-in branch returns before realFetch for an x.ai host', () => {
  const mod = readFileSync(new URL('../qa/aiStandin.mjs', import.meta.url), 'utf8'); assert.doesNotMatch(mod.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), /\bfetch\s*\(|realFetch|XMLHttpRequest|WebSocket/, 'the stand-in module can reach the network');
  const src = readFileSync(new URL('../qa/server-intercept.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const a = src.indexOf("process.env.QA_AI_STANDIN === '1'"), b = src.indexOf('FAIL CLOSED FOR PAID AI'); assert.ok(a > 0 && b > a, 'CONTROL: the stand-in branch sits before the fail-closed block');
  assert.doesNotMatch(src.slice(a, b), /realFetch/, 'the stand-in branch can reach realFetch');
  assert.match(src.slice(a, b), /return new Response\(out\.body/, 'the stand-in branch does not return its own answer');
});

test('S5. the contradicting answer is built from the request numbers and is a real contradiction', () => {
  for (const [close, ema, side] of [[100, 90, 'below'], [80, 90, 'above'], [3500, 3400, 'below']] as const) {
    const req = JSON.stringify({ messages: [{ role: 'user', content: `Coin: X\nLast Close: $${close.toLocaleString('en-US')}\nEMA 9: $${ema.toLocaleString('en-US')}` }] });
    const text = contradictionFrom(req)!; assert.ok(text, `no answer for close ${close} ema ${ema}`);
    const reasoning = /REASONING:\s*([\s\S]*)$/.exec(text)![1]; assert.match(reasoning, new RegExp(`${side} EMA 9`, 'i'), `the claim is on the wrong side (${side})`);
    const r = dropContradictingClauses(reasoning, extractReadInputs(`Last Close: $${close}\nEMA 9: $${ema}`)); assert.equal(r.text.trim(), '', `the app keeps part of it: ${JSON.stringify(r.text)}`); assert.ok(r.dropped.length >= 2, 'each sentence is dropped');
  }
  assert.equal(contradictionFrom('no numbers here'), null); assert.equal(contradictionFrom('Last Close: $100\nEMA 9: $100.05'), null, 'a price on top of the average is no claim to contradict');
  setMode({ mode: 'contradict' }); const logs: Array<Record<string, unknown>> = [];
  const plan = standinPlan('https://api.x.ai/v1/chat/completions', 'POST', file, (e: unknown) => logs.push(e as Record<string, unknown>), JSON.stringify({ messages: [{ content: 'Last Close: $100\nEMA 9: $90' }] })) as { body: string };
  assert.match(JSON.parse(plan.body).choices[0].message.content, /below EMA 9/); assert.equal(logs[0].contradictionBuilt, true);
});
