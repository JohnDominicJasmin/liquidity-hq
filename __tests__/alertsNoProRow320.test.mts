/* QA (1 Jan): the Alerts page for an account without Pro (#3778, row 320 of #3767): the saved alerts keep their one action (Delete) at the row's right end on the phone, the Delete button is a 44 x 44 target, and the two blocks above the list sit 12 px apart. The stylesheet is read and its rules are parsed (not matched as text); the page is read for the class names and margins.
 *   M1  below 768 px: .ax-row wraps (row-gap 6) and .ax-row-main takes the full line, as before; .ax-row.ax-row-single does NOT wrap and its main part is flex 1 1 auto; the single-row rules are more specific than the base ones and come after them, inside the same 767 px block
 *   M2  .ax-row-single .tj-del-btn is 44 x 44; the base .tj-edit-btn / .tj-del-btn stay 40 x 40 (the other pages' lists do not change)
 *   M3  the page: only the saved, read-only rows (price-alerts-saved-locked) carry ax-row-single; the Pro rows (with Edit and Delete) keep the plain ax-row and so keep wrapping on the phone
 *   M4  spacing: the Telegram LockedFeatureCard sits in a wrapper with marginTop 12 and the "saved alerts are kept" line has marginTop 12; the saved list keeps its 10
 * WHAT IT CANNOT PROVE: the layout at 390/768/1280 in dark and light, with long alert notes (the browser cells). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const CSS = read('app/globals.css');

/** the declarations of every rule in a stretch of CSS (no nesting inside), keyed by the selector text, in order */
function parse(body: string): Array<{ sel: string; decl: Record<string, string> }> {
  const out: Array<{ sel: string; decl: Record<string, string> }> = [];
  for (const m of body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decl: Record<string, string> = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim(); }
    out.push({ sel: m[1].trim().replace(/\s+/g, ' '), decl });
  }
  return out;
}
function blockAt(open: number): string {   /* the text between the braces of the block whose '{' is at `open` */
  let depth = 0;
  for (let i = open; i < CSS.length; i++) { if (CSS[i] === '{') depth++; else if (CSS[i] === '}') { depth--; if (depth === 0) return CSS.slice(open + 1, i); } }
  throw new Error('CONTROL: an unclosed block in globals.css');
}
const anchor = CSS.indexOf('.ax-row { flex-wrap: wrap; row-gap: 6px; }'); assert.ok(anchor > 0, 'CONTROL: the phone rules of .ax-row were not found');
const mediaStart = CSS.lastIndexOf('@media', anchor); const mediaOpen = CSS.indexOf('{', mediaStart);
const mediaHead = CSS.slice(mediaStart, mediaOpen).trim(); const media = parse(blockAt(mediaOpen));
const decl = (sel: string) => media.find((r) => r.sel === sel)?.decl;
const at = (sel: string) => media.findIndex((r) => r.sel === sel);

test('alertsNoProRow320 M1. below 768 px the plain row wraps and the single-action row does not; the single rules are more specific and later', () => {
  assert.equal(mediaHead, '@media (max-width: 767px)', 'the block is the phone block');
  assert.deepEqual(decl('.ax-row'), { 'flex-wrap': 'wrap', 'row-gap': '6px' }, 'the plain row still wraps');
  assert.deepEqual(decl('.ax-row-main'), { flex: '1 1 100%' }, 'the main part still takes the full line in a plain row');
  assert.deepEqual(decl('.ax-row.ax-row-single'), { 'flex-wrap': 'nowrap' }, 'the single-action row must not wrap');
  assert.deepEqual(decl('.ax-row.ax-row-single .ax-row-main'), { flex: '1 1 auto' }, 'its main part shares the line with the button');
  assert.ok(at('.ax-row.ax-row-single') > at('.ax-row') && at('.ax-row.ax-row-single .ax-row-main') > at('.ax-row-main'), 'the single rules come after the base ones');
  const classes = (sel: string) => sel.split('.').length - 1;
  assert.ok(classes('.ax-row.ax-row-single') > classes('.ax-row') && classes('.ax-row.ax-row-single .ax-row-main') > classes('.ax-row-main'), 'the single rules are more specific, so they win whatever the order');
});

test('alertsNoProRow320 M2. the single-action Delete is 44 x 44; the other lists keep 40 x 40', () => {
  const start = CSS.indexOf('.tj-edit-btn, .tj-del-btn {'); const stop = CSS.indexOf('.tjx-meta {', start); assert.ok(start > 0 && stop > start, 'CONTROL: the button rules were not found');
  const all = parse(CSS.slice(start, stop));
  const base = all.find((r) => r.sel === '.tj-edit-btn, .tj-del-btn'); const single = all.find((r) => r.sel === '.ax-row-single .tj-del-btn');
  assert.ok(base && single, 'CONTROL: the base and the single-action button rules were found together');
  assert.equal(base!.decl.width, '40px'); assert.equal(base!.decl.height, '40px');
  assert.equal(single!.decl.width, '44px'); assert.equal(single!.decl.height, '44px');
  assert.ok(all.indexOf(single!) > all.indexOf(base!), 'the single rule comes after the base one');
  assert.equal(CSS.split('.ax-row-single .tj-del-btn').length - 1, 1, 'one rule for it, not a second one that changes the size again');
});

test('alertsNoProRow320 M3. only the saved read-only rows are single-action; the Pro rows keep the plain row', () => {
  const page = read('app/(main)/alerts/page.tsx');
  assert.equal(page.split('ax-row-single').length - 1, 1, 'ax-row-single is written once: on the saved rows');
  const locked = page.indexOf('data-testid="price-alerts-saved-locked"'); assert.ok(locked > 0, 'CONTROL: the saved read-only list was not found');
  const lockedEnd = page.indexOf('<DialogShell', locked); const lockedList = page.slice(locked, lockedEnd);
  assert.ok(lockedList.includes('<div key={alert.id} className="ax-row ax-row-single">'), 'the saved rows are not single-action rows');
  assert.ok(lockedList.includes('data-testid="price-alert-locked-delete"') && lockedList.includes('className="tj-del-btn"'), 'the saved row\'s one action is the Delete button');
  assert.equal(lockedList.includes('price-alert-edit-open'), false, 'no Edit without Pro');
  const pro = page.indexOf('<div key={alert.id} className="ax-row">'); assert.ok(pro > lockedEnd, 'CONTROL: the Pro rows follow');
  const proRow = page.slice(pro, page.indexOf('</div>\n              ))}', pro));
  assert.ok(proRow.includes('data-testid="price-alert-edit-open"') && proRow.includes('className="tj-del-btn"'), 'a Pro row has Edit and Delete (two actions)');
  assert.equal(proRow.includes('ax-row-single'), false, 'a Pro row must keep wrapping on the phone');
});

test('alertsNoProRow320 M4. spacing: 12 px above the Telegram lock card and the saved-alerts line, 10 px above the saved list', () => {
  const page = read('app/(main)/alerts/page.tsx');
  const card = page.indexOf("title={t('ALERTS_CONNECT_TELEGRAM_TITLE')}\n            description={t('ALERTS_LOCKED_FEATURE_DESC')}"); assert.ok(card > 0, 'CONTROL: the Telegram lock card was not found');
  const open = page.lastIndexOf('<div style={{ marginTop: 12 }}>', card); const lock = page.lastIndexOf('<LockedFeatureCard', card);
  assert.ok(open > 0 && lock > open && card > lock, 'the Telegram lock card is not inside a wrapper with marginTop 12'); assert.ok(page.indexOf('</div>', card) > card && page.slice(card, page.indexOf('</div>', card)).includes('onUnlock='), 'the wrapper closes right after the card');
  assert.ok(page.includes('<p className="ax-small" data-testid="price-alerts-paused" style={{ marginTop: 12 }}>'), 'the saved-alerts line has no 12 px margin');
  assert.ok(page.includes('<div className="ax-rows" data-testid="price-alerts-saved-locked" style={{ marginTop: 10 }}>'), 'the saved list lost its 10 px margin');
});
