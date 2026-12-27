/* ONE LOCK FOR THE SHARED ROWS: the founding-places rows AND free account B (whop-2962-proof and settings-real-pro-3654 make B a Pro account for a few seconds; prices-3654, prices-3654b, upgrade-top-3654 and lcp-3654 sign in as B and read the price quote).
 * THE FOUNDING-PLACES ROWS ARE ONE SET FOR THE WHOLE DATABASE, AND TWO WORKERS WRITE THEM (27 Dec, CI run of #3670): prices-3654 set "places gone" while prices-3654b read the page with "places open", and the other way round,
 * so a cell read the server's quote of the OTHER file's state (ar: "Get Pro for $190" with the server at $290). Playwright runs two workers in ci.yml, and files run in parallel. Every test of the three files that write the
 * rows (prices-3654, prices-3654b, upgrade-top-3654) takes this lock before it starts and gives it back after: a directory made with mkdir (atomic), stolen if it is older than 25 minutes (a killed worker).
 * The wait extends that test's own timeout by what it waited, and no more. */
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from '@playwright/test';

const DIR = join(tmpdir(), 'lhq-founding-places.lock');
const STALE_MS = 25 * 60_000;

export async function takePlaces(): Promise<void> {
  const ti = test.info(); const orig = ti.timeout; const t0 = Date.now();
  ti.setTimeout(orig + 40 * 60_000);
  for (;;) {
    try { mkdirSync(DIR); break; } catch {
      try { if (Date.now() - statSync(DIR).mtimeMs > STALE_MS) rmSync(DIR, { recursive: true, force: true }); } catch { /* it was given back meanwhile */ }
      if (Date.now() - t0 > 38 * 60_000) throw new Error('the founding-places lock was not free after 38 minutes');
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  ti.setTimeout(orig + (Date.now() - t0));
}
export function givePlacesBack(): void { try { rmSync(DIR, { recursive: true, force: true }); } catch { /* nothing to give back */ } }
/** one line to put at the top of a spec that writes the founding-places rows */
export function holdPlacesLock(): void { test.beforeEach(async () => { await takePlaces(); }); test.afterEach(() => { givePlacesBack(); }); }
