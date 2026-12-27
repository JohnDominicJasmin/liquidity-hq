/* WHEN A MARKET READ REFUSED (502 or 503) IS NOT A FINDING OF THE SITE, as a pure function so it can be tested (PM, 27 Dec).
 * An exchange refusing one market read is an upstream blip the app covers with its later try (#3635). It must not hide a site whose market reads ALL fail, so a refusal is accepted only when:
 *   - the same read (same path and the same query apart from the TIME values) answered 200 LATER on the same page; or
 *   - it has no later answer, and it is the FIRST such refusal on the page (at most one per page).
 * Every other refusal stays a finding. Only the two market routes count; a 502 on any other route is never judged here. */
export type MarketRead = { status: number; target: string };   // target = path + query exactly as the page asked, in the order the answers arrived

const ROUTES = /^\/api\/(market\/klines|proxy)(\?|$)/;
const TIME_PARAMS = /^(end|start|endtime|starttime|from|to|since|until|before|after|t|ts|time|timestamp|_)$/i;

/** the read's identity: path plus the query with the time values left out, parameters sorted */
export function readKey(target: string): string {
  const [path, query = ''] = target.split('?');
  const kept = query.split('&').filter(Boolean).filter((kv) => !TIME_PARAMS.test(kv.split('=')[0] ?? '')).sort();
  return `${path}?${kept.join('&')}`;
}

export function judgeMarketRefusals(reads: readonly MarketRead[]): { accepted: string[]; findings: string[] } {
  const accepted: string[] = []; const findings: string[] = []; let unansweredAllowed = 1;
  reads.forEach((r, i) => {
    if (!ROUTES.test(r.target) || (r.status !== 502 && r.status !== 503)) return;
    const key = readKey(r.target);
    const answeredLater = reads.slice(i + 1).some((q) => q.status === 200 && ROUTES.test(q.target) && readKey(q.target) === key);
    if (answeredLater) { accepted.push(`${r.status} ${r.target.slice(0, 120)} (answered 200 later on the page)`); return; }
    if (unansweredAllowed > 0) { unansweredAllowed--; accepted.push(`${r.status} ${r.target.slice(0, 120)} (never answered; the one allowed per page)`); return; }
    findings.push(`${r.status} ${r.target.slice(0, 120)} (refused and never answered)`);
  });
  return { accepted, findings };
}
