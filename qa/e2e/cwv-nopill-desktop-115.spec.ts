/* #115, layout shift pass for desktop with the feed pill hidden. See _cwv115.ts. */
import { run } from './_cwv115';

run({ name: 'desktop', width: 1350, height: 940, mobile: false, latency: 40, down: 1_250_000, up: 1_250_000, cpu: 1, hidePill: true, pages: ['/', '/ko', '/zh', '/ru', '/upgrade', '/playbook', '/scanner', '/markets', '/liq', '/funding', '/news', '/econ-calendar', '/correlation', '/hours', '/calc'] });
