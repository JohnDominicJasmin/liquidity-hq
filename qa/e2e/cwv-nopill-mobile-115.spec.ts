/* #115, layout shift pass for mobile with the feed pill hidden. See _cwv115.ts. */
import { run } from './_cwv115';

run({ name: 'mobile', width: 390, height: 844, mobile: true, latency: 150, down: 200_000, up: 93_750, cpu: 4, hidePill: true, pages: ['/', '/ko', '/zh', '/ru', '/upgrade', '/playbook', '/scanner', '/markets', '/liq', '/funding', '/news', '/econ-calendar', '/correlation', '/hours', '/calc'] });
