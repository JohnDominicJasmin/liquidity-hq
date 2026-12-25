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
  if (!/router\.replace\(`\/reset-password\?next=\$\{encodeURIComponent\(dest\)\}&pw=1`\);/.test(cb)) bad.push('the callback no longer carries dest and pw=1 to /reset-password in the address, encoded');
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
  /* RE-ANCHORED 2026-12-25 (#3592 V12): the finished form is REPLACED (router.replace), so Back does not show it again; a push is the old behaviour */
  if (!/setTimeout\(\(\) => router\.replace\(goTo\), 1500\);/.test(reset)) bad.push('the page does not replace the entry with goTo after the password is saved');
  if (!/\{goTo === '\/dashboard' && <div className="login-success-desc">\{t\('RESET_PASSWORD_SUCCESS_DESC'\)\}<\/div>\}/.test(reset)) bad.push('the dashboard sentence is not limited to a dashboard destination');
  if (!/const isRecoveryRedirect = window\.location\.hash\.includes\('type=recovery'\);/.test(reset)) bad.push('the recovery-link gate changed');
  /* decision B (PM, 2020-12-19 evening): no stored pass is accepted ONLY for a sign-up confirmation (?pw=1) whose session is confirmed and signed in within 10 minutes */
  const nopass = reset.slice(reset.indexOf('const pending = readPasswordSetup();'), reset.indexOf('const pending = readPasswordSetup();') + 1400);
  if (!/if \(new URLSearchParams\(window\.location\.search\)\.get\('pw'\) !== '1'\) \{ setInvalid\(true\); return; \}/.test(nopass)) bad.push('a visit with no stored pass and no ?pw=1 is no longer refused');
  if (!/if \(u && u\.email_confirmed_at && isRecentSignIn\(u\.last_sign_in_at\)\) \{/.test(nopass)) bad.push('the no-pass form is not limited to a confirmed account that signed in within 10 minutes');
  if (!/setSetup\(\{ userId: u\.id, next: safeNextPath\(new URLSearchParams\(window\.location\.search\)\.get\('next'\), '\/dashboard'\) \}\);/.test(nopass)) bad.push('the no-pass destination is not the validated address next with the dashboard as fallback');
  if (!/\} else setInvalid\(true\);/.test(nopass)) bad.push('a session that does not qualify is no longer refused');
  if (!/import \{[^}]*isRecentSignIn[^}]*\} from '@\/lib\/authSession';/.test(reset)) bad.push('the 10 minute rule is not the app\'s own isRecentSignIn');
  return bad;
}

test('N2-N4. the callback carries the way on in the address; the password page reads address, then storage, then the dashboard; recovery still ends on /dashboard', () => {
  assert.deepEqual(problems(RESET, CALLBACK), []);
});

test('N5. planted defects are caught', () => {
  const mR = (from: string | RegExp, to: string) => { const o = RESET.replace(from, () => to); assert.notEqual(o, RESET, `mutation did not apply: ${String(from)}`); return o; };
  const mC = (from: string | RegExp, to: string) => { const o = CALLBACK.replace(from, () => to); assert.notEqual(o, CALLBACK, `mutation did not apply: ${String(from)}`); return o; };
  for (const [name, r, c] of [
    ['next not carried in the address', RESET, mC('router.replace(`/reset-password?next=${encodeURIComponent(dest)}&pw=1`);', "router.replace('/reset-password');")],
    ['next carried unencoded', RESET, mC('encodeURIComponent(dest)', 'dest')],
    ['stored copy first', mR('const goTo = urlNext || setup?.next || \'/dashboard\';', "const goTo = setup?.next || urlNext || '/dashboard';"), CALLBACK],
    ['no dashboard fallback', mR("urlNext || setup?.next || '/dashboard'", "urlNext || setup?.next || '/arena'"), CALLBACK],
    ['address next not validated', mR("safeNextPath(new URLSearchParams(window.location.search).get('next'), '')", "new URLSearchParams(window.location.search).get('next') ?? ''"), CALLBACK],
    ['unsafe fallback is the raw value', mR("get('next'), '')", "get('next'), 'https://evil.example')"), CALLBACK],
    ['pushes the stored copy only', mR('router.replace(goTo)', "router.replace(setup?.next ?? '/dashboard')"), CALLBACK],
    ['dashboard sentence always', mR("{goTo === '/dashboard' && <div", '{true && <div'), CALLBACK],
    ['recovery gate removed', mR("window.location.hash.includes('type=recovery')", 'true'), CALLBACK],
    ['no-pass form without pw=1', mR("get('pw') !== '1'", "get('pw') === '2'"), CALLBACK],
    ['no-pass form for an unconfirmed account', mR('u && u.email_confirmed_at && isRecentSignIn', 'u && isRecentSignIn'), CALLBACK],
    ['no-pass form for an old sign-in', mR('u.email_confirmed_at && isRecentSignIn(u.last_sign_in_at)', 'u.email_confirmed_at'), CALLBACK],
    ['no-pass destination unvalidated', mR("safeNextPath(new URLSearchParams(window.location.search).get('next'), '/dashboard')", "new URLSearchParams(window.location.search).get('next') ?? '/dashboard'"), CALLBACK],
    ['a non-qualifying session is let through', mR('} else setInvalid(true);', '} else { setReady(true); }'), CALLBACK],
    ['callback drops pw=1', RESET, mC('&pw=1`);', '`);')],
  ] as const) assert.notDeepEqual(problems(r, c), [], `NOT caught: ${name}`);
});

test('N6. the 10 minute rule, run for real: a sign-in 9 minutes ago qualifies, 11 minutes ago does not, an unreadable time does not', async () => {
  const { isRecentSignIn } = await import('../lib/authSession.ts');
  const now = Date.parse('2026-12-20T12:00:00Z');
  assert.equal(isRecentSignIn('2026-12-20T11:51:00Z', undefined, now), true, '9 minutes ago');
  assert.equal(isRecentSignIn('2026-12-20T11:50:00Z', undefined, now), true, 'exactly 10 minutes');
  assert.equal(isRecentSignIn('2026-12-20T11:49:00Z', undefined, now), false, '11 minutes ago');
  for (const v of [null, undefined, '', 'garbage']) assert.equal(isRecentSignIn(v as string | null | undefined, undefined, now), false, String(v));
});
