/* THE WORDS AROUND THE PRICE (QA, 28 Dec; #1630 boxes "Emails, the trial banner, the trial-ended notice and the upgrade window: no old price, no two-week plan", "The two-week plan is gone from every page; a member
 * already on it keeps the right words in Settings", "/upgrade: ... Nothing is struck out ... No \"most popular\" ... a number of places left only when it is the real count").
 * Reads the shipped words: lib/labelDefaults.*.json (English defaults) and every labels migration in supabase/migrations in file order (a later row for a key replaces an earlier one, as the table does),
 * for EVERY language the migrations carry; and the source of the pages and components named. No network, no browser.
 *   T1  the words of the emails, the trial banner, the trial-ended notice and the upgrade page and window (keys EMAIL_*, TRIAL_*, UPGRADE_*, PAYMENT_*): no two-week wording and no $49 / $490 / $20, in every language
 *       - a legacy row that says "two weeks" is allowed ONLY if no page, component or library file reads its key (a dead row), and is PRINTED
 *   T2  the code of the mails and notices (lib/email.ts, lib/emailCopy.ts, TrialBanner, TrialEndedNotice, UpgradeGateModal): no two-week wording, no old price typed
 *   T3  Settings > Subscription: the price line has one key per period (monthly, yearly, two weeks), each in every language with {price} inside, and no amount typed in the words; the price comes from lib/pricing;
 *       Switch to yearly is offered to the monthly plans only (monthly, founding, standard), never to a yearly or a two-week plan
 *   T4  /upgrade: nothing struck out (no line-through in the page, the offer or its styles), no "most popular", and no places-left NUMBER is drawn (the note says "the first N members" only); the places-left
 *       count the page reads (seatsLeft) is not rendered by any component, so no number can disagree with the server's count
 * Each cell was shown red by a planted fault (see the PR). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMonthlyPlan, isYearlyPlan, PLAN_IDS } from '../lib/pricing.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** every key in every language, the migrations in file order laid over the English defaults */
/** the English default files, each on its own: a value in ANY of them can reach a visitor when the table has no row for the key */
function defaultLayers(): Array<{ file: string; words: Record<string, string> }> {
  return ['lib/labelDefaults.en.json', 'lib/labelDefaults.critical.json', 'lib/labelDefaults.rest.json'].filter((f) => fs.existsSync(path.join(ROOT, f))).map((file) => ({ file, words: JSON.parse(read(file)) as Record<string, string> }));
}
function shipped(): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = { en: {} };
  for (const f of ['lib/labelDefaults.en.json', 'lib/labelDefaults.critical.json', 'lib/labelDefaults.rest.json']) { if (fs.existsSync(path.join(ROOT, f))) Object.assign(out.en, JSON.parse(read(f))); }
  const dir = path.join(ROOT, 'supabase', 'migrations');
  for (const file of fs.readdirSync(dir).filter((x) => /label.*\.sql$/i.test(x)).sort()) {
    const sql = read(`supabase/migrations/${file}`);
    for (const m of sql.matchAll(/\('([A-Z0-9_]+)'\s*,\s*'([a-zA-Z-]+)'\s*,\s*'((?:[^']|'')*)'\s*\)/g)) { (out[m[2]] ??= {})[m[1]] = m[3].replace(/''/g, "'"); }
  }
  return out;
}
const TWO_WEEKS = /two[- ]weeks?|2[- ]weeks?|fortnight|bi-?weekly|every two weeks|2주|두 주|격주|两周|2周|双周|две недели|2 недел|двух недел|раз в две|أسبوعين|اسبوعين/i;
const OLD_PRICE = /\$\s?(49|490|20)(?!\d|[.,]\d)|(?<![\d,.])(49|490|20)\s?\$|(?<![\d,.])(49|490)\s?(USD|US\$)/i;
const ALL_SOURCES = (() => { const files: string[] = []; const walk = (d: string) => { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { if (e.name.startsWith('.')) continue; const p = `${d}/${e.name}`; if (e.isDirectory()) { if (!/node_modules|\.next/.test(e.name)) walk(p); } else if (/\.(tsx?|mts)$/.test(e.name)) files.push(p); } }; for (const d of ['app', 'components', 'lib']) walk(d); return files; })();
/** the files that READ a key to draw it: the registry of key names (lib/labelKeys.ts) only lists it */
const readers = (key: string) => ALL_SOURCES.filter((f) => f !== 'lib/labelKeys.ts' && read(f).includes(key));

test('T1. the words of the emails, the trial banner, the trial-ended notice and the upgrade page: no two-week wording and no old price, in every language', () => {
  const words = shipped(); const langs = Object.keys(words); assert.ok(langs.length >= 4, `languages found: ${langs.join(' ')}`);
  const bad: string[] = []; const dead: string[] = []; let checked = 0;
  for (const { file, words: layer } of defaultLayers()) for (const [key, val] of Object.entries(layer)) {
    if (!/^(EMAIL_|TRIAL|UPGRADE_|PAYMENT_)/.test(key) || typeof val !== 'string') continue; checked++;
    if (OLD_PRICE.test(val)) bad.push(`${file} ${key}: an old price`);
    if (TWO_WEEKS.test(val) && readers(key).length > 0) bad.push(`${file} ${key}: two-week wording, read by ${readers(key).slice(0, 2).join(', ')}`);
  }
  for (const lang of langs) for (const [key, val] of Object.entries(words[lang])) {
    if (!/^(EMAIL_|TRIAL|UPGRADE_|PAYMENT_)/.test(key)) continue; checked++;
    if (OLD_PRICE.test(val)) bad.push(`${lang} ${key}: an old price`);
    if (TWO_WEEKS.test(val)) { if (readers(key).length === 0) dead.push(`${lang} ${key}`); else bad.push(`${lang} ${key}: two-week wording, read by ${readers(key).slice(0, 2).join(', ')}`); }
  }
  console.log(`[PRICEGAPS] T1: ${checked} rows in ${langs.length} languages (${langs.join(' ')}); dead legacy rows with two-week wording (no file reads them): ${[...new Set(dead.map((d) => d.split(' ')[1]))].join(' ') || 'none'}`);
  assert.deepEqual(bad, []);
  assert.ok(checked > 100, `rows checked: ${checked}`);
});

test('T2. the code of the mails and notices: no two-week wording and no old price typed', () => {
  for (const f of ['lib/email.ts', 'lib/emailCopy.ts', 'components/TrialBanner.tsx', 'components/TrialEndedNotice.tsx', 'components/UpgradeGateModal.tsx', 'components/UpgradeOffer.tsx']) {
    const code = strip(read(f)); assert.ok(code.length > 200, `${f} read`);
    assert.doesNotMatch(code, TWO_WEEKS, `${f}: two-week wording`); assert.doesNotMatch(code, OLD_PRICE, `${f}: an old price typed`);
  }
});

test('T3. Settings > Subscription: one price key per period in every language with {price}, no amount typed in the words; Switch to yearly for the monthly plans only', () => {
  const words = shipped();
  for (const lang of ['en', 'ko', 'zh', 'ru']) for (const key of ['SETTINGS_SUB_PRICE_MONTHLY', 'SETTINGS_SUB_PRICE_YEARLY', 'SETTINGS_SUB_PRICE_FORTNIGHTLY']) {
    const v = words[lang]?.[key]; assert.ok(v, `${lang} ${key} exists`); assert.match(v, /\{price\}/, `${lang} ${key} carries {price}`); assert.doesNotMatch(v, /\$\s?\d|\d\s?\$/, `${lang} ${key}: no amount typed`);
  }
  assert.match(words.en.SETTINGS_SUB_PRICE_FORTNIGHTLY, TWO_WEEKS, 'the two-week line says so (for a member still on that plan)');
  assert.doesNotMatch(words.en.SETTINGS_SUB_PRICE_MONTHLY, TWO_WEEKS); assert.doesNotMatch(words.en.SETTINGS_SUB_PRICE_YEARLY, TWO_WEEKS);
  const sc = strip(read('components/SubscriptionCancel.tsx'));
  assert.match(sc, /planPrice\(plan as PlanId\)/, 'the price is read from lib/pricing'); assert.match(sc, /SETTINGS_SUB_PRICE_FORTNIGHTLY/); assert.doesNotMatch(sc, /\$\s?\d/, 'no amount typed in the component');
  assert.match(sc, /!cancelled && isMonthlyPlan\(plan\) && !paid && <SwitchToYearly/, 'Switch to yearly is drawn only for a monthly plan, not cancelled, not just paid');
  for (const p of PLAN_IDS) { const monthly = p === 'monthly' || p === 'founding_monthly' || p === 'standard_monthly'; assert.equal(isMonthlyPlan(p), monthly, `${p}: isMonthlyPlan`); assert.equal(isYearlyPlan(p), p === 'annual' || p === 'founding_annual' || p === 'standard_annual', `${p}: isYearlyPlan`); }
  assert.equal(isMonthlyPlan(null), false); assert.equal(isMonthlyPlan(undefined), false); assert.equal(isMonthlyPlan('fortnightly'), false, 'a member on the two-week plan is not offered the switch');
});

test('T4. /upgrade: nothing struck out, no "most popular", no places-left number drawn', () => {
  const page = strip(read('app/(main)/upgrade/page.tsx')); const offer = strip(read('components/UpgradeOffer.tsx'));
  for (const [name, code] of [['the page', page], ['the offer', offer]] as const) {
    assert.doesNotMatch(code, /line-through|<s>|<del>|<strike>|textDecoration\s*:\s*['"]line-through/i, `${name}: a struck-out price`);
    assert.doesNotMatch(code, /popular|best value|best deal|most chosen/i, `${name}: a "most popular" style label`);
  }
  const css = read('app/globals.css'); const uo = css.split('\n').filter((l) => /\.uo-/.test(l)).join('\n');
  assert.doesNotMatch(uo, /line-through/, 'the offer styles strike nothing'); assert.ok(uo.length > 500, 'the .uo- styles were read');
  const words = shipped();
  for (const lang of ['en', 'ko', 'zh', 'ru']) for (const key of Object.keys(words[lang]).filter((k) => /^UPGRADE_OFFER_/.test(k))) assert.doesNotMatch(words[lang][key], /most popular|best value|가장 인기|最受欢迎|самый популярный/i, `${lang} ${key}`);
  /* the places-left count: read into the quote, drawn by nothing */
  const drawers = ALL_SOURCES.filter((f) => /\.tsx$/.test(f) && /seatsLeft/.test(strip(read(f))));
  assert.deepEqual(drawers, [], `components that mention seatsLeft: ${drawers.join(', ')}`);
  assert.match(words.en.UPGRADE_OFFER_FOUNDING_LEAD ?? '', /first \{seats\} members/i, 'the note names the first N members, not how many are left');
  assert.doesNotMatch(words.en.UPGRADE_OFFER_FOUNDING_LEAD + words.en.UPGRADE_OFFER_PRICE_STAYS + (words.en.UPGRADE_OFFER_FOUNDING_AFTER ?? ''), /\b(left|remaining|only \d+)\b/i, 'no count of places left in the note');
});
