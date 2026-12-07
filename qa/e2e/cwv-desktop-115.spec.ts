/* #115, laptop profile: 1350x940, 40 ms, 10 Mbps, no CPU slowdown. See _cwv115.ts. */
import { run } from './_cwv115';

run({ name: 'desktop', width: 1350, height: 940, mobile: false, latency: 40, down: 1_250_000, up: 1_250_000, cpu: 1 });
