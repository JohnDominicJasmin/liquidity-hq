/* QA (31 Dec): list 3 Z4 + Z5 (#3768), "a part that loads its own file never takes the page with it and never stays on Loading". The real functions of lib/lazyPart.ts RUN; the callers are pinned by source.
 *   L1  the rule: reload only from the 2nd failure in a row, only when our server answers, only once per tab session (all eight combinations)
 *   L2  1st failure: retry, no question asked, no mark      L3  2nd failure with the server answering: reload, the mark is set
 *   L4  2nd failure with the server silent: retry, the mark stays UNUSED (a later real deploy can still reload)
 *   L5  the mark is set: never a second reload in this tab   L6  storage blocked or missing: never a reload (no way to stop a loop)
 *   L7  a load clears the count and the mark                 L8  parts count apart (chat does not count for chart)
 *   L9  serverAnswers asks /api/version without a cache and with a deadline; 200 yes, 500 no, no answer no
 *   S1-S4  the callers, one cell each: the chat loader, the hook, the checkout, the chart
 * WHAT IT CANNOT PROVE: a real failed file in a browser (the browser run of list 3 does that) or the look of the stand-in button. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decideReload, afterPartFailure, partLoaded, serverAnswers } from '../lib/lazyPart.ts';

const mem = () => { const m = new Map<string, string>(); return { m, store: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } } }; };
let asked = 0; const yes = async () => { asked++; return true; }, no = async () => { asked++; return false; };
const KEY = (p: string) => `lhq_part_reload_${p}_v1`;

test('L1. the rule: reload only from the 2nd failure in a row, with the server answering, once per session', () => {
  for (const n of [0, 1, 2, 3, 7]) for (const already of [false, true]) for (const ok of [false, true]) assert.equal(decideReload(n, already, ok), n >= 2 && !already && ok, `n=${n} already=${already} ok=${ok}`);
  assert.equal(decideReload(2, false, true), true, 'CONTROL: the one case that reloads');
});
test('L2. the 1st failure: retry, nobody asked, no mark', async () => { const { m, store } = mem(); asked = 0; assert.equal(await afterPartFailure('l2', yes, store), 'retry'); assert.equal(asked, 0); assert.equal(m.size, 0); });
test('L3. the 2nd failure in a row with the server answering: reload, and the mark is set', async () => {
  const { m, store } = mem(); asked = 0; await afterPartFailure('l3', yes, store); assert.equal(await afterPartFailure('l3', yes, store), 'reload'); assert.equal(asked, 1); assert.equal(m.get(KEY('l3')), '1');
});
test('L4. the 2nd failure with the server silent: retry, the mark stays unused', async () => {
  const { m, store } = mem(); asked = 0; await afterPartFailure('l4', no, store); assert.equal(await afterPartFailure('l4', no, store), 'retry'); assert.equal(m.size, 0, 'a mark was written without a reload');
  assert.equal(await afterPartFailure('l4', yes, store), 'reload', 'the third failure, the server back: now it reloads (the mark was free)');
});
test('L5. the mark is set: no second reload in this tab', async () => {
  const { m, store } = mem(); asked = 0; m.set(KEY('l5'), '1'); await afterPartFailure('l5', yes, store); assert.equal(await afterPartFailure('l5', yes, store), 'retry'); assert.equal(await afterPartFailure('l5', yes, store), 'retry'); assert.equal(asked, 0, 'the server is not even asked when the mark says no');
});
test('L6. storage blocked or missing: never a reload', async () => {
  asked = 0; await afterPartFailure('l6a', yes, null); assert.equal(await afterPartFailure('l6a', yes, null), 'retry');
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } };
  await afterPartFailure('l6b', yes, blocked); assert.equal(await afterPartFailure('l6b', yes, blocked), 'retry'); assert.equal(asked, 0);
  const writeBlocked = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => undefined };
  await afterPartFailure('l6c', yes, writeBlocked); assert.equal(await afterPartFailure('l6c', yes, writeBlocked), 'retry', 'a mark that cannot be written means no reload');
});
test('L7. a load clears the count and the mark', async () => {
  const { m, store } = mem(); await afterPartFailure('l7', yes, store); await afterPartFailure('l7', yes, store); assert.ok(m.has(KEY('l7')));
  partLoaded('l7', store); assert.equal(m.has(KEY('l7')), false, 'the mark is still there after a load'); assert.equal(await afterPartFailure('l7', yes, store), 'retry', 'the count did not start again');
  assert.doesNotThrow(() => partLoaded('l7', { getItem: () => null, setItem: () => undefined, removeItem: () => { throw new Error('blocked'); } }), 'a blocked store breaks partLoaded'); assert.doesNotThrow(() => partLoaded('l7', null));
});
test('L8. parts count apart', async () => { const { store } = mem(); await afterPartFailure('chat8', yes, store); assert.equal(await afterPartFailure('chart8', yes, store), 'retry', 'the chat\'s failure counted for the chart'); assert.equal(await afterPartFailure('chat8', yes, store), 'reload'); });
test('L9. serverAnswers asks /api/version without a cache and with a deadline', async () => {
  const orig = globalThis.fetch; const seen: Array<{ url: string; init?: RequestInit }> = [];
  try {
    globalThis.fetch = (async (u: unknown, init?: RequestInit) => { seen.push({ url: String(u), init }); return new Response('{}', { status: 200 }); }) as typeof fetch; assert.equal(await serverAnswers(), true);
    assert.equal(seen[0].url, '/api/version'); assert.equal(seen[0].init?.cache, 'no-store'); assert.ok(seen[0].init?.signal, 'no deadline');
    globalThis.fetch = (async () => new Response('{}', { status: 500 })) as typeof fetch; assert.equal(await serverAnswers(), false);
    globalThis.fetch = (async () => { throw new TypeError('offline'); }) as typeof fetch; assert.equal(await serverAnswers(), false);
  } finally { globalThis.fetch = orig; }
});

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '').replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '').replace(/[ \t]\/\/ .*$/gm, '');
const src = () => ({ shell: strip(read('components/AppShell.tsx')), loader: strip(read('components/GrokChatLoader.tsx')), chat: strip(read('components/GrokChat.tsx')), up: strip(read('app/(main)/upgrade/page.tsx')), sw: strip(read('components/SwitchToYearly.tsx')), kl: strip(read('components/KLineProChart.tsx')), hook: strip(read('lib/useLazyPart.ts')) });
test('S1. the chat is drawn through its loader: no next/dynamic, the stand-in button, its failed line, one icon, the held request', () => {
  const { shell, loader, chat } = src();
  /* the chat */
  assert.ok(/import GrokChat from '\.\/GrokChatLoader';/.test(shell) || /import GrokChat from '\.\/GrokChatLoader';/.test(chat), 'the chat is not drawn through its loader'); assert.equal(/next\/dynamic/.test(shell) || /dynamic\(\(\) => import\('\.\/GrokChat'\)/.test(shell + chat), false, 'next/dynamic is back for the chat: a failed file takes the page');
  assert.ok(/useLazyPart\('chat', \(\) => import\('\.\/GrokChat'\), attempt\)/.test(loader), 'the loader does not load the chat through useLazyPart');
  assert.ok(/data-testid="grok-launcher"/.test(loader) && /className=\{`gchat-fab\$\{onArena \? ' gchat-fab-arena' : ''\}`\}/.test(loader), 'the stand-in button lost its test id or the chat button\'s class');
  assert.ok(/disabled=\{trying\}/.test(loader) && /aria-busy=\{trying \|\| undefined\}/.test(loader) && /\{ opacity: 0\.5, cursor: 'default' \}/.test(loader), 'a running try is not disabled, busy and faded');
  assert.ok(/data-testid="grok-load-failed"[\s\S]{0,200}t\('MARKET_STRUCTURE_FAILED'\)/.test(loader), 'the failed line lost its test id or its label'); assert.ok(/<GrokFabIcon \/>/.test(loader) && /<GrokFabIcon \/>/.test(chat), 'the stand-in and the chat do not share one icon');
  assert.ok(/window\.addEventListener\('grok-chat', onAsk\)/.test(loader) && /window\.dispatchEvent\(new CustomEvent\('grok-chat', \{ detail \}\)\)/.test(loader), 'an Ask AI during a failure is not held and sent again once the chat is there');
});
test('S2. the hook: a null attempt loads nothing, a reload only after afterPartFailure says so, a load clears the count', () => {
  const { hook } = src();
  /* the hook: a null attempt loads nothing; a reload only after afterPartFailure says so */
  assert.ok(/if \(state\.Comp \|\| attempt === null\) return;/.test(hook) && /\(await afterPartFailure\(part\)\) === 'reload'\) \{ window\.location\.reload\(\); return; \}/.test(hook) && /partLoaded\(part\);/.test(hook), 'the hook\'s rules changed');
});
test('S3. the checkout loads through useLazyPart (no React.lazy) on /upgrade and in SwitchToYearly, with Try again', () => {
  const { up, sw } = src();
  /* the checkout */
  for (const [name, src] of [['upgrade page', up], ['SwitchToYearly', sw]] as const) { assert.equal(/\blazy\(|<Suspense|React\.lazy/.test(src), false, `${name} loads the checkout with React.lazy again: a failed file shows the page's error screen`); assert.ok(/useLazyPart\('checkout', \(\) => import\('@\/components\/WhopCheckoutEmbed'\), /.test(src), `${name} does not load the checkout through useLazyPart`); assert.ok(/if \(embedPart\.failed\) setEmbedFailed\(true\)/.test(src), `${name}: a failed checkout file does not show the existing failure`); }
  assert.ok(/data-testid="checkout-method-whop-embed-retry"[\s\S]{0,500}t\('COMMON_TRY_AGAIN'\)/.test(up) && /setEmbedFailed\(false\); setEmbedAttempt\(a => a \+ 1\);/.test(up), 'the /upgrade Try again does not reset the failure and try again');
  assert.ok(/embed && accountEmail && !embedFailed \? embedAttempt : null/.test(up), 'the checkout file loads before there is something to pay for, or while it is marked failed');
});
test('S4. the chart: a failed library shows the message, hides the loading line and is tried again', () => {
  const { kl } = src();
  /* the chart */
  assert.ok(/catch \{[\s\S]{0,400}afterPartFailure\('chart'\)[\s\S]{0,200}setLibFailed\(true\)/.test(kl), 'a failed chart library does not report through afterPartFailure and show the message'); assert.ok(/partLoaded\('chart'\);\s*setLibFailed\(false\);/.test(kl), 'a loaded chart library does not clear the failure');
  assert.ok(/historyFailed \|\| libFailed\) reportShownError\('chart', 'CHART_HISTORY_FAILED'/.test(kl) && /loadingTf && !historyFailed && !libFailed/.test(kl) && /\(historyFailed \|\| libFailed\) && \(/.test(kl), 'a failed library does not show the failed message and hide the loading line');
  assert.ok(/window\.addEventListener\('online', onOnline\)/.test(kl) && /historyRetryDelayMs\(libFailuresRef\.current - 1\)/.test(kl), 'the chart library is not tried again on the backoff and when the browser is back online');
});
