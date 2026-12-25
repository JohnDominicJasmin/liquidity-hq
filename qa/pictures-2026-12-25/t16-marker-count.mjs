import { pathToFileURL } from 'node:url';
const root = process.argv[2];
const { detectRSIDivergence, clearDivergences } = await import(pathToFileURL(`${root}/lib/divergence.ts`).href);
const SYMS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'], TFS = ['15m', '1h', '4h'];
const rows = [];
for (const sym of SYMS) for (const tf of TFS) {
  const r = await fetch(`https://api.binance.com/api/v3/klines?symbol=${sym}&interval=${tf}&limit=500`);
  if (!r.ok) { console.log(sym, tf, 'HTTP', r.status); continue; }
  const raw = await r.json();
  const c = raw.slice(0, -1).map((k) => ({ time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));   // closed candles only
  const before = detectRSIDivergence(c, 14); const after = clearDivergences(c, before, 14);
  const last300 = (ev) => ev.filter((e) => e.index >= c.length - 300).length;
  rows.push({ sym, tf, bars: c.length, from: new Date(c[0].time).toISOString().slice(0, 16), to: new Date(c[c.length - 1].time).toISOString().slice(0, 16), before: before.length, after: after.length, before300: last300(before), after300: last300(after) });
}
console.log(JSON.stringify(rows, null, 0).replace(/},/g, '},\n'));
const tot = rows.reduce((a, r) => ({ b: a.b + r.before, f: a.f + r.after, b3: a.b3 + r.before300, f3: a.f3 + r.after300 }), { b: 0, f: 0, b3: 0, f3: 0 });
console.log('TOTAL', JSON.stringify(tot));
