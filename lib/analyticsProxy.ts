/* ANALYTICS THROUGH OUR OWN ADDRESS (owner item #122). Ad blockers drop requests to the analytics host, so visits went uncounted. The
 * browser talks to /ingest and the server passes it on, as PostHog's reverse-proxy guide describes. Consent is unchanged: nothing is
 * sent until it is granted (components/PostHogProvider.tsx).
 *
 * THIS GOES TO A THIRD PARTY FROM OUR OWN DOMAIN, so the browser attaches our cookies to it. They are removed here, with any
 * credential header, before the request leaves. */

export const ANALYTICS_PATH = '/ingest';

const DEFAULT_HOST = 'https://us.i.posthog.com';

/** Never passed on. */
const PRIVATE_HEADERS = ['cookie', 'authorization', 'proxy-authorization', 'x-cron-secret', 'x-origin-auth'];

export function isAnalyticsPath(pathname: string): boolean {
  return pathname.startsWith(`${ANALYTICS_PATH}/`);
}

/** Where an /ingest request goes: scripts and remote config come from the assets host, everything else from the ingestion host. */
export function analyticsTarget(pathname: string, search: string, configuredHost: string | undefined): URL {
  const host = (configuredHost || DEFAULT_HOST).replace(/\/$/, '');
  const rest = pathname.slice(ANALYTICS_PATH.length);
  const fromAssets = rest.startsWith('/static/') || rest.startsWith('/array/');
  const target = new URL(fromAssets ? host.replace('.i.posthog.com', '-assets.i.posthog.com') : host);
  target.pathname = rest;
  target.search = search;
  return target;
}

export function analyticsHeaders(incoming: Headers): Headers {
  const headers = new Headers(incoming);
  for (const name of PRIVATE_HEADERS) headers.delete(name);
  return headers;
}
