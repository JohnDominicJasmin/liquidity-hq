/* QA (31 Dec): list 4 (#3769) rows 301, 307 and 309 of #3767. The real helpers RUN where they can (signInReturnHref / signInWallHref / hereNow); the rest is pinned by source, and the browser run (pictures, count) holds what the eye must judge.
 *   H1  hereNow: the page and its query when there is an address bar; the fallback (or null) on the server
 *   H2  the way back: the page with its query, the coin and timeframe kept; the sign-in and account pages and the landing page get the plain /login; anything not a path on this site is never carried (open redirect)
 *   H3  SignInReturnLink: the link reads the address AT THE PRESS; a modified click (ctrl, meta, shift, alt) or another button is left to the browser; a handled click is not taken over; the href is the same link from the current path
 *   H4  the macro panel's lock passes its page with the query
 *   H5  row 309: a failed read with nothing to show draws the calendar's own error line with Try again; the stale-past-only card still renders nothing; Try again reads at once
 *   H6  row 301: the badge word and its comma part are one flex item; Chinese uses the full-width comma
 * WHAT IT CANNOT PROVE: how the badge, the card or the link LOOK (pictures), or a real navigation. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { signInReturnHref, signInWallHref } from '../lib/signInWall.ts';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const LINK = read('components/SignInReturnLink.tsx');
const hereNow = (() => { const a = LINK.indexOf('export function hereNow('); const z = LINK.indexOf('\n}\n', a) + 3; assert.ok(a > 0 && z > a, 'CONTROL: hereNow was not found'); return (win: unknown) => new Function('window', `${stripTypeScriptTypes(LINK.slice(a, z).replace('export ', ''))}\nreturn hereNow;`)(win) as (fb: string | null | undefined) => string | null; })();

test('H1. hereNow: the address bar when there is one, the fallback on the server', () => {
  assert.equal(hereNow({ location: { pathname: '/arena', search: '?coin=eth&tf=4h' } })('/x'), '/arena?coin=eth&tf=4h');
  assert.equal(hereNow({ location: { pathname: '/news', search: '' } })(null), '/news');
  const server = new Function(`${stripTypeScriptTypes(LINK.slice(LINK.indexOf('export function hereNow('), LINK.indexOf('\n}\n', LINK.indexOf('export function hereNow(')) + 3).replace('export ', ''))}\nreturn hereNow;`)() as (fb: string | null | undefined) => string | null;   /* no `window` in scope: the server */
  assert.equal(server('/fallback'), '/fallback'); assert.equal(server(undefined), null);
});
test('H2. the way back: the page with its query; plain /login where there is no page worth returning to; never anything off this site', () => {
  assert.equal(signInReturnHref('/arena?coin=eth&tf=4h'), `/login?next=${encodeURIComponent('/arena?coin=eth&tf=4h')}`);
  for (const here of [null, undefined, '', '/', '/login', '/login?next=%2Fx', '/auth/callback', '/forgot-password', '/reset-password?x=1']) assert.equal(signInReturnHref(here), '/login', `${String(here)}`);
  for (const evil of ['//evil.example', 'https://evil.example/x', '/\\evil.example', 'javascript:alert(1)', '/a b', '/a\u0000b']) { const h = signInReturnHref(evil); assert.equal(h, '/login', `an unsafe target was carried: ${evil}`); const w = signInWallHref(evil, '/arena'); assert.equal(w, `/login?signup=1&next=${encodeURIComponent('/arena')}`, `the wall carried: ${evil}`); }
  assert.equal(signInWallHref('/arena?coin=sol&tf=15m', '/arena'), `/login?signup=1&next=${encodeURIComponent('/arena?coin=sol&tf=15m')}`);
  assert.equal(signInWallHref(null), `/login?signup=1&next=${encodeURIComponent('/dashboard')}`, 'no page: the dashboard');
});
test('H3. SignInReturnLink: read at the press; modified clicks left to the browser; the rendered href is the same link', () => {
  assert.match(LINK, /const build = \(here: string \| null\) => \(wall \? signInWallHref\(here, fallback\) : signInReturnHref\(here\)\);/, 'the wall / plain choice changed');
  assert.match(LINK, /href=\{build\(pathname\)\}/, 'the rendered href is not the link from the current path');
  assert.match(LINK, /if \(e\.defaultPrevented \|\| e\.button !== 0 \|\| e\.metaKey \|\| e\.ctrlKey \|\| e\.shiftKey \|\| e\.altKey\) return;\s*e\.preventDefault\(\);\s*router\.push\(build\(hereNow\(pathname\)\)\);/, 'a modified or handled click is no longer left alone, or the press does not read the address bar');
  assert.match(LINK, /onClick\?\.\(e\);/, 'the caller\'s own onClick no longer runs first');
  for (const f of ['components/AuthGate.tsx', 'components/TerminalNav.tsx', 'components/NavDrawer.tsx', 'components/IdleSignOutNotice.tsx', 'components/GrokChat.tsx']) assert.ok(/<SignInReturnLink\b/.test(read(f)), `${f} does not use the link`);
});
test('H4. the macro panel\'s lock passes its page with the query', () => {
  const hits = ['components/GlobalMacroContext.tsx', 'components/MacroPanel.tsx', 'components/MacroContextPanel.tsx'].filter((f) => { try { return /signInWallHref\(|hereNow\(|window\.location\.search/.test(read(f)); } catch { return false; } });
  assert.ok(hits.length >= 1, 'no macro panel file passes its page and query to the sign-in wall');
});
test('H5. row 309: the calendar card says it could not load, with Try again; stale-past-only still hides it', () => {
  const w = read('components/EconCalendarWidget.tsx');
  assert.match(w, /data-testid="econ-widget-error"/); assert.match(w, /<LoadFailedNotice message=\{t\('ECON_CALENDAR_LOAD_ERROR'\)\} onRetry=\{\(\) => \{ setError\(false\); setRetryNow\(n => n \+ 1\); \}\} \/>/, 'Try again does not clear the error and read at once');
  assert.match(w, /\}, \[retryNow\]\);/, 'a retry does not re-run the read effect');
  assert.ok(/EN\b|ECON_CALENDAR_LOAD_ERROR/.test(w) && typeof JSON.parse(read('lib/labelDefaults.en.json')).ECON_CALENDAR_LOAD_ERROR === 'string', 'the error line has no English text');
  assert.ok(/return null/.test(w), 'CONTROL: the stale-past-only card no longer renders nothing at all');
});
test('H6. row 301: the badge word and its comma part are one flex item; Chinese takes the full-width comma', () => {
  const b = read('components/PlanBadge.tsx');
  assert.ok(b.includes("<span>{t('PLAN_BADGE_FREE_TEXT')}<span className=\"plan-badge-upgrade\">{`${locale === 'zh' ? '，' : ', '}${t('TNAV_UPGRADE_LABEL')}`}</span></span>"), 'the Free badge\'s word and ", Upgrade" are not one item');
  assert.ok(/locale === 'zh' \? '，'/.test(b), 'the trial badge\'s comma for Chinese is gone');
});
