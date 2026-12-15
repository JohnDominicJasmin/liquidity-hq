/* QA: PR #3339 (an Ask AI question sent before the chat panel listens is held, not lost). Read as source: the panel cannot be mounted here.
 *   H1  one listener exists at module level (outside any component), only in a browser, and it stores the event's detail with the time it arrived
 *   H2  the panel's own handler empties the held request first, so a request the panel took live is never replayed
 *   H3  a panel that starts listening takes a held request only if it is under ten seconds old, passes it to the SAME handler, then empties it
 *   H4  the held request is never sent: the replay goes through the handler (which only fills the box), not through the send function
 * WHAT THIS CANNOT PROVE: the real click-before-mount order in a browser (QA's Arena spec on GitHub), and that the box holds the text on screen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const CHAT = read('components/GrokChat.tsx');

test('H1. one module-level listener keeps the latest open request and when it came', () => {
  const m = CHAT.match(/let waitingOpen: \{ detail: ChatOpenDetail; at: number \} \| null = null;\nif \(typeof window !== 'undefined'\) \{\n  window\.addEventListener\('grok-chat', e => \{ waitingOpen = \{ detail: \(\(e as CustomEvent<ChatOpenDetail>\)\.detail \?\? \{\}\) as ChatOpenDetail, at: Date\.now\(\) \}; \}\);\n\}/);
  assert.ok(m, 'the module-level holder is missing or changed shape (it must store the detail and Date.now())');
  const at = CHAT.indexOf(m![0]);
  assert.ok(at < CHAT.indexOf('export default function') || at < CHAT.search(/function GrokChat|const GrokChat/), 'the holder is not above the component, so it would register after the component\'s own listener');
  assert.equal((CHAT.match(/window\.addEventListener\('grok-chat'/g) ?? []).length, 2, 'expected exactly the holder and the panel handler to register for grok-chat');
});

test('H2. the panel handler empties the held request before it does anything else', () => {
  const i = CHAT.indexOf('const handler = (e: Event) => {\n      waitingOpen = null;');
  assert.ok(i > 0, 'the handler no longer clears the held request first');
  assert.ok(CHAT.indexOf('window.addEventListener(\'grok-chat\', handler);') > i, 'the handler is registered before it is defined');
});

test('H3. a late panel takes a held request only when it is under ten seconds old, through the same handler, then empties it', () => {
  const j = CHAT.indexOf("window.addEventListener('grok-chat', handler);");
  const seg = CHAT.slice(j, j + 520);
  assert.ok(seg.includes('const held = waitingOpen;'), 'the late panel does not read the held request');
  assert.ok(seg.includes('if (held && Date.now() - held.at < 10_000) handler(new CustomEvent(\'grok-chat\', { detail: held.detail }));'), 'the age limit (10 s), the null check or the hand-over to the handler changed');
  assert.ok(seg.indexOf('waitingOpen = null;', seg.indexOf('handler(new CustomEvent')) > 0, 'the held request is not emptied after it is taken');
  assert.ok(seg.indexOf("window.addEventListener('grok-chat', handler);") < seg.indexOf('const held'), 'the held request is read before the panel is listening, so one could slip between');
});

test('H4. the replay fills the box and sends nothing', () => {
  const j = CHAT.indexOf('const held = waitingOpen;');
  const line = CHAT.slice(j, j + 260);
  assert.equal(/\bsend\w*\(|submit\w*\(/i.test(line), false, 'the replay calls a send function');
  const h = CHAT.indexOf('const handler = (e: Event) => {\n      waitingOpen = null;');
  const body = CHAT.slice(h, CHAT.indexOf("window.addEventListener('grok-chat', handler);"));
  assert.ok(/prefillOnly/.test(body), 'the handler no longer knows about prefillOnly: a held request could be sent');
});
