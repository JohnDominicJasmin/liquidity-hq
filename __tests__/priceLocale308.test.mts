/* QA (1 Jan): the prices on screen follow the page's language, the prices sent to Telegram and the AI do not (#3778, row 308 of #3767). The real fmtAlertPrice (lib/alertPrice.ts) is imported and run; the Arena's fmtPrice and the EMA card's fmt are cut out of their files and run.
 *   B1  fmtAlertPrice(n, loc): one number grouped by the given locale from 1 up, five significant digits below 1; no locale = the runtime's default (what the server's messages use)
 *   B2  the Arena's fmtPrice(n, loc): grouping follows loc for 100 and up and 1 and up, the small-price branches are fixed-decimals whatever the locale; no loc = the runtime default
 *   B3  the EMA card's fmt(n, decimals, loc): the same for its three grouped branches; null and NaN print "-"
 *   B4  call sites: the Alerts list and the fired list pass dateLocale(locale); the Telegram route never passes a locale; the Arena header price passes it, the three market-structure lines for the AI do not; the EMA card's entry line uses nloc = dateLocale(locale), the stop and target lines for the AI do not
 * WHAT IT CANNOT PROVE: the pictures at 390/768/1280 in ko, zh, ru, ar (the browser cells), the numbers other locales print on a build with less ICU than the runner's Node. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { fmtAlertPrice } from '../lib/alertPrice.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cutFn = (src: string, head: string, what: string): string => {
  const a = src.indexOf(head); const z = src.indexOf('\n}\n', a);
  assert.ok(a >= 0 && z > a, `CONTROL: ${what} was not found`);
  return strip(src.slice(a, z + 3));
};

test('priceLocale308 B1. fmtAlertPrice: grouped by the given locale from 1 up, five significant digits below 1, the runtime default without a locale', () => {
  assert.equal(fmtAlertPrice(1234.5, 'en-US'), '1,234.5');
  assert.equal(fmtAlertPrice(0.0042, 'en-US'), '0.0042'); assert.equal(fmtAlertPrice(0.00001234, 'en-US'), '0.00001234');
  assert.equal(fmtAlertPrice(0.123456789, 'en-US'), '0.12346', 'five significant digits');
  assert.notEqual(fmtAlertPrice(1234.5, 'de-DE'), fmtAlertPrice(1234.5, 'en-US'), 'CONTROL: the runtime knows another locale, so the locale argument can show');
  for (const loc of ['de-DE', 'ko-KR', 'ru-RU', 'ar']) {
    assert.equal(fmtAlertPrice(1234.5, loc), (1234.5).toLocaleString(loc), `${loc}: a price from 1 up is grouped the way ${loc} groups it`);
    assert.equal(fmtAlertPrice(0.0042, loc), (0.0042).toLocaleString(loc, { maximumSignificantDigits: 5 }), `${loc}: a price below 1`);
  }
  assert.equal(fmtAlertPrice(1234.5), (1234.5).toLocaleString(undefined), 'no locale: the default'); assert.equal(fmtAlertPrice(0.0042), (0.0042).toLocaleString(undefined, { maximumSignificantDigits: 5 }));
  assert.equal(fmtAlertPrice(NaN, 'de-DE'), 'NaN'); assert.equal(fmtAlertPrice(Infinity), 'Infinity');
});

const arena = read('app/(main)/arena/page.tsx');
const arenaFmt = new Function(`${cutFn(arena, 'function fmtPrice(n: number, loc?: string): string {', 'the Arena fmtPrice')}\nreturn fmtPrice;`)() as (n: number, loc?: string) => string;
test('priceLocale308 B2. the Arena fmtPrice: the grouped branches follow loc, the small-price branches are the same in every locale, no loc is the default', () => {
  assert.equal(arenaFmt(12345.678, 'en-US'), '12,346'); assert.equal(arenaFmt(1234.5678, 'en-US'), '1,234.57'); assert.equal(arenaFmt(1.23456, 'en-US'), '1.235');
  assert.equal(arenaFmt(0.5, 'en-US'), '0.5000'); assert.equal(arenaFmt(0.0005, 'en-US'), '0.000500'); assert.equal(arenaFmt(0.0000038, 'en-US'), '0.00000380');
  assert.notEqual(arenaFmt(12345.678, 'de-DE'), arenaFmt(12345.678, 'en-US'), 'CONTROL: another locale prints another grouping');
  for (const loc of ['de-DE', 'ko-KR', 'ru-RU', 'ar']) {
    assert.equal(arenaFmt(12345.678, loc), (12345.678).toLocaleString(loc, { maximumFractionDigits: 0 }), `${loc}: 10,000 and up`);
    assert.equal(arenaFmt(1234.5678, loc), (1234.5678).toLocaleString(loc, { maximumFractionDigits: 2 }), `${loc}: 100 and up`);
    assert.equal(arenaFmt(1.23456, loc), (1.23456).toLocaleString(loc, { maximumFractionDigits: 3 }), `${loc}: 1 and up`);
    assert.equal(arenaFmt(0.5, loc), '0.5000', `${loc}: below 1 is fixed decimals, never localised`);
  }
  assert.equal(arenaFmt(12345.678), (12345.678).toLocaleString(undefined, { maximumFractionDigits: 0 }), 'no loc: the browser\'s own (the lines for the AI)');
});

const ema = read('components/EMASignal.tsx');
const emaFmt = new Function(`${cutFn(ema, 'function fmt(n: number | null, decimals = 2, loc?: string): string {', 'the EMA card fmt')}\nreturn fmt;`)() as (n: number | null, decimals?: number, loc?: string) => string;
test('priceLocale308 B3. the EMA card fmt: the grouped branches follow loc; null and NaN are "-"; small numbers are fixed decimals', () => {
  assert.equal(emaFmt(null), '-'); assert.equal(emaFmt(NaN), '-');
  assert.equal(emaFmt(65432.1, 2, 'en-US'), '65,432'); assert.equal(emaFmt(1234.567, 2, 'en-US'), '1,234.57');
  assert.equal(emaFmt(1.5, 2, 'en-US'), '1.500'); assert.equal(emaFmt(0.5, 2, 'en-US'), '0.500000'); assert.equal(emaFmt(0.0005, 2, 'en-US'), '0.00050000');
  assert.notEqual(emaFmt(65432.1, 2, 'de-DE'), emaFmt(65432.1, 2, 'en-US'), 'CONTROL: another locale prints another grouping');
  for (const loc of ['de-DE', 'ko-KR', 'ru-RU']) {
    assert.equal(emaFmt(65432.1, 2, loc), (65432.1).toLocaleString(loc, { maximumFractionDigits: 0 }), `${loc}: 10,000 and up`);
    assert.equal(emaFmt(1234.567, 2, loc), (1234.567).toLocaleString(loc, { maximumFractionDigits: 2 }), `${loc}: 100 and up`);
    assert.equal(emaFmt(0.5, 2, loc), '0.500000', `${loc}: below 1 is never localised`);
  }
});

test('priceLocale308 B4. call sites: the list rows and the Arena header follow the page language; the Telegram messages and the AI lines leave the locale out', () => {
  const alerts = read('app/(main)/alerts/page.tsx');
  assert.equal(alerts.split('fmtAlertPrice(').length - 1, 2, 'CONTROL: the Alerts page formats a price in two places (the list and the fired list)');
  assert.ok(alerts.includes('${fmtAlertPrice(Number(alert.target_price), dateLocale(locale))}') && alerts.includes('${fmtAlertPrice(Number(a.target_price), dateLocale(locale))}'), 'a list price on the Alerts page does not follow the page language');
  const route = read('app/api/telegram/alert/route.ts');
  const routeCalls = [...route.matchAll(/fmtAlertPrice\(([^)]*)\)/g)];
  assert.ok(routeCalls.length >= 5, `CONTROL: the Telegram route formats prices (found ${routeCalls.length})`);
  assert.equal(routeCalls.filter((m) => m[1].includes(',')).length, 0, 'a Telegram message passes a locale: the server has no page language');
  assert.ok(arena.includes('<ChartHeadPrice coin={selectedCoin} price={d0.price} locale={dateLocale(locale)} />') && arena.includes('const p = useChartPrice(coin, price);') && arena.includes('text={fmtPrice(p, locale)}'), 'the Arena header price does not follow the page language (1 Jan 2027, #3794: it goes through ChartHeadPrice, which takes the page\'s locale)');
  for (const needle of ['@ ${currencyPrefix(selectedCoin)}${fmtPrice(le.price)}', 'SH ${currencyPrefix(selectedCoin)}${fmtPrice(ms.lastSwingHigh)}', 'SL ${currencyPrefix(selectedCoin)}${fmtPrice(ms.lastSwingLow)}']) assert.ok(arena.includes(needle), `the AI line ${needle} was changed (it must stay without a locale)`);
  assert.ok(ema.includes('const nloc = dateLocale(locale);'), 'the EMA card has no page-language locale');
  assert.ok(ema.includes("t('EMA_SIGNAL_ENTRY_LINE', { price: `${currencyPrefix(coin)}${fmt(signal.ema20_4h, 2, nloc)}` })"), 'the entry line on screen does not use nloc');
  assert.ok(ema.includes('sl: `${currencyPrefix(coin)}${fmt(signal.sl)}`, tp: `${currencyPrefix(coin)}${fmt(signal.tp)}`'), 'the stop and target of the AI prompt must stay without a locale');
});
