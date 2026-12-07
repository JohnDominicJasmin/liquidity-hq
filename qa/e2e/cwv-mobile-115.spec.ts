/* #115, phone profile: 390x844, slow 4G (150 ms, 1.6 Mbps down), CPU 4x slower. See _cwv115.ts. */
import { run } from './_cwv115';

run({ name: 'mobile', width: 390, height: 844, mobile: true, latency: 150, down: 200_000, up: 93_750, cpu: 4 });
