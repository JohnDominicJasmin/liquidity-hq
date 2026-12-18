/* EVERY ERROR A CUSTOMER SEES MUST REACH US (owner requirement, 2026-12-17).
 *
 * The Arena read, the chart and the other "couldn't load" states catch their own error and only DRAW it, so
 * GlitchTip never heard about them: the owner saw "Bybit data unavailable" on production and the error tracker
 * had nothing. `reportShownError` is the one call every such state makes. It sends two things, both
 * fire-and-forget and never able to break the page:
 *
 *   1. a GlitchTip warning, grouped ONE ISSUE PER area + error (fingerprint), tagged area / key / coin / tf /
 *      source / status and `shown=1`, so a single alert rule (any issue tagged shown=1) emails us;
 *   2. a row in our own table (POST /api/shown-error), which is what the admin "Customer-facing errors, last
 *      24 h" count reads. The own table exists because GlitchTip's free plan is 1,000 events a month and groups
 *      repeats, so it cannot give a true count, and because production reporting has already been lost once to
 *      that quota (docs/INFRASTRUCTURE.md 4b-2).
 *
 * THE QUOTA IS THE DESIGN CONSTRAINT. A page reports each distinct (area, key, coin, tf, source) once per page
 * load and at most MAX_PER_PAGE reports in all, so a screen stuck in a retry loop is one event, not a thousand.
 *
 * WHAT IS NOT REPORTED: a customer's own mistake or a plain limit (wrong password, daily AI limit, plan lock, "no
 * data source for this coin"). Those are not defects in the product; reporting them buries the real ones. Call this
 * only where the product failed to load or do something it should have.
 *
 * NO PERSONAL DATA. The context is closed: coin ids, a timeframe, a venue name, an HTTP status. Every value is
 * checked against a pattern here and anything else is dropped, so nobody can pass a user id, an email, a URL or
 * an error message through it by accident. */

export const SHOWN_ERROR_AREAS = [
  'arena-read', 'arena-chart', 'chart', 'calendar', 'tracking', 'journal', 'alerts', 'ai-chat', 'briefing', 'indicators', 'payments', 'account', 'dashboard', 'other',
] as const;
export type ShownErrorArea = (typeof SHOWN_ERROR_AREAS)[number];

export interface ShownErrorContext {
  coin?: string;
  tf?: string;
  source?: string;
  status?: number;
}

const TFS = new Set(['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '3d', '1w', '1M']);
const SOURCES = new Set(['binance', 'binance-futures', 'bybit', 'okx', 'hyperliquid', 'server', 'network', 'timeout']);
const KEY_RE = /^[A-Z0-9_]{2,60}$/;
const COIN_RE = /^[a-z0-9]{1,16}$/;

export const MAX_PER_PAGE = 8;

export interface CleanShownError {
  area: ShownErrorArea;
  key: string;
  coin: string | null;
  tf: string | null;
  source: string | null;
  status: number | null;
}

/** Closed-set validation, used by the browser before sending and by the route before storing. Null = not reportable. */
export function cleanShownError(area: unknown, key: unknown, ctx: unknown): CleanShownError | null {
  if (typeof area !== 'string' || !(SHOWN_ERROR_AREAS as readonly string[]).includes(area)) return null;
  if (typeof key !== 'string' || !KEY_RE.test(key)) return null;
  const c = (ctx && typeof ctx === 'object' ? ctx : {}) as Record<string, unknown>;
  const coin = typeof c.coin === 'string' && COIN_RE.test(c.coin) ? c.coin : null;
  const tf = typeof c.tf === 'string' && TFS.has(c.tf) ? c.tf : null;
  const source = typeof c.source === 'string' && SOURCES.has(c.source) ? c.source : null;
  const status = typeof c.status === 'number' && Number.isInteger(c.status) && c.status >= 0 && c.status <= 599 ? c.status : null;
  return { area: area as ShownErrorArea, key, coin, tf, source, status };
}

/** The once-per-page rule, pure so it can be tested without a browser. Returns true when this report may go out. */
export function admitShownError(seen: Set<string>, e: CleanShownError): boolean {
  if (seen.size >= MAX_PER_PAGE) return false;
  const id = [e.area, e.key, e.coin, e.tf, e.source].join('|');
  if (seen.has(id)) return false;
  seen.add(id);
  return true;
}

const seenThisPage = new Set<string>();

/** The HTTP status named at the end of a thrown message such as `price-alerts 503`, or null when the failure had none (the request never got an answer). */
export function shownStatusOf(e: unknown): number | null {
  const m = e instanceof Error ? /(\d{3})$/.exec(e.message) : null;
  return m ? Number(m[1]) : null;
}

/** For a request that failed: a server failure (500 and up) or no answer at all (null) is the product's fault and is reported; a 4xx is the customer's own situation (signed out, a limit, a rule) and is not. */
export function reportShownHttp(area: ShownErrorArea, key: string, status: number | null, ctx: ShownErrorContext = {}): void {
  if (status != null && status < 500) return;
  reportShownError(area, key, { ...ctx, source: ctx.source ?? (status == null ? 'network' : 'server'), ...(status != null ? { status } : {}) });
}

/** Report an error the customer can see on screen. `key` is the label key of the line shown (e.g. ARENA_ERROR_BYBIT_API). */
export function reportShownError(area: ShownErrorArea, key: string, ctx: ShownErrorContext = {}): void {
  try {
    if (typeof window === 'undefined') return;
    const e = cleanShownError(area, key, ctx);
    if (!e || !admitShownError(seenThisPage, e)) return;
    void import('@sentry/nextjs').then((S) => {
      S.captureMessage(`shown error: ${e.area} ${e.key}`, {
        level: 'warning',
        fingerprint: ['shown-error', e.area, e.key],
        tags: {
          shown: '1', area: e.area, key: e.key,
          ...(e.coin ? { coin: e.coin } : {}), ...(e.tf ? { tf: e.tf } : {}),
          ...(e.source ? { source: e.source } : {}), ...(e.status != null ? { status: String(e.status) } : {}),
        },
      });
    }).catch(() => { /* monitoring unavailable: the page works without it */ });
    void fetch('/api/shown-error', {
      method: 'POST', keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(e),
    }).catch(() => { /* never breaks the page */ });
  } catch { /* never breaks the page */ }
}
