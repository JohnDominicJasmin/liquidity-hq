// SERVER ONLY. The one list of scheduled routes (lib/scheduledJobs.json). See the `about` field there.
import list from './scheduledJobs.json';

export interface ScheduledJob {
  id: string; label: string; route: string; every: string;
  ageKey: string | null; staleAfterS: number | null;
  required?: boolean; heartbeat?: string; note?: string;
  /** Left out of the freshness workflow's ages line. Only where staleAfterS is null: a hidden job with a limit would be a stopped job that goes silent. */
  hidden?: boolean;
}
export const SCHEDULED_JOBS: readonly ScheduledJob[] = list.jobs as ScheduledJob[];
export const NOT_SCHEDULED_ROUTES: readonly string[] = list.notScheduled.map(n => n.route);

/** The jobs that write an api_health row at every run, read by lib/dataFreshness.ts jobAges. */
export const HEARTBEAT_JOBS = SCHEDULED_JOBS.filter(j => j.heartbeat && j.ageKey);

/** THE JOB WATCH'S VERDICT (app/api/jobs-watch): which heartbeat jobs have stopped. `lastOk` maps each job's heartbeat source to the time of its last OK run (null = no row yet).
 *  A job over its limit is STALE. A job with NO row is stale only once this server has been up longer than that job's own limit (`uptimeMs`): right after a release every new key is empty, and the trial reminder runs once a day, so an empty key is "not seen yet" until the job has had a fair chance to run. The job watch itself is not judged by itself. */
export function classifyJobs(lastOk: Readonly<Record<string, number | null>>, nowMs: number, uptimeMs: number): { stale: string[]; notSeenYet: string[] } {
  const stale: string[] = [], notSeenYet: string[] = [];
  for (const j of HEARTBEAT_JOBS) {
    if (j.id === 'jobs-watch' || j.staleAfterS == null || !j.heartbeat) continue;
    const at = lastOk[j.heartbeat] ?? null, limitMs = j.staleAfterS * 1000;
    if (at === null) { if (uptimeMs > limitMs) stale.push(j.label); else notSeenYet.push(j.label); }
    else if (nowMs - at > limitMs) stale.push(j.label);
  }
  return { stale, notSeenYet };
}
