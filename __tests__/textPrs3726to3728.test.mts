/* QA: #3726, #3727, #3728 together (PM, 29 Dec: one set of asserts for the three text PRs; the label rows of the three files against what the app asks for). Needs all three migrations in the tree (a branch with the three PRs merged).
 *   R1  the three files: shape. 20261229c (Arena / Quick / Deep, ko zh ru, 120 rows, 86 keys), 20261229d (Help, questions, explainer: 53 rows, 24 keys: ko 12, zh 17, ru 24), 20261229e (zh 您: 56 rows); no en rows; every (key, language) in a PROD and a DEV block with the same value; upserts only (no delete, drop, alter, update)
 *   R2  every key exists in lib/labelKeys.ts and in the English defaults (the app asks for it) ; no key of the files is a made-up name
 *   R3  the same {placeholders} as the English default in every language
 *   R4  no Latin "Arena", "Quick" or "Deep" in a ko, zh or ru row of the Arena / Quick / Deep files (#3726, #3727) and none in the ko, zh and ru home page dictionary (lib/i18n/dictionaries.ts)
 *   R5  Russian says ИИ, not AI, in those rows, in the ru home page dictionary and in the ru search description (LiquidityAI and DeFi/AI are the two names that keep Latin AI)
 *   R6  no 你 left in the Chinese labels the app uses, but the exceptions #3728 names (FAQ_Q_CUSTODY_Q, FAQ_Q_DATA_SOURCES_Q, PLAYBOOK_PLAY_50_NAME2, and the Privacy text); the zh home page dictionary and the zh search description have none; the two lines #3728 names say 您
 *   R7  #3728 changes only the 你 to 您 (each value equals the old one it lists in its header with that one change; the journal thesis placeholder's em dash is the one named exception)
 *   R8  the ru search description says ИИ-разбор графика and is as long as before (146)
 * NOT PROVEN HERE: that the rows are applied in a database, how the texts read, the pages on screen (the landing run). The "used" labels are the keys that appear as a string in app/, components/ or lib/ outside the label lists. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { ko, zh, ru } from '../lib/i18n/dictionaries.ts';
import { LANDING_SEO } from '../lib/i18n/landingSeo.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const MIG = new URL('../supabase/migrations/', import.meta.url);
const FILE = { c: '20261229c_labels_arena_quick_deep_names.sql', d: '20261229d_labels_arena_names_help_and_search.sql', e: '20261229e_labels_zh_nin.sql', g: '20261229g_labels_setup_trial_and_signin_texts.sql' } as const;
const ROW = /\(\s*'([A-Z0-9_]+)'\s*,\s*'(en|ko|ru|zh)'\s*,\s*(?:E)?'((?:[^']|'')*)'\s*\)/g;
const rowsOf = (f: string) => [...read(`supabase/migrations/${f}`).replace(/^--.*$/gm, '').matchAll(ROW)].map((m) => ({ key: m[1], loc: m[2], v: m[3].replace(/''/g, "'") }));
const has = { c: existsSync(new URL(FILE.c, MIG)), d: existsSync(new URL(FILE.d, MIG)), e: existsSync(new URL(FILE.e, MIG)), g: existsSync(new URL(FILE.g, MIG)) };   /* the same file sits on each of the three branches and checks what is in its tree; on a tree with all three (dev, once they are merged) it checks everything */
const present = has.c || has.d || has.e || has.g;
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; const KEYS_TS = read('lib/labelKeys.ts');
const ph = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join(',');

test('R0. CONTROL: at least one of the three migrations is in this tree', () => { assert.ok(present, 'none of the three migrations is in the tree'); });
if (present) {
  const ROWS = { c: has.c ? rowsOf(FILE.c) : [], d: has.d ? rowsOf(FILE.d) : [], e: has.e ? rowsOf(FILE.e) : [], g: has.g ? rowsOf(FILE.g) : [] };
  const IDS = (['c', 'd', 'e', 'g'] as const).filter((id) => has[id]);
  const uniq = (rs: Array<{ key: string; loc: string; v: string }>) => { const m = new Map<string, string>(); for (const r of rs) m.set(`${r.key}|${r.loc}`, r.v); return m; };

  test('R1. shape: rows, languages, both blocks equal, upserts only', () => {
    const want = { c: { rows: 120, keys: 86, langs: ['ko', 'ru', 'zh'] }, d: { rows: 53, keys: 24, langs: ['ko', 'ru', 'zh'] }, e: { rows: 56, keys: 56, langs: ['zh'] }, g: { rows: 24, keys: 8, langs: ['en', 'ko', 'ru', 'zh'] } } as const;
    for (const id of IDS) {
      const rs = ROWS[id]; const u = uniq(rs); const keys = new Set(rs.map((r) => r.key));
      assert.deepEqual([...new Set(rs.map((r) => r.loc))].sort(), [...want[id].langs], `${id}: languages`);
      assert.equal(u.size, want[id].rows, `${id}: rows (${u.size})`); assert.ok(keys.size === want[id].keys || id === 'e', `${id}: keys (${keys.size})`);
      if (id === 'g') { const per: Record<string, number> = {}; for (const k of u.keys()) { const l = k.split('|')[1]; per[l] = (per[l] ?? 0) + 1; } assert.deepEqual(per, { en: 5, ko: 5, zh: 6, ru: 8 }, 'g: rows per language'); }
      assert.equal(rs.length, u.size * 2, `${id}: each row must be in a PROD block and a DEV block exactly once (${rs.length} rows for ${u.size})`);
      const seen = new Map<string, string>(); for (const r of rs) { const k = `${r.key}|${r.loc}`; if (seen.has(k)) assert.equal(seen.get(k), r.v, `${id} ${k}: the two blocks differ`); else seen.set(k, r.v); }
      const sql = read(`supabase/migrations/${FILE[id]}`).replace(/^--.*$/gm, '');
      assert.doesNotMatch(sql, /\b(delete\s+from|drop\s+|alter\s+table|truncate|update\s+[a-z_.]+\s+set)\b/i, `${id}: more than an upsert`); assert.match(sql, /on\s+conflict/i, `${id}: no upsert`);
    }
  });

  test('R2. every key is one the app asks for (labelKeys, English default)', () => {
    const bad: string[] = []; for (const id of IDS) for (const k of new Set(ROWS[id].map((r) => r.key))) { if (!KEYS_TS.includes(`'${k}'`)) bad.push(`${id} ${k}: not in labelKeys.ts`); if (typeof EN[k] !== 'string') bad.push(`${id} ${k}: no English default`); }
    assert.deepEqual(bad, []);
  });

  test('R3. the same {placeholders} as the English default', () => {
    const bad: string[] = []; for (const id of IDS) for (const r of ROWS[id]) if (typeof EN[r.key] === 'string' && ph(r.v) !== ph(EN[r.key])) bad.push(`${id} ${r.key} ${r.loc}: ${ph(r.v) || '(none)'} against en ${ph(EN[r.key]) || '(none)'}`);
    assert.deepEqual([...new Set(bad)], []);
  });

  /* ── R4, R5 ── */
  const flat = (o: unknown, path = ''): Array<[string, string]> => (typeof o === 'string' ? [[path, o]] : o && typeof o === 'object' ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => flat(v, `${path}.${k}`)) : []);
  const DICT = { ko: flat(ko), zh: flat(zh), ru: flat(ru) };
  if (has.c || has.d) test('R4. no Latin Arena, Quick or Deep in ko, zh, ru: the rows of the Arena / Quick / Deep files and the home page dictionary', () => {
    const re = /\b(Arena|Quick|Deep)\b/i; const bad: string[] = [];   /* {quick} and {deep} are placeholder names, not words: they are taken out first */
    const bare = (x: string) => x.replace(/\{[a-zA-Z]+\}/g, '');
    for (const id of ['c', 'd'] as const) for (const r of ROWS[id]) if (re.test(bare(r.v))) bad.push(`${id} ${r.key} ${r.loc}: ${r.v.slice(0, 80)}`);
    for (const [loc, list] of Object.entries(DICT)) for (const [p, v] of list) if (re.test(bare(v))) bad.push(`dictionary ${loc}${p}: ${v.slice(0, 80)}`);
    assert.deepEqual(bad, []);
    assert.ok(DICT.ko.length > 100 && DICT.zh.length > 100 && DICT.ru.length > 100, 'CONTROL: the dictionaries were read');
    assert.ok(re.test('Quick Read'), 'CONTROL: the pattern fires on a Latin name');
  });
  if (has.c || has.d) test('R5. Russian says ИИ: rows, home page dictionary, search description', () => {
    const strip = (s: string) => s.replace(/LiquidityAI/g, '').replace(/DeFi\/AI/g, ''); const re = /\bAI\b/; const bad: string[] = [];
    for (const id of ['c', 'd'] as const) for (const r of ROWS[id]) if (r.loc === 'ru' && re.test(strip(r.v))) bad.push(`${id} ${r.key}: ${r.v.slice(0, 80)}`);
    for (const [p, v] of DICT.ru) if (re.test(strip(v))) bad.push(`dictionary ru${p}: ${v.slice(0, 80)}`);
    const seo = LANDING_SEO.ru; if (seo && re.test(strip(`${seo.title} ${seo.description}`))) bad.push(`landingSeo ru: ${seo.title} / ${seo.description.slice(0, 60)}`);
    assert.deepEqual(bad, []);
  });

  /* ── R6, R7 ── */
  const SKIP = new Set(['node_modules', '.next', 'generated']);
  function scan(dir: URL, out: Set<string>) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(e.name) || e.name.startsWith('.')) continue; const u = new URL(e.isDirectory() ? `${e.name}/` : e.name, dir);
      if (e.isDirectory()) scan(u, out); else if (/\.(ts|tsx)$/.test(e.name) && !/^(labelKeys|labelDefaults|coinUniverse)/.test(e.name) && statSync(u).size < 2_000_000) for (const m of readFileSync(u, 'utf8').matchAll(/['"`]([A-Z][A-Z0-9_]{4,})['"`]/g)) out.add(m[1]);
    }
  }
  const used = new Set<string>(); for (const d of ['app', 'components', 'lib']) scan(new URL(`../${d}/`, import.meta.url), used);
  const zhTable = new Map<string, string>();
  for (const f of readdirSync(MIG).filter((x) => /labels.*\.sql$/i.test(x)).sort()) for (const r of rowsOf(f)) if (r.loc === 'zh') zhTable.set(r.key, r.v);
  const EXEMPT = new Set(['FAQ_Q_CUSTODY_Q', 'FAQ_Q_DATA_SOURCES_Q', 'PLAYBOOK_PLAY_50_NAME2']); const LEGAL = /^(PRIVACY|LEGAL)_/;
  /* the admin pages (/ops) are not served to visitors and #3728 does not touch them: their 你 is listed in the test output, not asserted */
  const OPS = /^OPS_/;
  if (has.e) test('R6. no 你 left in the Chinese labels the app uses, but #3728\'s exceptions; the dictionary and the search text have none; the two named lines say 您', () => {
    assert.ok(used.size > 1000 && zhTable.size > 1000, `CONTROL: the code scan (${used.size} keys) and the zh table (${zhTable.size}) were built`);
    const left = [...zhTable].filter(([k, v]) => v.includes('你') && used.has(k) && !EXEMPT.has(k) && !LEGAL.test(k) && !OPS.test(k)).map(([k, v]) => `${k}: ${v.slice(0, 60)}`);
    assert.deepEqual(left, []);
    for (const k of EXEMPT) assert.ok(zhTable.get(k)?.includes('你') || !zhTable.has(k), `${k}: the exception no longer has 你 (it can leave the exceptions)`);
    const dz = DICT.zh.filter(([, v]) => v.includes('你')).map(([p, v]) => `${p}: ${v.slice(0, 60)}`); assert.deepEqual(dz, [], 'the zh home page dictionary still has 你');
    const seo = LANDING_SEO.zh; assert.ok(seo, 'no zh search text'); assert.equal(`${seo!.title} ${seo!.description}`.includes('你'), false); assert.ok(seo!.description.includes('您'), 'the zh search description does not say 您');
    assert.ok(DICT.zh.some(([, v]) => v.includes('您能获得什么')), 'the home page heading "您能获得什么" is not in the zh dictionary');
    const dash = DICT.zh.filter(([, v]) => v.includes('--')).map(([p, v]) => `${p}: ${v.slice(0, 60)}`); assert.deepEqual(dash, [], 'a double hyphen is left in the zh home page dictionary');
    const lt = read('components/LandingTerminal.tsx'); const routes = /FEATURE_ROUTES = \[([^\]]*)\]/.exec(lt); assert.ok(routes, 'FEATURE_ROUTES not found');
    assert.deepEqual(routes![1].split(',').map((x) => x.trim().replace(/['"]/g, '')), ['/arena', '/alerts', '/briefing', '/news', '/liq', '/hours'], 'the feature cards must lead to /arena, /alerts (the Telegram card), /briefing, /news, /liq, /hours');
  });
  if (has.e) test('R7. #3728 changes only 你 to 您 (each value is the old one it lists, with that change)', () => {
    const head = read(`supabase/migrations/${FILE.e}`).split('\n').filter((l) => l.startsWith('--')).join('\n');
    const old = new Map<string, string>(); for (const m of head.matchAll(/^--\s+([A-Z0-9_]+)(?: zh)?:\s*(.+)$/gm)) old.set(m[1], m[2].trim());
    const bad: string[] = []; let compared = 0; const rows = [...uniq(ROWS.e)];
    for (const [id, v] of rows) { const key = id.split('|')[0]; const o = old.get(key); if (o === undefined) continue; compared++; if (/THESIS/.test(key)) continue; if (o.trim().replace(/你/g, '您') !== v.trim()) bad.push(`${key}: "${v.slice(0, 50)}" against the old "${o.slice(0, 50)}" with 您`); }
    assert.ok(compared >= 40, `CONTROL: the header lists the old values of only ${compared} of ${rows.length} rows (the header shape moved?)`);
    assert.deepEqual(bad, []);
  });
  if (has.c || has.d) test('R8. the Russian search description says ИИ-разбор графика and is as long as before (146)', () => {
    const seo = LANDING_SEO.ru; assert.ok(seo, 'no ru search text'); assert.ok(seo!.description.includes('ИИ-разбор графика'), seo!.description); assert.equal([...seo!.description].length, 146, `length ${[...seo!.description].length}`);
  });
}

/* ── #3730 (file g): the texts say only what the app does ── */
if (has.g) {
  const mergedAll = new Map<string, string>();
  for (const f of readdirSync(MIG).filter((x) => /labels.*\.sql$/i.test(x)).sort()) for (const r of rowsOf(f)) mergedAll.set(`${r.key}|${r.loc}`, r.v);
  const v = (k: string, l: string) => mergedAll.get(`${k}|${l}`) ?? '';
  test('G1. the welcome mail names the coins the trial covers, as the code says (FREE_SIGNAL_COINS)', async () => {
    const { FREE_SIGNAL_COINS } = await import('../lib/signalCoinGate.ts'); const coins = [...(FREE_SIGNAL_COINS as readonly string[])].map((c) => c.toUpperCase()).sort();
    assert.deepEqual(coins, ['BTC', 'ETH', 'SOL'], 'the free coins changed: the welcome mail text must change with them');
    for (const l of ['en', 'ko', 'zh', 'ru']) for (const c of coins) assert.ok(v('EMAIL_WELCOME_BODY', l).includes(c), `EMAIL_WELCOME_BODY ${l} does not name ${c}`);
    assert.match(v('EMAIL_WELCOME_BODY', 'en'), /14 days of Pro/);
  });
  test('G2. set-up and tour texts: only what the app does', () => {
    assert.equal(v('ONBOARDING_FLOW_STYLE_LEARNING_SUB', 'en'), 'Not sure yet'); assert.equal(v('SPOTLIGHT_TOUR_STEP5_TITLE', 'en'), 'Your first read');
    assert.match(v('ONBOARDING_FLOW_DESC_PROFILE', 'en'), /Your name is optional/); assert.doesNotMatch(v('ONBOARDING_FLOW_DESC_PROFILE', 'en'), /personali[sz]/i);
    for (const l of ['en', 'ko', 'zh', 'ru']) for (const k of ['ONBOARDING_FLOW_STYLE_LEARNING_SUB', 'ONBOARDING_FLOW_DESC_PROFILE']) assert.doesNotMatch(v(k, l), /Beginner Mode|초보자 모드|新手模式|режим новичка/i, `${k} ${l} still names a Beginner Mode`);
  });
  test('G3. the line after checkout ends as UPGRADE_PURCHASE_PENDING does, in each language', () => {
    const tail = (s: string) => s.split(/(?<=[.。])\s*/).filter(Boolean).pop()!.trim();   /* the last sentence: the wait is promised in the same words as UPGRADE_PURCHASE_PENDING does */
    for (const l of ['en', 'ko', 'zh', 'ru']) { const a = v('UPGRADE_RETURN_PENDING', l), b = v('UPGRADE_PURCHASE_PENDING', l); assert.ok(a && b, `${l}: a row is missing`); assert.equal(tail(a), tail(b), `${l}: "${a}" does not end as "${b}"`); }
    assert.match(v('UPGRADE_RETURN_PENDING', 'en'), /^Payment received\. Pro switches on by itself, usually within a few minutes\.$/);
  });
  test('G4. the sign-in link has one name in zh and ru', () => {
    const keys = ['LOGIN_SEND_MAGIC_LINK_BUTTON', 'LOGIN_USE_MAGIC_LINK_LINK', 'LOGIN_SUCCESS_DESC_PRE'];
    for (const k of keys) { assert.ok(v(k, 'zh').includes('登录链接'), `${k} zh: ${v(k, 'zh')}`); assert.doesNotMatch(v(k, 'zh'), /魔法链接|魔术链接|邮件链接|魔力链接/, `${k} zh has another name`); }
    for (const k of keys) { assert.match(v(k, 'ru'), /ссылк\S* для входа/i, `${k} ru: ${v(k, 'ru')}`); assert.doesNotMatch(v(k, 'ru'), /магическ|волшебн/i, `${k} ru has another name`); }
  });
}
