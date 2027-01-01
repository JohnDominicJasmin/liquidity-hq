/* #3387 (#1651 triage, GlitchTip LIQUIDITYHQ-2C): an alert run that throws says which phase it was in. Same 500 as before.
 *   T3  the real .catch arrow (extracted from the route, run with a stand-in apiError): `run failed in phase "<x>": <Name>: <message>` with the ORIGINAL error as cause, 500, 'Alert run failed'; the phase named is the one current when it threw
 *   T4  source: alertPhase is set to 'start' before the run, then each of the nine phases in order inside runAlerts; the catch sits before the finally that frees the lock
 * WHAT IT CANNOT PROVE: which step really throws in production (that is what the phase name will say on the next event). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function catchArrow(s: string): string {
  const m = s.match(/\.catch\((e => apiError\('telegram-alert'[^\n]*\))\)\n\s*\.finally/);
  assert.ok(m, 'the .catch(e => apiError(\'telegram-alert\' ...)) before .finally was not found');
  return m![1];
}
test('T3 telegram alert: the catch reports the phase, the original error, 500 and the same client text', () => {
  const arrow = catchArrow(src('app/api/telegram/alert/route.ts'));
  for (const [phase, err, want] of [['held-users', new TypeError('boom'), 'run failed in phase "held-users": TypeError: boom'], ['persist', 'plain string', 'run failed in phase "persist": plain string']] as const) {
    const calls: unknown[][] = [];
    const fn = new Function('apiError', 'alertPhase', `return ${arrow};`)((...a: unknown[]) => { calls.push(a); return 'reported'; }, phase) as (e: unknown) => unknown;
    assert.equal(fn(err), 'reported');
    const [tag, cause, status, msg] = calls[0] as [string, Error & { cause?: unknown }, number, string];
    assert.equal(tag, 'telegram-alert'); assert.equal(status, 500); assert.equal(msg, 'Alert run failed');
    assert.equal(cause.message, want); assert.equal(cause.cause, err, 'the original error must ride along as cause');
  }
});

test('T4 telegram alert: phases in order, catch before the lock-freeing finally', () => {
  const s = src('app/api/telegram/alert/route.ts');
  const start = s.indexOf("alertPhase = 'start';"); const run = s.indexOf('const run = runInPass(pass, () => runAlerts(token, pass, startedAt))'); const fin = s.indexOf('.finally(() => { alertRunStartedAt = releaseLock(alertRunStartedAt, startedAt); })');   /* ROW 354: the run is started inside its own pass, and only its own end frees the lock */
  assert.ok(start > 0 && start < run, "alertPhase = 'start' is not set before the run starts");
  assert.ok(run < s.indexOf(".catch(e => apiError('telegram-alert'") && s.indexOf(".catch(e => apiError('telegram-alert'") < fin, 'the catch is not between runAlerts(token) and the finally');
  const inRun = s.slice(s.indexOf('async function runAlerts'));
  const order = ['held-users', 'labels', 'hydrate', 'market-reads', 'squeeze-extras', 'checks', 'flush', 'persist', 'fire-log'];
  let at = -1;
  for (const p of order) { const i = inRun.indexOf(`alertPhase = '${p}';`); assert.ok(i > at, `phase '${p}' is missing or out of order in runAlerts`); at = i; }
  assert.equal((s.match(/alertPhase = '/g) ?? []).length, order.length + 2, 'an unexpected extra or missing alertPhase assignment');
});

