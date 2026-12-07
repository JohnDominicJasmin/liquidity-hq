/* #115 re-measure on a runner build (data is stubbed): compare dev with dev plus #2888, #2889, #2890. See _cwvab.ts. */
import { run } from './_cwvab';

run({ name: 'mobile', width: 390, height: 844, mobile: true, latency: 150, down: 200_000, up: 93_750, cpu: 4, hidePill: true, pages: ['/scanner', '/markets', '/liq', '/funding', '/correlation', '/hours', '/changelog', '/news', '/', '/ru'] });
run({ name: 'desktop', width: 1350, height: 940, mobile: false, latency: 40, down: 1_250_000, up: 1_250_000, cpu: 1, hidePill: true, pages: ['/liq', '/news'] });
