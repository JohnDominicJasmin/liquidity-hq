/* QA: PR #3424, the sign-up confirmation keeps the destination. Source pins on the callback and the password page, with the REAL safeNextPath and the REAL destination expression run over the cases.
 *   N1 the destination is only ever a same-site path: /upgrade?plan=annual passes; //evil, https://evil, /\evil, a path with a space or a control character, null and empty do not
 *   N2 the callback hands the way on to the password page in the address, URL-encoded, as well as in the tab's storage
 *   N3 the password page reads ?next= first (same-site only, '' when absent or unsafe), then the tab's stored copy, then /dashboard; a reset-email link (no next, no stored copy) still ends on /dashboard
 *   N4 the dashboard sentence is shown only when the destination IS the dashboard
 *   N5 planted defects, each turned red */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { safeNextPath } from '../lib/safeNext.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const RESET = read('app/(main)/reset-password/page.tsx');
const CALLBACK = read('app/(main)/auth/callback/page.tsx');

test('N1. safeNextPath: same-site paths pass, everything else falls back', () => {
  for (const ok of ['/upgrade?plan=annual', '/arena', '/dashboard', '/upgrade?plan=annual&x=1#top']) assert.equal(safeNextPath(ok, ''), ok, ok);
  for (const bad of ['//evil.example', 'https://evil.example', 'http://evil.example/x', '/\\evil.example', '/ x', '/x\ty', '/x\ny', 'javascript:alert(1)', '', null, undefined, 'upgrade']) assert.equal(safeNextPath(bad as string | null | undefined, ''), '', String(bad));
});

function problems(reset: string, cb: string): string[] {
  const bad: string[] = [];
  if (!/router\.replace\(`\/reset-password\?next=\$\{encodeURIComponent\(dest\)\}`\);/.test(cb)) bad.push('the callback no longer carries dest to /reset-password in the address, encoded');
  if (!/startPasswordSetup\(\{ userId, next: dest \}\);/.test(cb)) bad.push('the callback no longer stores the destination in the tab');
  if (!/const dest = safeNextPath\(params\.get\('next'\), '\/arena'\);/.test(cb)) bad.push('the callback destination is no longer a same-site path');
  const expr = reset.match(/const goTo = ([^;\n]+);/)?.[1];
  if (!expr) { bad.push('goTo not found on the password page'); return bad; }
  const goTo = new Function('urlNext', 'setup', `return (${expr});`) as (u: string, s: { next: string } | null) => string;
  const eq = (name: string, got: string, want: string) => { if (got !== want) bad.push(`${name}: got ${got}, want ${want}`); };
  eq('address first', goTo('/upgrade?plan=annual', { next: '/arena' }), '/upgrade?plan=annual');
  eq('stored copy second', goTo('', { next: '/arena' }), '/arena');
  eq('address with no stored copy', goTo('/upgrade?plan=annual', null), '/upgrade?plan=annual');
  eq('a reset email (no next, nothing stored) ends on the dashboard', goTo('', null), '/dashboard');
  if (!/setUrlNext\(safeNextPath\(new URLSearchParams\(window\.location\.search\)\.get\('next'\), ''\)\);/.test(reset)) bad.push('the address next is not validated as a same-site path with an empty fallback');
  if (!/setTimeout\(\(\) => router\.push\(goTo\), 1500\);/.test(reset)) bad.push('the page does not go to goTo after the password is saved');
  if (!/\{goTo === '\/dashboard' && <div className="login-success-desc">\{t\('RESET_PASSWORD_SUCCESS_DESC'\)\}<\/div>\}/.test(reset)) bad.push('the dashboard sentence is not limited to a dashboard destination');
  if (!/const isRecoveryRedirect = window\.location\.hash\.includes\('type=recovery'\);/.test(reset)) bad.push('the recovery-link gate changed');
  if (!/const pending = readPasswordSetup\(\);\n\s*if \(!pending\) \{ setInvalid\(true\); return; \}/.test(reset)) bad.push('a visit with neither a recovery marker nor a stored setup is no longer refused');
  return bad;
}

test('N2-N4. the callback carries the way on in the address; the password page reads address, then storage, then the dashboard; recovery still ends on /dashboard', () => {
  assert.deepEqual(problems(RESET, CALLBACK), []);
});

test('N5. planted defects are caught', () => {
  const mR = (from: string | RegExp, to: string) => { const o = RESET.replace(from, () => to); assert.notEqual(o, RESET, `mutation did not apply: ${String(from)}`); return o; };
  const mC = (from: string | RegExp, to: string) => { const o = CALLBACK.replace(from, () => to); assert.notEqual(o, CALLBACK, `mutation did not apply: ${String(from)}`); return o; };
  for (const [name, r, c] of [
    ['next not carried in the address', RESET, mC('router.replace(`/reset-password?next=${encodeURIComponent(dest)}`);', "router.replace('/reset-password');")],
    ['next carried unencoded', RESET, mC('encodeURIComponent(dest)', 'dest')],
    ['stored copy first', mR('const goTo = urlNext || setup?.next || \'/dashboard\';', "const goTo = setup?.next || urlNext || '/dashboard';"), CALLBACK],
    ['no dashboard fallback', mR("urlNext || setup?.next || '/dashboard'", "urlNext || setup?.next || '/arena'"), CALLBACK],
    ['address next not validated', mR("safeNextPath(new URLSearchParams(window.location.search).get('next'), '')", "new URLSearchParams(window.location.search).get('next') ?? ''"), CALLBACK],
    ['unsafe fallback is the raw value', mR("get('next'), '')", "get('next'), 'https://evil.example')"), CALLBACK],
    ['pushes the stored copy only', mR('router.push(goTo)', "router.push(setup?.next ?? '/dashboard')"), CALLBACK],
    ['dashboard sentence always', mR("{goTo === '/dashboard' && <div", '{true && <div'), CALLBACK],
    ['recovery gate removed', mR("window.location.hash.includes('type=recovery')", 'true'), CALLBACK],
    ['no stored setup is accepted', mR('if (!pending) { setInvalid(true); return; }', ''), CALLBACK],
  ] as const) assert.notDeepEqual(problems(r, c), [], `NOT caught: ${name}`);
});
