import { NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { reportHealth } from '@/lib/apiHealth';
import { runResolve } from '@/lib/alertOutcomesResolve';

export const dynamic = 'force-dynamic';

// The resolver itself (price reads, the window rule, the batch update) is lib/alertOutcomesResolve.ts: a route file may export only route handlers and config.

export async function GET(req: Request) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  /* WHAT A 200 MEANS ON THIS ROUTE, stated once because three separate defects
   * in this file came from not having said it:
   *
   *     200 means the work was done. Anything that stopped the work from being
   *     done is a non-2xx, even when nothing threw.
   *
   * "Nothing was due" is work done - zero rows needed resolving and zero were
   * resolved, which is a true success and must stay 200. "The table could not be
   * read", "no exchange answered" and "we ran out of time" are all the work NOT
   * being done, and each one used to answer 200 with a cheerful zero.
   *
   * Same 28s safety net as the other cron routes - never exceed Render's 30s
   * limit - but it now answers 503. Before this, a resolver that had become too
   * slow to finish reported success every hour while resolving less and less,
   * and the n8n execution history showed an unbroken run of green. 503 rather
   * than 500: the work did not fail, it did not fit, and a retry is the right
   * response. */
  let timerId: ReturnType<typeof setTimeout>;
  const timeout = new Promise<NextResponse>(res => {
    timerId = setTimeout(() => res(NextResponse.json(
      { ok: false, error: 'timeout', note: 'exceeded 28s - some rows unresolved, retried next run' },
      { status: 503 },
    )), 28_000);
  });
  const result = await Promise.race([runResolve(), timeout]);
  clearTimeout(timerId!);
  /* A HEARTBEAT AT EVERY RUN, also when nothing was due (lib/scheduledJobs.json): /api/health reports its age, so a scheduler that stopped calling this route is seen although the site is healthy. */
  if ('resolved24h' in result) reportHealth('alert-outcomes', 'market', result.errors.length === 0, `${result.resolved24h + result.resolved48h} resolved, ${result.errors.length} errors`, result.resolved24h + result.resolved48h);   /* ok = the pass finished and the database answered; a price that could not be read leaves its rows for the next run and is not an error */
  else reportHealth('alert-outcomes', 'market', false, 'timeout');
  // A failed window returns 500, not 200. The loop this replaced ignored every
  // update error and answered ok:true regardless, so a resolver that had stopped
  // resolving looked exactly like a healthy one - "unknown reads as fine". With a
  // 5xx the hourly n8n workflow's execution (docs/INFRASTRUCTURE.md) shows the
  // failure. The body still carries `ok: false` and `errors`, and the counts of
  // whatever did resolve (a window that succeeded is not rolled back; the failed
  // one's rows stay unresolved and the next tick retries them).
  if ('resolved24h' in result) {
    const { errors, ...counts } = result;
    return NextResponse.json(
      { ok: errors.length === 0, ...counts, ...(errors.length ? { errors } : {}) },
      { status: errors.length ? 500 : 200 },
    );
  }
  return result;
}
