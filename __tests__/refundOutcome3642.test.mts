/* QA, #3642 (row 215): a failed AI read promises "we are giving this read back" only when the refund was really queued; when the database REFUSED it (no usage row, the daily cap of 20 refunds), the page says the plain line.
 *   O1-O6 refundUsageOutcome on a recording fake database: given (count) / refused (null, nothing queued) / queued (error after the retries, the pending-refunds insert attempted; the queue failing still says queued) / PGRST202 = refused, one try only; refundUsageColumn keeps its old answer
 *   R1 /api/grok: the five refused-answer bodies and READ_FAILED carry refundState beside refunded, from the same outcome
 *   A1 Arena: refunded true = the "not counted" line; refunded false with queued or a missing refundState = the "_COUNTED" line (we are giving this read back); refunded false with refundState refused = the plain ARENA_READ_FAILED line; the same for the unreadable-answer line
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const transpile = (rel: string) => ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
type Rpc = { data: unknown; error: { code?: string; message: string } | null };
function aiUsageWith(script: { rpc: () => Rpc; insert: () => { error: { message: string } | null } }) {
  const log = { rpc: 0, insert: 0 };
  const admin = { rpc: async () => { log.rpc += 1; return script.rpc(); }, from: () => ({ insert: async () => { log.insert += 1; return script.insert(); } }) };
  const mocks: Record<string, unknown> = {
    'next/server': { NextResponse: {} }, '@/lib/limits': { AI_LIMITS: {} }, '@/lib/tables': { T: { pending_refunds: 'pending_refunds' } }, '@/lib/logId': { logId: (x: string) => x }, '@/lib/supabase-admin': { getSupabaseAdmin: () => admin },
    '@/lib/shutdownSignal': { shuttingDown: () => false, noteGivenBackAtShutdown: () => {} },
    '@/lib/featureFlags': { isFeatureEnabled: async () => true }, '@/lib/aiSpendCap': { spendCapBlock: async () => ({ blocked: false }), spendCapLabelKey: () => '' }, '@/lib/apiHealth': { reportHealth() {}, healthError: () => '' }, '@/lib/labelDefaults.en.json': {},
  };
  const m: { exports: Record<string, unknown> } = { exports: {} };
  new Function('exports', 'module', 'require', transpile('lib/aiUsage.ts'))(m.exports, m, (id: string) => { if (id in mocks) return mocks[id]; throw new Error(`unmocked require ${id}`); });
  return { M: m.exports as { refundUsageOutcome: (u: string, c: string, d: string) => Promise<{ state: string; count?: number }>; refundUsageColumn: (u: string, c: string, d: string) => Promise<number | null> }, log };
}
/** run with every wait collapsed to a microtask, and the console quiet for the expected warnings */
async function quick<T>(fn: () => Promise<T>): Promise<T> {
  const g = globalThis as { setTimeout: unknown }; const realSet = g.setTimeout; const warn = console.warn, err = console.error; console.warn = () => {}; console.error = () => {};
  g.setTimeout = ((f: () => void) => { queueMicrotask(f); return { unref() {} }; }) as unknown;
  try { return await fn(); } finally { g.setTimeout = realSet; console.warn = warn; console.error = err; }
}
const U = '11111111-2222-4333-8444-555555555555';

test('O1. the database gave the use back: given, with the corrected count, nothing queued', async () => {
  const { M, log } = aiUsageWith({ rpc: () => ({ data: 5, error: null }), insert: () => ({ error: null }) });
  assert.deepEqual(await quick(() => M.refundUsageOutcome(U, 'quick_count', '2026-12-26')), { state: 'given', count: 5 }); assert.equal(log.rpc, 1); assert.equal(log.insert, 0);
  assert.equal(await quick(() => M.refundUsageColumn(U, 'quick_count', '2026-12-26')), 5, 'refundUsageColumn keeps its old answer: the count');
});
test('O2. the database answered without a refund (no row, or the daily cap of 20): refused, nothing queued, one try', async () => {
  const { M, log } = aiUsageWith({ rpc: () => ({ data: null, error: null }), insert: () => ({ error: null }) });
  assert.deepEqual(await quick(() => M.refundUsageOutcome(U, 'quick_count', '2026-12-26')), { state: 'refused' }); assert.equal(log.insert, 0, 'nothing is queued: nothing will come back'); assert.equal(log.rpc, 1, 'it is not asked again');
  assert.equal(await quick(() => M.refundUsageColumn(U, 'quick_count', '2026-12-26')), null, 'refundUsageColumn still answers null');
});
test('O3. an error that persists after the retries: queued, the pending-refunds insert is attempted once', async () => {
  const { M, log } = aiUsageWith({ rpc: () => ({ data: null, error: { code: 'XX000', message: 'connection reset' } }), insert: () => ({ error: null }) });
  assert.deepEqual(await quick(() => M.refundUsageOutcome(U, 'deep_count', '2026-12-26')), { state: 'queued' }); assert.equal(log.rpc, 3, 'the first try and two quick retries'); assert.equal(log.insert, 1, 'written down to be finished later');
  assert.equal(await quick(() => M.refundUsageColumn(U, 'deep_count', '2026-12-26')), null, 'refundUsageColumn: null while it is only queued');
});
test('O4. the function is not deployed (PGRST202 / 42883): refused, one try, nothing queued', async () => {
  for (const code of ['PGRST202', '42883']) { const { M, log } = aiUsageWith({ rpc: () => ({ data: null, error: { code, message: 'no function' } }), insert: () => ({ error: null }) });
    assert.deepEqual(await quick(() => M.refundUsageOutcome(U, 'quick_count', '2026-12-26')), { state: 'refused' }, code); assert.equal(log.rpc, 1, `${code}: one try`); assert.equal(log.insert, 0, `${code}: nothing queued`); }
});
test('O5. the queue write failing still says queued (the in-memory retries are the fallback)', async () => {
  const { M, log } = aiUsageWith({ rpc: () => ({ data: null, error: { code: 'XX000', message: 'down' } }), insert: () => ({ error: { message: 'insert failed' } }) });
  assert.deepEqual(await quick(() => M.refundUsageOutcome(U, 'quick_count', '2026-12-26')), { state: 'queued' }); assert.equal(log.insert, 1);
});

test('R1. /api/grok: every refused-answer body and READ_FAILED carries refundState from the same outcome as refunded', () => {
  const route = read('app/api/grok/route.ts');
  const bodies = [...route.matchAll(/NextResponse\.json\(\{ error: [A-Z_]+, code: '(CUT_SHORT|BAD_ANSWER|READ_MISMATCH)', refunded: refunded !== null, refundState: refundOut\.state, usage: usageAfterRefund\(refunded\) \}/g)];
  assert.equal(bodies.length, 5, 'the five refused-answer bodies (cut short, empty, unreadable twice, mismatch)'); assert.equal((route.match(/const refundOut = await refundUsageOutcome\(userId, column, reservedOn\); const refunded = refundOut\.state === 'given' \? refundOut\.count : null;/g) ?? []).length, 5, 'each takes refunded from the outcome it reports');
  assert.match(route, /code: 'READ_FAILED', refunded: handedBack !== null, refundState,/, 'READ_FAILED carries it too'); assert.match(route, /let refundState: 'given' \| 'queued' \| 'refused' = 'refused';/, 'after a 2xx nothing is handed back: refused');
  const old = [...route.replace(/import[^\n]*\n/g, '').matchAll(/[^\n]*refundUsageColumn\([^\n]*/g)].map((m) => m[0].trim()); assert.deepEqual(old.map((l) => /req\.signal\.aborted/.test(l)), old.map(() => true), `the only path left on the old answer is the one for a closed page, which tells the page nothing: ${JSON.stringify(old)}`);
  const grok = read('lib/grok.ts'); assert.match(grok, /refundState\?: 'given' \| 'queued' \| 'refused'/); assert.match(grok, /refunded: err\.refunded, refundState: err\.refundState,/, 'the browser-side error carries it to the page');
});

test('A1. Arena: the promise follows the server\'s refundState', () => {
  const page = read('app/(main)/arena/page.tsx');
  const refusedExpr = page.match(/const refused = (!back && \(e as \{ refundState\?: string \}\)\.refundState === 'refused');/)![1];
  const lineExpr = page.match(/setReadError\(t\((refused \? 'ARENA_READ_FAILED' : cut \? \(back \? 'ARENA_READ_CUT_SHORT' : 'ARENA_READ_CUT_SHORT_COUNTED'\) : \(back \? 'ARENA_READ_MISMATCH' : 'ARENA_READ_MISMATCH_COUNTED'\))\)\);/)![1];
  const badExpr = page.match(/setReadError\(t\(\((e as \{ refunded\?: boolean \}\)\.refunded === true\n\s*\? 'ARENA_READ_BAD_ANSWER'\n\s*: \(e as \{ refundState\?: string \}\)\.refundState === 'refused' \? 'ARENA_READ_FAILED'[^\n]*\n\s*: 'ARENA_READ_BAD_ANSWER_COUNTED')\)\);/);
  assert.ok(badExpr, 'CONTROL: the unreadable-answer line was not found');
  const cutLine = (e: Record<string, unknown>, cut: boolean) => new Function('e', 'cut', `const back = e.refunded === true; const refused = ${refusedExpr.replace(/\(e as \{ refundState\?: string \}\)/g, 'e')}; return ${lineExpr};`)(e, cut) as string;
  const badLine = (e: Record<string, unknown>) => new Function('e', `return ${badExpr![0].replace(/^setReadError\(t\(/, '').replace(/\)\);$/, '').replace(/\(e as \{ refunded\?: boolean \}\)/g, 'e').replace(/\(e as \{ refundState\?: string \}\)/g, 'e')};`)(e) as string;
  for (const cut of [true, false]) { const tag = cut ? 'CUT_SHORT' : 'MISMATCH'; const ok = cut ? 'ARENA_READ_CUT_SHORT' : 'ARENA_READ_MISMATCH';
    assert.equal(cutLine({ refunded: true, refundState: 'given' }, cut), ok, `${tag}: refunded: the not-counted line`); assert.equal(cutLine({ refunded: false, refundState: 'queued' }, cut), `${ok}_COUNTED`, `${tag}: queued: we are giving it back`);
    assert.equal(cutLine({ refunded: false }, cut), `${ok}_COUNTED`, `${tag}: an older server (no refundState) keeps today's sentence`); assert.equal(cutLine({ refunded: false, refundState: 'refused' }, cut), 'ARENA_READ_FAILED', `${tag}: refused: the plain line, no promise`); }
  assert.equal(badLine({ refunded: true }), 'ARENA_READ_BAD_ANSWER'); assert.equal(badLine({ refunded: false, refundState: 'queued' }), 'ARENA_READ_BAD_ANSWER_COUNTED'); assert.equal(badLine({ refunded: false }), 'ARENA_READ_BAD_ANSWER_COUNTED'); assert.equal(badLine({ refunded: false, refundState: 'refused' }), 'ARENA_READ_FAILED');
  const defaults = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; assert.equal(/giving this read back/i.test(defaults.ARENA_READ_FAILED), false, 'CONTROL: the plain line promises nothing'); assert.match(defaults.ARENA_READ_CUT_SHORT_COUNTED, /giving this read back/i, 'CONTROL: the queued line is the promise');
});
