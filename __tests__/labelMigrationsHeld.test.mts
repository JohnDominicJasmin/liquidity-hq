/* The held label migrations (header "NOT YET APPLIED TO ANY DATABASE") must agree with the build, because a STORED en row overrides the shipped default (the migrations' own headers say so):
 *   M1  every English row in a held migration equals the value shipped in lib/labelDefaults.en.json, for both the PROD and the DEV block (a drift means the page shows different words depending on whether the migration ran)
 *   M2  the PROD and DEV blocks carry the same keys and the same values (they are one change applied to two projects)
 *   M3  every key that has an en row has ko, zh and ru rows too, and every {placeholder} in the English text is in each translation (a translation without {n} prints "{n}" or drops the number)
 *   M4  every key in a held migration is registered in lib/labelKeys.ts (an unregistered key is never read)
 *   M5  CONTROL: at least one held migration was found when this runs on a branch that has them, and each parsed block yields rows (a changed SQL layout must turn this red, not green)
 * Branch-agnostic: it reads whatever held migrations the checked-out tree has, so it travels with each PR's pins and runs again on the integration branch. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const defaults = JSON.parse(readFileSync(new URL('lib/labelDefaults.en.json', root), 'utf8')) as Record<string, string>;
const keysSrc = readFileSync(new URL('lib/labelKeys.ts', root), 'utf8');
const dir = new URL('supabase/migrations/', root);
const heldFiles = readdirSync(dir).filter((f) => /_labels_.*\.sql$/.test(f)).filter((f) => /NOT YET APPLIED TO ANY DATABASE/.test(readFileSync(new URL(f, dir), 'utf8'))).sort();
/* A _dev / _prod PAIR IS ONE MIGRATION (2 Jan 2027, 20270103a_labels_stricter_switch_dev.sql + _prod.sql: the DEV half was applied first, so it was not rewritten into one file): a pair is named BASE.sql here, its PROD rows come from BASE_prod.sql and its DEV rows from BASE_dev.sql, and every rule below (M1 to M4) reads it exactly as it reads a one-file migration. CONTROLS: a pair with only one half, or whose halves carry different rows (M2), is red. */
const halfOf = (f: string) => /^(.*)_(dev|prod)\.sql$/.exec(f);
const held = [...new Set(heldFiles.map((f) => { const m = halfOf(f); return m ? m[1] + '.sql' : f; }))].sort();
const isPair = (f: string) => heldFiles.some((h) => h === f.replace(/\.sql$/, '_dev.sql') || h === f.replace(/\.sql$/, '_prod.sql'));

/* Keys a later release removed from the page on purpose: their database rows stay, unread. marketReadNoWall2805 N4 proves nothing registers, ships or reads them, so this list cannot hide a key that is merely unregistered. */
const RETIRED = new Set(['ORDER_WALL', 'TIGHT', 'NEARBY', 'FAR', 'NO_WALLS', 'WALL_TIGHT', 'WALL_CLOSE', 'WALL_AWAY', 'WALL_FAR', 'WALL_TOO_FAR'].map((k) => 'MARKET_READ_TXT_' + k));

/* ONE NAMED EXCEPTION (#3665, owner 27 Dec): the News page no longer says how many sources are down, so NEWS_SOURCES_DOWN has no shipped default and is not registered any more. The old migration 20261214zj is already applied live and stays as it is: its rows for this key remain in the databases, unread. This is not a general rule: M6 below turns red if the key comes back in the key list, the defaults or any page. */
const RETIRED_BY_3665 = new Set(['NEWS_SOURCES_DOWN']);

/* SECOND NAMED EXCEPTION (#3700, owner 28 Dec): the Channel breakout strategy is removed, so its labels have no shipped default and are not registered any more. The old migrations that created them stay (applied live or held) and their rows stay unread. M7 guards that they stay retired. */
const RETIRED_BY_3700 = new Set(['STRAT_CHANNEL_NAME', 'STRAT_CHANNEL_DESC', 'STRAT_CHANNEL_BUY', 'STRAT_CHANNEL_SELL', 'STRAT_CHANNEL_WAIT', 'STRAT_CHANNEL_WAIT_NONE', 'STRAT_OV_CHANNEL_TOP', 'STRAT_OV_CHANNEL_BOTTOM', 'DRAW_STRUCTURE_LEVELS_CAPTION', 'UPGRADE_CMP_CHANNEL', 'UPGRADE_PRO_FEATURE_CHANNEL_BOX']);

/* 31 Dec 2026 (the EMA stack has one name on every timeframe): STRAT_EMASTACK_NAME_4H is no longer registered or shipped. The held file 20261230q that created it stays (its row stays unread in the database); nothing reads the key, and emaLineSet L3 guards that it stays gone from code and defaults. */
const RETIRED_BY_EMA_NAME = new Set(['STRAT_EMASTACK_NAME_4H']);

type Rows = Map<string, Map<string, string>>;   // key -> locale -> value
/* two letters or language-REGION (pt-BR), and an optional E prefix (an escape string: TG_BOT_HELP has line breaks): the old pattern read neither, so those rows were never checked (#2638) */
const ROW = /\('([A-Za-z0-9_]+)','([a-z]{2}(?:-[A-Z]{2})?)',(E?)'((?:[^']|'')*)'\)/g;
function parse(block: string): Rows {
  const out: Rows = new Map();
  for (const m of block.matchAll(ROW)) { if (!out.has(m[1])) out.set(m[1], new Map()); out.get(m[1])!.set(m[2], m[4].replace(/''/g, "'").replace(m[3] === 'E' ? /\\(.)/g : /$^/g, (_w, c: string) => (c === 'n' ? '\n' : c))); }
  return out;
}
function blocksOf(f: string) {
  if (isPair(f)) { const base = f.replace(/\.sql$/, ''); const d = base + '_dev.sql', p = base + '_prod.sql'; assert.ok(heldFiles.includes(d) && heldFiles.includes(p), `${f}: a pair needs BOTH halves (${d} and ${p}); found ${heldFiles.filter((h) => h.startsWith(base)).join(', ')}`); return { prod: parse(readFileSync(new URL(p, dir), 'utf8').replace(/\r\n/g, '\n')), dev: parse(readFileSync(new URL(d, dir), 'utf8').replace(/\r\n/g, '\n')) }; }
  return blocks(readFileSync(new URL(f, dir), 'utf8'));
}
const sqlOf = (f: string) => (isPair(f) ? readFileSync(new URL(f.replace(/\.sql$/, '_prod.sql'), dir), 'utf8') + readFileSync(new URL(f.replace(/\.sql$/, '_dev.sql'), dir), 'utf8') : readFileSync(new URL(f, dir), 'utf8'));
function blocks(sql: string) {
  sql = sql.replace(/\r\n/g, '\n');   /* a Windows checkout turns line breaks in a value into CRLF; CI (Linux) never sees it */
  const p = sql.indexOf('===================== PROD'), d = sql.indexOf('============ DEV');
  assert.ok(p >= 0 && d > p, 'the PROD / DEV block markers were not found: the migration layout changed');
  return { prod: parse(sql.slice(p, d)), dev: parse(sql.slice(d)) };
}

test('M5b. CONTROL: every _dev half has its _prod half and the reverse (a pair with one half missing is red, not skipped)', () => { for (const f of heldFiles) { const m = halfOf(f); if (m) assert.ok(heldFiles.includes(m[1] + (m[2] === 'dev' ? '_prod' : '_dev') + '.sql'), `${f} has no other half`); } });
test('M5. CONTROL: the held migrations parse into non-empty PROD and DEV blocks (skipped only when this tree has none)', (t) => {
  if (held.length === 0) { t.skip('no held label migration in this tree'); return; }
  for (const f of held) { const b = blocksOf(f); assert.ok(b.prod.size > 0 && b.dev.size > 0, `${f}: a block parsed to zero rows`); }
});

for (const f of held) {
  const { prod, dev } = blocksOf(f);
  test(`M1. ${f}: the English rows equal the shipped defaults (PROD and DEV)`, () => {
    /* A KEY A LATER HELD MIGRATION REWRITES IS JUDGED IN THAT LATER FILE (its en row is the one that wins once both ran); judging it here against the current default turns red the moment the wording moves on. */
    const later = held.slice(held.indexOf(f) + 1).map((g) => blocksOf(g).prod);
    for (const [name, rows] of [['PROD', prod], ['DEV', dev]] as const) for (const [k, loc] of rows) {
      const en = loc.get('en'); if (en === undefined) continue;
      if (RETIRED_BY_3700.has(k)) continue;   // retired by #3700 (see RETIRED_BY_3700); M7 guards it
      if (RETIRED_BY_3665.has(k)) continue;   // retired on purpose (see RETIRED_BY_3665); M6 guards that it stays retired
      if (RETIRED_BY_EMA_NAME.has(k)) continue;   // the 4h name retired on 31 Dec 2026 (see RETIRED_BY_EMA_NAME)
      if (later.some((p) => p.get(k)?.has('en'))) continue;
      assert.ok(k in defaults, `${k}: has an en row in the ${name} block but no shipped default`);
      assert.equal(en, defaults[k], `${f} ${name} ${k}: the stored English differs from the shipped default, so the words depend on whether the migration ran`);
    }
  });
  test(`M2. ${f}: the PROD and DEV blocks are the same rows`, () => {
    assert.deepEqual([...prod.keys()].sort(), [...dev.keys()].sort(), 'the blocks carry different keys');
    for (const [k, loc] of prod) for (const [l, v] of loc) assert.equal(dev.get(k)?.get(l), v, `${k}/${l} differs between PROD and DEV`);
  });
  test(`M3. ${f}: every en key has ko, zh, ru, and every {placeholder} survives translation`, () => {
    for (const [k, loc] of prod) {
      if (!loc.has('en')) continue;
      for (const l of ['ko', 'zh', 'ru']) assert.ok(loc.get(l), `${k}: no ${l} row`);
      for (const ph of loc.get('en')!.match(/\{[a-zA-Z]+\}/g) ?? []) for (const l of ['ko', 'zh', 'ru']) assert.ok(loc.get(l)!.includes(ph), `${k}/${l}: the placeholder ${ph} was lost in translation`);
    }
  });
  test(`M4. ${f}: every key is registered in labelKeys.ts`, () => {
    for (const k of prod.keys()) if (!RETIRED.has(k) && !RETIRED_BY_3665.has(k) && !RETIRED_BY_3700.has(k) && !RETIRED_BY_EMA_NAME.has(k)) assert.ok(keysSrc.includes(`'${k}'`), `${k} is not registered in lib/labelKeys.ts: nothing reads it`);
  });
}

test('M6. the one retired key stays retired: NEWS_SOURCES_DOWN is in no key list, no defaults file, no page or component, and no held migration of this release (#3665)', () => {
  for (const k of RETIRED_BY_3665) {
    assert.ok(!keysSrc.includes(`'${k}'`), `${k} is registered in lib/labelKeys.ts again`);
    assert.ok(!(k in defaults), `${k} has a shipped default again`);
    const rest = JSON.parse(readFileSync(new URL('lib/labelDefaults.rest.json', root), 'utf8')) as Record<string, string>; assert.ok(!(k in rest), `${k} is in labelDefaults.rest.json again`);
    for (const f of held.filter((g) => g >= '20261227')) assert.ok(!sqlOf(f).includes(`'${k}'`), `${f} carries ${k} again`);
    const walk = (d: URL): string[] => readdirSync(d, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')).flatMap((e) => (e.isDirectory() ? (/^(node_modules|\.next|\.git)$/.test(e.name) ? [] : walk(new URL(`${e.name}/`, d))) : /\.(tsx?|mts)$/.test(e.name) ? [new URL(e.name, d).href] : []));
    for (const sub of ['app/', 'components/']) for (const href of walk(new URL(sub, root))) assert.ok(!readFileSync(new URL(href), 'utf8').includes(k), `${href.replace(root.href, '')} reads ${k} again`);
  }
});

test('M7. the eleven Channel-breakout keys stay retired: in no key list, no defaults file, no page, component or lib file (#3700)', () => {
  assert.equal(RETIRED_BY_3700.size, 11);
  const rest = JSON.parse(readFileSync(new URL('lib/labelDefaults.rest.json', root), 'utf8')) as Record<string, string>; const crit = JSON.parse(readFileSync(new URL('lib/labelDefaults.critical.json', root), 'utf8')) as Record<string, string>;
  const walk = (d: URL): string[] => readdirSync(d, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')).flatMap((e) => (e.isDirectory() ? (/^(node_modules|\.next|\.git)$/.test(e.name) ? [] : walk(new URL(`${e.name}/`, d))) : /\.(tsx?|mts)$/.test(e.name) ? [new URL(e.name, d).href] : []));
  const files = ['app/', 'components/', 'lib/'].flatMap((sub) => walk(new URL(sub, root))).filter((h) => !h.endsWith('/lib/labelKeys.ts')).map((h) => [h, readFileSync(new URL(h), 'utf8')] as const);
  assert.ok(files.length > 100, `CONTROL: only ${files.length} source files were read`);
  for (const k of RETIRED_BY_3700) {
    assert.ok(!keysSrc.includes(`'${k}'`), `${k} is registered in lib/labelKeys.ts again`);
    assert.ok(!(k in defaults) && !(k in rest) && !(k in crit), `${k} has a shipped default again`);
    for (const [h, src] of files) assert.ok(!src.includes(k), `${h.replace(root.href, '')} mentions ${k} again`);
  }
});
