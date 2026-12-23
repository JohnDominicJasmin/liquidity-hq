/* QA: #1651 DATA-1 item 2, "an old read shown as current for up to 4 hours". Dev's re-check: a shown read carries its age ("just now", "N minutes ago",
 * "N hours ago") and reads over 4 hours old are discarded. Only a constant was named in a comment of arena-read-card.spec.ts; nothing ran the rule.
 *   A1 the cut-off is exactly 4 hours, and it is strict: a read of exactly 4 h is gone, one millisecond younger is kept
 *   A2 the age text, the REAL expression cut out of the Arena page and run with the English labels: the boundaries worked out by hand
 *   A3 all THREE places that decide (the cache restore on load, the verdict row's AI read in the header, and the card on screen; the header one arrived with the desktop layout, #3496) use that one cut-off, and nothing else on the page compares a read's age with a number
 *   A4 the three age labels exist in English and carry {n} where a number belongs
 *   A5 planted defects, each turned red */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const PAGE = read('app/(main)/arena/page.tsx');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;

const H = 3_600_000;
const t = (key: string, vars?: Record<string, string | number>) => {
  const s = EN[key];
  if (typeof s !== 'string') throw new Error(`label ${key} missing in English`);
  return s.replace(/\{(\w+)\}/g, (_m, k: string) => String(vars?.[k]));
};

function problems(src: string): string[] {
  const out: string[] = [];
  const c = src.match(/^const CACHE_MAX_AGE_MS\s*=\s*([0-9 *_]+);/m);
  if (!c) return ['CACHE_MAX_AGE_MS is no longer a plain product of numbers'];
  const maxAge = Function(`return (${c[1]});`)() as number;   // our own committed source, digits and * only (matched above)
  if (maxAge !== 4 * H) out.push(`the cut-off is ${maxAge / H} h, expected 4 h`);

  const uses = [...src.matchAll(/([A-Za-z_.]+)\s*-\s*([A-Za-z_.]+\.analyzedAt)\s*(<|<=|>|>=)\s*CACHE_MAX_AGE_MS/g)];
  if (uses.length !== 3) out.push(`${uses.length} places compare a read's age with the cut-off, expected 3 (restore on load, header verdict, card on screen)`);
  for (const u of uses) if (u[3] !== '<') out.push(`a place uses "${u[3]}" instead of the strict "<": a read of exactly 4 h would still be shown`);
  if ((src.match(/CACHE_MAX_AGE_MS/g) ?? []).length !== 4) out.push('CACHE_MAX_AGE_MS is used somewhere unexpected (definition + 3 uses expected)');

  const m = src.match(/const secsDiff = (Math\.floor\(\(nowMs - result\.analyzedAt\) \/ 1000\));\n\s*const freshness = (secsDiff < 60 \? [^\n]+);\n/);
  if (!m) { out.push('the age text expression was not found in the Arena page'); return out; }
  const age = (ms: number) => {
    const f = Function('t', 'nowMs', 'result', `const secsDiff = ${m[1]}; return (${m[2]});`) as (t: unknown, nowMs: number, r: { analyzedAt: number }) => string;
    return f(t, 1_800_000_000_000, { analyzedAt: 1_800_000_000_000 - ms });
  };
  const want: Array<[number, string]> = [
    [0, 'just now'], [59_999, 'just now'], [60_000, '1m ago'], [61_000, '1m ago'], [119_999, '1m ago'], [120_000, '2m ago'],
    [3_599_999, '59m ago'], [3_600_000, '1h ago'], [2 * H + 30 * 60_000, '2h ago'], [4 * H - 1, '3h ago'],
    [-5_000, 'just now'],   // a clock a few seconds ahead of the read must not print "-1m ago" or "NaN"
  ];
  for (const [ms, text] of want) { const got = age(ms); if (got !== text) out.push(`age ${ms} ms: got "${got}", want "${text}"`); }
  return out;
}

test('A1-A3. the cut-off, the strict comparison in both places, and the age text', () => {
  assert.deepEqual(problems(PAGE), []);
});

test('A4. the three age labels exist and carry {n}', () => {
  assert.equal(EN.ARENA_FRESHNESS_JUST_NOW, 'just now');
  assert.match(EN.ARENA_FRESHNESS_MINUTES_AGO, /\{n\}/);
  assert.match(EN.ARENA_FRESHNESS_HOURS_AGO, /\{n\}/);
});

test('A5. planted defects are caught', () => {
  const mut = (from: string | RegExp, to: string, all = false) => { const o = all && typeof from === 'string' ? PAGE.split(from).join(to) : PAGE.replace(from, () => to); assert.notEqual(o, PAGE, `mutation did not apply: ${String(from)}`); return o; };
  /* the n-th (0-based) occurrence only: the header verdict and the card on screen use the same expression */
  const nth = (from: string, to: string, n: number) => { const parts = PAGE.split(from); assert.ok(parts.length > n + 1, `occurrence ${n} of ${from} not found`); return parts.slice(0, n + 1).join(from) + to + parts.slice(n + 1).join(from); };
  const cases: Array<[string, string]> = [
    ['cut-off 6 h', mut('const CACHE_MAX_AGE_MS  = 4 * 60 * 60 * 1000;', 'const CACHE_MAX_AGE_MS  = 6 * 60 * 60 * 1000;')],
    ['cut-off 4 minutes', mut('const CACHE_MAX_AGE_MS  = 4 * 60 * 60 * 1000;', 'const CACHE_MAX_AGE_MS  = 4 * 60 * 1000;')],
    ['restore keeps an exactly-4h read', mut('now - v.result.analyzedAt < CACHE_MAX_AGE_MS', 'now - v.result.analyzedAt <= CACHE_MAX_AGE_MS')],
    ['card shows an old read', nth('nowMs - result.analyzedAt < CACHE_MAX_AGE_MS', 'true', 1)],
    ['header verdict shows an old read', nth('nowMs - result.analyzedAt < CACHE_MAX_AGE_MS', 'true', 0)],
    ['header verdict keeps an exactly-4h read', nth('nowMs - result.analyzedAt < CACHE_MAX_AGE_MS', 'nowMs - result.analyzedAt <= CACHE_MAX_AGE_MS', 0)],
    ['restore keeps every cached read', mut('now - v.result.analyzedAt < CACHE_MAX_AGE_MS', 'true')],
    ['minutes shown from 59 s', mut('secsDiff < 60 ? t(', 'secsDiff < 59 ? t(')],
    ['hours shown from 59 min', mut('secsDiff < 3600 ? t(', 'secsDiff < 3540 ? t(')],
    ['minutes use the seconds', mut("t('ARENA_FRESHNESS_MINUTES_AGO', { n: Math.floor(secsDiff/60) })", "t('ARENA_FRESHNESS_MINUTES_AGO', { n: secsDiff })")],
    ['hours rounded up', mut("t('ARENA_FRESHNESS_HOURS_AGO', { n: Math.floor(secsDiff/3600) })", "t('ARENA_FRESHNESS_HOURS_AGO', { n: Math.ceil(secsDiff/3600) })")],
    ['a read age measured from the wrong end', mut('Math.floor((nowMs - result.analyzedAt) / 1000)', 'Math.floor((result.analyzedAt - nowMs) / 1000)')],
  ];
  for (const [name, src] of cases) assert.notDeepEqual(problems(src), [], `NOT caught: ${name}`);
});
