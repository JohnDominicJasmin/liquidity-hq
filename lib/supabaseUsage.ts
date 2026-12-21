/* THE DAILY SUPABASE USAGE CHECK (owner order 2026-12-17, after the organisation passed its monthly data allowance, 5.96 of 5 GB).
 *
 * Supabase's PUBLIC Management API has no organisation-usage endpoint (checked against its OpenAPI spec, 2026-12-17): only per-project request counts (usage.api-requests-count) and billing
 * add-ons. The exact figure the dashboard shows comes from an UNDOCUMENTED dashboard endpoint, `/platform/organizations/{slug}/usage`. So this reads two things:
 *   B. that dashboard endpoint, for the exact usage and free-plan limit of every metric (egress, database size, storage, ...). It can change without notice, so a shape this file does not recognise is reported
 *      as a PROBLEM, never read as "all fine".
 *   A. the documented per-project request count for the last 24 h, as a floor: it still says something when B stops answering.
 * Nothing here ever returns or logs the token; error text is the HTTP status only. With SUPABASE_MGMT_TOKEN unset the caller does nothing at all. */

export const USAGE_ALARM_FRACTION = 0.7;
const API = 'https://api.supabase.com';
const TIMEOUT_MS = 10_000;

export interface UsageRow { org: string; metric: string; usage: number; limit: number; fraction: number }
export interface ProjectRequests { ref: string; name: string; count: number | null }
export interface UsageReading {
  rows: UsageRow[];            // empty when B gave nothing usable
  requests: ProjectRequests[]; // A
  problems: string[];          // every part that could not be read, in words
  /** One short code per problem, for the health row (never a name, a token or a body): 'orgs:401', 'usage:404', 'usage:shape', 'projects:403', 'orgs:none'. 0 means no answer (timeout or network). */
  codes: string[];
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** B's body to rows. null = the shape is not the one this was written for (a problem, not a pass). Rows with no positive limit (pay-as-you-go metrics) are left out: there is nothing to be 70% of. */
export function parseOrgUsage(org: string, body: unknown): UsageRow[] | null {
  const list = (body as { usages?: unknown } | null)?.usages;
  if (!Array.isArray(list)) return null;
  const rows: UsageRow[] = [];
  let recognised = 0;
  for (const u of list) {
    const o = (u ?? {}) as Record<string, unknown>;
    const metric = typeof o.metric === 'string' ? o.metric : null;
    const usage = num(o.usage);
    if (!metric || usage === null) continue;
    recognised += 1;
    const limit = num(o.pricing_free_units) ?? num(o.free_units) ?? num(o.limit);
    if (limit === null || limit <= 0) continue;
    rows.push({ org, metric, usage, limit, fraction: usage / limit });
  }
  return recognised > 0 ? rows : null;
}

export function rowsOverThreshold(rows: UsageRow[], fraction = USAGE_ALARM_FRACTION): UsageRow[] {
  return rows.filter(r => r.fraction >= fraction).sort((a, b) => b.fraction - a.fraction);
}

const BYTE_METRICS = /EGRESS|SIZE|STORAGE|BYTES/i;
export function formatUsage(metric: string, n: number): string {
  if (BYTE_METRICS.test(metric)) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

/** A's body to a count. Accepts a list of rows each carrying a numeric `count`, or one object with `count`. null when neither. */
export function parseRequestCount(body: unknown): number | null {
  const result = (body as { result?: unknown } | null)?.result ?? body;
  if (Array.isArray(result)) {
    let sum = 0, seen = false;
    for (const r of result) { const c = num((r as { count?: unknown } | null)?.count); if (c !== null) { sum += c; seen = true; } }
    return seen ? sum : null;
  }
  return num((result as { count?: unknown } | null)?.count);
}

type Fetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

async function get(token: string, path: string, f: Fetch): Promise<{ ok: true; body: unknown } | { ok: false; status: number }> {
  try {
    const res = await f(`${API}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, body: await res.json().catch(() => null) };
  } catch {
    return { ok: false, status: 0 };
  }
}

export async function readSupabaseUsage(token: string, f: Fetch = fetch as unknown as Fetch): Promise<UsageReading> {
  const out: UsageReading = { rows: [], requests: [], problems: [], codes: [] };
  const orgs = await get(token, '/v1/organizations', f);
  if (!orgs.ok) { out.problems.push(`The organisation list could not be read (HTTP ${orgs.status || 'no answer'}). Check the token.`); out.codes.push(`orgs:${orgs.status}`); }
  else {
    const list = Array.isArray(orgs.body) ? orgs.body as Array<{ slug?: string; id?: string; name?: string }> : [];
    if (list.length === 0) { out.problems.push('The token sees no organisation.'); out.codes.push('orgs:none'); }
    for (const o of list) {
      const slug = o.slug ?? o.id;
      if (!slug) continue;
      const u = await get(token, `/platform/organizations/${encodeURIComponent(slug)}/usage`, f);
      if (!u.ok) { out.problems.push(`Exact usage for ${o.name ?? slug} could not be read (HTTP ${u.status || 'no answer'}). The dashboard's own page is the source.`); out.codes.push(`usage:${u.status}`); continue; }
      const rows = parseOrgUsage(o.name ?? slug, u.body);
      if (rows === null) { out.problems.push(`Exact usage for ${o.name ?? slug} came back in a shape this check does not know. Supabase may have changed it.`); out.codes.push('usage:shape'); }
      else out.rows.push(...rows);
    }
  }
  const projects = await get(token, '/v1/projects', f);
  if (projects.ok && Array.isArray(projects.body)) {
    for (const p of projects.body as Array<{ id?: string; ref?: string; name?: string }>) {
      const ref = p.ref ?? p.id; if (!ref) continue;
      const c = await get(token, `/v1/projects/${encodeURIComponent(ref)}/analytics/endpoints/usage.api-requests-count`, f);
      out.requests.push({ ref, name: p.name ?? ref, count: c.ok ? parseRequestCount(c.body) : null });
    }
  } else { out.problems.push(`The project list could not be read (HTTP ${projects.ok ? 'bad body' : projects.status || 'no answer'}).`); out.codes.push(`projects:${projects.ok ? 'body' : projects.status}`); }
  return out;
}
