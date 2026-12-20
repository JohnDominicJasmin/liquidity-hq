/* QA: #1651 DATA-1 item 6 (AI audit of #1631), "chat context on a non-BTC page". Dev's re-check: the Arena's facts are passed to the chat only when the chat is
 * about the coin the Arena shows. A read of ETH given to a chat about SOL would be passed off as SOL's. Nothing tested the whole path, so:
 *   C1 the real lib/arenaChatState.ts: publish, read back, and leaving the page (null) clears it
 *   C2 the REAL arenaFactsFor from components/GrokChat.tsx (cut out of the source and run over the real store): same coin gives the facts, another coin
 *      or no page gives nothing, a missing read/call/marker is left out rather than sent as null
 *   C3 the call site passes the chat's own coin, and the Arena page withdraws a read it no longer stands behind (changed settings, other timeframe) and
 *      clears on unmount
 *   C4 the server: parseChatContext keeps a well-formed arena block, drops a malformed one, and the prompt carries the Arena paragraph only when there is one
 *   C5 planted defects, each turned red */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publishArenaChatState, currentArenaChatState, type ArenaChatState } from '../lib/arenaChatState.ts';
import { parseChatContext, buildChatSystemPrompt } from '../lib/chatPrompt.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const CHAT = read('components/GrokChat.tsx');
const ARENA = read('app/(main)/arena/page.tsx');

const state = (over: Partial<ArenaChatState> = {}): ArenaChatState => ({
  coin: 'eth', tf: '1h', strategyId: null,
  read: { signal: 'LEAN BULLISH', confidence: 64, reasoning: 'Funding is cooling.', analyzedAt: 1_700_000_000_000, tf: '1h' },
  strategyCall: { verdict: 'wait', reason: 'No setup yet.' },
  marker: { dir: 'long', ts: 1_699_999_000_000, source: 'ema' },
  ...over,
});

/* the real arenaFactsFor, cut out of the component and given the real store reader; the type annotations are all that has to be stripped */
function loadArenaFactsFor(src: string): (coin: string) => unknown {
  const m = src.match(/function arenaFactsFor\(coin: string\): ChatArena \| undefined \{\n([\s\S]*?)\n\}\n/);
  if (!m) throw new Error('arenaFactsFor was not found in components/GrokChat.tsx');
  return new Function('currentArenaChatState', `return function arenaFactsFor(coin) {\n${m[1]}\n};`)(currentArenaChatState);
}

function problems(chatSrc: string, arenaSrc: string): string[] {
  const out: string[] = [];
  let f: (coin: string) => unknown;
  try { f = loadArenaFactsFor(chatSrc); } catch (e) { return [String((e as Error).message)]; }
  publishArenaChatState(null);
  if (f('eth') !== undefined) out.push('no Arena page open, yet facts were returned');
  publishArenaChatState(state());
  const same = f('eth') as Record<string, unknown> | undefined;
  if (!same || same.tf !== '1h') out.push('same coin: the facts were not returned');
  else {
    if (!same.read || !same.strategyCall || !same.marker) out.push('same coin: read, strategy call or marker went missing');
  }
  if (f('sol') !== undefined) out.push('ANOTHER coin got the Arena facts');
  if (f('btc') !== undefined) out.push('BTC chat got ETH Arena facts');
  publishArenaChatState(state({ read: null, strategyCall: null, marker: null }));
  const bare = f('eth') as Record<string, unknown> | undefined;
  if (!bare || 'read' in bare || 'strategyCall' in bare || 'marker' in bare) out.push('absent read/call/marker must be left out, not sent as null');
  publishArenaChatState(null);
  if (f('eth') !== undefined) out.push('after leaving the Arena the facts were still returned');
  if (!/arenaFactsFor\(activeCoin\)/.test(chatSrc)) out.push("the call site does not pass the chat's own coin (activeCoin)");
  if (!/if \(!st \|\| st\.coin !== coin\) return undefined;/.test(chatSrc)) out.push('the coin comparison is gone');
  if (!/read: result && !selectionChanged && result\.tf === readTf/.test(arenaSrc)) out.push('the Arena page no longer withdraws a read for changed settings or another timeframe');
  if (!/useEffect\(\(\) => \(\) => publishArenaChatState\(null\), \[\]\);/.test(arenaSrc)) out.push('the Arena page no longer clears the facts on unmount');
  return out;
}

test('C1. the store round-trips and leaving the page clears it', () => {
  publishArenaChatState(null);
  assert.equal(currentArenaChatState(), null);
  const s = state();
  publishArenaChatState(s);
  assert.equal(currentArenaChatState(), s);
  publishArenaChatState(null);
  assert.equal(currentArenaChatState(), null);
});

test('C2-C3. facts go to the chat of the same coin only, and the wiring says so', () => {
  assert.deepEqual(problems(CHAT, ARENA), []);
});

test('C4. the server keeps a well-formed block, drops a malformed one, and the prompt follows', () => {
  const good = { tf: '1h', read: { signal: 'LEAN BULLISH', confidence: 64.4, reasoning: 'Funding is cooling.', analyzedAt: 1_700_000_000_000, tf: '1h' }, strategyCall: { verdict: 'wait', reason: 'No setup yet.' }, marker: { dir: 'long', ts: 1_699_999_000_000, source: 'ema' } };
  const withArena = parseChatContext({ coin: 'eth', arena: good });
  assert.ok(withArena?.arena, 'a well-formed Arena block is kept');
  assert.equal(withArena!.arena!.read!.confidence, 64);
  const prompt = buildChatSystemPrompt(withArena!, { search: false, minimal: false });
  assert.match(prompt, /looking at the 1h chart on the Arena page/);
  assert.match(prompt, /The latest AI read on that page was made .* on the 1h chart: LEAN BULLISH, confidence 64%/);
  assert.match(prompt, /picked strategy's own call right now: WAIT/);
  assert.match(prompt, /latest BUY marker on the chart: .*the EMA ribbon/);
  /* a chat about another coin has no arena block: no Arena paragraph at all */
  const none = parseChatContext({ coin: 'sol' });
  assert.equal(none?.arena, undefined);
  assert.doesNotMatch(buildChatSystemPrompt(none!, { search: false, minimal: false }), /Arena page/);
  /* hand-made requests: unknown timeframe, unknown signal, a text signal in the number, are dropped, not trusted */
  assert.equal(parseChatContext({ coin: 'eth', arena: { tf: '3h' } })?.arena, undefined, 'unknown timeframe');
  assert.equal(parseChatContext({ coin: 'eth', arena: { tf: '1h', read: { ...good.read, signal: 'MOON' } } })?.arena?.read, undefined, 'unknown signal');
  assert.equal(parseChatContext({ coin: 'eth', arena: { tf: '1h', strategyCall: { verdict: 'yolo', reason: 'x' } } })?.arena?.strategyCall, undefined, 'unknown verdict');
  assert.equal(parseChatContext({ coin: 'eth', arena: { tf: '1h', marker: { dir: 'long', ts: 'now', source: 'ema' } } })?.arena?.marker, undefined, 'marker time must be a number');
  assert.equal(parseChatContext({ coin: 'doge-not-tracked', arena: good }), null, 'a coin the app does not track gets no context at all');
});

test('C5. planted defects are caught', () => {
  const mutC = (from: string | RegExp, to: string) => { const o = CHAT.replace(from, () => to); assert.notEqual(o, CHAT, `mutation did not apply: ${String(from)}`); return o; };
  const mutA = (from: string | RegExp, to: string) => { const o = ARENA.replace(from, () => to); assert.notEqual(o, ARENA, `mutation did not apply: ${String(from)}`); return o; };
  const cases: Array<[string, string, string]> = [
    ['coin comparison dropped (any coin gets the facts)', mutC('if (!st || st.coin !== coin) return undefined;', 'if (!st) return undefined;'), ARENA],
    ['comparison reversed', mutC('st.coin !== coin', 'st.coin === coin'), ARENA],
    ['no page open still returns facts', mutC('if (!st || st.coin !== coin) return undefined;', 'if (st && st.coin !== coin) return undefined; if (!st) return { tf: "1h" };'), ARENA],
    ['a null read is sent as null', mutC('...(st.read ? { read: st.read } : {})', 'read: st.read'), ARENA],
    ['the call site passes a fixed coin', mutC('arenaFactsFor(activeCoin)', "arenaFactsFor('btc')"), ARENA],
    ['the Arena keeps a read after settings changed', CHAT, mutA('read: result && !selectionChanged && result.tf === readTf', 'read: result')],
    ['the Arena never clears on unmount', CHAT, mutA('useEffect(() => () => publishArenaChatState(null), []);', '')],
  ];
  for (const [name, c, a] of cases) assert.notDeepEqual(problems(c, a), [], `NOT caught: ${name}`);
  publishArenaChatState(null);
});
