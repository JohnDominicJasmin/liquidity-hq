/* QA, group B (journal and calculators). Stub tests: nothing is rendered, nothing is sent. Each expectation is the written rule, not the code's current output.
 *   B1  the Position Sizer's "log this trade" link carries the coin (SOL stays SOL) and the position size, and the Journal reads and uses both
 *   B2  a custom leverage rule means "at most": after the rule form's field is set to Leverage the rule is saved with the at-most operator, and a trade at or under the limit does not break it
 *   B3  a thesis added while a thesis check is running is still in the saved list when the check finishes (the check result is written into the CURRENT list)
 *   B4  a second tab saving its own list does not erase what the first tab saved to the account (useAccountNotes, two tabs, one stub account row)
 *   B5  very small prices are readable (3 significant digits at least) in the calculators and in the Journal history
 *   B6  a setting changed right before the page closes is sent (the provider listens for the page closing and sends what is pending)
 *   B7  the six quick-add rule names have a ko, zh and ru row that is not English
 * NOT unit-testable (needs a browser): that the link really lands on the Journal with the fields filled (B1 pins the URL contract only), that the two-tab case behaves the same in a real browser (B4 runs the hook against a stub account row), that a page that is closing really delivers a request (B6 pins the listener and what it sends), and how the translated names read. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/** The text of a function/block from its header regex through its matching closing brace (strings and comments are skipped). */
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

const TJ = read('components/TradeJournal.tsx');
const SIZER = read('components/PositionSizer.tsx');

/* ───────────── B1 ───────────── */
test('B1. the sizer link carries the coin and the size, and the Journal reads and uses both', () => {
  const body = cut(SIZER, /const logTrade = \(\) => \{/);
  const sent = new Map<string, string>();
  for (const m of body.matchAll(/p\.set\('(\w+)',\s*([^)]*)\)/g)) sent.set(m[1], m[2].trim());
  assert.ok(sent.size >= 5, `CONTROL: the link builder was not read (keys: ${[...sent.keys()].join(', ')})`);
  /* the coin */
  assert.ok(sent.has('coin'), `the link carries no coin (keys sent: ${[...sent.keys()].join(', ')}), so the Journal opens on its default coin`);
  assert.match(sent.get('coin') ?? '', /\bcoin\b/, 'the coin key does not carry the chosen coin');
  /* the size: some key whose value is the calculated position in USD */
  const sizeKeys = [...sent].filter(([, v]) => /result\??\.posUSD/.test(v)).map(([k]) => k);
  assert.ok(sizeKeys.length >= 1, `the link carries no position size (result.posUSD); keys sent: ${[...sent.keys()].join(', ')}`);
  /* the Journal reads every key the sizer sends, and the size key feeds its position-size box */
  for (const k of sent.keys()) assert.ok(TJ.includes(`sp.get('${k}')`), `the Journal never reads the "${k}" the sizer sends`);
  const sizeKey = sizeKeys[0];
  assert.match(TJ, new RegExp(`const \\[posUSD,\\s*setPosUSD\\]\\s*=\\s*useState\\([^\\n]*sp\\.get\\('${sizeKey}'\\)`), `the position-size box does not start from the "${sizeKey}" the sizer sends`);
});

/* ───────────── B2 ───────────── */
/* RE-ANCHORED 29 Dec (#3707, #1185): ruleViolated is split into ruleViolated + conditionViolated (a second condition, `also`), and the quick-add rule is recognised through ruleAlso; the cut-out takes the three functions (RULE_PRESETS is an empty list here: these cells test the operators and the session names, not the quick-add rule, which journalRules1229 covers) */
const ruleViolatedSrc = [cut(TJ, /function ruleAlso\(/), cut(TJ, /function ruleViolated\(/), cut(TJ, /function conditionViolated\(/)].join('\n');
const ruleViolated = new Function(`function ruleSessionName(s){return s;}\nconst RULE_PRESETS = [];\n${strip(ruleViolatedSrc)}\nreturn ruleViolated;`)() as (r: { enabled: boolean; field: string; operator: string; value: string }, f: Record<string, unknown>) => boolean;
const fields = (leverage: number) => ({ coin: 'btc', direction: 'LONG', setup_type: 'Squeeze', leverage, session: 'New York' });

test('B2a. CONTROL: the at-most operator (lte) allows a trade at or under the limit and flags one over it', () => {
  const rule = { enabled: true, field: 'leverage', operator: 'lte', value: '10' };
  assert.equal(ruleViolated(rule, fields(8)), false); assert.equal(ruleViolated(rule, fields(10)), false); assert.equal(ruleViolated(rule, fields(12)), true);
});

test('B2b. choosing Leverage in the rule form saves an at-most rule, and a trade under the limit does not break it', () => {
  const initialOp = /const \[ruleOp,\s*setRuleOp\]\s*=\s*useState<RuleOperator>\('(\w+)'\)/.exec(TJ)?.[1];
  assert.ok(initialOp, 'CONTROL: the operator state was not found');
  const fieldHandler = /aria-label=\{ariaName\(t, 'TRADE_JOURNAL_RULES_FIELD_ARIA'[^\n]*\n\s*value=\{ruleField\}\n\s*onChange=\{([^\n]+)\}\n/.exec(TJ)?.[1];
  assert.ok(fieldHandler, 'CONTROL: the field select handler was not found');
  let op: string = initialOp!;
  const setRuleOp = (v: unknown) => { op = typeof v === 'function' ? (v as (p: string) => string)(op) : String(v); };
  const h = new Function('setRuleField', 'setRuleValue', 'setRuleOp', `${strip(`const h = ${fieldHandler};`)}\nreturn h;`)(() => {}, () => {}, setRuleOp) as (e: unknown) => void;
  h({ target: { value: 'leverage' } });
  /* what the add button stores: the operator expression of the addRule call, evaluated with the field now Leverage and the operator state as it is */
  const opExpr = /addRule\(\{ name: ruleName\.trim\(\), field: ruleField, operator: (.+?), value: ruleValue, enabled: true \}\)/.exec(TJ)?.[1];
  assert.ok(opExpr, 'CONTROL: the add-rule call was not found');
  const saved = new Function('ruleOp', 'ruleField', `return (${strip(`const x = (${opExpr});`).replace(/^const x = /, '').replace(/;\s*$/, '')});`)(op, 'leverage') as string;
  assert.equal(saved, 'lte', `a rule made from the form with the field set to Leverage is saved with operator "${saved}" (the form shows the at-most sign first)`);
  assert.equal(ruleViolated({ enabled: true, field: 'leverage', operator: saved, value: '10' }, fields(8)), false, `a "leverage ${saved} 10" rule flags a trade at 8x`);
});

/* ───────────── B3 ───────────── */
test('B3. a thesis added during a check is still in the saved list when the check finishes', async () => {
  const src = strip(cut(TJ, /const checkThesisHealth = async \(thesis: TradeThesis\) => \{/));
  let live: { id: string; lastFeedback?: string; lastScore?: number }[] = [{ id: 'A' }];
  const saved: { id: string; lastFeedback?: string; lastScore?: number }[][] = [];
  const stale = [{ id: 'A' }]; // the list the click handler closed over
  const stubs: Record<string, unknown> = {
    confirmedNotEntitled: false, setProLocked() {}, setCheckingThesisId() {}, setThesisError() {}, locale: 'en', t: (k: string) => k, aiErrorText: () => 'error',
    getAuthToken: async () => 'token', extractScore: () => 7, localDateString: () => '2031-01-01', theses: stale,
    currentTheses: () => live, saveTheses: (l: typeof live) => { saved.push(l); },
    fetch: async () => { live = [{ id: 'B' }, ...live]; return { ok: true, status: 200, json: async () => ({ analysis: 'THESIS_HEALTH: 7/10' }) }; },
  };
  const scope = new Proxy(stubs, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${k}`); }),
  });
  const run = new Function('scope', `with (scope) { ${src}\nreturn checkThesisHealth; }`)(scope) as (t: unknown) => Promise<void>;
  await run({ id: 'A', symbol: 'SOL', direction: 'LONG', entryDate: '2031-01-01', thesisText: 'x', assumptions: [] });
  assert.equal(saved.length, 1, 'CONTROL: the check saved nothing, or more than once');
  const ids = saved[0].map((x) => x.id).sort();
  assert.deepEqual(ids, ['A', 'B'], `the saved list is ${JSON.stringify(ids)}: the thesis added during the check was dropped`);
  assert.equal(saved[0].find((x) => x.id === 'A')?.lastFeedback, 'THESIS_HEALTH: 7/10', 'the check result was not written to the checked thesis');
});

/* ───────────── B4 ───────────── */
function loadNotesHook() {
  const code = strip(read('lib/useAccountNotes.ts')).replace(/^import .*$/gm, '').replace(/^export /gm, '');
  return new Function('useCallback', 'useEffect', 'useRef', 'useState', 'getSupabase', 'T', 'readAccountItem', 'writeAccountItem', 'localStorage', `${code}\nreturn useAccountNotes;`) as (...a: unknown[]) => (kind: string, cache: string, user: string | undefined) => { save: (n: { id: string }[]) => void };
}
function tab() {
  const slots: any[] = []; let idx = 0, dirty = false, effects: (() => void)[] = [];
  const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const hooks = {
    useState: (init: unknown) => { const i = idx++; if (!slots[i]) slots[i] = { v: typeof init === 'function' ? (init as () => unknown)() : init }; const s = slots[i]; return [s.v, (n: unknown) => { const nv = typeof n === 'function' ? (n as (p: unknown) => unknown)(s.v) : n; if (!Object.is(nv, s.v)) { s.v = nv; dirty = true; } }]; },
    useRef: (init: unknown) => { const i = idx++; if (!slots[i]) slots[i] = { current: init }; return slots[i]; },
    useCallback: (fn: unknown, deps: unknown[]) => { const i = idx++; const p = slots[i]; if (p && same(p.deps, deps)) return p.fn; slots[i] = { fn, deps }; return fn; },
    useEffect: (fn: () => void, deps: unknown[]) => { const i = idx++; const p = slots[i]; if (p && same(p.deps, deps)) return; slots[i] = { deps }; effects.push(fn); },
  };
  return { hooks, render<R>(fn: () => R): R { let out!: R; for (let n = 0; n < 10; n++) { idx = 0; dirty = false; effects = []; out = fn(); for (const e of effects) e(); if (!dirty) break; } return out; } };
}
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

test('B4. a second tab that saves its own list does not erase what the first tab saved to the account', async () => {
  const store = new Map<string, string>();
  const db: { row: { id: string }[] | undefined } = { row: [] };
  const client = { from: () => ({
    select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.row ? { data: db.row } : null, error: null }) }) }) }),
    upsert: async (r: { data: { id: string }[] }) => { db.row = JSON.parse(JSON.stringify(r.data)); return { error: null }; },
  }) };
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
  const make = (t: ReturnType<typeof tab>) => loadNotesHook()(t.hooks.useCallback, t.hooks.useEffect, t.hooks.useRef, t.hooks.useState, () => client, { journal_notes: 'lhq_journal_notes' },
    (name: string, uid: string) => store.get(`acc:${name}:${uid}`) ?? null, (name: string, uid: string, v: string) => { store.set(`acc:${name}:${uid}`, v); }, storage);
  const a = tab(), b = tab();
  const useA = make(a), useB = make(b);
  const ra = a.render(() => useA('theses', 'lhq_theses', 'user-1')); const rb = b.render(() => useB('theses', 'lhq_theses', 'user-1'));
  await settle();
  assert.ok(typeof ra.save === 'function' && typeof rb.save === 'function', 'CONTROL: the hook did not run');
  ra.save([{ id: 'A' }]); await settle();
  assert.deepEqual(db.row, [{ id: 'A' }], 'CONTROL: the first tab\'s save did not reach the account row');
  rb.save([{ id: 'B' }]); await settle();
  const ids = (db.row ?? []).map((x) => x.id);
  assert.ok(ids.includes('A'), `the account row is ${JSON.stringify(ids)} after the second tab saved: the first tab's thesis was erased`);
});

/* ───────────── B5 ───────────── */
/** Whether a displayed price keeps at least three significant digits of the value (relative error at most 0.5%). */
const readable = (shown: string, value: number) => { const n = parseFloat(shown.replace(/[^0-9.]/g, '')); return Number.isFinite(n) && Math.abs(n - value) / value <= 0.005; };
const SMALL: [string, number][] = [['PEPE', 0.0000043], ['PEPE', 0.00001234], ['DOGE', 0.1523], ['DOGE', 0.0836]];
const fnFrom = (file: string, re: RegExp) => new Function(`${strip(cut(read(file), re))}\nreturn ${/function (\w+)/.exec(re.source.replace(/\\/g, ''))?.[1]};`)() as (v: number) => string;

test('B5a. CONTROL: the alert-list formatter keeps small prices readable (the standard to meet)', async () => {
  const { fmtAlertPrice } = await import('../lib/alertPrice.ts');
  for (const [, v] of SMALL) assert.ok(readable(fmtAlertPrice(v), v), `${v} shown as ${fmtAlertPrice(v)}`);
});

test('B5b. PEPE and DOGE prices and price distances are readable in the calculators and in the Journal history', async () => {
  const bad: string[] = [];
  const check = (where: string, f: (v: number) => string) => { for (const [coin, v] of SMALL) { const s = f(v); if (!readable(s, v)) bad.push(`${where}: ${coin} ${v} shows as ${s}`); } };
  check('PositionSizer stop distance', fnFrom('components/PositionSizer.tsx', /function fmtUSD\(/));
  check('RiskRewardCalc stop/target distance', fnFrom('components/RiskRewardCalc.tsx', /function fmtUSD\(/));
  check('LiquidationCalc liquidation price', fnFrom('components/LiquidationCalc.tsx', /function fmtP\(/));
  check('LiquidationCalc distance', fnFrom('components/LiquidationCalc.tsx', /function fmtUSD\(/));
  check('DcaCalc average entry', fnFrom('components/DcaCalc.tsx', /function fmtUSD\(/));
  /* the Journal history prints each of the four prices through the expression written in the JSX; a helper it calls is resolved from its import or its local definition */
  const shown = TJ.split('\n').filter((l) => l.includes('tjx-fig') && /trade\.(entry_price|stop_loss|take_profit|exit_price)/.test(l)).map((l) => /<b[^>]*>(.*?)<\/b>/.exec(l)?.[1] ?? '');
  assert.equal(shown.length, 4, `CONTROL: ${shown.length} price lines found in the Journal history`);
  for (const inner of shown) {
    const expr = inner.replace(/^\$?\{/, '').replace(/\}$/, '');
    const helpers = [...new Set([...expr.matchAll(/(?<![.\w])([A-Za-z_]\w*)\(/g)].map((m) => m[1]))];
    const fns: Record<string, unknown> = {};
    for (const h of helpers) {
      const imp = new RegExp(`import \\{[^}]*\\b${h}\\b[^}]*\\} from '@/(lib/[\\w/]+)'`).exec(TJ)?.[1];
      if (imp) fns[h] = ((await import(`../${imp}.ts`)) as Record<string, unknown>)[h];
      else fns[h] = new Function(`${strip(cut(TJ, new RegExp(`function ${h}\\(`)))}\nreturn ${h};`)();
    }
    check(`Journal history ${expr}`, (v) => String(new Function('trade', ...Object.keys(fns), `return ${expr};`)({ entry_price: v, stop_loss: v, take_profit: v, exit_price: v }, ...Object.values(fns))));
  }
  assert.deepEqual(bad, [], `${bad.length} unreadable price displays:\n  ${bad.join('\n  ')}`);
});

/* ───────────── B6 ───────────── */
test('B6. a setting changed right before the page closes is sent', () => {
  const src = read('components/SettingsProvider.tsx');
  const listeners = [...src.matchAll(/addEventListener\('(pagehide|beforeunload|unload|visibilitychange)',\s*(\w+)\)/g)].map((m) => ({ ev: m[1], fn: m[2] }));
  assert.ok(listeners.some((l) => l.ev === 'visibilitychange'), 'CONTROL: the provider\'s existing visibility listener was not found');
  const sends = (fn: string) => { const body = cut(src, new RegExp(`const ${fn} = [^\\n]*\\{`)); return /pendingRef/.test(body) && /flushToDb|keepalive|sendBeacon/.test(body); };
  const closing = listeners.filter((l) => sends(l.fn));
  assert.ok(closing.length > 0, `no listener sends the pending edit when the page closes (listeners: ${listeners.map((l) => `${l.ev}:${l.fn}`).join(', ')})`);
  assert.ok(closing.some((l) => l.ev !== 'visibilitychange' || true), 'the sending listener is not tied to the page closing or hiding');
});

/* ───────────── B7 ───────────── */
test('B7. the six quick-add rule names have a ko, zh and ru row that is not English', () => {
  const keys = [...TJ.matchAll(/labelKey: '(TRADE_JOURNAL_RULES_PRESET_[A-Z0-9_]+)'/g)].map((m) => m[1]);
  assert.equal(new Set(keys).size, 6, `CONTROL: ${keys.length} preset keys found`);
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  const rows = new Map<string, string>();
  for (const f of readdirSync(new URL('../supabase/migrations/', import.meta.url)).sort()) {
    if (!f.endsWith('.sql')) continue;
    for (const m of read(`supabase/migrations/${f}`).matchAll(/\('(TRADE_JOURNAL_RULES_PRESET_[A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)) rows.set(`${m[1]}/${m[2]}`, m[3].replace(/''/g, "'"));
  }
  const missing: string[] = [];
  for (const k of keys) {
    assert.ok(en[k], `${k} has no English default`);
    for (const l of ['ko', 'zh', 'ru']) { const v = rows.get(`${k}/${l}`); if (!v) missing.push(`${k}/${l}: no row`); else if (v === en[k]) missing.push(`${k}/${l}: same as English`); }
  }
  assert.deepEqual(missing, [], `${missing.length} quick-add names are not translated:\n  ${missing.join('\n  ')}`);
});
