/* QA (31 Dec): batch items J (#3754 strategy texts match their rules), S (#3751 the chat knows the product), V (#3753 our own questions spend no live search), W (#3755 no basis where no perpetual was read).
 *   J1  a wait refused only by the distance limit is marked chased and reads "STRAT_WAIT_CHASED"; a plain wait is not marked; supply/demand says "BTC unknown" in its own words (source pins on the real files)
 *   S1  the chat's product facts are built from the code's own constants and carry the two honesty lines; no price; no hidden page; server side only (source pins)
 *   V1  needsLiveSearch RUN: the app's own questions never start a live search; a news story does; the follow-up chips only on news words; typed questions that need the web still do; pair names like BTC/USDT do not
 *   W1  a perpetual price is set only for a coin that has a Binance symbol; the backup and Bybit-only reads set none; the chat's basis is "-" when there is none or it equals the price (source pins)
 * WHAT IT CANNOT PROVE: the chat's answers; the strategies' behaviour on candles (their own 80/80 files); the Arena read input on screen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { needsLiveSearch } from '../lib/searchTriggers.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; const KEYS = read('lib/labelKeys.ts');

test('J1. chased and BTC-unknown waits say so in their own words', () => {
  const gate = read('lib/strategies/chaseGate.ts'), cross = read('lib/strategies/emaCross.ts'), stack = read('lib/strategies/emaStack.ts'), sd = read('lib/strategies/supplyDemand.ts');
  assert.ok(gate.includes('params: { ...r.params, chased: true }'), 'the wrapped strategies lose the chased mark');
  assert.ok(/r\.params\.repeat === true \? 'STRAT_WAIT_REPEAT' : r\.params\.chased === true \? 'STRAT_WAIT_CHASED'/.test(gate), 'chased no longer reads STRAT_WAIT_CHASED (after repeat)');
  assert.ok(cross.includes('return far.v ? { ...wait, params: { chased: true } } : wait;'), 'EMA cross: a plain wait must not be marked chased, only one refused by the distance limit');
  /* 1 Jan 2027 (#3793): the stack no longer judges distance itself; a chased call is a wait the chase wrapper marks, with the ribbon's limit; the stack is not outside the gate */
  assert.ok(!stack.includes('far.v'), 'EMA stack: it judges no distance of its own any more'); assert.ok(gate.includes('ema_stack: RIBBON_CHASE_LIMIT_ATR'), 'EMA stack: the ribbon\'s limit'); assert.ok(!/NO_CHASE_GATE[^;]*'ema_stack'/.test(gate), 'EMA stack: it is inside the chase gate');
  assert.ok(sd.includes("params: { ...params, btcUnknown: true }") && sd.includes("r.params.btcUnknown === true ? 'STRAT_SD_WAIT_BTC_UNKNOWN'"), 'supply/demand: BTC unknown has lost its own reason');
  assert.ok(/r\.params\.btcBlocked === true \? 'STRAT_SD_WAIT_BTC' : r\.params\.btcUnknown === true/.test(sd), 'a BTC block still comes before BTC unknown');
  for (const k of ['STRAT_WAIT_CHASED', 'STRAT_SD_WAIT_BTC_UNKNOWN']) { assert.ok(KEYS.includes(`'${k}'`), `${k} is not registered`); assert.ok((EN[k] ?? '').length > 10, `${k} has no English text`); }
});

test('S1. the chat\'s product facts: the code\'s own constants, the two honesty lines, no price, no hidden page, server side only', () => {
  const f = read('lib/chatProductFacts.ts');
  assert.ok(f.includes("import { AI_LIMITS, ARENA_TFS, GATED_TFS, TRIAL_DAYS } from './limits.ts';") && f.includes("import { FREE_SIGNAL_COINS } from './signalCoinGate.ts';") && f.includes("import { DRAWER_SECTIONS, FOOTER_PAGES } from './navRoutes.ts';"), 'the facts are not read from the code\'s own constants and the drawer\'s own page list');
  assert.ok(f.includes('${TRIAL_DAYS}-day free trial of Pro, once') && f.includes('FREE_SIGNAL_COINS.map(c => c.toUpperCase())') && f.includes('ARENA_TFS.filter(tf => !(GATED_TFS as readonly string[]).includes(tf))'), 'trial days, free coins or free timeframes are no longer computed');
  assert.ok(f.includes('If the answer is not here, say you do not know and point to the Help page (/help).') && f.includes('You cannot set, change or cancel alerts, plans or payments, and you cannot buy anything: say where the trader does it.'), 'one of the two honesty lines is gone');
  assert.equal(/\$\d/.test(f), false, 'a price (a dollar figure) is in the facts: the Pricing page has them'); assert.ok(f.includes('[...DRAWER_SECTIONS.flatMap(sec => sec.items), ...FOOTER_PAGES]'), 'the pages are not the drawer\'s and the footer\'s own lists');
  const nav = read('lib/navRoutes.ts'); assert.ok(nav.includes('isHiddenRoute'), 'the page list no longer leaves hidden routes out'); const names = [...nav.matchAll(/labelKey: '([A-Z0-9_]+)'/g)]; assert.ok(names.length >= 20, `the page list was found (${names.length})`); for (const [, k] of names) assert.ok((EN[k] ?? '').length > 0, `${k} has no English name`);
  assert.ok(f.includes('label(s.descKey)') && f.includes('explain this rule, not a textbook version'), 'the picked strategy is not described in the app\'s words');
  assert.ok(read('app/api/grok-chat/route.ts').includes('chatProductFacts('), 'the chat route does not append the facts');
  assert.equal(read('lib/chatPrompt.ts').includes('chatProductFacts'), false, 'lib/chatPrompt.ts is imported by the browser and must not import the facts');
});

test('V1. needsLiveSearch: our own questions spend no live search; a news story does; typed questions that need the web still do', () => {
  const own = [EN.ARENA_CHAT_PROMPT_NO_RESULT2, EN.ARENA_CHAT_PROMPT_WITH_RESULT, EN.NEWS_WHALE_ASK_PROMPT, ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => EN[`CHAT_QUICK_${n}`])];
  assert.equal(own.length, 11); for (const q of own) { assert.ok(q && q.length > 5, 'CONTROL: the app\'s own question text exists'); assert.equal(needsLiveSearch(q, 'own'), false, `an own question started a live search: ${q.slice(0, 50)}`); }
  assert.equal(needsLiveSearch('whatever the story says', 'news'), true, 'a news story searches in every language');
  for (const q of ['Why is BTC down today?', 'Any news on the ETF?', 'Is USDT safe?', 'What did Powell say?', 'USDT supply this week']) assert.equal(needsLiveSearch(q, 'typed'), true, `a typed question that needs the web: ${q}`);
  for (const q of ['Analyse BTC/USDT', 'BTCUSDT trend', 'btc-usdt levels', 'ETH USDC chart']) assert.equal(needsLiveSearch(q, 'typed'), false, `a pair name must not start a search: ${q}`);
  assert.equal(needsLiveSearch('What would change the picture?', 'followup'), false, 'a follow-up chip with no news word does not search'); assert.equal(needsLiveSearch('Any news on the ETF?', 'followup'), true);
  const chat = read('components/GrokChat.tsx'); assert.ok(chat.includes("ev.detail.origin === 'news' ? 'news' : 'own'"), 'the app\'s own questions are not sent as "own"');
});

test('W1. no basis where no perpetual was read', () => {
  const mp = read('components/MarketProvider.tsx'), chat = read('components/GrokChat.tsx');
  assert.ok(mp.includes('...(coin in BINANCE_SYMS ? { perpPrice: curPrice } : {})'), 'a perpetual price is set for a coin without a Binance symbol');
  assert.equal([...mp.matchAll(/no perpPrice \(item W\)|NO perpPrice HERE \(item W\)/g)].length, 3, 'the backup, the Bybit price and the Bybit-only read must all say they set no perpetual');
  assert.ok(chat.includes('basisPct: c?.perpPrice && c.price && c.perpPrice !== c.price ? (c.perpPrice - c.price) / c.price * 100 : undefined'), 'the chat\'s basis is read when there is no perpetual or it equals the price');
});
