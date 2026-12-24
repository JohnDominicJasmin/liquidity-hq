/* QA: SESSION RULES AGAINST A FULL VIEW (PM 2026-12-24, after VWAP reclaim at 1m was found wrong from 16:41 UTC): a rule that reads "today", a session or an opening range must not give a WRONG answer when the candles it was handed do not
 * reach that start. For each such rule, each timeframe the Arena offers it on and each window length a caller really uses, the REAL detect() runs on the last N closed candles and on three days of candles (which always reach every start),
 * every hour over two weekdays, on seeded random-walk candles. The window's answer must be the full view's answer, or a WAIT that draws no line (a rule that cannot prove it reaches its start says so). A NEW session rule added to the list
 * below is judged the same way, so a new rule with this fault goes red. About a second.
 * VWAP reclaim at 1m was wrong from 16:41 UTC with 1000 candles, 08:19 with 498, 05:00 with 299 (audit of 2026-12-24); since #3545 a window that does not prove it reaches 00:00 UTC waits and draws nothing, which this check accepts.
 * WHAT THIS CANNOT PROVE: real candles (volume gaps, a coin listed today, a stock with the market closed: the V1 to V8 cases in the VWAP pins). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { STRATEGIES } from '../lib/strategies/index.ts';

const TF_MS: Record<string, number> = { '1m': 60_000, '5m': 300_000, '15m': 900_000, '30m': 1_800_000, '1h': 3_600_000 };
/** the rules that read a day, a session or an opening range, the timeframes the Arena offers each (lib/strategies/availability.ts) and the window lengths its callers use (300: call box and AI read, 1000: VWAP's own limit, 498: a good shared set, 299: an OKX-only set) */
const SESSION_RULES: Array<{ id: string; tfs: string[]; ns: number[] }> = [
  { id: 'vwap_reclaim', tfs: ['1m', '5m', '15m', '30m', '1h'], ns: [1000, 498, 299] },
  { id: 'ny_open_breakout', tfs: ['5m', '15m', '30m'], ns: [300, 498, 299] },
  { id: 'session_sweep', tfs: ['5m', '15m', '30m', '1h'], ns: [300, 498, 299] },
];
const rng = (seed: number) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
function series(tfMs: number, seed: number, from: number, to: number) {
  const r = rng(seed); const out: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }> = []; let p = 100;
  for (let t = from; t < to; t += tfMs) { const vol = 0.002 * Math.sqrt(tfMs / 60_000); const c = p * (1 + (r() - 0.5) * 6 * vol); out.push({ time: t, open: p, high: Math.max(p, c) * (1 + r() * vol), low: Math.min(p, c) * (1 - r() * vol), close: c, volume: 50 + r() * 100 }); p = c; }
  return out;
}
const round = (x: unknown) => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x);
type R = { verdict: string; signalTimestamp: number | null; signalDir: string | null; params?: Record<string, unknown>; overlay?: { levels: Array<{ labelKey: string; price: number; fromTs: number }>; lines: Array<{ labelKey: string; points: Array<{ ts: number; price: number }> }> } };
const sig = (r: R) => JSON.stringify({ v: r.verdict, ts: r.signalTimestamp, d: r.signalDir, p: Object.fromEntries(Object.entries(r.params ?? {}).map(([k, v]) => [k, round(v)])), lv: (r.overlay?.levels ?? []).map((l) => [l.labelKey, round(l.price), l.fromTs]).sort(), ln: (r.overlay?.lines ?? []).map((l) => [l.labelKey, l.points.length ? [l.points[0].ts, round(l.points[l.points.length - 1].price)] : null]) });
const drawsNothing = (r: R) => r.verdict === 'wait' && !(r.overlay?.lines ?? []).some((l) => l.points.length > 0) && !(r.overlay?.levels ?? []).length;

const T0 = Date.UTC(2026, 11, 16, 0, 0, 0), T1 = Date.UTC(2026, 11, 18, 0, 0, 0);   // Wed and Thu, winter time (the New York open is 14:30 UTC)
const HIST = 3 * 86_400_000;

function wrong(id: string, tf: string, n: number): string[] {
  const def = STRATEGIES.find((s) => s.id === id)!; const tfMs = TF_MS[tf]; const bad: string[] = [];
  for (const seed of [11, 23]) {
    const cs = series(tfMs, seed * 7919, T0 - HIST - 86_400_000, T1 + tfMs);
    for (let now = T0 + tfMs; now <= T1; now += 3_600_000) {
      const last = Math.floor((now - cs[0].time) / tfMs) - 1; if (last < 0) continue;
      const win = cs.slice(Math.max(0, last + 1 - n), last + 1), full = cs.slice(Math.max(0, last + 1 - Math.ceil(HIST / tfMs)), last + 1);
      const ctx = { coin: 'btc', tf, tfMs };
      const a = def.detect(win, ctx) as unknown as R, b = def.detect(full, ctx) as unknown as R;
      if (sig(a) !== sig(b) && !drawsNothing(a)) bad.push(`${new Date(now).toISOString().slice(11, 16)} UTC`);
    }
  }
  return [...new Set(bad)];
}

test('the list below is every strategy that reads a day, a session or an opening range', () => {
  /* read from the strategy files themselves (a detector is wrapped, so its own text is not reachable): code only, comments stripped */
  const dir = new URL('../lib/strategies/', import.meta.url);
  const code = (t: string) => t.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '$1')).join('\n');
  const readsTheDay: string[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.ts')) continue;
    const text = code(readFileSync(new URL(name, dir), 'utf8')); const id = /^\s*id: '([a-z_]+)',/m.exec(text)?.[1];
    if (id && STRATEGIES.some((x) => x.id === id) && /getUTC|Date\.UTC|nyOpenUtc|nyOpenUtcMs|86_?400_?000|\bDAY\b|dayOf/.test(text)) readsTheDay.push(id);
  }
  assert.deepEqual(readsTheDay.sort(), SESSION_RULES.map((r) => r.id).sort(), 'a strategy reads the day or a session and is not in SESSION_RULES (add it: it must pass the full-view check), or one in the list no longer does');
});

for (const rule of SESSION_RULES) for (const tf of rule.tfs) for (const n of rule.ns) {
  test(`${rule.id} ${tf}, a window of ${n} candles: the answer is the full view's, or a wait that draws nothing`, () => {
    const bad = wrong(rule.id, tf, n);
    assert.deepEqual(bad, [], `${rule.id} at ${tf} with ${n} candles gives a different answer from the full view at: ${bad.join(', ')}`);
  });
}
