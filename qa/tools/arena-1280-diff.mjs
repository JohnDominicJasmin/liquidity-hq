/* Arena at 1280 must be unchanged by Phone A. Compares two runs of qa/e2e/arena-phone-tabs.spec.ts (P6) on the SAME stubbed market data: the build before Phone A (base) and the Phone A build.
 *   node qa/tools/arena-1280-diff.mjs <base-run.log> <phone-run.log> [<base-png-dir> <phone-png-dir>]
 * Logs: the job log text of each run (gh api repos/<repo>/actions/jobs/<id>/logs). Prints every block whose rectangle differs by more than 1 px, and, when two PNG folders are given
 * (the arena-1280-<theme>.png attachments), the share of pixels that differ per theme. Exit 0 = identical within the tolerances, 1 = differs, 2 = could not compare (no fingerprint lines, or a PNG size mismatch). */
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const [, , baseLog, phoneLog, basePng, phonePng] = process.argv;
if (!baseLog || !phoneLog) { console.error('usage: arena-1280-diff.mjs <base.log> <phone.log> [<base-png-dir> <phone-png-dir>]'); process.exit(2); }
const lines = (f) => Object.fromEntries([...readFileSync(f, 'utf8').replace(/\x1b\[[0-9;]*m/g, '').matchAll(/\[ARENA1280\] (dark|light) (\{.*\})/g)].map((m) => [m[1], JSON.parse(m[2])]));
const a = lines(baseLog), b = lines(phoneLog); let bad = 0;
for (const theme of ['dark', 'light']) {
  if (!a[theme] || !b[theme]) { console.log(`${theme}: no fingerprint line in ${!a[theme] ? 'the base' : 'the Phone A'} log`); process.exit(2); }
  for (const k of new Set([...Object.keys(a[theme]), ...Object.keys(b[theme])])) {
    const x = a[theme][k], y = b[theme][k];
    if (JSON.stringify(x) === JSON.stringify(y)) continue;
    if (x && y && x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) <= 1)) continue;
    bad++; console.log(`${theme} ${k}: base ${JSON.stringify(x)}  phone ${JSON.stringify(y)}`);
  }
}
let png = 0;
if (basePng && phonePng) {
  const { PNG } = createRequire(import.meta.url)('playwright-core/lib/utilsBundle');
  for (const theme of ['dark', 'light']) {
    const fa = `${basePng}/arena-1280-${theme}.png`, fb = `${phonePng}/arena-1280-${theme}.png`;
    if (!existsSync(fa) || !existsSync(fb)) { console.log(`${theme}: PNG missing (${fa} / ${fb})`); process.exit(2); }
    const A = PNG.sync.read(readFileSync(fa)), B = PNG.sync.read(readFileSync(fb));
    if (A.width !== B.width || A.height !== B.height) { console.log(`${theme}: screenshot sizes differ ${A.width}x${A.height} vs ${B.width}x${B.height}`); bad++; png++; continue; }
    let d = 0; for (let i = 0; i < A.data.length; i += 4) if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 24) d++;
    const share = d / (A.width * A.height); console.log(`${theme}: ${d} of ${A.width * A.height} pixels differ (${(share * 100).toFixed(3)} %)`); if (share > 0.001) { bad++; png++; }
  }
}
console.log(bad ? `DIFFERENT: ${bad} difference(s) (${png} in pixels)` : 'SAME: every block and every screenshot equals the base within tolerance');
process.exit(bad ? 1 : 0);
