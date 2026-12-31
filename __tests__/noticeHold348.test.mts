/* QA (1 Jan): row 348, the notice row's room held from the first paint (#3783; QA dump 52977581342: the Free notice row mounted about 1.1 s after load and moved the page 67 px at 360, layout shift 0.105). The head script and the wrapper are cut out of the source and RUN over stand-ins.
 *   H1  lib/noticeHold.ts: where the room is never held (public pages, sign-in screens, /upgrade, /ops, the landing and the locale landings, "/" ), the 5 s ceiling, the key; the read marks of the two rows that read on their own
 *   H2  the head script (components/RootDocument.tsx): holds exactly when this device's account, window width and language still match what was remembered; nothing on any mismatch or broken value (the other account, another width = a phone turned, another language, a closed row, a missing session), and never throws
 *   H3  the wrapper (components/NoticeRows.tsx): while the room is held a measure writes the height but remembers nothing; the release ends the hold and writes the real height in the SAME call; a decided row is remembered per account, width and language, forgotten at 0 (closed with its x), and never on a page that holds nothing
 *   H4  PM case C: a phone turned from upright to sideways and reloaded holds no strip of the wrong height; the row closed with its x on one page, then the Arena opened: no room is held
 * WHAT IT CANNOT PROVE: the layout shift on a real page (a browser cell: Free account, second load, 360 and 390), the pictures. Each cell is proven by a planted fault. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { NOTICE_HOLD_KEY, NOTICE_HOLD_MAX_MS, NOTICE_HOLD_SKIP_PATHS, noticeHoldSkipped, markNoticeReadDone, noticeReadDone, noticeReadKey, onNoticeReadDone } from '../lib/noticeHold.ts';
import { AVAILABLE_LOCALES } from '../lib/locales.ts';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('H1. where the room is never held, the ceiling, the key and the read marks', () => {
  for (const p of ['/', '', '/ops', '/ops/team', ...NOTICE_HOLD_SKIP_PATHS, ...NOTICE_HOLD_SKIP_PATHS.map((x) => x + '/'), ...AVAILABLE_LOCALES.map((l) => '/' + l)]) assert.equal(noticeHoldSkipped(p, AVAILABLE_LOCALES), true, `${JSON.stringify(p)} holds nothing`);
  for (const p of ['/arena', '/arena/', '/dashboard', '/settings', '/markets', '/alerts', '/ko/arena']) assert.equal(noticeHoldSkipped(p, AVAILABLE_LOCALES), false, `${p} may hold the room`);
  assert.ok(NOTICE_HOLD_SKIP_PATHS.includes('/upgrade'), '/upgrade holds nothing (its trial rows are left out there)'); assert.equal(NOTICE_HOLD_MAX_MS, 5_000, 'the hold ends after 5 s at the latest'); assert.equal(NOTICE_HOLD_KEY, 'lhq_notice_hold');
  const key = noticeReadKey('pf', 'acct_a'); assert.equal(key, 'pf:acct_a'); assert.equal(noticeReadKey('pe', 'acct_a'), 'pe:acct_a'); assert.equal(noticeReadDone(key), false, 'CONTROL: not read yet');
  let heard = 0; const off = onNoticeReadDone(() => { heard++; }); markNoticeReadDone(key); assert.equal(noticeReadDone(key), true); assert.equal(heard, 1, 'a listener hears the mark'); off(); markNoticeReadDone(noticeReadKey('pe', 'acct_a')); assert.equal(heard, 1, 'an unsubscribed listener does not');
});

/* ── the head script ── */
const root = read('components/RootDocument.tsx'); const sIdx = root.indexOf('<script id="notice-hold"'); assert.ok(sIdx > 0, 'CONTROL: the head script was not found');
const tpl = /__html: `([\s\S]*?)` \}\} \/>/.exec(root.slice(sIdx));  assert.ok(tpl, 'CONTROL: the script text was not found');
const SCRIPT = new Function('NOTICE_HOLD_SKIP_PATHS', 'AVAILABLE_LOCALES', 'NOTICE_HOLD_KEY', 'JSON', `return \`${tpl![1]}\`;`)(NOTICE_HOLD_SKIP_PATHS, AVAILABLE_LOCALES, NOTICE_HOLD_KEY, JSON) as string;
interface Dev { path?: string; width?: number; store?: Record<string, string>; }
function head(d: Dev) {
  const store: Record<string, string> = { ...(d.store ?? {}) }; const attrs: Record<string, string> = {}; const props: Record<string, string> = {};
  const localStorage = { getItem: (k: string) => (k in store ? store[k] : null), key: (i: number) => Object.keys(store)[i] ?? null, get length() { return Object.keys(store).length; } };
  const document = { documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v; }, style: { setProperty: (k: string, v: string) => { props[k] = v; } } } };
  new Function('location', 'window', 'document', SCRIPT)({ pathname: d.path ?? '/arena' }, { localStorage, innerWidth: d.width ?? 360 }, document);
  return { attrs, props };
}
const mem = (o: Record<string, unknown> = {}) => JSON.stringify({ uid: 'acct_a', h: 43.2, w: 360, lang: 'en', ...o });
const dev = (o: Dev & { mem?: string; lang?: string; uid?: string | null } = {}): Dev => ({ path: o.path, width: o.width, store: { [NOTICE_HOLD_KEY]: o.mem ?? mem(), ...(o.uid === null ? {} : { 'sb-abc-auth-token': JSON.stringify({ user: { id: o.uid ?? 'acct_a' } }) }), ...(o.lang ? { lhq_lang_v1: o.lang } : {}) } });

test('H2. the head script holds the room only when the account, the width and the language all match what was remembered', () => {
  const ok = head(dev()); assert.deepEqual(ok.attrs, { 'data-notice-hold': '1' }, 'a match holds'); assert.deepEqual(ok.props, { '--notice-hold': '44px', '--notice-h': '44px' }, 'the remembered height, rounded UP to whole pixels, both variables');
  const none = { attrs: {}, props: {} };
  assert.deepEqual(head(dev({ uid: 'acct_b' })), none, 'ANOTHER ACCOUNT on this device: nothing held'); assert.deepEqual(head(dev({ uid: null })), none, 'no restored session: nothing held');
  assert.deepEqual(head(dev({ width: 390 })), none, 'another WIDTH (a phone turned, or another window): nothing held'); assert.deepEqual(head(dev({ width: 780 })), none);
  assert.deepEqual(head(dev({ lang: 'ko' })), none, 'another LANGUAGE: nothing held'); assert.equal(Object.keys(head(dev({ mem: mem({ lang: 'ko' }), lang: 'ko' })).attrs).length, 1, 'the same language holds');
  assert.equal(Object.keys(head(dev({ lang: 'ar' })).attrs).length, 1, 'a stored language that is not offered counts as English (the row says en): held');
  for (const p of ['/', '/upgrade', '/login', '/privacy', '/ops', '/ops/x', '/ko', '/en']) assert.deepEqual(head({ ...dev(), path: p }), none, `${p}: nothing held`);
  assert.equal(Object.keys(head({ ...dev(), path: '/arena/' }).attrs).length, 1, 'a trailing slash is the same page');
  for (const bad of [mem({ h: 0 }), mem({ h: -5 }), mem({ h: 401 }), mem({ h: '44' }), mem({ uid: 5 }), 'not json', '', 'null', '[]']) assert.deepEqual(head(dev({ mem: bad })), none, `a broken value holds nothing: ${bad.slice(0, 30)}`);
  assert.deepEqual(head({ path: '/arena', width: 360, store: {} }), none, 'nothing remembered: nothing held');
});

/* ── the wrapper ── */
const src = read('components/NoticeRows.tsx'); const aIdx = src.indexOf('const lastH = useRef(-1);'), firstEffect = src.indexOf('useLayoutEffect(() => {'), bIdx = src.indexOf('}, []);', firstEffect);
assert.ok(aIdx > 0 && firstEffect > aIdx && bIdx > firstEffect, 'CONTROL: the wrapper code was not found');
const CODE = stripTypeScriptTypes(src.slice(aIdx, bIdx + '}, []);'.length));
interface Memo { decided: boolean; uid: string | null; locale: string; skipped: boolean }
function wrapper(o: { held?: boolean; memo?: Partial<Memo>; width?: number; heightOf?: () => number; storageThrows?: boolean }) {
  const attrs = new Set<string>(o.held ? ['data-notice-hold'] : []); const props: Record<string, string> = o.held ? { '--notice-hold': '44px' } : {}; const writes: Array<[string, string]> = []; const store: Record<string, string> = {};
  const document = { documentElement: { style: { setProperty: (k: string, v: string) => { props[k] = v; writes.push([k, v]); }, removeProperty: (k: string) => { delete props[k]; } }, hasAttribute: (k: string) => attrs.has(k), removeAttribute: (k: string) => { attrs.delete(k); } } };
  const window = { localStorage: { setItem: (k: string, v: string) => { if (o.storageThrows) throw new Error('blocked'); store[k] = v; }, removeItem: (k: string) => { if (o.storageThrows) throw new Error('blocked'); delete store[k]; } }, innerWidth: o.width ?? 360 };
  const timers: Array<{ fn: () => void; ms: number; cleared: boolean }> = []; const cleanups: Array<(() => void) | undefined> = [];
  const memo = { current: { decided: true, uid: 'acct_a', locale: 'en', skipped: false, ...(o.memo ?? {}) } as Memo }; let h = o.heightOf ?? (() => 43.2); const box = { height: () => h() };
  const ref = { current: { getBoundingClientRect: () => ({ height: box.height() }) } };
  const api = new Function('useLayoutEffect', 'useRef', 'ref', 'document', 'window', 'ResizeObserver', 'setTimeout', 'clearTimeout', 'memo', 'NOTICE_HOLD_KEY', 'NOTICE_HOLD_MAX_MS', `${CODE}\nreturn { measure, release, remember };`)(
    (fn: () => unknown) => { cleanups.push(fn() as (() => void) | undefined); }, (v: unknown) => ({ current: v }), ref, document, window, class { observe() { /* none */ } disconnect() { /* none */ } }, (fn: () => void, ms: number) => { timers.push({ fn, ms, cleared: false }); return timers.length; }, (id: number) => { if (timers[id - 1]) timers[id - 1].cleared = true; }, memo, NOTICE_HOLD_KEY, NOTICE_HOLD_MAX_MS) as { measure: () => void; release: () => void; remember: (h: number) => void };
  return { ...api, attrs, props, writes, store, memo, timers, cleanups, setHeight: (v: number) => { h = () => v; } };
}
const KEY = NOTICE_HOLD_KEY;

test('H3. while the room is held a measure remembers nothing; the release ends the hold and writes the real height in one call; a decided row is remembered per account, width and language, and forgotten at 0', () => {
  const held = wrapper({ held: true }); assert.deepEqual(held.store, {}, 'while the room is held the first measure remembers nothing');
  held.setHeight(88); held.release(); assert.equal(held.attrs.has('data-notice-hold'), false, 'the release ends the hold'); assert.equal('--notice-hold' in held.props, false, 'and drops the held height'); assert.equal(held.props['--notice-h'], '88px', 'the real height is written in the same call');
  assert.deepEqual(JSON.parse(held.store[KEY]), { uid: 'acct_a', h: 88, w: 360, lang: 'en' }, 'the decided row is remembered with the account, the height, the width and the language');
  const closed = wrapper({ held: false }); closed.measure(); assert.ok(KEY in closed.store, 'CONTROL: a row is remembered'); closed.setHeight(0); closed.measure(); assert.equal(KEY in closed.store, false, 'a closed row (0 px) is forgotten');
  for (const [name, memo] of [['not decided yet', { decided: false }], ['no account', { uid: null }], ['a page that holds nothing', { skipped: true }]] as const) { const x = wrapper({ memo }); x.measure(); assert.equal(KEY in x.store, false, `${name}: nothing remembered`); }
  const blocked = wrapper({ storageThrows: true }); assert.doesNotThrow(() => blocked.measure(), 'blocked storage does not throw');
});

test('H5. the 5 second ceiling is RUN: on a held page whose rows were never decided (a plan read that hangs) the timer\'s callback ends the hold, drops the held height, writes the real height and remembers nothing; leaving the page clears the timer and the height', () => {
  const w = wrapper({ held: true, memo: { decided: false } }); assert.equal(w.timers.length, 1, 'one ceiling timer'); assert.equal(w.timers[0].ms, NOTICE_HOLD_MAX_MS, 'set to the 5 s ceiling'); assert.equal(w.attrs.has('data-notice-hold'), true, 'CONTROL: the room is held before the ceiling');
  w.setHeight(88); w.timers[0].fn();
  assert.equal(w.attrs.has('data-notice-hold'), false, 'the ceiling ends the hold'); assert.equal('--notice-hold' in w.props, false, 'and drops the held height'); assert.equal(w.props['--notice-h'], '88px', 'the real height is written in the same call'); assert.deepEqual(w.store, {}, 'nothing is remembered: the rows were never decided');
  assert.equal(w.cleanups.length, 1, 'CONTROL: the layout effect returns a cleanup'); w.cleanups[0]!(); assert.equal(w.timers[0].cleared, true, 'leaving the page clears the ceiling timer'); assert.equal(w.props['--notice-h'], '0px', 'and gives the height back');
});

test('H4. (PM case C) the phone turned and reloaded holds no strip of the wrong height; the row closed with its x on one page, then the Arena opened: no room is held', () => {
  const upright = wrapper({}); upright.measure(); const remembered = upright.store[KEY]; assert.ok(remembered, 'CONTROL: the upright load remembered the row');
  const sideways = head({ path: '/arena', width: 780, store: { [KEY]: remembered, 'sb-abc-auth-token': JSON.stringify({ user: { id: 'acct_a' } }) } }); assert.deepEqual(sideways, { attrs: {}, props: {} }, 'turned sideways (another width): no strip');
  const back = head({ path: '/arena', width: 360, store: { [KEY]: remembered, 'sb-abc-auth-token': JSON.stringify({ user: { id: 'acct_a' } }) } }); assert.deepEqual(back.attrs, { 'data-notice-hold': '1' }, 'CONTROL: the same width holds');
  upright.setHeight(0); upright.measure(); assert.equal(KEY in upright.store, false, 'the row was closed with its x: the memory is gone');
  assert.deepEqual(head({ path: '/arena', width: 360, store: { 'sb-abc-auth-token': JSON.stringify({ user: { id: 'acct_a' } }) } }), { attrs: {}, props: {} }, 'then the Arena opened: no room is held');
});
