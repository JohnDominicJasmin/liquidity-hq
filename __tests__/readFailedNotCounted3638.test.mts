/* QA, #3638 (row 214): a failed AI read says "not counted" / "nothing was charged" ONLY when the server says the use came back (refunded === true). The page's own statements are cut out of the sources and run on tables.
 *   N1 Arena READ_FAILED: refunded true gives ARENA_READ_FAILED_NOT_COUNTED; false, missing, the string "true" and null give ARENA_READ_FAILED; the corrected usage is applied either way
 *   N2 Chat: UPSTREAM_FAILED with refunded true gives AI_ERR_UNAVAILABLE; false or missing gives the CHAT_NOT_ANSWERED fallback; the 503 line follows the same rule
 *   N3 Chat route, the xAI-refused 502: it carries code UPSTREAM_FAILED and refunded = (the refund returned a number), so a refund that returned 0 (a real count) is true and null is false
 *   N4 labels: the key is in labelKeys.ts and the English defaults; the migration's English row is the default; five locales; no empty value; upserts only; every md5 line in its header is the md5 of its value
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as nodeModule from 'node:module';
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;

const src = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const must = (s: string, re: RegExp, what: string) => { const m = re.exec(s); assert.ok(m, `CONTROL: ${what} not found`); return m!; };
const arena = src('app/(main)/arena/page.tsx'), chat = src('components/GrokChat.tsx'), route = src('app/api/grok-chat/route.ts');

test('N1. Arena READ_FAILED: "not counted" only when the server says the use came back', () => {
  const block = must(arena, /if \(\(e as \{ code\?: string \}\)\.code === 'READ_FAILED'\) \{\n([\s\S]*?)\n\s*return;\n\s*\}/, 'the READ_FAILED branch')[1];
  const backExpr = must(block, /const back = ([^;]+);/, 'the refunded test')[1];
  const key = must(block, /shown\((back \? 'ARENA_READ_FAILED_NOT_COUNTED' : 'ARENA_READ_FAILED'), 'server'\);/, 'the shown-error report')[1];
  const line = must(block, /setReadError\(t\((back \? 'ARENA_READ_FAILED_NOT_COUNTED' : 'ARENA_READ_FAILED')\)\);/, 'the line drawn')[1];
  const pick = (e: unknown, expr: string) => new Function('e', `${strip(`const back = ${backExpr};`)} return ${expr};`)(e) as string;
  for (const [e, want] of [[{ code: 'READ_FAILED', refunded: true }, 'ARENA_READ_FAILED_NOT_COUNTED'], [{ code: 'READ_FAILED', refunded: false }, 'ARENA_READ_FAILED'], [{ code: 'READ_FAILED' }, 'ARENA_READ_FAILED'], [{ code: 'READ_FAILED', refunded: 'true' }, 'ARENA_READ_FAILED'], [{ code: 'READ_FAILED', refunded: null }, 'ARENA_READ_FAILED'], [{ code: 'READ_FAILED', refunded: 1 }, 'ARENA_READ_FAILED']] as const) {
    assert.equal(pick(e, line), want, `the line drawn for ${JSON.stringify(e)}`); assert.equal(pick(e, key), want, `the shown-error report for ${JSON.stringify(e)} names the line that was drawn`);
  }
  assert.match(block, /const corrected = \(e as \{ usage\?: GrokUsageInfo \}\)\.usage;\n\s*if \(corrected\) setGrokUsage\(corrected\);/, 'the corrected usage is applied in both cases (it sits after the choice, outside it)');
});

test('N2. Chat: "nothing was charged" only when the server says the use came back', () => {
  const upstream = must(chat, /if \((j\?\.code === 'UPSTREAM_FAILED' && j\?\.refunded === true)\) throw new LocalizedError\(t\('AI_ERR_UNAVAILABLE'\)\);/, 'the UPSTREAM_FAILED line')[1];
  const t503 = must(chat, /if \(res\.status === 503\) throw new LocalizedError\((j\?\.refunded === true \|\| j\?\.charged === false \? t\('AI_ERR_UNAVAILABLE'\) : t\('AI_ERR_UNAVAILABLE_PLAIN'\))\);/, 'the 503 line')[1];
  const hits = (j: unknown) => new Function('j', `return ${upstream};`)(j) as boolean;
  assert.equal(hits({ code: 'UPSTREAM_FAILED', refunded: true }), true); assert.equal(hits({ code: 'UPSTREAM_FAILED', refunded: false }), false); assert.equal(hits({ code: 'UPSTREAM_FAILED' }), false, 'missing refunded: the plain fallback'); assert.equal(hits({ code: 'UPSTREAM_FAILED', refunded: 'true' }), false);
  assert.equal(hits({ code: 'OTHER', refunded: true }), false, 'another code never takes this line'); assert.equal(hits(null), false, 'no body');
  const line503 = (j: unknown) => new Function('j', 't', `return ${t503};`)(j, (k: string) => k) as string;
  assert.equal(line503({ refunded: true }), 'AI_ERR_UNAVAILABLE'); assert.equal(line503({ charged: false }), 'AI_ERR_UNAVAILABLE'); assert.equal(line503({ refunded: false }), 'AI_ERR_UNAVAILABLE_PLAIN'); assert.equal(line503({}), 'AI_ERR_UNAVAILABLE_PLAIN'); assert.equal(line503(null), 'AI_ERR_UNAVAILABLE_PLAIN');
  /* RE-ANCHORED for #3642: the fallback mapper also takes the refunded flag (sixth argument) */
  assert.ok(chat.indexOf("j?.code === 'UPSTREAM_FAILED' && j?.refunded === true") < chat.indexOf("apiErrorText(t, res.status, j?.code, j?.error, 'CHAT_NOT_ANSWERED', j?.refunded === true)"), 'the refunded line comes before the plain fallback (which gets the flag)');
});

test('N3. the chat route\'s xAI-refused 502 says whether the use really came back', () => {
  const call = must(route, /const back = await giveBack\(\);\n\s*return apiError\('grok-chat', new Error\(`xAI answered \$\{status\}`\), 502, 'AI service error', \{ code: 'UPSTREAM_FAILED', (refunded: back !== null) \}\);/, 'the refused-answer reply');
  const refunded = (back: number | null) => new Function('back', `return { ${call[1]} }.refunded;`)(back) as boolean;
  assert.equal(refunded(null), false, 'the refund could not be made'); assert.equal(refunded(4), true, 'handed back'); assert.equal(refunded(0), true, 'a real count of 0 after the refund is still a refund');
  assert.match(route, /xAI refused: the use goes back/, 'CONTROL: this is the refused-answer path');
});

test('N4. the new label: key, default, five-language migration, md5 header', () => {
  const key = 'ARENA_READ_FAILED_NOT_COUNTED';
  assert.match(src('lib/labelKeys.ts'), new RegExp(`'${key}'`)); const defs = JSON.parse(src('lib/labelDefaults.en.json')) as Record<string, string>; assert.ok(defs[key], 'English default'); assert.notEqual(defs[key], defs.ARENA_READ_FAILED, 'a different line from the plain one');
  assert.match(defs[key], /not counted/i, 'the English default says it was not counted');
  const sql = src('supabase/migrations/20261226e_labels_ai_read_failed_not_counted.sql');
  assert.equal(/\b(drop|delete|truncate|update\s+lhq)/i.test(sql.replace(/--.*$/gm, '').replace(/on conflict[^;]*do update set[^;]*;/gi, '')), false, 'upserts only');
  for (const table of ['lhq_labels', 'lhq_dev_labels']) {
    const rows = [...sql.matchAll(new RegExp(`insert into ${table} \\(key, locale, value\\) values\\n([\\s\\S]*?)\\non conflict`, 'g'))].map((m) => m[1]); assert.equal(rows.length, 1, `${table}: one block`);
    const vals = [...rows[0].matchAll(/\('([A-Z_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)].map((m) => ({ key: m[1], locale: m[2], value: m[3].replace(/''/g, "'") }));
    assert.deepEqual(vals.map((v) => v.locale).sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${table}: five locales`); assert.ok(vals.every((v) => v.key === key && v.value.trim().length > 10), `${table}: no empty value`);
    assert.equal(vals.find((v) => v.locale === 'en')!.value, defs[key], `${table}: the English row equals the default`);
    for (const v of vals) { const m = new RegExp(`--\\s+${key} ${v.locale} ([0-9a-f]{32})`).exec(sql); assert.ok(m, `${v.locale}: md5 line`); assert.equal(createHash('md5').update(v.value).digest('hex'), m![1], `${table} ${v.locale}: the md5 in the header is the md5 of the value`); }
  }
});
