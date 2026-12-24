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
