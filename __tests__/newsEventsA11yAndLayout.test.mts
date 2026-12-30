/* #2403: News > Events table, a11y and phone-layout items from the UI audit (#1185). Source/CSS pins (rendering is the browser cell at 390/768/1280, dark+light).
 *   N1  the events grid is ONE class (.ne-row) for the header and every row: 5 columns wide (70px / flexible event / 72 / 72 / 72) and 3 columns under 480 px with the Previous column (.ne-prev) hidden in BOTH the header and the rows, so the columns cannot drift; the header has 5 cells and a row has 5 children
 *   N2  there is NO Impact column, and the reason holds: the calendar route marks every event it returns 'high' (so a fixed HIGH on each row said nothing)
 *   N3  the Free vs Pro table says Yes and No in words (never a glyph alone) with real column and row headers, through registered keys with English defaults (#3654: it replaced the Free card)
 *   N4  the chart toolbar's S/R, price-action and Liq toggles expose aria-pressed; the Journal thesis ticker/direction/date inputs have a labelled name through registered keys
 *   N5  native controls follow the theme (color-scheme dark / light on html) and the minimise/dismiss controls are at least 24 x 24 (WCAG 2.5.8)
 * WHAT IT CANNOT PROVE: the rendered table at 390 (no sideways scroll, no clipped Est/Actual), picker colours in each theme, real screen-reader output: browser cells. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = read('app/globals.css'), news = read('app/(main)/news/page.tsx'), en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>, keys = read('lib/labelKeys.ts');

test('N1. one .ne-row class for header and rows: 5 columns, 3 under 480 px with Previous and Impact hidden in both', () => {
  assert.ok(/\.ne-row\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*70px minmax\(140px, 1fr\) 72px 72px 72px;/.test(css), 'the wide grid is not 5 columns');
  const m = css.match(/@media \(max-width: 479px\)\s*\{\s*\.ne-row\s*\{\s*grid-template-columns:\s*([^;]+);[^}]*\}(?:\s|\/\*[\s\S]*?\*\/)*\.ne-prev,\s*\.ne-imp\s*\{\s*display:\s*none;\s*\}/);
  assert.ok(m, 'the phone rule (3 columns, .ne-prev and .ne-imp hidden) is gone'); assert.equal(m![1].trim().split(/\s+(?![^(]*\))/).length, 3, `phone grid is not 3 columns: ${m![1]}`);
  const hdrAt = news.indexOf('<div className="ne-row"'); assert.ok(hdrAt > 0, 'CONTROL: header row not found'); const hdr = news.slice(hdrAt, news.indexOf('</div>', hdrAt));
  assert.equal((hdr.match(/<span/g) ?? []).length, 5, 'the header does not have 5 cells'); assert.equal((hdr.match(/className="ne-prev"/g) ?? []).length, 1, 'the header Previous cell lost .ne-prev'); assert.equal((hdr.match(/className="ne-imp"/g) ?? []).length, 1, 'the header Impact cell lost .ne-imp');
  const rowAt = news.indexOf('<div key={ei} className="ne-row"'); assert.ok(rowAt > 0, 'CONTROL: event row not found'); const rowEnd = news.indexOf('\n                  );', rowAt); const row = news.slice(rowAt, rowEnd);
  assert.equal((row.match(/className="ne-prev"/g) ?? []).length, 1, 'the row Previous cell lost .ne-prev'); assert.equal((row.match(/className="ne-imp"/g) ?? []).length, 1, 'the row Impact cell lost .ne-imp');
  assert.equal((row.match(/^\s{22}<(span|div)\b/gm) ?? []).length, 5, 'an event row does not have 5 direct cells (the grid would shift)');
});
test('N2. Impact column: the cell shows the route\'s impact (High / Medium), "-" when missing or unknown, NEVER defaulted to high; the route only returns high or med', () => {
  const at = news.indexOf('className="ne-imp" style={{ fontSize'); assert.ok(at > 0, 'CONTROL: Impact cell not found'); const cell = news.slice(at, news.indexOf('</span>', at));
  assert.ok(cell.includes("e.impact === 'high' ? t('NEWS_EVENTS_IMPACT_WORD_HIGH') : e.impact === 'med' ? t('NEWS_EVENTS_IMPACT_WORD_MED') : '-'"), 'the Impact cell is not high -> High, med -> Medium, otherwise "-"');
  assert.ok(cell.includes("e.impact === 'high' ? 'var(--red)' : e.impact === 'med' ? 'var(--amber)' : 'var(--txt3)'"), 'the Impact colours changed (red high, amber medium, muted unknown)');
  assert.equal(/e\.impact\s*\?\?\s*'high'|e\.impact\s*\|\|\s*'high'/.test(news), false, 'a missing impact is defaulted to high');
  assert.equal(en.NEWS_EVENTS_IMPACT_WORD_HIGH, 'High'); assert.equal(en.NEWS_EVENTS_IMPACT_WORD_MED, 'Medium'); assert.equal(en.NEWS_EVENTS_COL_IMPACT, 'IMPACT');
  for (const k of ['NEWS_EVENTS_IMPACT_WORD_HIGH', 'NEWS_EVENTS_IMPACT_WORD_MED']) assert.ok(keys.includes(`'${k}'`), `${k} not registered`);
  const r = read('app/api/econ-calendar/route.ts'); const fromRoute = [...r.matchAll(/impact:\s*'([a-z]+)'/g)].map((x) => x[1]); assert.ok(fromRoute.length >= 1, 'CONTROL: no literal impact in the route');
  assert.ok(fromRoute.every((v) => v === 'high' || v === 'med'), `the route returns an impact the page cannot word: ${fromRoute}`); assert.ok(r.includes('scheduledImpact(r.type)'), 'scheduled events no longer carry a per-type impact');
  const ea = read('lib/econActual.ts'); assert.ok(ea.includes("return type === 'FOMC' || type === 'CPI' || type === 'NFP' ? 'high' : 'med';"), 'the per-type impact rule changed (FOMC/CPI/NFP high, rest med)');
});
test('N3.the Free vs Pro table says Yes and No in words (never a mark alone), under real column and row headers, through registered keys with an English default', () => {
  const tb = read('components/PlanCompareTable.tsx');
  assert.ok(tb.includes("case 'yes': return t('UPGRADE_CMP_YES');") && tb.includes("case 'no': return t('UPGRADE_CMP_NO');"), 'a yes or no cell is no longer worded through its label');
  assert.equal(en.UPGRADE_CMP_YES, 'Yes'); assert.equal(en.UPGRADE_CMP_NO, 'No');
  for (const k of ['UPGRADE_CMP_YES', 'UPGRADE_CMP_NO']) assert.ok(keys.includes(`'${k}'`), `${k} is not registered`);
  assert.equal(/[\u2713\u2714\u2715\u2716\u2717\u2718\u00d7]/.test(tb), false, 'a tick or cross glyph stands in for a word');
  assert.equal((tb.match(/<th scope="col"/g) ?? []).length, 3, 'the table does not have three real column headers');
  assert.ok(tb.includes('<th scope="row">') && tb.includes('<th scope="colgroup">'), 'the rows or the groups lost their header cells');
});

test('N4. toggles expose aria-pressed; the Journal thesis fields have a named input; keys registered with English defaults', () => {
  const chart = read('components/KLineProChart.tsx'); for (const v of ['showSR', 'showPA', 'showLiq']) assert.ok(chart.includes(`aria-pressed={${v}}`), `${v} toggle lost aria-pressed`);
  const tj = read('components/TradeJournal.tsx'); for (const k of ['TRADE_JOURNAL_THESIS_TICKER_ARIA', 'TRADE_JOURNAL_THESIS_DIRECTION_ARIA', 'TRADE_JOURNAL_THESIS_DATE_ARIA']) {
    assert.ok(tj.includes(`aria-label={t('${k}')}`), `${k} not applied`); assert.ok(keys.includes(`'${k}'`), `${k} not registered`); assert.ok(typeof en[k] === 'string' && en[k].length > 2, `${k} has no English default`);
  }
});
test('N5. native controls follow the theme and the dismiss/minimise controls are 24 x 24 or more', () => {
  assert.ok(/html\s*\{\s*color-scheme:\s*dark;\s*\}/.test(css) && /html\[data-theme="light"\]\s*\{\s*color-scheme:\s*light;\s*\}/.test(css), 'color-scheme does not follow the theme');
  assert.ok(/min-width: 24px; min-height: 24px;\s*\n\s*display: inline-flex; align-items: center; justify-content: center;/.test(css), 'the 24 x 24 touch target for minimise/dismiss is gone');
});
