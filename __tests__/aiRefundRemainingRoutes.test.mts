/* #2433 (U4): the six remaining metered routes give a use back when no answer reached the user: briefing, token-unlock, onchain, thesis-check, strategy-research, pine-script.
 *
 * SOURCE PINS, and why not route runs: each route needs its own market/stand-in world (cached closures, Yahoo, Coinglass...), and the behaviour of the SAME refund rule is already pinned at route level for
 * /api/grok-chat, shadow-account and behavioral-bias in aiRefundOnNothingDelivered.test.mts. What regresses here is wiring: a route that loses its refund (a customer charged for nothing) or gains one on a
 * delivered answer (free AI). So each route is pinned to: the reservation DATE captured BEFORE the reservation (a Deep call can outlive UTC midnight; recomputing it refunds the wrong day), the refund helper bound to
 * the RIGHT column/tool, and the exact number of refund sites (every failure path covered, no extra one on the success path).
 * A control proves the matcher: it must find the reservation in every route, so a refactor of the call shape turns this red instead of silently matching nothing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const src = (rel: string) => code(readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n'));
const count = (s: string, needle: string) => s.split(needle).length - 1;

/* RE-PINNED 2026-11-20 for #2742: the three tool routes now have FOUR refund sites (a network throw is answered as 502 JSON instead of rethrown, and a 2xx with a non-JSON body is refunded). aiToolRoutesJson2742 pins each site by shape.
   route, how a refund is written there, how many refund sites (non-2xx, throw, an unparseable / empty / cut-off 2xx) */
const ROUTES: { file: string; reserve: string; refund: string; sites: number; why: string }[] = [
  { file: 'app/api/briefing/route.ts', reserve: 'incrementUsageColumn(', refund: "refundUsageColumn(userId, 'briefing_count', reservedOn)", sites: 5, why: 'non-2xx, an EMPTY 2xx reply (#2509: a blank card is a failed answer), a CUT-OFF 2xx (answerWasCutOff, #3179), a READ_MISMATCH (every line named a price nobody sent, #3180: 502, handed back), and a throw before the 2xx (a billed flag guards the throw)' },
  { file: 'app/api/token-unlock/route.ts', reserve: "incrementToolUsage(authData.user.id, 'tokenUnlock'", refund: 'giveBack()', sites: 3, why: 'throw, non-2xx and a 2xx whose body is not JSON (#3334), inside the cache miss' },
  { file: 'app/api/onchain/route.ts', reserve: "incrementToolUsage(authData.user.id, 'onchain'", refund: 'giveBack()', sites: 4, why: 'throw, non-2xx, an unparseable / cut-off 2xx (the user got nothing) and a 2xx whose body is not JSON (#3334)' },
  { file: 'app/api/thesis-check/route.ts', reserve: "incrementToolUsage(authData.user.id, 'thesisCheck'", refund: "refundToolUsage(authData.user.id, 'thesisCheck', reservedOn)", sites: 4, why: 'network throw (now answered as 502 JSON, #2742), non-2xx, a 2xx whose body is NOT JSON (#2742), and an EMPTY or CUT-OFF 2xx answer (#2559: a blank or half answer is a failed answer)' },
  { file: 'app/api/strategy-research/route.ts', reserve: "incrementToolUsage(authData.user.id, 'strategyResearch'", refund: "refundToolUsage(authData.user.id, 'strategyResearch', reservedOn)", sites: 4, why: 'network throw (now answered as 502 JSON, #2742), non-2xx, a 2xx whose body is NOT JSON (#2742), and an EMPTY or CUT-OFF 2xx answer (#2559: a blank or half answer is a failed answer)' },
  { file: 'app/api/pine-script/route.ts', reserve: "incrementToolUsage(authData.user.id, 'pineScript'", refund: "refundToolUsage(authData.user.id, 'pineScript', reservedOn)", sites: 4, why: 'network throw (now answered as 502 JSON, #2742), non-2xx, a 2xx whose body is NOT JSON (#2742), and an EMPTY or CUT-OFF 2xx answer (#2559: a blank or half answer is a failed answer)' },
];

for (const r of ROUTES) {
  test(`U4. ${r.file}: the reservation date is captured before the reservation, and the use is given back on exactly ${r.sites} paths (${r.why})`, () => {
    const s = src(r.file);
    const reserveAt = s.indexOf(r.reserve);
    assert.ok(reserveAt > 0, `CONTROL: the reservation call was not found (${r.reserve}): the matcher lost its target`);
    const dateAt = s.indexOf('const reservedOn = todayUtc();');
    assert.ok(dateAt > 0 && dateAt < reserveAt, 'the reservation date is not captured before the reservation: a refund after UTC midnight would hit the next day');
    assert.equal(count(s, r.refund), r.sites, `expected ${r.sites} refund site(s) written as ${r.refund}: a missing one charges a customer for nothing, an extra one refunds a delivered answer (free AI)`);
  });
}

test('U4b. onchain and token-unlock refund INSIDE the cache miss, so a cache hit stays free and a miss that fails costs nothing; the helper is bound to the right tool', () => {
  for (const [file, tool] of [['app/api/onchain/route.ts', 'onchain'], ['app/api/token-unlock/route.ts', 'tokenUnlock']] as const) {
    const s = src(file);
    assert.ok(s.includes(`const giveBack = () => refundToolUsage(authData.user.id, '${tool}', reservedOn);`), `${file}: the refund helper is bound to the wrong tool (it would refund another tool's counter)`);
    assert.ok(s.indexOf('const giveBack') > s.indexOf('cached('), `${file}: the refund helper is defined before the cache miss callback`);
  }
});
test('U4c. briefing: a refund after a throw is guarded by billed (set at the 2xx), so a delivered briefing is never refunded', () => {
  const s = src('app/api/briefing/route.ts');
  assert.ok(s.includes('billed = true;') && s.includes('if (!billed) await refundUsageColumn(userId'), 'the throw path no longer checks billed');
  assert.ok(s.indexOf('billed = true;') < s.indexOf('if (!billed) await refundUsageColumn'), 'billed is set after the catch that reads it');
});

test('U4d. (#2559) thesis-check, strategy-research and pine-script refuse an EMPTY or CUT-OFF answer with AI_INCOMPLETE, refund it, and never name the vendor or a raw status in that text', () => {
  for (const [file, tool] of [['app/api/thesis-check/route.ts', 'thesisCheck'], ['app/api/strategy-research/route.ts', 'strategyResearch'], ['app/api/pine-script/route.ts', 'pineScript']] as const) {
    const s = src(file);
    assert.ok(s.includes("import { answerWasCutOff } from '@/lib/xaiAnswer';"), file + ': the cut-off check is not imported');
    const at = s.indexOf('answerWasCutOff(data)'); assert.ok(at > 0, file + ': the cut-off check is not applied');
    const block = s.slice(at, at + 400);
    assert.ok(block.includes("refundToolUsage(authData.user.id, '" + tool + "', reservedOn)"), file + ': the incomplete answer is not refunded (the customer is charged for nothing)');
    assert.ok(block.includes("code: 'AI_INCOMPLETE'") && block.includes('status: 502'), file + ': the incomplete answer does not carry AI_INCOMPLETE / 502');
    const msg = /error: '([^']*)', code: 'AI_INCOMPLETE'/.exec(block)?.[1] ?? ''; assert.ok(msg.length > 10, file + ': no readable message');
    assert.doesNotMatch(msg, /grok|xai|x\.ai|\b[45]\d\d\b/i, file + ': the message names the vendor or a raw status: "' + msg + '"');
  }
});
test('U4e. (#2559) token-unlock says UNAVAILABLE (503) BEFORE any reservation or paid call while no unlock data source is wired', () => {
  const s = src('app/api/token-unlock/route.ts');
  const guard = s.indexOf('if (!UNLOCK_SOURCE_WIRED)'); assert.ok(guard > 0, 'the unavailable guard is gone');
  assert.ok(/const UNLOCK_SOURCE_WIRED: boolean = false;/.test(s), 'the flag is not false (this pin must change in the same PR that wires a real source)');
  assert.ok(guard < s.indexOf("incrementToolUsage(authData.user.id, 'tokenUnlock'"), 'the guard sits AFTER the reservation: a use is spent on an unavailable answer');
  assert.ok(guard < s.indexOf('xaiFetch('), 'the guard sits after the paid call');
  assert.ok(/code: 'UNAVAILABLE' \}, \{ status: 503 \}/.test(s), 'the guard does not answer UNAVAILABLE / 503');
});

test('U4f. (#3334) a 2xx whose body is not JSON gives the use back on onchain and token-unlock: the read of the answer\'s body is wrapped', () => {
  for (const [file, res, out] of [['app/api/token-unlock/route.ts', 'aiRes', 'aiData'], ['app/api/onchain/route.ts', 'r', 'd']] as const) {
    const s = src(file);
    const wrapped = `const ${out} = await ${res}.json().catch(async (e: unknown) => { await giveBack(); throw e; });`;
    assert.equal(count(s, wrapped), 1, `${file}: the 2xx answer's .json() is not wrapped to give the use back before rethrowing`);
  }
});
