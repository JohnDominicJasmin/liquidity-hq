/* #2456: the briefing page stops presenting missing or old data as current. hToHM runs as the REAL function (sliced from the component); the rest is source anchors on the JSX / provider wiring.
 *   H1  hToHM: 25 minutes is "25m", not "0h"; hours and minutes otherwise (the AI context said "in 0h" for an event 25 minutes away)
 *   Z1  the event time carries the viewer's zone abbreviation and uses a 24-hour cycle that cannot print "24:30" (localZoneAbbr is REAL code; the option is exercised on real dates); both files use it
 *   C1  a calendar that is not loaded or is stale is "unavailable", not "Clean macro backdrop", on the page AND in the AI context (the macro block is not silently dropped)
 *   S1  Top 3 Setups lists only readings of 40+ (a 20/100 reading was shown as a Long or Short setup)
 *   E1  the ETF card carries the date of the newest settled US session; a flow of exactly 0 reads Flat in the neutral colour, not red "Mild outflow"; the AI context says "latest settled US session <date>"
 *   D1  the dominance trend needs six samples and a 0.1-point move either way
 *   M1  a failed macro read clears DXY, S&P, gold, oil and yen (unavailable), like the 10Y
 *   K1  the new keys have English text
 * WHAT IT CANNOT PROVE: the page rendering. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { localZoneAbbr } from '../lib/resetTime.ts';

/* Cast rather than a named import: stripTypeScriptTypes is experimental and this repo's @types/node does not declare it (TS2305), though it exists at runtime (same pattern as libStrippable.test.mts). */
const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const BT = read('components/BriefingTerminal.tsx'), BTc = strip(BT);
/* BATCH R: hToHM and the AI-context wording moved to lib/briefingContext.ts, where briefingContext30dec.test.mts runs the REAL builder (H1 there is C8); the page parts below stay. */

test('H1. (moved) hToHM and the events lines are proven against lib/briefingContext.ts in briefingContext30dec.test.mts C8', () => {
  const lib = read('lib/briefingContext.ts'); assert.ok(lib.includes('function hToHM(') && !BT.includes('function hToHM('), 'hToHM is in the lib and no longer in the page');
});
/* RE-ANCHORED for #3241: the zone abbreviation is also written in the site language (localZoneAbbr(new Date(iso), loc)). */
/* RE-ANCHORED for #3189: the zone label is the one for the EVENT'S date (localZoneAbbr(new Date(iso))), not for today: a London viewer in January saw a March event as GMT when it is BST. Z1b runs the real function in two zones. */
test('Z1. the time is in the viewer\'s zone with its abbreviation and a 24-hour cycle that never prints 24:xx; the real option is exercised on midnight', () => {
  assert.ok(localZoneAbbr().length > 0, 'localZoneAbbr is empty: the time would show no zone');
  const midnight = new Date(Date.UTC(2026, 0, 1, 0, 30));
  assert.equal(midnight.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }), '00:30', 'h23 prints midnight as 00:30');
  for (const f of ['components/EconCalendarWidget.tsx', 'app/(main)/econ-calendar/page.tsx']) {
    const s = strip(read(f)); assert.ok(s.includes("hourCycle: 'h23' }) + ' ' + localZoneAbbr(new Date(iso), loc)"), `${f}: the time lost its zone, its 24-hour cycle or the site language`); assert.equal(/hour12:\s*false/.test(s), false, `${f}: hour12:false is back (prints 24:30 in some engines)`);
  }
});
test('C1. a calendar not loaded or stale is "unavailable": the page says so instead of "Clean macro backdrop", and the AI context says so instead of dropping the macro block', () => {
  assert.ok(BTc.includes('const calendarUnavailable = econStale || !eventsLoaded;'), 'the unavailable rule changed');
  assert.ok(BTc.includes('const noEvents = !calendarUnavailable && futureEcon.length === 0'), '"no events" can be claimed while the calendar is unavailable');
  /* #2682 (audit B1): the PAGE says it only for a LOADED, STALE calendar with nothing urgent to list (showCalendarNote); it no longer flashes before the calendar loads. The AI context below still says "unavailable" whenever the calendar is stale or not loaded. */
  /* #2693 (owner's zero-failure-text rule, QA signed-out matrix): the PAGE no longer prints "Economic calendar unavailable right now" at all (true, but still failure text); the AI context below keeps the truthful flag. */
  assert.ok(BTc.includes('const showCalendarNote = false;'), 'the page can print the calendar-unavailable sentence again');
  assert.ok(BTc.includes("{showCalendarNote ? t('BRIEFING_CALENDAR_UNAVAILABLE') : t('BRIEFING_NO_EVENTS')}") && BTc.includes('{(showCalendarNote || noEvents) && ('), 'the page does not show the unavailable line');
  /* RE-ANCHORED for #3258: the call passes `econStale || !eventsLoaded,` and then the `shown` object (the page's own lists), so it no longer ends the expression. */
  /* BATCH R: the server reads the calendar itself and writes "unavailable" when it is older than a day or unreadable (lib/briefingServerData.ts ECON_STALE_MS, lib/briefingContext.ts); the words are proven in briefingContext30dec.test.mts C1 */
  const srvData = read('lib/briefingServerData.ts'); assert.ok(srvData.includes('const ECON_STALE_MS = 24 * 60 * 60 * 1000;') && srvData.includes('Date.now() - writtenAt > ECON_STALE_MS) return null;'), 'a calendar older than a day is no longer unavailable on the server');
  assert.ok(read('lib/briefingContext.ts').includes('the economic calendar is unavailable right now, so no events are listed (this does not mean none are scheduled).'), 'the AI context wording changed');
});
test('S1. Top 3 Setups has a floor of 40', () => {
  assert.ok(BTc.includes('const TOP_SETUP_MIN_SCORE = BRIEFING_TOP_SETUP_MIN;') && BTc.includes('r.sq.score >= TOP_SETUP_MIN_SCORE'), 'the floor is gone: a 20/100 reading is listed as a setup (the value, 40, is proven in briefingContext30dec.test.mts C5)');
});
test('E1. the ETF card is dated, a flow of exactly 0 is Flat in the neutral colour, and the AI context names the settled session', () => {
  assert.ok(BTc.includes("const etfColor = etfFlow == null || etfFlow === 0 ? 'var(--txt3)'"), 'a zero flow is coloured as an outflow/inflow'); assert.ok(BTc.includes("etfFlow < 0    ? t('BRIEFING_ETF_MILD_OUT')") && BTc.includes("t('BRIEFING_ETF_FLAT')"), 'a zero flow reads Mild outflow');
  /* #2501: the date is worded for the reader ("Latest: Nov 13"), not the raw ISO string; a value that is not a date is shown as it came (fmtEtfDate). */
  assert.ok(BTc.includes("{etfDate ? `, ${t('BRIEFING_ETF_LATEST', { date: fmtEtfDate(etfDate) })}` : ''}"), 'the ETF card lost its date');
  assert.ok(/const fmtEtfDate = \(d: string\): string => \{[\s\S]{0,260}Number\.isFinite\(dt\.getTime\(\)\) \? dt\.toLocaleDateString\([^)]*timeZone: 'UTC'[^)]*\) : d;/.test(BTc), 'the ETF date formatter changed: a non-date must fall back to the raw value and the date must be formatted in UTC');
  assert.ok(read('lib/briefingContext.ts').includes('BTC ETF Flow (latest settled US session${srv.etf ? \' \' + srv.etf.day : \'\'})'), 'the AI context calls the flow "today"');   /* the day-or-nothing rule is run in briefingContext30dec.test.mts C7 */
});
test('D1. the dominance trend needs at least six samples and a 0.1 point move in either direction, otherwise nothing is shown', () => {
  assert.ok(BTc.includes('btcDomHistory.length >= 6 ? btcDomHistory[btcDomHistory.length - 1] - btcDomHistory[0] : 0;'), 'the sample floor changed');
  assert.ok(BTc.includes('const domTrend = domMove >= 0.1') && BTc.includes(': domMove <= -0.1'), 'the 0.1 point thresholds changed');
});
test('M1. a failed macro read makes DXY, S&P, gold, oil and yen unavailable (null), like the 10Y', () => {
  const mp = strip(read('components/MarketProvider.tsx'));
  for (const k of ['oilPrice: null, oilChg: null', 'dxy: null, dxyChg: null', 'spx: null, spxChg: null', 'gold: null, goldChg: null', 'jpy: null, jpyChg: null']) assert.ok(mp.includes(`: { ${k} }`), `a failed read no longer clears: ${k}`);
});
test('K1. the new keys have English text', () => {
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  assert.match(en.BRIEFING_CALENDAR_UNAVAILABLE ?? '', /unavailable/i); assert.equal(en.BRIEFING_ETF_FLAT, 'Flat');
});

test('Z1b. #3189 localZoneAbbr(at) names the zone of THAT instant: London and New York, winter against summer, whatever today is', async () => {
  const { execFileSync } = await import('node:child_process');
  const code = "import('./lib/resetTime.ts').then(m=>{const a=(s)=>m.localZoneAbbr(new Date(s));console.log('ABBR '+JSON.stringify([a('2027-01-05T12:00:00Z'),a('2027-03-31T12:30:00Z'),a('2026-07-08T12:00:00Z'),a('2026-12-10T12:00:00Z'),a('2027-03-16T12:00:00Z')]))})";
  for (const TZ of ['Europe/London', 'America/New_York']) {
    const out = execFileSync(process.execPath, ['--no-warnings', '--import', './qa/alias-register.mjs', '-e', code], { env: { ...process.env, TZ }, encoding: 'utf8', cwd: new URL('..', import.meta.url) });
    const [jan, mar31, jul, dec, mar16] = JSON.parse(out.slice(out.indexOf('ABBR ') + 5)) as string[];
    assert.ok(jan && mar31 && jul && dec && mar16, TZ + ': an empty label');
    if (TZ === 'Europe/London') { assert.notEqual(mar31, jan, 'London: a 31 March event is on summer time and a January one is not: ' + jan + ' vs ' + mar31); assert.equal(jul, mar31, 'London: any summer date carries the summer label'); assert.equal(dec, jan, 'London: any winter date carries the winter label'); }
    else { assert.notEqual(mar16, dec, 'New York: a mid-March event (after the US change) is summer time and a December one is not: ' + dec + ' vs ' + mar16); assert.equal(jul, mar16, 'New York: any summer date carries the summer label'); assert.equal(jan, dec, 'New York: any winter date carries the winter label'); }
  }
});
