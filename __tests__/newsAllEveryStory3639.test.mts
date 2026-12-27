/* QA, #3639 (row 210): on /news, the All tab shows every story the page has and "Stories loaded" counts that same list. The page's own expressions are cut out of the source and run on tables.
 *   A1 allItems: every alert plus every war/politics story (geoEvents) that NO alert carries (the first-50-characters headline key, against ALL alerts, not only the catalysts), newest first; a story is never there twice
 *   A2 the count and the empty test read that same list: NEWS_ALERT_COUNT2 gets allItems.length; isEmpty for All reads allItems.length
 *   A3 GeoCard is one component at module level (not declared inside NewsPage), and Top stories still renders extraGeo through it
 *   A4 a failed alert read with geo stories present: All shows NEWS_FEED_FAILED and the retry button above the cards; with nothing to show the empty branch carries it as before
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const page = readFileSync(new URL('../app/(main)/news/page.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const must = (s: string, re: RegExp, what: string) => { const m = re.exec(s); assert.ok(m, `CONTROL: ${what} not found`); return m!; };

type Alert = { headline: string; ts: number; type: string }; type Geo = { headline: string; ts: number };
function allOf(alerts: Alert[], geoEvents: Geo[]) {
  const keys = must(page, /(const anyAlertKeys = new Set\(alerts\.map\(a => a\.headline\.slice\(0, 50\)\)\);\n\s*const allGeo = geoEvents\.filter\(g => !anyAlertKeys\.has\(g\.headline\.slice\(0, 50\)\)\);)/, 'the geo filter')[1];
  const list = must(page, /(const allItems: AllItem\[\] = \[[\s\S]*?\]\.sort\(\(x, y\) => y\.ts - x\.ts\);)/, 'the allItems list')[1];
  const js = strip(`function build(alerts: unknown[], geoEvents: unknown[]) {\n${keys}\n${list}\nreturn allItems;\n}`);
  return (new Function(`${js}\nreturn build;`)() as (a: Alert[], g: Geo[]) => Array<{ kind: string; ts: number; a?: Alert; g?: Geo }>)(alerts, geoEvents);
}
const al = (h: string, ts: number, type = 'purple'): Alert => ({ headline: h, ts, type }); const ge = (h: string, ts: number): Geo => ({ headline: h, ts });

test('A1. All is every alert plus every geo story no alert carries, newest first, never twice', () => {
  const alerts = [al('Bitcoin ETF flows turn positive for the third day in a row', 1000), al('Whale moves 5,000 BTC to an exchange wallet', 3000, 'red')];
  const geo = [ge('Ceasefire talks resume after overnight strikes on the capital', 2000), ge('Sanctions package agreed by finance ministers on Friday', 4000)];
  const all = allOf(alerts, geo);
  assert.deepEqual(all.map((x) => x.ts), [4000, 3000, 2000, 1000], 'newest first, alerts and geo stories mixed'); assert.deepEqual(all.map((x) => x.kind), ['geo', 'alert', 'geo', 'alert']);
  // a geo story an alert already carries: against ANY alert (a purple one too), the first 50 characters decide
  const dupHeadline = 'Sanctions package agreed by finance ministers on Friday';
  const withDup = allOf([...alerts, al(dupHeadline, 5000, 'purple')], geo); assert.equal(withDup.filter((x) => x.kind === 'geo' && x.g!.headline === dupHeadline).length, 0, 'the alert (a crypto one too) already carries it: not added a second time');
  assert.equal(withDup.length, 4, 'two alerts + one alert twin + the one remaining geo story');
  const sameStart = allOf([al('Sanctions package agreed by finance ministers on Friday and Saturday, officials said', 10)], [ge('Sanctions package agreed by finance ministers on Friday and more', 20)]); assert.equal(sameStart.length, 1, 'the same first 50 characters is the same story (the key Top stories uses)');
  assert.equal(allOf([], []).length, 0); assert.equal(allOf([], geo).length, 2, 'geo only: both stories, All is not empty'); assert.equal(allOf(alerts, []).length, 2, 'alerts only: unchanged');
});

test('A2. the count and the empty test read the same list', () => {
  must(page, /const storyCount = allItems\.length;/, 'the count'); must(page, /t\('NEWS_ALERT_COUNT2', \{ count: storyCount \}\)/, 'the label gets that count');
  must(page, /\(tab === 'all' \? allItems\.length : tabContent\[tab as Exclude<Tab,'events'\|'breaking'>\]\.length\) === 0/, 'isEmpty reads allItems for All');
  assert.equal(/NEWS_ALERT_COUNT2', \{ count: alerts\.length/.test(page), false, 'the count is not the alert count any more');
});

test('A3. GeoCard is one component at module level, used by Top stories and All', () => {
  const geoAt = page.indexOf('function GeoCard('), pageAt = page.indexOf('export default function NewsPage'); assert.ok(geoAt > 0 && pageAt > 0, 'CONTROL: both declarations found');
  assert.ok(geoAt < pageAt, 'GeoCard is declared before (outside) NewsPage'); assert.equal((page.match(/function GeoCard\(/g) ?? []).length, 1, 'declared once');
  must(page, /\{extraGeo\.map\(\(g, i\) => <GeoCard key=\{i\} g=\{g\} nowMs=\{nowMs\} \/>\)\}/, 'Top stories renders extraGeo through GeoCard'); must(page, /<GeoCard key=\{`geo-\$\{it\.g\.ts\}-\$\{it\.g\.headline\.slice\(0, 50\)\}`\} g=\{it\.g\} nowMs=\{nowMs\} \/>/, 'All renders its geo stories through GeoCard with a stable key');
});

test('A4. a failed alert read with geo stories present keeps the failure line and Try again above the cards', () => {
  const cond = must(page, /\{(tab === 'all' && !isEmpty && alertsFailed && !alertsLoaded) && \(\n\s*<div className="nfeed-empty">[\s\S]*?NEWS_FEED_FAILED[\s\S]*?data-testid="news-feed-retry" onClick=\{retryNews\}/, 'the failure line above the list')[1];
  const shows = (v: Record<string, unknown>) => new Function('tab', 'isEmpty', 'alertsFailed', 'alertsLoaded', `return ${cond};`)(v.tab, v.isEmpty, v.alertsFailed, v.alertsLoaded) as boolean;
  assert.equal(shows({ tab: 'all', isEmpty: false, alertsFailed: true, alertsLoaded: false }), true, 'geo stories shown and the alert read failed: the line is there');
  assert.equal(shows({ tab: 'all', isEmpty: true, alertsFailed: true, alertsLoaded: false }), false, 'nothing to show: the empty branch carries it (not twice)');
  assert.equal(shows({ tab: 'all', isEmpty: false, alertsFailed: false, alertsLoaded: true }), false, 'a good read: no line'); assert.equal(shows({ tab: 'all', isEmpty: false, alertsFailed: true, alertsLoaded: true }), false, 'a later failed refresh after alerts arrived: the alerts are shown, no line');
  assert.equal(shows({ tab: 'geo', isEmpty: false, alertsFailed: true, alertsLoaded: false }), false, 'only the All tab');
  assert.ok(page.indexOf(cond) < page.indexOf('allItems.map((it, i)'), 'the line comes before the cards');
});
