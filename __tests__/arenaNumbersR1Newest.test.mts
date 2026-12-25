import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { mount, flush } from './_hooksRuntime.mts';
import { installFakeNet } from './_fakeVenue.mts';

/* R1 (Arena numbers): THE SIGNAL AGE, THE DIRECTION AND THE CHAT LINE COME FROM THE NEWEST MARKER THE CHART DRAWS; NO PING WHEN ONLY AN OLD CROSS CHANGES SIDES.
 * The statement: the EMA card says "last long signal N bars ago", the AI read and the chat carry the same line, and the Arena's sound pings on a new signal. All three must describe the newest buy or sell marker on the chart (the markers
 * the hook returns as signalLongs / signalShorts, which are what the chart draws), so the age on the card is the age of the arrow the trader can see, and a ping means a new arrow appeared.
 * The REAL hook (lib/useEMAStrategy.ts) runs in a small hooks runtime with a fake clock and a fake network (__tests__/_fakeVenue.mts) on SEEDED RANDOM-WALK candle series (5 m, about 1100 candles, drift changing every 40 candles), so the cases are
 * reproducible. The expected values are read from the markers the hook returns, never from the hook's own age fields.
 *   R1a  signalDir, signalTimestamp and signalBarsAgo are the newest marker's (12 series)      R1b  the chat line (strategyToGrokLine) carries that direction and age
 *   R1c  between two reads where the newest marker is the SAME, the identity the page pings on does not change (series found by search: seeds 9, 10, 43, 58, each over three closes) */
const { useEMAStrategy, strategyToGrokLine } = await import('../lib/useEMAStrategy.ts');
const { DEFAULT_FILTER_PARAMS } = await import('../lib/strategyCore.ts');
const { signalIdentity, pingForSignalChange } = await import('../lib/arenaSoundTriggers.ts');
const NO_SELECTION: readonly string[] = []; const NO_PARAMS = {};
const MS = 300_000;
const prng = (s: number) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
type Sig = ReturnType<typeof useEMAStrategy>;
interface Snap { sig: Sig; lastClosed: number; newest: { dir: 'long' | 'short'; ts: number } | null }
const newestOf = (s: Sig) => [...s.signalLongs.map((m) => ({ dir: 'long' as const, ts: m.timestamp })), ...s.signalShorts.map((m) => ({ dir: 'short' as const, ts: m.timestamp }))].sort((a, b) => b.ts - a.ts)[0] ?? null;

async function series(seed: number, closes: number): Promise<Snap[]> {
  const B = (Math.floor(Date.UTC(2026, 11, 25, 12, 0, 0) / MS) + 1) * MS;
  mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: B - 100_000 });
  const cache = new Map<number, number>(); const r = prng(seed); let drift = 0;
  const finalOf = (base: number, t: number, m: number) => { const k = Math.round(t / m); if (!cache.has(k)) { const prev = cache.get(k - 1) ?? base; if (k % 40 === 0) drift = (r() - 0.5) * 0.004; cache.set(k, prev * (1 + drift + (r() - 0.5) * 0.004)); } return cache.get(k)!; };
  for (let k = Math.round(B / MS) - 1100; k <= Math.round(B / MS) + 8; k++) finalOf(60000, k * MS, MS);   // the whole path is fixed before any read, so a read never changes it
  const net = installFakeNet({ finalOf }); const snaps: Snap[] = [];
  const h = mount(() => useEMAStrategy('btc', '5m', 0.0001, 0, DEFAULT_FILTER_PARAMS, NO_SELECTION, true, NO_PARAMS));
  const snap = () => snaps.push({ sig: h.current, lastClosed: Math.floor(Date.now() / MS) * MS - MS, newest: newestOf(h.current) });
  try {
    for (let i = 0; i < 6; i++) { mock.timers.tick(200); await flush(); } snap();
    for (let c = 0; c < closes; c++) { for (let i = 0; i < MS / 500; i++) { mock.timers.tick(500); await flush(); } snap(); }
  } finally { h.unmount(); net.restore(); mock.timers.reset(); }
  return snaps;
}

const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
const first = new Map<number, Snap>();
for (const seed of SEEDS) first.set(seed, (await series(seed, 0))[0]);

test('R1a. the direction, time and age of the last signal are the newest marker\'s', () => {
  assert.ok([...first.values()].every((s) => s.newest && s.sig.signalDir !== undefined), 'CONTROL: every series has a marker and a signal');
  const bad: string[] = [];
  for (const [seed, s] of first) {
    const n = s.newest!; const ago = Math.round((s.lastClosed - n.ts) / MS);
    const got = `${s.sig.signalDir} ${s.sig.signalTimestamp === null ? 'none' : Math.round((s.lastClosed - s.sig.signalTimestamp) / MS)} bars ago (age field ${s.sig.signalBarsAgo})`;
    if (s.sig.signalDir !== n.dir || s.sig.signalTimestamp !== n.ts || s.sig.signalBarsAgo !== ago) bad.push(`seed ${seed}: the chart's newest marker is ${n.dir}, ${ago} bars ago; the card says ${got}`);
  }
  assert.deepEqual(bad, []);
});

test('R1b. the chat line carries the newest marker\'s direction and age', () => {
  const bad: string[] = [];
  for (const [seed, s] of first) {
    const n = s.newest!; const ago = Math.round((s.lastClosed - n.ts) / MS); const line = strategyToGrokLine(s.sig, '5m');
    if (!line.includes(`last ${n.dir} signal ${ago} bars ago`)) bad.push(`seed ${seed}: expected "last ${n.dir} signal ${ago} bars ago" in: ${line.slice(0, 160)}`);
  }
  assert.deepEqual(bad, []);
});

test('R1c. no ping when only an old cross changes sides: with the same newest marker the page\'s signal identity does not change', async () => {
  const bad: string[] = []; let comparedSame = 0;
  for (const seed of [9, 10, 43, 58]) {
    const snaps = await series(seed, 3);
    for (let i = 1; i < snaps.length; i++) {
      const a = snaps[i - 1], b = snaps[i]; if (!a.newest || !b.newest || a.newest.dir !== b.newest.dir || a.newest.ts !== b.newest.ts) continue;
      comparedSame++;
      const before = signalIdentity(a.sig), after = signalIdentity(b.sig);
      const ping = pingForSignalChange(before, after);
      if (ping !== null) bad.push(`seed ${seed}, close ${i}: the newest marker is still ${b.newest.dir}:${b.newest.ts} but the identity went ${before} -> ${after} and the page would ping "${ping}"`);
    }
  }
  assert.ok(comparedSame >= 8, `CONTROL: only ${comparedSame} read pairs with an unchanged newest marker were compared`);
  assert.deepEqual(bad, []);
});
