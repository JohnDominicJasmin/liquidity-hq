/* QA run-branch tool (never on dev): the NEXT SERVER's clock is put on a US/London market holiday (2026-12-25 15:00 UTC, Christmas Day) while time keeps passing, so a page that is rendered per request (/briefing) is rendered on a holiday. Loaded with NODE_OPTIONS in the runner workflow of the run branch only; the test runner and its workers (argv has "playwright") keep the real clock. */
const argv = process.argv.join(' ');
if (/\bnext\b/i.test(argv) && !/playwright/i.test(argv)) {
  const RD = Date; const off = RD.UTC(2026, 11, 25, 15, 0, 0) - RD.now();
  class FakeDate extends RD { constructor(...a) { if (a.length === 0) super(RD.now() + off); else super(...a); } static now() { return RD.now() + off; } }
  globalThis.Date = FakeDate;
  console.log('[fake-date] the server clock is on 2026-12-25 (a market holiday)');
}
