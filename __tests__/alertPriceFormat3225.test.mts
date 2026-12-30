/* QA: PR #3225 (first-hour bug hunt #2): the Alerts list writes a price the way the Telegram alert does. lib/alertPrice.ts holds the one formatter: from 1 up the usual grouped number, below 1 five significant digits (PEPE 0.00001234 was listed as $0, 0.0042 as $0.004).
 * F1-F2 run the REAL function (English formatting, the CI default); F3 pins that the list and the Telegram route use that one function and nothing else formats the price.
 * WHAT THIS CANNOT PROVE: other languages' separators (the function uses the visitor's own), or the Alerts page in a browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fmtAlertPrice } from '../lib/alertPrice.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('F1. small prices keep their digits: PEPE 0.00001234, 0.0042, 0.5, 0.123456789 (five significant digits), and a price of 1 or more is the grouped number', () => {
  assert.equal(fmtAlertPrice(0.00001234), '0.00001234');
  assert.equal(fmtAlertPrice(0.0042), '0.0042');
  assert.equal(fmtAlertPrice(0.5), '0.5');
  assert.equal(fmtAlertPrice(0.123456789), '0.12346');
  assert.equal(fmtAlertPrice(95000), '95,000');
  assert.equal(fmtAlertPrice(1), '1');
  assert.equal(fmtAlertPrice(1234567.5), '1,234,567.5');
  assert.equal(fmtAlertPrice(3.14159), '3.142', 'from 1 up it is the usual grouped number (three decimals), not five significant digits');
});
test('F2. the edges: zero is 0, never a blank or a dash; a price that is not a number is shown as it is, never as $0 or a thrown error', () => {
  assert.equal(fmtAlertPrice(0), '0');
  assert.equal(fmtAlertPrice(NaN), 'NaN');
  assert.equal(fmtAlertPrice(Infinity), 'Infinity');
  assert.notEqual(fmtAlertPrice(0.00001234), '0', 'the original defect: a small price listed as 0');
  assert.notEqual(fmtAlertPrice(0.0042), '0.004', 'the original defect: three decimals');
});
test('F3. the Alerts list and the Telegram alert write the price with the same function, and neither keeps a second formatter or the old toLocaleString on the target price', () => {
  const page = read('app/(main)/alerts/page.tsx'); const route = read('app/api/telegram/alert/route.ts');
  /* ROW 308 (#3767): the list shows the price in the page's language (dateLocale); the server's Telegram messages leave the locale out */
  assert.ok(page.includes("import { fmtAlertPrice } from '@/lib/alertPrice';") && page.includes('${fmtAlertPrice(Number(alert.target_price), dateLocale(locale))}'), 'the list row does not use the formatter with the page language');
  assert.ok(page.includes('${fmtAlertPrice(Number(a.target_price), dateLocale(locale))}'), 'the fired list does not use the formatter with the page language');
  assert.equal([...route.matchAll(/fmtAlertPrice\(([^)]*)\)/g)].filter((m) => m[1].includes(',')).length, 0, 'a Telegram message passes a locale to the price formatter (the server has no page language)');
  assert.ok(!/target_price[^\n]*toLocaleString/.test(page), 'the list row formats the target price with toLocaleString again');
  assert.ok(route.includes("import { fmtAlertPrice } from '@/lib/alertPrice';"), 'the Telegram route does not import the formatter');
  assert.ok(!/function fmtAlertPrice/.test(route) && !/function fmtAlertPrice/.test(page), 'a second formatter of the same name is back');
});
