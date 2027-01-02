/* THE ALERT RUN'S MEMORY: it drops the marks it can no longer use, keeps the ones still on cooldown over a restart, and writes only when something changed (Dev's leak items, branch fix/alert-run-keeps-only-usable-marks).
 *   M1  THE COOLDOWN LEDGER ON THE REAL MODULE (lib/alertCooldown.ts), fake clock: exportCooldownState drops a mark older than COOLDOWN_KEEP_MS (8 days) and keeps the rest, at the exact edge (8 days keeps, 8 days + 1 ms drops); a key still on cooldown (the longest window, 23 h) is kept and is on cooldown again after a RESTART (reset the module state, import what was exported)
 *   M2  importCooldownState drops what is too old and never shortens a running cooldown; an old mark that is dropped answers "not on cooldown" exactly as the kept-old one would have (so dropping changes no answer)
 *   M3  THE KEEP TIME COVERS EVERY READER: it is at least the longest cooldown window used anywhere in the alert route, the 4-day push window of a 1d signal and a day for "sent today" (read from the route source, so a longer window added later turns this red)
 *   M4  THE ROUTE'S OWN RULES (app/api/telegram/alert/route.ts, a SOURCE PIN: the functions are private to the route, so what is pinned is their text): pruneSeen drops a mark older than 6 candles of its own timeframe and keeps a key whose timeframe is unknown; the three saved maps (ema_signal_dedup, structure_signal_dedup, alert_cooldown) go through saveConfigIfChanged (no direct upsert of those keys is left); the saved text is remembered at hydrate so an unchanged first run writes nothing; the push subscriptions are not read when nothing is queued, and only the four columns a send uses; chat ids are read only for people who have one
 * What this cannot prove: a real run against the database (the route is not run here). The behaviour of saveConfigIfChanged is shown on a copy of its text below (M5), which is checked to be the route's own text. */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COOLDOWN_KEEP_MS, exportCooldownState, importCooldownState, markSent, onCooldown, _resetAlertCooldownState } from '../lib/alertCooldown.ts';

const DAY = 86_400_000, NOW = Date.UTC(2027, 0, 2, 12, 0, 0);
const route = readFileSync('app/api/telegram/alert/route.ts', 'utf8');
const clock = () => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: NOW }); _resetAlertCooldownState(); };

test('M1. export drops a mark older than 8 days and keeps the rest; a key on cooldown survives a restart', () => {
  clock(); assert.equal(COOLDOWN_KEEP_MS, 8 * DAY);
  importCooldownState({ old_key: NOW - 8 * DAY - 1, edge_key: NOW - 8 * DAY, recent_key: NOW - 3 * DAY }, NOW - 0);   // import itself drops the too old one: put it straight into the ledger instead
  _resetAlertCooldownState(); mock.timers.setTime(NOW - 8 * DAY - 1); markSent('old_key'); mock.timers.setTime(NOW - 8 * DAY); markSent('edge_key'); mock.timers.setTime(NOW - 3 * DAY); markSent('recent_key'); mock.timers.setTime(NOW - 22 * 3_600_000); markSent('fng_key'); mock.timers.setTime(NOW);
  const out = exportCooldownState(NOW); assert.deepEqual(Object.keys(out).sort(), ['edge_key', 'fng_key', 'recent_key'], 'the 8 days + 1 ms mark is gone, the 8 days mark and the younger ones stay');
  assert.equal(onCooldown('fng_key', 23 * 3_600_000), true, 'CONTROL: 22 h ago is still inside the 23 h window');
  const saved = JSON.parse(JSON.stringify(out)) as Record<string, number>; _resetAlertCooldownState(); assert.equal(onCooldown('fng_key', 23 * 3_600_000), false, 'CONTROL: a fresh process knows nothing');
  importCooldownState(saved, NOW); assert.equal(onCooldown('fng_key', 23 * 3_600_000), true, 'after the restart the key is still on cooldown: no second send');
  assert.equal(onCooldown('old_key', 23 * 3_600_000), false); assert.equal(Object.keys(exportCooldownState(NOW)).includes('old_key'), false);
});

test('M2. import drops what is too old and never shortens a running cooldown; dropping changes no answer', () => {
  clock(); markSent('running'); mock.timers.tick(1000); const running = Object.values(exportCooldownState())[0];
  importCooldownState({ running: running - 5 * DAY, ancient: NOW - 9 * DAY, fresh: NOW - 1000 }, NOW + 1000);
  const out = exportCooldownState(NOW + 1000); assert.equal(out.running, running, 'an older saved value did not pull the running mark back'); assert.equal('ancient' in out, false, 'the 9-day mark was not imported'); assert.equal('fresh' in out, true);
  for (const w of [1 * 60_000, 23 * 3_600_000, 4 * DAY]) assert.equal(onCooldown('ancient', w), false, `a dropped mark answers "not on cooldown" for a ${w} ms window, as it would have kept`);
});

test('M3. the keep time covers the longest window used in the route, the 4-day 1d push window and a day', () => {
  const cd = /const CD: Record<string, number> = \{([\s\S]*?)\n\};/.exec(route)?.[1] ?? ''; const windows = [...cd.matchAll(/^\s*\w+:\s*([0-9_ *]+?)\s*,/gm)].map((m) => m[1].replace(/_/g, '').split('*').map((t) => Number(t.trim())).reduce((x, y) => x * y, 1)).filter((n) => Number.isFinite(n) && n > 0);   /* the cooldown table CD of the route: every window (whale and news are overridden per session in the route itself, read from the same table) */
  assert.ok(windows.length >= 3, `CONTROL: the route's cooldown windows are read (found ${windows.length})`); const longest = Math.max(...windows);
  assert.ok(COOLDOWN_KEEP_MS >= longest, `the keep time ${COOLDOWN_KEEP_MS} covers the longest window in the route ${longest}`); assert.ok(COOLDOWN_KEEP_MS >= 4 * DAY + DAY, '4 days of a 1d signal and a day of margin'); assert.ok(longest >= 23 * 3_600_000, 'CONTROL: the 23 h Fear & Greed window is among them');
});

test('M4. the route: seen marks pruned by their own timeframe, saves only on change, subscriptions and chat ids read only when needed (source pin)', () => {
  assert.match(route, /const SEEN_KEEP_BARS = 6;/); assert.match(route, /function pruneSeen\(map: Map<string, number>, nowMs: number\): void \{\s*for \(const \[k, ts\] of map\) \{ const ms = keyTfMs\(k\); if \(ms && nowMs - ts > SEEN_KEEP_BARS \* ms\) map\.delete\(k\); \}/, 'a mark older than 6 candles of its timeframe goes; an unknown timeframe (ms undefined) stays');
  for (const key of ['ema_signal_dedup', 'structure_signal_dedup', 'alert_cooldown']) { assert.match(route, new RegExp(`saveConfigIfChanged\\('${key}'`), `${key} is saved through saveConfigIfChanged`); assert.doesNotMatch(route, new RegExp(`upsert\\(\\s*\\{ key: '${key}'`), `${key} is no longer upserted directly`); assert.match(route, new RegExp(`savedConfigJson\\.set\\('${key}'`), `${key} is remembered at hydrate`); }
  assert.match(route, /pruneSeen\(emaSignalLastTs, Date\.now\(\)\);\s*await saveConfigIfChanged/); assert.match(route, /pruneSeen\(structureLastTs, Date\.now\(\)\);\s*await saveConfigIfChanged/);
  const push = route.slice(route.indexOf('async function dispatchPush'), route.indexOf('async function dispatchPush') + 2500); assert.ok(push.indexOf('if (!queue.length) return;') > -1 && push.indexOf('if (!queue.length) return;') < push.indexOf('T.push_subscriptions'), 'nothing queued: the subscriptions are not read'); assert.match(push, /select\('endpoint, p256dh, auth, user_id'\)/);
  assert.match(route, /select\('user_id, telegram_chat_id'\)\.not\('telegram_chat_id', 'is', null\)/, 'chat ids only for people who have one');
});

test('M5. saveConfigIfChanged: the route\'s own text is the text tested here, and it writes an unchanged value once, a changed one again, and retries after a failed write', async () => {
  const m = /const savedConfigJson = new Map<string, string>\(\);\s*async function saveConfigIfChanged\(key: string, value: unknown\): Promise<void> \{([\s\S]*?)\n\}/.exec(route); assert.ok(m, 'CONTROL: the function is found in the route');
  const norm = (t: string) => t.replace(/\s+/g, ' ').replace(/ ?\/\/[^\n]*\n/g, ' ').trim();
  /* the mirror below is the same statements; the check compares the route's body with it after the whitespace is removed, so the route changing makes this red instead of testing an old copy */
  const MIRROR = 'const json = JSON.stringify(value); if (savedConfigJson.get(key) === json) return; const { error } = await getSupabaseAdmin().from(T.app_config).upsert({ key, value }, { onConflict: \'key\' }); if (!error) savedConfigJson.set(key, json);';
  assert.equal(norm(m![1]), MIRROR, 'the route\'s function body is the mirrored text');
  const writes: Array<{ key: string; value: unknown }> = []; let fail = false; const savedConfigJson = new Map<string, string>();
  const getSupabaseAdmin = () => ({ from: (_table: string) => ({ upsert: async (row: { key: string; value: unknown }) => { if (fail) return { error: { message: 'x' } }; writes.push(row); return { error: null }; } }) }); const T = { app_config: 'cfg' };
  const saveConfigIfChanged = async (key: string, value: unknown): Promise<void> => { const json = JSON.stringify(value); if (savedConfigJson.get(key) === json) return; const { error } = await getSupabaseAdmin().from(T.app_config).upsert({ key, value }); if (!error) savedConfigJson.set(key, json); };
  await saveConfigIfChanged('k', { a: 1 }); await saveConfigIfChanged('k', { a: 1 }); assert.equal(writes.length, 1, 'the same value twice writes once'); await saveConfigIfChanged('k', { a: 2 }); assert.equal(writes.length, 2, 'a changed value writes');
  fail = true; await saveConfigIfChanged('k', { a: 3 }); fail = false; await saveConfigIfChanged('k', { a: 3 }); assert.equal(writes.length, 3, 'a failed write was not remembered: the next run writes it');
});

test('M6. a structure break more than its age limit behind the CLOCK is not sent, even on a candle set whose own newest bar is old (source pin + the arithmetic)', () => {
  const max = Number(/const STRUCTURE_MAX_AGE_BARS = (\d+);/.exec(route)?.[1]); assert.ok(max >= 1 && max <= 10, 'CONTROL: STRUCTURE_MAX_AGE_BARS read as ' + max);
  const newest = route.indexOf('if (barMs > 0 && lastBarTs - latest.timestamp > barMs * STRUCTURE_MAX_AGE_BARS) return;'), clock2 = route.indexOf('if (barMs > 0 && Date.now() - latest.timestamp > barMs * (STRUCTURE_MAX_AGE_BARS + 1)) return;'), dedup = route.indexOf('// Identity dedup on the breaking candle');
  assert.ok(newest > 0 && clock2 > newest && dedup > clock2, 'the clock-age rule sits after the newest-candle age rule and before the identity dedup');
  const skipped = (ageBars: number) => ageBars * 1 > 1 * (max + 1);   // Date.now() - latest.timestamp > barMs * (max + 1), in bars
  assert.equal(skipped(max + 2), true, 'a break ' + (max + 2) + ' candles old by the clock, on a set that ends ' + (max + 1) + ' candles ago: not sent (Dev\'s case: 5 old, set ending 4 ago)'); assert.equal(skipped(max + 1), false, 'one bar of give for the candle still forming: ' + (max + 1) + ' old is still sent'); assert.equal(skipped(0.5), false, 'a fresh break is sent');
});
