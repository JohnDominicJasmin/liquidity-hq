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

/** Every job the job watch judges: each one with a limit (`staleAfterS`) and an age key, whatever its age comes from (heartbeat row, news store, calendar snapshot, usage alarm, alert scan). The job watch itself is not judged by itself. */
export const JUDGED_JOBS = SCHEDULED_JOBS.filter(j => j.ageKey && j.staleAfterS != null && j.id !== 'jobs-watch');

/** THE JOB WATCH'S VERDICT (app/api/jobs-watch): which judged jobs have stopped. `stamps` maps each job's `ageKey` to the time of its newest sign of life (lib/dataFreshness.ts readJobStamps; null = none recorded).
 *  A job over its limit is STALE. A job with NO stamp is stale only once this server has been up longer than that job's own limit (`uptimeMs`): right after a release every new key is empty, and the trial reminder runs once a day, so an empty key is "not seen yet" until the job has had a fair chance to run. */
export function classifyJobs(stamps: Readonly<Record<string, number | null>>, nowMs: number, uptimeMs: number): { stale: string[]; notSeenYet: string[] } {
  const stale: string[] = [], notSeenYet: string[] = [];
  for (const j of JUDGED_JOBS) {
    const at = stamps[j.ageKey as string] ?? null, limitMs = (j.staleAfterS as number) * 1000;
    if (at === null) { if (uptimeMs > limitMs) stale.push(j.label); else notSeenYet.push(j.label); }
    else if (nowMs - at > limitMs) stale.push(j.label);
  }
  return { stale, notSeenYet };
}
