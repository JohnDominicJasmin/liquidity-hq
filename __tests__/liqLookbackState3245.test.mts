/* QA: PR #3245 (data-integrity hunt, liquidation look-back): L1 formatClustersForPrompt on the REAL function (999,960 reads $1.0M, never $1000K); L2 useLiqWindow reports a FAILED read (no client, or the bucket function and the paged read both failing) and never invents buckets; L3 the Arena draws NO realized levels for a longer look-back that has not arrived, and still uses the live 24 h clusters at 1 day or less; L4 the chart's Liq button: shown for a status, '…' while loading, n/a when unavailable, tooltip carries the days; L5 LiqHeatmap.tsx is gone and nothing imports it; L6 the three new labels exist in the defaults and the migration, in all five languages, held (not applied).
 * WHAT THIS CANNOT PROVE: the hook running in a browser (read in source), or the button and tooltip on screen (a picture is the proof of that). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { formatClustersForPrompt } from '../lib/liqClusters.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('L1. formatClustersForPrompt: a cluster of 999,960 reads $1.0M (never $1000K), 1,500 reads $2K..$1.5K per the ladder, a missing list is "Not available"', () => {
  const c = (price: number, total: number, longUsd: number, shortUsd: number) => ({ coin: 'btc', price, total, longUsd, shortUsd });
  const out = formatClustersForPrompt([c(60000, 999_960, 999_960, 0)], 'btc');
  assert.ok(out.includes('$1.0M') && !out.includes('1000K'), out);
  assert.ok(out.endsWith('longs'), out);
  assert.ok(formatClustersForPrompt([c(60000, 2_500_000, 0, 2_500_000)], 'btc').includes('$2.5M shorts'));
  assert.ok(formatClustersForPrompt([c(60000, 950, 0, 950)], 'btc').includes('$950 shorts'));
  assert.equal(formatClustersForPrompt(null, 'btc'), 'Not available'); assert.equal(formatClustersForPrompt([], 'btc'), 'Not available');
});
test('L2. useLiqWindow: returns `failed` (true only when no entry arrived and the read failed), at 1 day or less it is a plain no-read, and a failed paged read and a missing client both set failed', () => {
  const s = read('lib/useLiqWindow.ts');
  assert.ok(s.includes('failed: boolean; at: number | null }') && s.includes('if (days <= 1) return { buckets: null, partial: false, loading: false, failed: false, at: null };'), 'the return shape or the 1-day no-read changed');
  assert.ok(s.includes('failed: !entry && mine?.failed === true'), 'failed must be true only without an entry');
  assert.ok(s.includes('if (!sb) { setState({ key, entry: null, failed: true }); return; }'), 'a missing client is a failed read');
  assert.ok(s.includes('const fail = () => { if (!cancelled) setState({ key, entry: null, failed: true }); };') && s.includes('.catch(fail);'), 'the paged read failure no longer sets failed');
  assert.ok(s.includes('if (error || !Array.isArray(data)) { paged(); return; }') && s.includes('.catch(() => { if (!cancelled) paged(); });'), 'the bucket function failing must fall back to the paged read, and only that read failing is a failure');
  assert.ok(s.includes('setState({ key, entry, failed: false });'), 'a good read must clear failed');
  assert.ok(!/buckets:\s*\[\]/.test(s), 'a failed read must never invent an empty bucket list');
});
test('L3. Arena liqLevels: a look-back above 1 day with no buckets draws NO realized levels (the 24 h clusters no longer stand in); 1 day or less still uses the live clusters; arrived buckets are used as before; status = loading until the read fails', () => {
  const s = read('app/(main)/arena/page.tsx');
  assert.ok(s.includes("const liqHistStatus: 'loading' | 'unavailable' | null = liqProf.days > 1 && !liqWin.buckets ? (liqWin.failed ? 'unavailable' : 'loading') : null;"), 'the status rule changed');
  assert.ok(s.includes('(liqProf.days > 1 ? [] : arenaLiqClusters)'), 'the stand-in rule changed');
  const at = s.indexOf('const realized = liqWin.buckets ?'); const line = s.slice(at, s.indexOf('\n', at));
  assert.ok(line.indexOf('liqWin.buckets.map(') > 0 && line.indexOf('(liqProf.days > 1 ? [] : arenaLiqClusters)') > line.indexOf('liqWin.buckets.map('), 'arrived buckets must come first, the stand-in rule after');
  assert.equal((s.match(/arenaLiqClusters/g) ?? []).filter(Boolean).length >= 2, true);
  /* the rule over a grid */
  const realized = (days: number, buckets: unknown[] | null, live: string[]) => buckets ? buckets : (days > 1 ? [] : live);
  assert.deepEqual(realized(3, null, ['L']), []); assert.deepEqual(realized(7, null, ['L']), []); assert.deepEqual(realized(1, null, ['L']), ['L']); assert.deepEqual(realized(3, ['B'], ['L']), ['B']);
  const status = (days: number, buckets: unknown | null, failed: boolean) => days > 1 && !buckets ? (failed ? 'unavailable' : 'loading') : null;
  assert.equal(status(3, null, false), 'loading'); assert.equal(status(3, null, true), 'unavailable'); assert.equal(status(3, [], true), null); assert.equal(status(1, null, true), null);
  assert.ok(s.includes('liqHistStatus={liqHistStatus} liqHistDays={liqProf.days}'), 'the chart is not handed the status and the days');
});
test('L4. KLineProChart: the Liq button shows for a status alone, says "…" while loading and the n/a label when unavailable, and its tooltip carries the look-back days', () => {
  const s = read('components/KLineProChart.tsx');
  assert.ok(s.includes("liqHistStatus?: 'loading' | 'unavailable' | null;") && s.includes('liqHistDays?: number;'), 'the props are gone');
  /* RE-ANCHORED for #3426: the button's condition is the named const liqButtonShown, which the Hyperliquid layer follows too */
  assert.ok(s.includes('|| (liqLevels && liqLevels.length > 0) || liqHistStatus);') && s.includes('{liqButtonShown && ('), 'the button is hidden when only a status exists');
  assert.ok(s.includes("{liqHistStatus === 'loading' ? '…' : liqHistStatus === 'unavailable' ? ` ${tl('CHART_LIQ_NA')}` : ''}"), 'the button text rule changed');
  assert.ok(s.includes("liqHistStatus === 'loading' ? ` ${tl('CHART_LIQ_LOADING', { days: liqHistDays ?? 0 })}` : liqHistStatus === 'unavailable' ? ` ${tl('CHART_LIQ_UNAVAILABLE', { days: liqHistDays ?? 0 })}` : ''"), 'the tooltip rule changed');
});
test('L5. LiqHeatmap.tsx is gone and no code file imports it', () => {
  assert.equal(existsSync(new URL('../components/LiqHeatmap.tsx', import.meta.url)), false, 'the component file is back');
  const walk = (d: string, out: string[] = []): string[] => { for (const n of readdirSync(new URL('../' + d + '/', import.meta.url))) { if (n === 'node_modules' || n === '.next' || n.startsWith('.')) continue; const p = d + '/' + n; const st = statSync(new URL('../' + p, import.meta.url)); if (st.isDirectory()) walk(p, out); else if (/\.(tsx?|mts|mjs)$/.test(n)) out.push(p); } return out; };
  const files = [...walk('app'), ...walk('components'), ...walk('lib')].filter((f) => existsSync(new URL('../' + f, import.meta.url)));
  assert.ok(files.length > 100, `CONTROL: the walk saw only ${files.length} files`);
  const users = files.filter((f) => /from\s+['"][^'"]*LiqHeatmap['"]|import\(['"][^'"]*LiqHeatmap['"]\)/.test(read(f)));
  assert.deepEqual(users, [], 'still imported');
});
test('L6. the three labels exist in the English defaults, the label keys list and the held migration in all five languages (with {days} kept)', () => {
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  for (const k of ['CHART_LIQ_LOADING', 'CHART_LIQ_UNAVAILABLE', 'CHART_LIQ_NA']) { assert.ok(typeof en[k] === 'string' && en[k].length > 0, `${k} missing from the English defaults`); assert.ok(read('lib/labelKeys.ts').includes(k), `${k} missing from labelKeys`); }
  assert.ok(en.CHART_LIQ_LOADING.includes('{days}') && en.CHART_LIQ_UNAVAILABLE.includes('{days}'), 'the days placeholder is gone');
  const m = read('supabase/migrations/20261214zd_labels_arena_liq_lookback_state.sql');
  assert.ok(m.includes('NOT YET APPLIED'), 'the migration must stay marked held until PM applies it');
  for (const k of ['CHART_LIQ_LOADING', 'CHART_LIQ_UNAVAILABLE', 'CHART_LIQ_NA']) for (const loc of ['ar', 'en', 'ko', 'ru', 'zh']) assert.equal(m.split(`('${k}','${loc}',`).length - 1, 2, `${k} ${loc}: expected one row in the prod block and one in the dev block`);
  for (const k of ['CHART_LIQ_LOADING', 'CHART_LIQ_UNAVAILABLE']) for (const row of m.split('\n').filter((l) => l.startsWith(`('${k}'`))) assert.ok(row.includes('{days}'), row);
});
