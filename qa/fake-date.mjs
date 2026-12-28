/* QA run-branch tool (never on dev): the NEXT SERVER's clock is put on a US/London market holiday (2026-12-25 15:00 UTC, Christmas Day) while time keeps passing, so a page that is rendered per request (/briefing) is rendered on a holiday. Loaded with NODE_OPTIONS in the runner workflow of the run branch only; the test runner, its workers and the build keep the real clock. A Proxy, not a subclass: every static (parse, UTC) stays the real one. */
const argv = process.argv.join(' ');
if (/\bnext\b/i.test(argv) && !/playwright|\bbuild\b/i.test(argv)) {
  const RD = Date; const off = RD.UTC(2026, 11, 28, 5, 25, 0) - RD.now();
  globalThis.Date = new Proxy(RD, { construct(target, args, nt) { return args.length === 0 ? new target(RD.now() + off) : Reflect.construct(target, args, nt); }, get(target, key, recv) { return key === 'now' ? () => RD.now() + off : Reflect.get(target, key, recv); }, apply(target) { return new target(RD.now() + off).toString(); } });
  console.log('[fake-date] the server clock is on 2026-12-28 05:25 UTC (frozen start for the A/B diagnostic)');
}
