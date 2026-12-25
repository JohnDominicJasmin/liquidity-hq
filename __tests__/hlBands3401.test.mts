/* QA: PR #3401, the Arena's liquidation bands from real Hyperliquid positions. The pure parts run for real; every expected value is worked out by hand
 * from the rule in the file header, not read back from the function. Wiring is read from source where the real thing needs a server or a browser.
 *   P1 parseHlPositions: a position is kept only with a size, a positive notional and a positive liquidation price; the sign of the size is the side
 *   B1 hlStep: half a percent of the mark, two significant digits
 *   B2 bucketHlBands: long below the mark, short above, wrong side dropped, 15% window, top 40, sums and account counts per bucket, other coins ignored
 *   B3 hlStepOf and fmtHlUsd: the five see-through steps and the amount text, including the unit edge
 *   L1 topLeaderboard: the same answer whatever the chunk size (1 byte, 7, 64, whole), braces and quotes inside strings, a bare array, bad rows dropped
 *   R1 /api/hl-census: no secret configured or no/wrong header is refused, the real checkCronAuth, and the route asks before it starts anything
 *   R2 /api/hl-levels: nothing older than 30 minutes is "ready", a bad coin is a 400
 *   C1 the chart layer: nothing when Liq is off (no request), no text on a band, the amount only on hover, tap or focus, bands dropped when the poll failed
 *   M1 planted defects in hlLevels.ts / hlLeaderboard.ts, each turned red */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import * as lv from '../lib/hlLevels.ts';
import * as lbm from '../lib/hlLeaderboard.ts';
import { checkCronAuth } from '../lib/cronAuth.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

type Lv = Pick<typeof lv, 'parseHlPositions' | 'hlStep' | 'bucketHlBands' | 'hlStepOf' | 'fmtHlUsd'>;
type Lb = Pick<typeof lbm, 'topLeaderboard'>;

const pos = (coin: string, szi: string, usd: string, liq: string | null) => ({ position: { coin, szi, positionValue: usd, liquidationPx: liq } });

/* ---------- levels ---------- */
function levelProblems(m: Lv): string[] {
  const bad: string[] = [];
  const eq = (name: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); };

  /* P1 */
  const body = { assetPositions: [
    pos('BTC', '1.5', '150000.0', '90000.0'),        // long, kept
    pos('BTC', '-2', '200000', '120000'),            // short, kept
    pos('ETH', '10', '35000', null),                 // no liquidation price: dropped, never drawn at 0 or the mark
    pos('ETH', '10', '35000', ''),                   // empty string is missing, not zero
    pos('ETH', '10', '35000', '0'),                  // zero is not a price
    pos('ETH', '10', '35000', '-5'),                 // negative is not a price
    pos('SOL', '0', '1000', '100'),                  // flat position
    pos('SOL', '5', '0', '100'),                     // no notional
    pos('SOL', 'abc', '1000', '100'),                // size not a number
    { position: null }, null, 7, { position: { coin: 5, szi: '1', positionValue: '1', liquidationPx: '1' } },
  ] };
  eq('P1 kept', m.parseHlPositions(body), [{ coin: 'BTC', side: 'long', usd: 150000, liq: 90000 }, { coin: 'BTC', side: 'short', usd: 200000, liq: 120000 }]);
  eq('P1 other bodies', [m.parseHlPositions(null), m.parseHlPositions({}), m.parseHlPositions({ assetPositions: 'x' }), m.parseHlPositions('nope')], [[], [], [], []]);

  /* B1: 100000 -> 500; 3500 -> 17.5 -> 18; 140 -> 0.7; 0.5 -> 0.0025 */
  if (!close(m.hlStep(100000), 500)) bad.push(`B1 step(100000): ${m.hlStep(100000)}`);
  if (!close(m.hlStep(3500), 18)) bad.push(`B1 step(3500): ${m.hlStep(3500)}`);
  if (!close(m.hlStep(140), 0.7)) bad.push(`B1 step(140): ${m.hlStep(140)}`);
  if (!close(m.hlStep(0.5), 0.0025)) bad.push(`B1 step(0.5): ${m.hlStep(0.5)}`);

  /* B2: mark 100000, step 500, window 85000..115000 */
  const all = [
    { coin: 'BTC', side: 'long' as const, usd: 1_000_000, liq: 90_100 },   // bucket floor(90100/500)=180 -> 90000..90500
    { coin: 'BTC', side: 'long' as const, usd: 500_000, liq: 90_400 },     // same bucket
    { coin: 'BTC', side: 'long' as const, usd: 700_000, liq: 99_900 },     // 99500..100000
    { coin: 'BTC', side: 'short' as const, usd: 2_000_000, liq: 110_250 }, // 110000..110500
    { coin: 'BTC', side: 'long' as const, usd: 9_000_000, liq: 100_500 },  // long ABOVE the mark: stale, dropped
    { coin: 'BTC', side: 'short' as const, usd: 9_000_000, liq: 99_000 },  // short BELOW the mark: stale, dropped
    { coin: 'BTC', side: 'long' as const, usd: 9_000_000, liq: 80_000 },   // outside the 15% window
    { coin: 'BTC', side: 'short' as const, usd: 9_000_000, liq: 120_000 }, // outside the window
    { coin: 'ETH', side: 'long' as const, usd: 9_000_000, liq: 90_100 },   // another coin
    { coin: 'BTC', side: 'long' as const, usd: 100, liq: 100_000 },        // exactly on the mark: not below it
  ];
  const got = m.bucketHlBands(all, 'BTC', 100_000);
  eq('B2 bands', got.map((b) => [b.side, b.lo, b.hi, b.usd, b.n]), [['short', 110000, 110500, 2_000_000, 1], ['long', 90000, 90500, 1_500_000, 2], ['long', 99500, 100000, 700_000, 1]]);
  /* a bucket that straddles the mark (mark 100250, step 500, bucket 100000..100500): a long at 100100 and a short at 100400 stay two bands, never one */
  const straddle = m.bucketHlBands([{ coin: 'BTC', side: 'long', usd: 1_000_000, liq: 100_100 }, { coin: 'BTC', side: 'short', usd: 2_000_000, liq: 100_400 }], 'BTC', 100_250);
  eq('B2 straddle', straddle.map((b) => [b.side, b.lo, b.hi, b.usd, b.n]), [['short', 100000, 100500, 2_000_000, 1], ['long', 100000, 100500, 1_000_000, 1]]);
  eq('B2 bad mark', [m.bucketHlBands(all, 'BTC', 0), m.bucketHlBands(all, 'BTC', -5), m.bucketHlBands(all, 'BTC', NaN)], [[], [], []]);
  eq('B2 unknown coin', m.bucketHlBands(all, 'DOGE', 100_000), []);
  /* top 40 by size: 60 distinct buckets of rising size keep the 40 biggest */
  /* mark 100000, step 500, a 50% window so 60 buckets 500 apart all fit: bucket i holds (i+1)*1000, the 40 biggest are i = 20..59 */
  const many = Array.from({ length: 60 }, (_v, i) => ({ coin: 'BTC', side: 'short' as const, usd: (i + 1) * 1000, liq: 100_250 + i * 500 }));
  const top = m.bucketHlBands(many, 'BTC', 100_000, 0.5);
  eq('B2 top 40 count', top.length, 40);
  eq('B2 top 40 smallest kept', Math.min(...top.map((b) => b.usd)), 21_000);
  eq('B2 sorted biggest first', top.every((b, i) => i === 0 || top[i - 1].usd >= b.usd), true);

  /* B3 */
  eq('B3 steps', [m.hlStepOf(100, 100), m.hlStepOf(81, 100), m.hlStepOf(80, 100), m.hlStepOf(56, 100), m.hlStepOf(55, 100), m.hlStepOf(31, 100), m.hlStepOf(30, 100), m.hlStepOf(13, 100), m.hlStepOf(12, 100), m.hlStepOf(1, 100), m.hlStepOf(50, 0), m.hlStepOf(50, NaN)], [5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 1, 1]);
  eq('B3 amounts', [m.fmtHlUsd(2_100_000), m.fmtHlUsd(850_000), m.fmtHlUsd(1_000_000), m.fmtHlUsd(950), m.fmtHlUsd(12), m.fmtHlUsd(NaN), m.fmtHlUsd(1_250_000_000)], ['$2.1M', '$850K', '$1.0M', '$950', '$12', '', '$1250.0M']);
  eq('B3 unit edge: just under a million rounds up into the next unit, not "$1000K"', m.fmtHlUsd(999_600), '$1.0M');
  return bad;
}

test('P1, B1-B3. parse, step, buckets, steps and amounts give the hand-worked answers', () => {
  assert.deepEqual(levelProblems(lv), []);
});

/* ---------- leaderboard ---------- */
const A = (n: number) => '0x' + n.toString(16).padStart(40, '0');
const row = (n: number, bal: number | string, extra = '') => `{"ethAddress":"${A(n)}","accountValue":"${bal}","windowPerformances":[["day",{"pnl":"1","roi":"0.1","vlm":"2"}],["week",{"pnl":"3"}]],"prize":0,"displayName":"x}{\\"y"${extra}}`;

async function viaChunks(m: Lb, text: string, size: number, keep: number) {
  const bytes = new TextEncoder().encode(text);
  const stream = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size)); c.close(); } });
  return m.topLeaderboard(stream, keep);
}

async function leaderboardProblems(m: Lb): Promise<string[]> {
  const bad: string[] = [];
  const rows = [row(1, 500), row(2, 9000.5), row(3, 20), row(4, 70000), row(5, 1), row(6, 123456.78), row(7, 0), row(8, 'abc'), `{"ethAddress":"0xnothex","accountValue":"99999999"}`, `{"ethAddress":"${A(9)}"}`, row(10, 30)];
  const forms: Array<[string, string]> = [
    ['object', `{"leaderboardRows":[${rows.join(',')}]}`],
    ['bare array', `[${rows.join(',')}]`],
    ['object with other keys first', `{"meta":{"a":[1,{"b":2}]},"leaderboardRows":[${rows.join(',')}],"tail":[{"c":3}]}`],
  ];
  /* usable rows: 1,2,3,4,5,6,10 (7 has balance 0, 8 is not a number, one has a bad address, one has no balance) = 7; the three largest: 6, 4, 2 */
  for (const [name, text] of forms) for (const size of [1, 2, 7, 64, 100000]) {
    const r = await viaChunks(m, text, size, 3);
    const want = [A(6), A(4), A(2)];
    if (JSON.stringify(r.top.map((a) => a.address)) !== JSON.stringify(want)) bad.push(`L1 ${name} chunk ${size}: top ${JSON.stringify(r.top.map((a) => a.address.slice(-2)))}`);
    if (r.rows !== 7) bad.push(`L1 ${name} chunk ${size}: rows ${r.rows}, want 7`);
    if (r.top[0]?.balance !== 123456.78) bad.push(`L1 ${name} chunk ${size}: first balance ${r.top[0]?.balance}`);
  }
  /* upper-case hex is lower-cased */
  const up = await viaChunks(m, `[{"ethAddress":"0x${'AB'.repeat(20)}","accountValue":"5"}]`, 5, 3);
  if (up.top[0]?.address !== '0x' + 'ab'.repeat(20)) bad.push('L1 address not lower-cased');
  /* nothing usable */
  const none = await viaChunks(m, '{"leaderboardRows":[]}', 3, 3);
  if (none.top.length !== 0 || none.rows !== 0) bad.push('L1 empty body');
  /* keep bound with pruning: 100 rows keep 5 */
  const hundred = `[${Array.from({ length: 100 }, (_v, i) => row(i + 1, i + 1)).join(',')}]`;
  const k5 = await viaChunks(m, hundred, 13, 5);
  if (JSON.stringify(k5.top.map((a) => a.balance)) !== '[100,99,98,97,96]' || k5.rows !== 100) bad.push(`L1 keep 5 of 100: ${JSON.stringify(k5.top.map((a) => a.balance))} rows ${k5.rows}`);
  return bad;
}

test('L1. topLeaderboard gives one answer whatever the chunk size and body form', async () => {
  assert.deepEqual(await leaderboardProblems(lbm), []);
});

/* ---------- routes ---------- */
test('R1. /api/hl-census is closed without the secret, and asks before it starts anything', () => {
  const saved = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    assert.equal(checkCronAuth(new Request('http://x/api/hl-census', { method: 'POST', headers: { 'x-cron-secret': 'anything' } })), false, 'no secret configured must refuse');
    process.env.CRON_SECRET = 'right-secret';
    assert.equal(checkCronAuth(new Request('http://x', { method: 'POST' })), false, 'no header');
    assert.equal(checkCronAuth(new Request('http://x', { method: 'POST', headers: { 'x-cron-secret': 'wrong-secret' } })), false, 'wrong header');
    assert.equal(checkCronAuth(new Request('http://x?x-cron-secret=right-secret', { method: 'POST' })), false, 'a secret in the address is not read');
    assert.equal(checkCronAuth(new Request('http://x', { method: 'POST', headers: { 'x-cron-secret': 'right-secret' } })), true, 'the right header passes');
  } finally { if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved; }
  const src = read('app/api/hl-census/route.ts');
  const auth = src.indexOf('checkCronAuth(req)'), start = src.indexOf('startCensus()');
  assert.ok(auth > 0 && start > auth, 'the secret is checked BEFORE the census starts');
  assert.match(src, /if \(!checkCronAuth\(req\)\) return NextResponse\.json\(\{ error: 'unauthorized' \}, \{ status: 401 \}\);/);
  assert.match(src, /export async function POST\(/);
  assert.ok(!/export async function GET\(/.test(src), 'a GET must not start a 75-minute job');
});

test('R2. /api/hl-levels: stale means not ready, a bad coin is a 400', () => {
  const src = read('app/api/hl-levels/route.ts');
  assert.match(src, /const STALE_MS = 45 \* 60 \* 1000;/);   // #3556 (PM 2026-12-24): a sweep of 3,000 accounts takes about 12.5 minutes and starts when the data is 22 minutes old, up to 5 minutes later at the ingest's next check, so a good snapshot is up to about 40 minutes old: 45 keeps a late check from blanking the layer
  assert.match(src, /if \(!snap \|\| Date\.now\(\) - snap\.at > STALE_MS \|\| mult === null \|\| !mark\) return NextResponse\.json\(\{ ready: false, bands: \[\] \}\);/);
  assert.match(src, /if \(!\/\^\[A-Z0-9\]\{2,12\}\$\/\.test\(coin\)\) return NextResponse\.json\(\{ ready: false, bands: \[\] \}, \{ status: 400 \}\);/);
  assert.ok(src.indexOf('STALE_MS') < src.indexOf('bucketHlBands('), 'the age is judged before any band is built');
  assert.match(src, /'cache-control': 'public, s-maxage=30'/);
  assert.ok(!/s-maxage[^\n]*\n[^\n]*ready: false/.test(src), 'a not-ready answer is not cached');
});

/* ---------- chart layer ---------- */
/* #3426: the bands sit ABOVE the chart's canvases (which took the pointer: hover and tap never reached a band), take no pointer except on the bands themselves, and follow the Liq button: no button, no layer, no line. */
function chartFileProblems(src: string): string[] {
  const bad: string[] = [];
  if (!/const liqButtonShown = !!\(\(liqClusters && liqClusters\.length > 0\) \|\| \(liqLevels && liqLevels\.length > 0\) \|\| liqHistStatus\);/.test(src)) bad.push('liqButtonShown is no longer the Liq button condition');
  if (!/\{liqButtonShown && \(\s*<button/.test(src)) bad.push('the Liq button does not use liqButtonShown');
  if (!/<HlBands chartRef=\{chartRef\} ready=\{chartReady\} coin=\{coin\} tf=\{tf\} show=\{showLiq && liqButtonShown\} onUnavailable=\{setHlUnavailable\} \/>/.test(src)) bad.push('the layer is not shown only with the Liq button on (and does not report that it is not available)');
  /* #3504 (PM, from the #3503 shots): the not-available line was drawn by HlBands at the bottom left, over the chart's time labels at 981 px; it is now drawn by the chart in the TOP-LEFT stack of notes, pointer-free, from what HlBands reports */
  const note = src.match(/\{hlUnavailable && \(\n\s*<div role="status" data-testid="chart-hl-unavailable" style=\{\{([^}]*)\}\}>/);
  if (!note) bad.push('the not-available line is not drawn from hlUnavailable with role status and its test id'); else if (!/pointerEvents: 'none'/.test(note[1])) bad.push('the not-available line takes the pointer');
  if (!/className="klc-topleft"[^>]*>\s*\{hlUnavailable && \(/.test(src)) bad.push('the not-available line is not the first of the top-left stack of notes (it covered the time labels at the bottom)');
  return bad;
}

function layerProblems(src: string): string[] {
  const bad: string[] = [];
  if (!/<div style=\{\{ position: 'absolute', left: 0, top: 0, width, height: 0, pointerEvents: 'none', zIndex: 3 \}\}>/.test(src)) bad.push('the band layer is not above the chart canvases (zIndex 3) with a wrapper that takes no pointer');
  if (!/pointerEvents: 'auto',\n?\s*\}\}/.test(src) && !/pointerEvents: 'auto'/.test(src)) bad.push('the band buttons do not take the pointer');
  if (/CHART_LIQ_HL_UNAVAILABLE|bottom: 8/.test(src)) bad.push('HlBands draws the not-available line itself again (it covered the time labels at the bottom of the chart)');
  if ((src.match(/pointerEvents: 'auto'/g) ?? []).length !== 1) bad.push('more than one element takes the pointer in the band layer');
  return bad;
}

function chartProblems(src: string): string[] {
  const bad: string[] = [];
  bad.push(...layerProblems(src));
  if (!/if \(!show\) return;\n\s*const ctl = new AbortController\(\);/.test(src)) bad.push('with Liq off the component still makes a request');
  if (!/if \(!show\) return null;/.test(src)) bad.push('with Liq off the component still draws');
  if (!/const bands = show && failed !== sym && data\?\.ready \? data\.bands : \[\];/.test(src)) bad.push('bands are not dropped when the poll failed or the layer is off or not ready');
  if (!/const data = got && got\.coin === sym \? got : null;/.test(src)) bad.push('an answer for another coin is used');
  /* #3460: the bands follow the timeframe: the request carries it, the answer is stored with it, and an answer for another timeframe is dropped the moment the timeframe changes */
  if (!/fetch\(`\/api\/hl-levels\?coin=\$\{encodeURIComponent\(sym\)\}&tf=\$\{encodeURIComponent\(tf\)\}`/.test(src)) bad.push('the request does not carry the timeframe');
  if (!/setGot\(\{ \.\.\.j, coin: sym, tf \}\)/.test(src)) bad.push('the answer is not stored with its timeframe');
  if (!/setGot\(prev => \(prev && prev\.tf !== tf \? null : prev\)\);/.test(src)) bad.push('an answer for another timeframe is kept');
  if (!/\}, \[sym, tf, show\]\);/.test(src)) bad.push('the poll does not restart on a timeframe change');
  /* no text on a band: the only text inside the button is the tooltip, shown for the active band, and it is the amount and nothing else */
  const btn = src.match(/<button[\s\S]*?<\/button>/);
  if (!btn) bad.push('no band button found');
  else {
    const inner = btn[0].replace(/style=\{\{[\s\S]*?\}\}\n?\s*>/, '>');
    const texts = [...inner.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]);
    if (!/\{active === bandKey\(p\.band\) && \(/.test(btn[0])) bad.push('the tooltip is not limited to the active band');
    if (!/\}>\{fmtHlUsd\(p\.band\.usd\)\}<\/span>/.test(btn[0])) bad.push('the tooltip is not the amount alone');
    if (/t\('/.test(btn[0])) bad.push('a label is printed on or in a band');
    const kids = btn[0].match(/\n\s*>\n([\s\S]*?)<\/button>/)?.[1] ?? null;
    if (kids === null) bad.push('the band button children were not found');
    else if (!/^\s*\{active === bandKey\(p\.band\) && \([\s\S]*\)\}\s*$/.test(kids)) bad.push('something other than the hover/tap/focus tooltip is inside the band');
    if (!texts.some((x) => x.includes('fmtHlUsd'))) bad.push('no amount anywhere');
  }
  /* #3426: a click (a phone tap fires the emulated mouseenter, which opens it, and then the click) must KEEP the amount open, never toggle it back off */
  /* #3427: the open amount is tracked by the band's KEY (side + lower edge), never by position; a click only opens; touch ignores mouseleave (the emulation sends one 8 ms after the click) and closes on a tap elsewhere, Escape or after 4 s */
  if (!src.includes('const bandKey = (b: { side: string; lo: number }): string => `${b.side}${b.lo}`;')) bad.push('the band key is not side + lower edge');
  if (!src.includes('const [active, setActive] = useState<string | null>(null);')) bad.push('the open amount is not tracked by key');
  if (/setActive\((i|p\.band\.lo)\)|a === i/.test(src)) bad.push('the open amount is tracked by position again');
  if (!src.includes('onClick={() => setActive(bandKey(p.band))}')) bad.push('a click does not simply open the amount');
  if (/onClick=\{[^}]*\? null/.test(src)) bad.push('a click toggles the amount off again');
  if (!src.includes('onPointerDown={e => { pointerKind.current = e.pointerType; }}')) bad.push('the kind of pointer is not remembered');
  if (!src.includes("onMouseLeave={() => { if (pointerKind.current !== 'touch') setActive(a => (a === bandKey(p.band) ? null : a)); }}")) bad.push('mouseleave is not ignored for touch (the emulation closes the amount 8 ms after a tap) or no longer closes it for a mouse');
  if (!src.includes('onBlur={() => setActive(a => (a === bandKey(p.band) ? null : a))}')) bad.push('the amount no longer closes on blur');
  if (!src.includes('data-hl-band=""')) bad.push('the bands are not marked, so a tap on one counts as outside');
  if (!/document\.addEventListener\('pointerdown', outside, true\)/.test(src) || !src.includes("closest?.('[data-hl-band]')")) bad.push('a tap outside the bands does not close the amount');
  if (!src.includes("if (e.key === 'Escape') setActive(null);")) bad.push('Escape does not close the amount');
  if (!src.includes("pointerKind.current === 'touch' ? setTimeout(() => setActive(null), 4000) : undefined")) bad.push('a touch-opened amount no longer closes after 4 s');
  if (!/return \(\) => \{ document\.removeEventListener\('pointerdown', outside, true\); document\.removeEventListener\('keydown', esc\); if \(timer\) clearTimeout\(timer\); \};/.test(src)) bad.push('the listeners and the timer are not cleaned up');
  for (const h of ['onMouseEnter', 'onMouseLeave', 'onFocus', 'onBlur', 'onClick']) if (!src.includes(h + '=')) bad.push(`${h} missing: hover, tap and focus must all show the amount`);
  if (!/aria-label=\{fmtHlUsd\(p\.band\.usd\)\}/.test(src)) bad.push('the band has no accessible name');
  if (!/const unavailable = show && \(failed === sym \|\| \(!!data && !data\.ready\)\);/.test(src)) bad.push('the not-available condition changed');
  /* #3556: the line is reported for NOTICE_MS (6 s) after the layer becomes unavailable, not for as long as it is unavailable (the timing itself is run for real in hlLevelsStayWarm1263 H3) */
  if (!/useEffect\(\(\) => \{ onUnavailable\?\.\(noticeOn\); return \(\) => onUnavailable\?\.\(false\); \}, \[noticeOn, onUnavailable\]\);/.test(src)) bad.push('the layer does not report (and clear) the not-available state');
  if (!/const NOTICE_MS = 6_000;/.test(src)) bad.push('the not-available line is not shown for 6 seconds');
  if (!/if \(!unavailable\) \{ setNoticeOn\(false\); return; \}\s*setNoticeOn\(true\);\s*const id = setTimeout\(\(\) => setNoticeOn\(false\), NOTICE_MS\);\s*return \(\) => clearTimeout\(id\);/.test(src)) bad.push('the line is not switched on when the layer becomes unavailable, off after NOTICE_MS, off when it is not unavailable, with its timer cleared');
  return bad;
}

test('C1. the chart layer: nothing when Liq is off, no text on a band, the amount on hover, tap or focus', () => {
  assert.deepEqual(chartProblems(read('components/HlBands.tsx')), []);
  const chart = read('components/KLineProChart.tsx');
  assert.deepEqual(chartFileProblems(chart), []);
});

/* ---------- planted defects ---------- */
test('M1. planted defects are caught', async () => {
  const dir = new URL('./.mut-hl3401/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  try {
    const lvSrc = read('lib/hlLevels.ts');
    const lbSrc = read('lib/hlLeaderboard.ts');
    const lvMuts: Array<[string, string, string]> = [
      ['long on the wrong side kept', 'p.side === \'long\' ? p.liq >= mark : p.liq <= mark', 'false'],
      ['sides swapped', 'p.side === \'long\' ? p.liq >= mark : p.liq <= mark', 'p.side === \'long\' ? p.liq <= mark : p.liq >= mark'],
      ['window ignored', 'if (p.liq < lo || p.liq > hi) continue;', ''],
      ['window 30%', 'windowPct = 0.15', 'windowPct = 0.30'],
      ['top 5 not 40', 'max = 40', 'max = 5'],
      ['smallest kept', '.sort((a, b) => b.usd - a.usd)', '.sort((a, b) => a.usd - b.usd)'],
      ['missing price counts as zero', 'const liq = pos(p.liquidationPx);', 'const liq = Number(p.liquidationPx) || 1;'],
      /* "v.trim() === ''" is not mutated: Number('') is 0, which the positive-number test refuses anyway, so removing it changes no answer (an equivalent mutant) */
      ['flat position kept', 'szi === 0 || ', ''],
      ['sign of size read backwards', "szi > 0 ? 'long' : 'short'", "szi > 0 ? 'short' : 'long'"],
      ['step is 1%', 'pct = 0.005', 'pct = 0.01'],
      ['accounts not counted', 'b.n += 1;', ''],
      ['buckets mix sides', 'const key = `${p.side}:${k}`;', 'const key = `${k}`;'],
      ['step 5 from 70%', 'r > 0.8 ? 5', 'r > 0.7 ? 5'],
    ];
    for (const [name, from, to] of lvMuts) {
      const out = lvSrc.replace(from, () => to);
      assert.notEqual(out, lvSrc, `mutation did not apply: ${name}`);
      const f = new URL(`./lv-${name.replace(/\W+/g, '-')}.mts`, dir);
      writeFileSync(f, out);
      const m = (await import(f.href)) as Lv;
      let caught = false;
      try { caught = levelProblems(m).length > 0; } catch { caught = true; }
      assert.ok(caught, `NOT caught: ${name}`);
    }
    const lbMuts: Array<[string, string, string]> = [
      ['strings not tracked', "if (c === '\"') { inStr = true; continue; }", ''],
      ['escapes not tracked', "else if (c === '\\\\') esc = true;", ''],
      ['row cut lost across chunks', 'if (buf !== null) { buf += chunk.slice(from); from = 0; }', ''],
      ['keeps the smallest', 'top.sort((a, b) => b.balance - a.balance).slice(0, keep)', 'top.sort((a, b) => a.balance - b.balance).slice(0, keep)'],
      ['address not validated', 'ADDRESS.test(r.ethAddress)', 'true'],
      ['zero balance counted', 'Number.isFinite(balance) && balance > 0', 'Number.isFinite(balance)'],
      ['no lower-casing', 'r.ethAddress.toLowerCase()', 'r.ethAddress'],
    ];
    for (const [name, from, to] of lbMuts) {
      const out = lbSrc.replace(from, () => to);
      assert.notEqual(out, lbSrc, `mutation did not apply: ${name}`);
      const f = new URL(`./lb-${name.replace(/\W+/g, '-')}.mts`, dir);
      writeFileSync(f, out);
      const m = (await import(f.href)) as Lb;
      let caught = false;
      try { caught = (await leaderboardProblems(m)).length > 0; } catch { caught = true; }
      assert.ok(caught, `NOT caught: ${name}`);
    }
    const chart = read('components/HlBands.tsx');
    const chartMuts: Array<[string, string, string]> = [
      ['request made with Liq off', 'if (!show) return;\n    const ctl', 'const ctl'],
      ['drawn with Liq off', 'if (!show) return null;', ''],
      ['old bands kept after a failed poll', 'show && failed !== sym && data?.ready', 'show && data?.ready'],
      ['another coin answer used', 'got && got.coin === sym ? got : null', 'got'],
      ['text printed on the band', '{active === bandKey(p.band) && (', "{'Long'}{active === bandKey(p.band) && ("],
      ['hover missing', 'onMouseEnter={() => setActive(bandKey(p.band))}', ''],
      ['a click toggles the amount off', 'onClick={() => setActive(bandKey(p.band))}', 'onClick={() => setActive(a => (a === bandKey(p.band) ? null : bandKey(p.band)))}'],
      ['tracked by position again', 'active === bandKey(p.band) && (', 'active === 0 && ('],
      ['touch no longer ignores mouseleave', "if (pointerKind.current !== 'touch') setActive", 'setActive'],
      ['pointer kind not remembered', 'pointerKind.current = e.pointerType;', ''],
      ['no close on a tap elsewhere', "document.addEventListener('pointerdown', outside, true);", ''],
      ['no Escape', "if (e.key === 'Escape') setActive(null);", ''],
      ['no 4 s close', 'setTimeout(() => setActive(null), 4000)', 'undefined'],
      ['bands not marked', 'data-hl-band=""', ''],
      ['never closes on blur', 'onBlur={() => setActive(a => (a === bandKey(p.band) ? null : a))}', ''],
      ['layer under the canvas (no zIndex)', "pointerEvents: 'none', zIndex: 3 }}>", "pointerEvents: 'none' }}>"],
      ['wrapper takes the pointer', "height: 0, pointerEvents: 'none', zIndex: 3", "height: 0, pointerEvents: 'auto', zIndex: 3"],
      ['not-available line drawn by the layer again', 'if (!show) return null;', "if (!show) return null; const x = { bottom: 8 };"],
      ['not-available condition changed', 'const unavailable = show && (failed === sym', 'const unavailable = (failed === sym'],
      ['not-available state not reported', 'onUnavailable?.(noticeOn); return', 'return'],
      ['notice never ends', 'setTimeout(() => setNoticeOn(false), NOTICE_MS)', 'setTimeout(() => {}, NOTICE_MS)'],
      ['notice not reset when the layer is available again', 'if (!unavailable) { setNoticeOn(false); return; }', 'if (!unavailable) return;'],
      ['focus missing', 'onFocus={() => setActive(bandKey(p.band))}', ''],
    ];
    const kRead = read('components/KLineProChart.tsx');
    const mutK = (from: string, to: string) => { const o = kRead.replace(from, () => to); assert.notEqual(o, kRead, 'mutation did not apply: ' + from); return o; };
    for (const [name, src] of [['layer shown without the button', mutK('show={showLiq && liqButtonShown}', 'show={showLiq}')], ['button not using the shared condition', mutK('{liqButtonShown && (', '{true && (')], ['condition changed', mutK('|| liqHistStatus);', ');')], ['not-available line takes the pointer', mutK("borderRadius: 4, pointerEvents: 'none', fontSize", 'borderRadius: 4, fontSize')], ['not-available line back at the bottom', mutK('className="klc-topleft" data-testid="chart-topleft"', 'className="klc-bottomleft" data-testid="chart-topleft"')], ['layer does not report', mutK('onUnavailable={setHlUnavailable}', '')]] as const) assert.notDeepEqual(chartFileProblems(src), [], 'NOT caught: chart ' + name);
    for (const [name, from, to] of chartMuts) {
      const out = chart.replace(from, () => to);
      assert.notEqual(out, chart, `mutation did not apply: ${name}`);
      assert.notDeepEqual(chartProblems(out), [], `NOT caught: ${name}`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
