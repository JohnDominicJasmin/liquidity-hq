/* QA, group C (calendar and public pages). Stub tests; nothing is applied, nothing is sent.
 *   C1  no "Actual" is attached to an event that has not happened yet (the route's FRED step, run with a stub FRED read)
 *   C2  "NOW" on the briefing's event row shows from the event time on, never in the minute before it (the news countdown is the control)
 *   C3  the landing dictionaries: ko, zh and ru have every key English has (and no extra), and no sentence is left in English
 *   C4  migration 20261225b (corrected /econ-calendar and /hours texts): its shape is pinned once the file exists: one upsert per project, only those pages' keys, en/ko/zh/ru for each key, PROD = DEV,
 *       en equals the shipped default, ko/zh/ru are not English, placeholders kept, nothing but the two upserts
 * The FOMC rule (the new rate after a change, nothing before) is pinned in __tests__/correlationAndEconActual.test.mts F5/F5b, which replaced the old F5.
 * NOT covered here: the md5 per row of 20261225b (the file does not exist yet: PM / QA add the five digests when the rows are reviewed, as __tests__/termsRefundLabels3531.test.mts does), how the translations read,
 * and the rendered /econ-calendar and /hours pages in four languages (needs a browser). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as nodeModule from 'node:module';
import { fredActual, fredPrevious, FRED_CFG } from '../lib/econActual.ts';
import { en, ko, zh, ru } from '../lib/i18n/dictionaries.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `not found: ${re}`);
  let start = m!.index + m![0].length - 1;
  if (src[start] === '(') { let pd = 0; for (; start < src.length; start++) { if (src[start] === '(') pd++; else if (src[start] === ')') { pd--; if (pd === 0) break; } } }
  let i = src.indexOf('{', start), d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(m!.index, i + 1);
};
const D = (y: number, m: number, d = 1, h = 0) => Date.UTC(y, m - 1, d, h);

/* ───────────── C1 ───────────── */
async function enrich(events: { name: string; type: string; isoDate: string; impact: string; actual?: string }[], rows: Record<string, [number, number][]>, nowMs: number) {
  const src = strip(cut(read('app/api/econ-calendar/route.ts'), /async function enrichWithFRED\(/));
  const stubs: Record<string, unknown> = { FRED_CFG, fredActual, fredPrevious, fetchFredRows: async (id: string) => rows[id] ?? [], FRED_TTL_RELEASE: 1, FRED_TTL_DEFAULT: 2 };
  const scope = new Proxy(stubs, { has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)), get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${String(k)}`); }) });
  const fn = new Function('scope', `with (scope) { ${src}\nreturn enrichWithFRED; }`)(scope) as (e: unknown[], n: Date) => Promise<void>;
  await fn(events, new Date(nowMs));
}
test('C1a. no "Actual" is attached to an event that has not happened yet', async () => {
  const now = D(2031, 10, 29, 15);
  const daily: [number, number][] = [];
  for (let day = 20; day <= 29; day++) daily.push([D(2031, 10, day), 4.5]); // the rate in force today
  const events = [{ name: 'FOMC Rate Decision', type: 'FOMC', isoDate: new Date(D(2031, 10, 29, 18)).toISOString(), impact: 'high' as const } as { name: string; type: string; isoDate: string; impact: string; actual?: string }];
  await enrich(events, { [FRED_CFG.FOMC.id]: daily }, now);
  assert.equal(events[0].actual, undefined, `an Actual of "${events[0].actual}" is attached three hours before the decision`);
});
test('C1b. CONTROL: an event that already happened still gets its Actual', async () => {
  const now = D(2031, 11, 14, 12);
  const rows: [number, number][] = [[D(2031, 9), 300], [D(2031, 10), 301], [D(2031, 11), 302]];
  const events = [{ name: 'CPI', type: 'CPI', isoDate: new Date(D(2031, 11, 13, 13)).toISOString(), impact: 'high' } as { name: string; type: string; isoDate: string; impact: string; actual?: string }];
  await enrich(events, { [FRED_CFG.CPI.id]: rows }, now);
  assert.equal(events[0].actual, '+0.3%');
});

/* ───────────── C2 ───────────── */
test('C2. "NOW" shows from the event time on, not before it', () => {
  const line = /\{(isPast \? t\('ALERTS_AGO_MINUTES'.*?)\}\n/.exec(read('components/BriefingTerminal.tsx'))?.[1];
  assert.ok(line, 'CONTROL: the event time expression was not found');
  const show = (lh: number) => new Function('isPast', 'lh', 't', 'hToHMt', `return ${line};`)(lh < 0, lh, (k: string) => k, () => 'x') as string;
  assert.equal(show(-0.2), 'ALERTS_AGO_MINUTES', 'CONTROL: a past event');
  assert.equal(show(0.5), 'BRIEFING_EVENT_IN', 'CONTROL: an event in half an hour');
  assert.equal(show(0), 'BRIEFING_EVENT_NOW', 'the event time itself');
  for (const lh of [0.001, 0.01, 0.016]) assert.notEqual(show(lh), 'BRIEFING_EVENT_NOW', `${(lh * 3600).toFixed(0)} seconds before the event reads NOW`);
});
test('C2b. CONTROL: the news countdown says NOW only from the start time', () => {
  const countdown = new Function(`${strip(`const EVENT_NOW_HOURS = 0.5;\n${cut(read('components/NewsProvider.tsx'), /function countdown\(h: number, t: TFn\)/)}`)}\nreturn countdown;`)() as (h: number, t: (k: string) => string) => string;
  const t = (k: string) => k;
  assert.equal(countdown(0.01, t), 'NEWS_COUNTDOWN_MINUTES'); assert.equal(countdown(0, t), 'NEWS_COUNTDOWN_NOW'); assert.equal(countdown(-0.1, t), 'NEWS_COUNTDOWN_NOW'); assert.equal(countdown(-0.6, t), 'NEWS_COUNTDOWN_PASSED');
});

/* ───────────── C3 ───────────── */
const flat = (o: unknown, p = ''): [string, string][] => typeof o === 'string' ? [[p, o]] : Array.isArray(o) ? o.flatMap((v, i) => flat(v, `${p}[${i}]`)) : o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => flat(v, p ? `${p}.${k}` : k)) : [];
const SAME_AS_ENGLISH = /^(VWAP|AI|Pro|Binance \+ Bybit)$/; // product names and tickers
test('C3. the landing text exists in ko, zh and ru for every English key, and no sentence is left in English', () => {
  const E = new Map(flat(en));
  assert.ok(E.size > 100, `CONTROL: only ${E.size} English leaves were read`);
  const problems: string[] = [];
  for (const [name, dict] of [['ko', ko], ['zh', zh], ['ru', ru]] as const) {
    const L = new Map(flat(dict));
    for (const k of E.keys()) if (!L.has(k)) problems.push(`${name}: missing ${k}`);
    for (const k of L.keys()) if (!E.has(k) && !k.startsWith('footer.notices[')) problems.push(`${name}: extra ${k}`); // English pages use the component's own notices
    if (!(dict.footer.notices?.length === 5 && dict.footer.notices.every((n) => n.label.trim() && n.text.trim()))) problems.push(`${name}: the five footer notices are not all present`);
    for (const [k, v] of E) { const x = L.get(k); if (x === undefined) continue; if (!x.trim()) problems.push(`${name}: empty ${k}`); else if (x === v && !SAME_AS_ENGLISH.test(v)) problems.push(`${name}: ${k} is the English text "${v.slice(0, 40)}"`); }
  }
  assert.deepEqual(problems, []);
});

/* ───────────── C4 ───────────── */
test('C4. migration 20261225b: the corrected /econ-calendar and /hours texts, in four languages, in the written shape', () => {
  /* RE-ANCHORED 2026-12-25 (#3593): the file is 20261225b_labels_calendar_hours.sql and its keys are PM's SEO_ECON_* and SEO_HOURS_* (not ECON_CALENDAR_/HOURS_); another file, 20261225b_labels_public_pages.sql, shares the 20261225b prefix and is a different change, so this cell reads the calendar and hours one by name */
  const files = readdirSync(new URL('../supabase/migrations/', import.meta.url)).filter((f) => /^20261225b_labels_calendar_hours\.sql$/.test(f));
  assert.equal(files.length, 1, 'migration 20261225b_labels_calendar_hours is not in the repository (the corrected texts have not arrived)');
  const sql = read(`supabase/migrations/${files[0]}`);
  const iProd = sql.indexOf('insert into lhq_labels'), iDev = sql.indexOf('insert into lhq_dev_labels');
  assert.ok(iProd >= 0 && iDev > iProd, 'one insert into lhq_labels (PROD) and then one into lhq_dev_labels (DEV) are expected');
  assert.equal(sql.match(/insert into lhq_labels/g)?.length, 1); assert.equal(sql.match(/insert into lhq_dev_labels/g)?.length, 1);
  const rowRe = /\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g;
  type Row = [string, string, string];
  const rowsOf = (txt: string): Row[] => [...txt.matchAll(rowRe)].map((m) => [m[1], m[2], m[3].replace(/''/g, "'")]);
  const prod = rowsOf(sql.slice(iProd, iDev)), dev = rowsOf(sql.slice(iDev));
  assert.ok(prod.length >= 4, 'no rows were read from the PROD block');
  assert.equal([...sql.matchAll(/^\s*\('/gm)].length, prod.length + dev.length, 'a row start was not read by the row regex (an unescaped quote?)');
  assert.deepEqual(prod, dev, 'the PROD and DEV blocks differ');
  for (const block of [sql.slice(iProd, iDev), sql.slice(iDev)]) assert.match(block.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').trimEnd(), /on conflict \(key, locale\) do update set value = excluded\.value(, updated_at = now\(\))?;$/, 'each block ends with the upsert clause');
  const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').replace(rowRe, '(row)');
  assert.deepEqual([...code.matchAll(/\b(insert|update|delete|drop|alter|truncate|create|grant|revoke)\b/gi)].map((m) => m[1].toLowerCase()), ['insert', 'update', 'insert', 'update'], 'only the two upserts may run');
  const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  const keys = [...new Set(prod.map((r) => r[0]))];
  const bad: string[] = [];
  for (const k of keys) {
    /* RE-ANCHORED 2026-12-25 (#3593 M6): the file also carries 12 keys for the verdict and signal words of the Hypothesis, On-chain and Dry-powder cards; every other key is still a failure */
    if (!/^(SEO_(ECON|HOURS)_|HYPOTHESIS_VERDICT_|ONCHAIN_VERDICT_|ONCHAIN_FLOW_|DRY_POWDER_SIGNAL_)/.test(k)) bad.push(`${k}: not a /econ-calendar, /hours or verdict key`);
    const v = (l: string) => { const r = prod.filter((x) => x[0] === k && x[1] === l); if (r.length !== 1) bad.push(`${k}/${l}: ${r.length} rows`); return r[0]?.[2] ?? ''; };
    const en = v('en');
    if (en !== EN[k]) bad.push(`${k}/en differs from lib/labelDefaults.en.json`);
    const ph = (s: string) => [...s.matchAll(/\{[a-zA-Z]+\}/g)].map((m) => m[0]).sort().join(',');
    for (const l of ['ko', 'zh', 'ru']) {
      const x = v(l);
      if (!x) continue;
      if (x === en) bad.push(`${k}/${l}: the English text`);
      if (ph(x) !== ph(en)) bad.push(`${k}/${l}: placeholders ${ph(x)} differ from ${ph(en)}`);
      if (/[A-Za-z]{12,}/.test(x.replace(/https?:\/\/\S+|LiquidityHQ/g, ''))) bad.push(`${k}/${l}: a long English word is left`);
    }
  }
  assert.deepEqual(bad, []);
  /* PM's spec names exactly these keys */
  assert.deepEqual(keys.filter((k) => k.startsWith('SEO_')).sort(), ['SEO_ECON_A2', 'SEO_ECON_A4', 'SEO_ECON_P2', 'SEO_ECON_Q2', 'SEO_ECON_Q4', 'SEO_HOURS_A1', 'SEO_HOURS_A2'], 'the migration carries other SEO keys than PM\'s spec names');
  assert.equal(keys.filter((k) => !k.startsWith('SEO_')).length, 12, 'M6 adds exactly 12 verdict and signal keys');
  /* the md5 per row the file's header promises must be the md5 of the stored value (PM checks them after applying) */
  const md5 = (s: string) => createHash('md5').update(s, 'utf8').digest('hex');
  const claimed = [...sql.matchAll(/^--\s+([A-Z][A-Z0-9_]+)\s+([a-z]{2})\s+([0-9a-f]{32})\s*$/gm)].map((m) => [m[1], m[2], m[3]]);
  assert.ok(claimed.length >= prod.length, `the header lists ${claimed.length} md5 lines for ${prod.length} rows`);
  const wrong = claimed.filter(([k, l, h]) => { const r = prod.find((x) => x[0] === k && x[1] === l); return !r || md5(r[2]) !== h; }).map((c) => c.slice(0, 2).join('/'));
  assert.deepEqual(wrong, [], 'rows whose stored value does not match the md5 in the header');
});
