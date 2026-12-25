import { NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { readJobHeartbeats } from '@/lib/dataFreshness';
import { classifyJobs } from '@/lib/scheduledJobs';
import { reportHealth } from '@/lib/apiHealth';

export const dynamic = 'force-dynamic';

/* THE JOB WATCH THAT KEEPS TIME (PM 2026-12-24, option A). An outside scheduler (cron-job.org, the owner's account) calls this every 5 minutes with the cron secret. It answers
 *   200  {ok:true}                every scheduled job has had an OK run inside its limit (lib/scheduledJobs.json); `notSeenYet` lists jobs with no run recorded yet on a server that has not been up that long;
 *   503  {ok:false, stale:[...]}  one or more jobs have stopped: the scheduler's own failure notification then reaches the owner (two failed checks in a row, then recovery), without the app's email;
 *   503  {ok:false}               the ages could not be read.
 * WITHOUT THE SECRET: 401 and nothing else, no names. An empty key is not stale at once: right after a release every new key is empty and the trial reminder runs once a day (see classifyJobs).
 * IT WRITES ITS OWN HEARTBEAT (`jobs-watch`), ok when the ages were read, so /api/health reports `jobwatch_s` and GitHub's freshness run (.github/workflows/data-freshness.yml) watches it: the two nets watch each other. */
export async function GET(req: Request) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const lastOk = await readJobHeartbeats();
  if (!lastOk) {
    reportHealth('jobs-watch', 'market', false, 'ages could not be read');
    return NextResponse.json({ ok: false, error: 'ages could not be read' }, { status: 503 });
  }
  const { stale, notSeenYet } = classifyJobs(lastOk, Date.now(), process.uptime() * 1000);
  reportHealth('jobs-watch', 'market', true, `${stale.length} stale, ${notSeenYet.length} not seen yet`, stale.length);
  if (stale.length) return NextResponse.json({ ok: false, stale, notSeenYet }, { status: 503 });
  return NextResponse.json({ ok: true, notSeenYet });
}
