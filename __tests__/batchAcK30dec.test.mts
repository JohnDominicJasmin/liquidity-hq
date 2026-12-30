/* QA (30 Dec): batch items A (#3732 the coin lock line says what the trial covers), C (#3734 the account's time zone can be changed) and K (#3744 the timeframe table is one grid).
 *   A1  a trial account gets its own lock line, Free its own: the key is chosen once from isTrial, all three places use it, none still names the old key; the English lines say what each covers
 *   C1  utcOffsetLabel (cut out of components/SettingsTimeZone.tsx and RUN): "UTC+09:00", "UTC" at zero, "UTC-05:00" in January, null for a zone the runtime does not know
 *   C2  the list: plain UTC first and once, the browsers' ~400 other zones after it; the device button comes before the select and only when the device zone is not the saved one; the full list is built on idle, not during the render
 *   K1  the timeframe table is one grid: the table sets four columns, each row takes them with subgrid, the value and bias columns are max-content; the Arena side pane sets the same on .tf-table at both widths
 * WHAT IT CANNOT PROVE: the pictures (the browser cells), the saved zone reaching the alert job. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; const KEYS = read('lib/labelKeys.ts');

test('A1. a trial account has its own coin lock line; Free keeps its own; all three places use the one choice', () => {
  const page = read('app/(main)/arena/page.tsx');
  assert.ok(page.includes("const coinLockKey = isTrial ? 'ARENA_COIN_LOCK_LINE_TRIAL' : 'ARENA_COIN_LOCK_LINE';"), 'the lock line is not chosen from isTrial');
  assert.equal([...page.matchAll(/t\(coinLockKey, \{ coin: selectedCoin\.toUpperCase\(\) \}\)/g)].length, 4, 'the four places that say the coin is locked (the read error, the Quick and Deep titles, the opened card) must all use coinLockKey');
  /* #3772: the opened card says it. The Arena sets the line only when the COIN is what is locked, the card shows it in place of the general text, and closing the card clears it so another gate shows its own words again */
  assert.ok(page.includes('setGateDetail(coinLocked ? t(coinLockKey, { coin: selectedCoin.toUpperCase() }) : null);'), 'the card line is not set from the coin lock only');
  assert.ok(page.includes('onClose={() => { setUpgradeGate(null); setGateTf(null); setGateDetail(null); }}') && page.includes('detail={gateDetail ?? undefined}'), 'the card does not get the line, or closing it leaves the line behind');
  const modal = read('components/UpgradeGateModal.tsx');
  assert.ok(modal.includes('{detail ?? t(\'UPGRADE_GATE_BODY\')}') && modal.includes("data-testid={detail ? 'upgrade-gate-detail' : undefined}"), 'the card does not show the line in place of the general text');
  assert.equal(/t\('ARENA_COIN_LOCK_LINE'/.test(page), false, 'a place still names the Free line directly (a trial account would read "Free includes")');
  for (const k of ['ARENA_COIN_LOCK_LINE', 'ARENA_COIN_LOCK_LINE_TRIAL']) { assert.ok(KEYS.includes(`'${k}'`), `${k} is not registered`); assert.match(EN[k] ?? '', /\{coin\}/, `${k} must name the coin`); }
  assert.match(EN.ARENA_COIN_LOCK_LINE_TRIAL, /Your trial includes BTC, ETH and SOL/); assert.match(EN.ARENA_COIN_LOCK_LINE_TRIAL, /paid Pro/); assert.doesNotMatch(EN.ARENA_COIN_LOCK_LINE_TRIAL, /Free includes/, 'the trial line must not say what Free includes');
  assert.match(EN.ARENA_COIN_LOCK_LINE, /Free includes BTC, ETH and SOL/); assert.doesNotMatch(EN.ARENA_COIN_LOCK_LINE, /trial/i, 'the Free line must not talk about a trial');
});

const tzSrc = read('components/SettingsTimeZone.tsx');
const cut = (from: string, to: string) => { const a = tzSrc.indexOf(from), b = tzSrc.indexOf(to, a); assert.ok(a >= 0 && b > a, `CONTROL: ${from.slice(0, 30)} not found`); return tzSrc.slice(a, b); };

test('C1. utcOffsetLabel: the offset as UTC+hh:mm, plain UTC at zero, null when the zone is unknown', () => {
  const code = strip(cut('export function utcOffsetLabel', '/* Every zone').replace('export function', 'function'));
  const f = new Function(`${code}\nreturn utcOffsetLabel;`)() as (tz: string, at?: Date) => string | null;
  const jan = new Date(Date.UTC(2027, 0, 15, 12, 0)), jul = new Date(Date.UTC(2027, 6, 15, 12, 0));
  assert.equal(f('Asia/Tokyo', jan), 'UTC+09:00');
  /* zero offset: the code turns an ICU "GMT" into "UTC"; the ICU of the GitHub runner's Node answers "GMT+00:00", which reads "UTC+00:00" (found 30 Dec, told to Dev): both are accepted here, anything else is not */
  for (const z of ['UTC', 'Europe/London']) assert.match(f(z, jan) ?? 'null', /^UTC(\+00:00)?$/, `${z}: zero offset reads as UTC`);
  assert.equal(f('America/New_York', jan), 'UTC-05:00'); assert.equal(f('America/New_York', jul), 'UTC-04:00', 'the offset is the one NOW (summer time)');
  assert.equal(f('Asia/Kolkata', jan), 'UTC+05:30'); assert.equal(f('Mars/Phobos', jan), null, 'an unknown zone has no offset');
});

test('C2. the list: UTC first and once, the device button first, the full list on idle', () => {
  const code = strip(cut('function allZones()', '/* Run `fn` once'));
  const list = (new Function(`${code}\nreturn allZones;`)() as () => string[])();
  assert.equal(list[0], 'UTC', 'plain UTC comes first'); assert.equal(list.filter((z) => z === 'UTC').length, 1, 'UTC appears once'); assert.ok(list.length > 300, `the browsers' list is in it (${list.length})`); assert.ok(list.includes('Asia/Tokyo'));
  assert.ok(tzSrc.indexOf('data-testid="settings-timezone-use-device"') > 0 && tzSrc.indexOf('data-testid="settings-timezone-use-device"') < tzSrc.indexOf('<select id="st-timezone"'), 'the device button must come before the list');
  assert.ok(/deviceTz && deviceTz !== saved && \(/.test(tzSrc), 'the device button shows only when the device zone is not the saved one');
  assert.ok(/onClick=\{\(\) => update\(\{ timezone: deviceTz \}\)\}/.test(tzSrc), 'the device button saves the device zone'); assert.ok(/update\(\{ timezone: e\.target\.value \}\)/.test(tzSrc), 'the select saves the chosen zone');
  assert.ok(/useEffect\(\(\) => whenIdle\(\(\) => setFull\(true\)\), \[\]\);/.test(tzSrc), 'the full list is built on idle');
  assert.ok(/let list = full \? allZones\(\) : \(saved \? \[saved\] : \[\]\);/.test(tzSrc), 'until then the select holds only the saved zone'); assert.ok(/if \(saved && !list\.includes\(saved\)\) list = \[saved, \.\.\.list\];/.test(tzSrc), 'a saved zone the runtime does not list is still shown');
  for (const k of ['SETTINGS_TZ_LABEL', 'SETTINGS_TZ_USE_DEVICE', 'SETTINGS_TZ_DESC']) { assert.ok(KEYS.includes(`'${k}'`), `${k} is not registered`); assert.ok((EN[k] ?? '').length > 0, `${k} has no English default`); }
  assert.match(EN.SETTINGS_TZ_USE_DEVICE, /\{zone\}/);
});

test('K1. the timeframe table is one grid: four columns set once, rows take them with subgrid, value and bias at their own width, the side pane sets the same', () => {
  const tf = read('components/MultiTFAlignment.tsx'), css = read('app/globals.css');
  assert.ok(/className="tf-table" style=\{\{ display: 'grid', gridTemplateColumns: '28px minmax\(0, 1fr\) max-content max-content', columnGap: 8 \}\}/.test(tf), 'the table does not set the four columns');
  assert.ok(/gridTemplateColumns: 'subgrid'/.test(tf), 'the rows do not take the table\'s columns');
  const rules = [...css.matchAll(/\.arena-ws-tf \.edge-card \.tf-table \{ grid-template-columns: (\d+)px minmax\(0, 1fr\) max-content max-content !important; \}/g)].map((m) => m[1]);
  assert.deepEqual(rules.sort(), ['26', '30'], 'the Arena side pane sets the same four columns at its two widths');
});
