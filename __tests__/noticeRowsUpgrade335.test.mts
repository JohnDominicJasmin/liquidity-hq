/* QA (1 Jan): the top notice rows and the /upgrade page (#3778, rows 335-336 and the owner's orders of 31 Dec, items 2 and 5). The functions are cut out of the source and RUN; the CSS height rules are read from app/globals.css and calculated.
 *   N1  components/NoticeRows.tsx: writes --notice-h on <html> as whole pixels rounded up, only when the height changed, again when the row changes size, '0px' when it goes away, nothing when it has no element
 *   N2  wiring: the wrapper holds the payment-failed row and then the trial row, in AppShell; it is empty (no room, no gap) when no row shows; :root starts at 0px
 *   N3  the Arena canvas height (981 px and up, 641 to 980, 640 and down): with no row the height is exactly what it was without the term; with a row it is shorter by the row, inside the clamp and at the floor
 *   N4  the notice text: two lines from 641 px, three lines at 640 px and below (the no-trial notice needs three on a phone)
 *   N5  TrialBanner returns nothing on /upgrade and the rows on every other page; the four rows are all inside it; the payment-failed row is not and has no path check
 *   N6  /upgrade: the new-account line (signed out only, never in the launching-soon branch), the renewal note, the tax note after it, the purchase note, the keys used
 *   N7  the Refund Policy: no-refunds, then cancellation, then the EU withdrawal section; both "below" sentences point at sections that are below
 * WHAT IT CANNOT PROVE: the pictures (the chart fits a 1440 x 864 window with a row showing, a closing row gives the height back in the same frame, 390/768/1280 light and dark); that a browser lays the rows out at the height the observer reports. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const CSS = read('app/globals.css');

test('noticeRowsUpgrade335 N1. NoticeRows writes the height of its rows to --notice-h: ceil, only on change, back to 0px on unmount', () => {
  const src = read('components/NoticeRows.tsx');
  /* ROW 348: the first layout effect calls measure() and release() (and measure remembers the height), so the code run is everything from the height ref to the end of that effect */
  const first = src.indexOf('useLayoutEffect(() => {'), a = src.indexOf('const lastH = useRef(-1);'), b = src.indexOf('}, []);', first);
  assert.ok(first >= 0 && a >= 0 && a < first && b > first, 'CONTROL: the height ref and the layout effect were not found');
  const code = stripTypeScriptTypes(src.slice(a, b + '}, []);'.length));
  type Writes = Array<[string, string]>;
  function mount(height: number | null) {
    const writes: Writes = []; let cleanup: (() => void) | undefined = undefined; let observed = 0, disconnected = 0; const callbacks: Array<() => void> = [];
    const box = { h: height };
    class FakeObserver { constructor(cb: () => void) { callbacks.push(cb); } observe() { observed++; } disconnect() { disconnected++; } }
    const attrs = new Set<string>();   /* the attributes the head script may have set on <html>: none here (the room is not held) */
    const document = { documentElement: { style: { setProperty: (k: string, v: string) => { writes.push([k, v]); }, removeProperty: () => undefined }, hasAttribute: (k: string) => attrs.has(k), removeAttribute: (k: string) => { attrs.delete(k); } } };
    const window = { localStorage: { setItem: () => undefined, removeItem: () => undefined }, innerWidth: 360 };
    const memo = { current: { decided: true, uid: 'acct_a', locale: 'en', skipped: false } };
    const ref = { current: height === null ? null : { getBoundingClientRect: () => ({ height: box.h }) } };
    new Function('useLayoutEffect', 'useRef', 'ref', 'document', 'window', 'ResizeObserver', 'setTimeout', 'clearTimeout', 'memo', 'NOTICE_HOLD_KEY', 'NOTICE_HOLD_MAX_MS', code)((fn: () => unknown) => { const r = fn(); cleanup = typeof r === 'function' ? (r as () => void) : undefined; }, (v: unknown) => ({ current: v }), ref, document, window, FakeObserver, () => 1, () => undefined, memo, 'lhq_notice_hold', 5000);
    return { writes, box, callbacks, observed: () => observed, disconnected: () => disconnected, unmount: () => { if (cleanup) cleanup(); } };
  }
  const m = mount(43.2);
  assert.deepEqual(m.writes, [['--notice-h', '44px']], 'the first height is written before paint, rounded UP to whole pixels');
  assert.equal(m.observed(), 1, 'the rows are observed');
  m.callbacks[0](); assert.equal(m.writes.length, 1, 'the same height is not written again');
  m.box.h = 43.9; m.callbacks[0](); assert.equal(m.writes.length, 1, 'a change inside the same whole pixel is not written again');
  m.box.h = 88.5; m.callbacks[0](); assert.deepEqual(m.writes[1], ['--notice-h', '89px'], 'a row that wraps to more lines writes the new height');
  m.box.h = 0; m.callbacks[0](); assert.deepEqual(m.writes[2], ['--notice-h', '0px'], 'a closed row gives its height back');
  m.unmount(); assert.deepEqual(m.writes[3], ['--notice-h', '0px'], 'leaving the page writes 0px'); assert.equal(m.disconnected(), 1, 'the observer is disconnected');
  const empty = mount(0); assert.deepEqual(empty.writes, [['--notice-h', '0px']], 'with no row the first write is 0px, not nothing and not a stale height');
  const none = mount(null); assert.deepEqual(none.writes, [], 'with no element nothing is written'); assert.equal(none.observed(), 0);
  assert.ok(/return <div ref=\{ref\} className="notice-rows">\{children\}<\/div>;/.test(src), 'the wrapper is .notice-rows around its children');
});

test('noticeRowsUpgrade335 N2. AppShell wraps the payment-failed row then the trial row; the wrapper is empty when no row shows; :root starts at 0px', () => {
  const shell = read('components/AppShell.tsx');
  assert.ok(/<NoticeRows>\s*<PaymentFailedBanner \/>\s*<TrialBanner \/>\s*<\/NoticeRows>/.test(shell), 'the two banners are not inside NoticeRows in that order');
  assert.ok(shell.includes("import NoticeRows from '@/components/NoticeRows';"), 'NoticeRows is not imported');
  assert.equal(shell.split('<PaymentFailedBanner />').length - 1, 1, 'the payment-failed row is drawn once'); assert.equal(shell.split('<TrialBanner />').length - 1, 1, 'the trial row is drawn once');
  assert.ok(/\n\.notice-rows:empty \{ display: none; \}/.test(CSS), 'an empty wrapper must take no room (display: none)');
  const i = CSS.indexOf('--notice-h: 0px;'); assert.ok(i > 0 && CSS.indexOf('--notice-h: 0px;', i + 1) < 0, 'CONTROL: --notice-h is declared once');
  const root = CSS.lastIndexOf(':root {', i); assert.ok(root >= 0 && !CSS.slice(root, i).includes('}'), '--notice-h: 0px is not declared inside :root');
  assert.equal(CSS.split('var(--notice-h)').length - 1, 5, 'the variable is used in the three canvas rules and nowhere else (2 + 1 + 2 uses)');
});

/* A CSS length expression (px, vh, svh, calc, clamp, max, min, var) calculated for a window height, so the three canvas rules are tested as numbers and not as text. */
function height(expr: string, vh: number, ticker: number, notice: number): number {
  const js = expr.replace(/var\(--ticker-h\)/g, String(ticker)).replace(/var\(--notice-h\)/g, String(notice)).replace(/calc\(/g, '(')
    .replace(/(\d+(?:\.\d+)?)s?vh/g, (_m, n: string) => `(${n}*${vh}/100)`).replace(/(\d+(?:\.\d+)?)px/g, '$1');
  const clamp = (lo: number, v: number, hi: number) => Math.min(Math.max(v, lo), hi);
  return new Function('clamp', 'max', 'min', `return ${js};`)(clamp, Math.max, Math.min) as number;
}
const near = (a: number, b: number, why: string) => assert.ok(Math.abs(a - b) < 1e-6, `${why}: ${a} vs ${b}`);

test('noticeRowsUpgrade335 N3. the Arena canvas height takes the notice off inside the clamp and at the floor; with no row it is what it was', () => {
  const rule = (media: string, sel: string) => { const m = new RegExp(`@media \\(${media}\\) \\{\\n  ${sel.replace(/[.]/g, '\\.')} \\{ height: (.+?); \\}`).exec(CSS); assert.ok(m, `CONTROL: no ${sel} height rule directly inside @media (${media})`); return m![1]; };
  const wide = rule('min-width: 981px', '.arena-ws .klc-canvas'), tablet = rule('max-width: 980px', '.arena-term-wrap .klc-canvas'), phone = rule('max-width: 640px', '.arena-term-wrap .klc-canvas');
  assert.equal(wide, 'max(clamp(260px, calc(100vh - 620px - var(--ticker-h) - var(--notice-h)), 520px), calc(40vh - var(--notice-h)))');
  assert.equal(tablet, 'clamp(288px, calc(100svh - 482px - var(--notice-h)), 468px)');
  assert.equal(phone, 'max(clamp(208px, calc(100svh - 552px - var(--notice-h)), 328px), calc(45svh - var(--notice-h)))');
  for (const [name, expr] of [['981+', wide], ['641-980', tablet], ['640-', phone]] as const) {
    const without = expr.replace(/ - var\(--notice-h\)/g, '');
    assert.ok(!without.includes('--notice-h'), `${name}: CONTROL, the variable was removed`);
    let shorter = 0;
    for (let vh = 600; vh <= 1400; vh += 50) {
      const base = height(expr, vh, 40, 0);
      near(base, height(without, vh, 40, 0), `${name} at ${vh}: with no row the height is what it was without the term`);
      let last = base;
      for (const n of [24, 44, 88, 132]) {
        const h = height(expr, vh, 40, n);
        assert.ok(h <= last + 1e-9, `${name} at ${vh}: a taller row (${n}) must never make the chart taller`); assert.ok(h >= base - n - 1e-9, `${name} at ${vh}: the chart gives up at most the row's own height`);
        if (h < base - 1e-9) shorter++; last = h;
      }
    }
    assert.ok(shorter >= 10, `${name}: a row must shorten the chart in many windows (${shorter})`);
  }
  /* the three places the term matters: the floor binds (1440 x 864 on a desktop, a 390 x 844 phone), and the clamp binds (a tall desktop) */
  near(height(wide, 864, 40, 0), 345.6, '981+ at 864, no row: the 40vh floor'); near(height(wide, 864, 40, 44), 301.6, '981+ at 864, 44 px row: the floor minus the row');
  near(height(wide, 1200, 40, 0), 520, '981+ at 1200, no row: the clamp top'); near(height(wide, 1200, 40, 44), 496, '981+ at 1200, 44 px row: inside the clamp');
  near(height(tablet, 864, 0, 0), 382, '641-980 at 864, no row'); near(height(tablet, 864, 0, 44), 338, '641-980 at 864, 44 px row');
  near(height(phone, 844, 0, 0), 379.8, '640- at 844, no row: the 45svh floor'); near(height(phone, 844, 0, 44), 335.8, '640- at 844, 44 px row');
});

test('noticeRowsUpgrade335 N4. the notice text is two lines from 641 px and three lines at 640 px and below', () => {
  const base = /\n\.notice-row-text \{([^}]*)\}/.exec(CSS); assert.ok(base, 'CONTROL: the .notice-row-text rule was not found');
  const baseClamp = /-webkit-line-clamp: (\d+);/.exec(base![1]); assert.ok(baseClamp, 'the base rule has no line clamp');
  const phoneRules = [...CSS.matchAll(/\n@media \(max-width: (\d+)px\) \{ \.notice-row-text \{ -webkit-line-clamp: (\d+); \} \}/g)];
  assert.equal(phoneRules.length, 1, 'exactly one narrow-screen rule for the notice text');
  assert.ok(phoneRules[0].index! > base!.index!, 'the narrow-screen rule must come after the base rule or it loses');
  const lines = (width: number) => (width <= Number(phoneRules[0][1]) ? Number(phoneRules[0][2]) : Number(baseClamp![1]));
  for (const w of [320, 360, 390, 430, 640]) assert.equal(lines(w), 3, `${w} px`);
  for (const w of [641, 768, 1024, 1280, 1920]) assert.equal(lines(w), 2, `${w} px`);
  assert.ok(base![1].includes('display: -webkit-box') && base![1].includes('overflow: hidden'), 'the clamp needs the box display and hidden overflow');
  assert.ok(/@media \(min-width: 641px\) \{ \.notice-row \{ font-size: 0\.875rem; padding-inline-start: 18px; \} \}/.test(CSS), 'the wide-screen size of the row did not move');
  /* the no-trial notice uses the same text class, with the owner's words */
  const nt = read('components/NoTrialNotice.tsx'); assert.ok(nt.includes("t('NO_TRIAL_NOTICE')") && nt.includes('notice-row-text'), 'the no-trial notice is drawn with .notice-row-text and NO_TRIAL_NOTICE');
});

test('noticeRowsUpgrade335 N5. TrialBanner returns nothing on /upgrade; the four rows are in it; the payment-failed row is not and has no path check', () => {
  const src = read('components/TrialBanner.tsx');
  const head = 'export default function TrialBanner() {';
  const a = src.indexOf(head), b = src.indexOf('  return (\n    <>', a); assert.ok(a >= 0 && b > a, 'CONTROL: the TrialBanner function was not found');
  const code = `function TrialBanner() {${src.slice(a + head.length, b)}\n  return 'rows';\n}`;
  const shown = (pathname: string | null) => new Function('usePathname', `${code}\nreturn TrialBanner();`)(() => pathname) as string | null;
  assert.equal(shown('/upgrade'), null, '/upgrade must show no trial, ended-trial, ended-paid or no-trial row');
  for (const p of ['/', '/arena', '/settings', '/dashboard', '/markets', '/pricing', null]) assert.equal(shown(p), 'rows', String(p));
  const jsx = src.slice(b, src.indexOf('\n  );\n}', b)); const order = ['<TrialEndedNotice />', '<PaidEndedNotice />', '<NoTrialNotice />', '<TrialCountdown />'].map((s) => jsx.indexOf(s));
  assert.ok(order.every((i, n) => i >= 0 && (n === 0 || i > order[n - 1])), `the four rows are not all drawn after the guard, in order: ${order.join(',')}`);
  assert.ok(src.includes("import { usePathname } from 'next/navigation';"), 'usePathname is imported');
  const failed = read('components/PaymentFailedBanner.tsx'); assert.ok(!/usePathname|pathname|'\/upgrade'/.test(failed), 'the payment-failed row must not look at the path: it still shows on /upgrade');
  assert.ok(/export default function PaymentFailedBanner\(\)/.test(failed), 'CONTROL: the payment-failed component was found');
  const shell = read('components/AppShell.tsx'); assert.ok(!/TrialBanner[^\n]*PaymentFailedBanner|<TrialBanner>[\s\S]*<PaymentFailedBanner/.test(shell), 'the payment-failed row is not a child of the trial banner');
});

test('noticeRowsUpgrade335 N6. /upgrade: the new-account line, the renewal note, the tax note after it, the purchase note', () => {
  const page = read('app/(main)/upgrade/page.tsx');
  const id = 'data-testid="upgrade-new-account-trial"';
  assert.equal(page.split(id).length - 1, 1, 'the new-account line is drawn once');
  const m = /\{(!loading && !user) && <p data-testid="upgrade-new-account-trial"[^\n]*\{t\('UPGRADE_GATE_TRIAL_LINE', \{ days: String\(TRIAL_DAYS\) \}\)\}<\/p>\}/.exec(page); assert.ok(m, 'the line is not "!loading && !user" with UPGRADE_GATE_TRIAL_LINE');
  const shows = (loading: boolean, user: unknown) => new Function('loading', 'user', `return ${m![1]};`)(loading, user) as boolean;
  assert.equal(shows(false, null), true, 'a signed-out visitor, sign-in read: the line'); assert.equal(shows(true, null), false, 'not while the sign-in is still being read');
  assert.equal(shows(false, { id: 'u_1' }), false, 'a signed-in account (it has its trial, had it, has Pro or got none) never sees it'); assert.equal(shows(true, { id: 'u_1' }), false);
  const soon = page.indexOf('data-testid="upgrade-coming-soon"'), offer = page.indexOf('<UpgradeOffer'), line = page.indexOf(id);
  assert.ok(soon > 0 && offer > soon && line > offer, 'the line is under the plans, after the launching-soon block');
  assert.ok(page.slice(soon, line).includes(') : ('), 'the line is in the other branch, never inside the launching-soon block');
  assert.equal(page.split('UPGRADE_GATE_TRIAL_LINE').length - 1, 1, 'the key is used once on this page');
  assert.equal(EN.UPGRADE_GATE_TRIAL_LINE, 'Your first account comes with {days} days of Pro free, no card required.');   // the live key (the new-account key was dropped)
  /* the notes before the pay form */
  assert.ok(page.includes("const RENEWAL_NOTE = { monthly: 'UPGRADE_RENEWAL_NOTE_MONTHLY', annual: 'UPGRADE_RENEWAL_NOTE_ANNUAL' } as const;"), 'the renewal note is chosen by period');
  const ren = page.indexOf('data-testid="checkout-method-renewal-note"'), tax = page.indexOf('data-testid="checkout-method-tax-note"'), form = page.indexOf(".gchat-fab{display:none !important}");
  assert.ok(ren > 0 && tax > ren && form > tax, `the tax note must follow the renewal note and both come before the pay form (${ren}, ${tax}, ${form})`);
  assert.equal(page.split("t('UPGRADE_CHECKOUT_TAX_NOTE')").length - 1, 1, 'the tax note is drawn once');
  assert.ok(/data-testid="checkout-method-renewal-note"[^\n]*\n\s*\{t\(RENEWAL_NOTE\[selectedPlan\], \{ price: usd\(choice \? choice\.usd : \(quote\[selectedPlan\]\?\.usd \?\? 0\)\) \}\)\}/.test(page), 'the renewal note names the price of the plan that is opening');
  const purchase = /const purchaseTerms = \(([\s\S]*?)\n  \);/.exec(page); assert.ok(purchase, 'CONTROL: purchaseTerms was not found'); assert.ok(purchase![1].includes("{t('UPGRADE_PURCHASE_TERMS_NOTE')}"), 'the purchase note is in the terms block');
  assert.ok(/\{!nothingToSell && <div[^\n]*>\{purchaseTerms\}<\/div>\}/.test(page), 'the purchase note is drawn only when something can be bought');
  /* what a buyer reads: the renewal sentence has the price, the tax sentence does not promise a number */
  assert.ok(EN.UPGRADE_RENEWAL_NOTE_MONTHLY.replace('{price}', '$X').startsWith('Renews every month at $X until you cancel.')); assert.ok(!/\d/.test(EN.UPGRADE_CHECKOUT_TAX_NOTE), 'the tax note quotes no amount');
});

test('noticeRowsUpgrade335 N7. the Refund Policy: no refunds, then cancellation, then the EU withdrawal; each "below" sentence points at a section that is below', () => {
  const page = read('app/(main)/refund/page.tsx');
  const sec = /const SECTIONS = \[([\s\S]*?)\] as const;/.exec(page); assert.ok(sec, 'CONTROL: SECTIONS was not found');
  const pairs = [...sec![1].matchAll(/\{ titleKey: '([A-Z0-9_]+)', bodyKey: '([A-Z0-9_]+)' \}/g)].map((m) => [m[1], m[2]] as const);
  const titles = pairs.map((p) => p[0]); assert.equal(titles.length, 7, `CONTROL: ${titles.join(', ')}`);
  assert.equal(new Set(titles).size, 7, 'a section is listed twice');
  const at = (k: string) => titles.indexOf(k);
  assert.ok(at('REFUND_SECTION_NO_REFUNDS_TITLE2') === 0 && at('REFUND_SECTION_CANCELLATION_TITLE2') === 1 && at('REFUND_SECTION_EU_WITHDRAWAL_TITLE') === 2, `order: ${titles.slice(0, 4).join(', ')}`);
  assert.deepEqual(pairs[2], ['REFUND_SECTION_EU_WITHDRAWAL_TITLE', 'REFUND_SECTION_EU_WITHDRAWAL_BODY'], 'the EU section shows its own text');
  /* the sentences that say "below" */
  assert.ok(/as described below\.$/.test(EN.REFUND_SECTION_NO_REFUNDS_BODY2) && at('REFUND_SECTION_EU_WITHDRAWAL_TITLE') > at('REFUND_SECTION_NO_REFUNDS_TITLE2'), 'the no-refunds text points at the EU section below');
  assert.ok(/described below\.$/.test(EN.REFUND_SECTION_CANCELLATION_BODY) && at('REFUND_SECTION_EU_WITHDRAWAL_TITLE') > at('REFUND_SECTION_CANCELLATION_TITLE2'), 'the cancellation text points at the EU section below');
  const quoted = /under "([^"]+)" below/.exec(EN.REFUND_SECTION_NO_REFUNDS_BODY2); assert.ok(quoted, 'the no-refunds text names a section below');
  const named = pairs.findIndex((p) => EN[p[0]] === quoted![1]); assert.ok(named > 0, `no section is titled "${quoted![1]}"`); assert.ok(named > at('REFUND_SECTION_NO_REFUNDS_TITLE2'), 'the named section is below');
  for (const [t, b] of pairs) { assert.ok(EN[t], `${t} has no English title`); assert.ok(EN[b], `${b} has no English text`); }
});
