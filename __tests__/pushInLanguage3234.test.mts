/* QA: PR #3234 (alerts hunt): the phone push speaks the subscriber's language, and Settings says Pro-needed before "Push active". L1-L2 run the REAL tgText over the real label rows; L3 pins how the alert job builds the push body; L4 the Settings status order; L5 the held rows.
 * WHAT THIS CANNOT PROVE: a real push on a phone, the alert job against real subscribers, or the held rows applied (PM applies them). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { tgText } from '../lib/telegramI18n.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const file = readdirSync(new URL('../supabase/migrations/', import.meta.url)).find((f) => /labels_push_in_language/.test(f)); assert.ok(file, 'CONTROL: the held migration was not found');
const sql = read('supabase/migrations/' + file!); const [prod, dev] = sql.split(/-- =+ DEV =+/); assert.ok(dev, 'no DEV block');
const ROW = /[(]'(TG_PUSH_[A-Z_]+)','([a-z]{2}(?:-[A-Z]{2})?)','((?:[^']|'')*)'[)]/g;
const rows = (block: string) => { const m: Record<string, Record<string, string>> = {}; for (const r of block.matchAll(ROW)) (m[r[1]] ??= {})[r[2]] = r[3].replace(/''/g, "'"); return m; };
const P = rows(prod), D = rows(dev);

test('L1. in English the push says "BTC: 3 signals aligned" and "standard EMA"; a missing table (a failed read) is English too', () => {
  assert.equal(tgText('TG_PUSH_ALIGNED', null, { label: 'BTC', n: 3 }), 'BTC: 3 signals aligned');
  assert.equal(tgText('TG_PUSH_ALIGNED', {}, { label: 'ETH', n: 12 }), 'ETH: 12 signals aligned');
  assert.equal(tgText('TG_PUSH_STANDARD_EMA', null), 'standard EMA');
  assert.equal(tgText('TG_PUSH_ALIGNED', undefined as never, { label: 'SOL', n: 2 }), 'SOL: 2 signals aligned');
});
test('L2. in another language the row\'s own text is used with {label} and {n} filled in, never left as a placeholder, in every one of the four locales', () => {
  for (const loc of ['ar', 'ko', 'ru', 'zh', 'vi', 'pt-BR', 'tr', 'es', 'id']) {
    const labels = { TG_PUSH_ALIGNED: P.TG_PUSH_ALIGNED[loc], TG_PUSH_STANDARD_EMA: P.TG_PUSH_STANDARD_EMA[loc] };
    const out = tgText('TG_PUSH_ALIGNED', labels, { label: 'BTC', n: 3 });
    assert.ok(out.includes('BTC') && out.includes('3'), `${loc}: ${out}`); assert.ok(!/[{}]/.test(out), `${loc}: a placeholder is left: ${out}`); assert.notEqual(out, 'BTC: 3 signals aligned', `${loc} is still English`);
    assert.equal(tgText('TG_PUSH_STANDARD_EMA', labels), P.TG_PUSH_STANDARD_EMA[loc]); assert.notEqual(P.TG_PUSH_STANDARD_EMA[loc], 'standard EMA', `${loc} standard EMA is English`);
  }
});
test('L3. the alert job reads each subscriber\'s language, builds the push body from it, and a failed read leaves English', () => {
  const s = read('app/api/telegram/alert/route.ts');
  assert.ok(s.includes("const { data: langRows } = await admin.from(T.user_settings).select('user_id, language').in('user_id', userIds.slice(i, i + 200));"), 'the language read changed');
  assert.ok(s.includes('pushLabels = await tgLabelsForAll(pushLang.values());') && s.includes('} catch { /* English */ }'), 'the label tables or the English fallback changed');
  assert.ok(s.includes("const lang = pushLang.get(sub.user_id) ?? 'en';") && s.includes('const labels = pushLabels.get(lang) ?? null;'), 'a subscriber without a language row is not English');
  assert.ok(s.includes("tgText('TG_PUSH_ALIGNED', labels, { label, n: eligible.length })"), 'the aligned line is not built from the label');
  assert.ok(s.includes("tgText('TG_PUSH_STANDARD_EMA', labels)") && !s.includes("' · standard EMA'"), 'the standard EMA words are still hardcoded English');
  assert.ok(!s.includes('signals aligned`'), 'the English aligned line is hardcoded again');
});
test('L4. Settings status line: the plan comes first (Pro-needed before "Push active" before "Push off"), so a plan that ended never reads as active', () => {
  const s = read('app/(main)/settings/page.tsx'); const a = s.indexOf("entitlementStatus === 'not_entitled' ? t('UPGRADE_GATE_PRO_FEATURE_LABEL')");
  assert.ok(a > 0, 'CONTROL: the plan-first line was not found'); const tail = s.slice(a, a + 200);
  assert.ok(tail.includes(": pushEnabled ? t('SETTINGS_PUSH_ACTIVE') : t('SETTINGS_PUSH_INACTIVE')"), 'the order changed: active is judged before the plan');
  assert.ok(s.lastIndexOf('SETTINGS_PUSH_ENABLE_FAILED', a) > a - 600, 'the error still comes before everything');
  const line = (ent: string, pushOn: boolean, err = false) => err ? 'error' : ent === 'not_entitled' ? 'pro' : pushOn ? 'active' : 'off';
  assert.equal(line('not_entitled', true), 'pro'); assert.equal(line('entitled', true), 'active'); assert.equal(line('entitled', false), 'off'); assert.equal(line('not_entitled', false), 'pro');
});
test('L5. the two new labels have an English default and rows for the ten locales (en, ar, ko, ru, zh, vi, pt-BR, tr, es, id) in the PROD and DEV block, equal in both, with the same placeholders as English, and the migration is still held', () => {
  const d = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  for (const k of ['TG_PUSH_ALIGNED', 'TG_PUSH_STANDARD_EMA']) {
    assert.ok(d[k], `${k} has no English default`); assert.deepEqual(Object.keys(P[k] ?? {}).sort(), ['ar', 'en', 'es', 'id', 'ko', 'pt-BR', 'ru', 'tr', 'vi', 'zh'], `PROD ${k}: the ten locales`); assert.deepEqual(P[k], D[k], `${k}: PROD and DEV rows differ`);
    assert.equal(P[k].en, d[k], `${k}: the English row differs from the default`);
    const ph = (x: string) => (x.match(/[{]\w+[}]/g) ?? []).sort().join(','); for (const l of Object.keys(P[k]).filter((x) => x !== 'en')) assert.equal(ph(P[k][l]), ph(d[k]), `${k} ${l}: placeholders differ`);
  }
  assert.ok(/NOT YET APPLIED/.test(sql), 'the migration lost its held note');
});
