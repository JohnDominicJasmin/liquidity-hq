/* Only the /api/version `lsApi` flag reads this now (lib/configured.ts): the cancel call and its route were removed with the other
   switched-off payment routes. */

/** Server-only. Never NEXT_PUBLIC: this is a secret and must not reach the
 *  client bundle. Unset on prod.
 *  Optional `env` bag so configuredFlags can compute the /api/version `lsApi`
 *  flag (#282). */
function apiKey(env?: Record<string, string | undefined>): string {
  const v = env ? env.LEMONSQUEEZY_API_KEY : process.env.LEMONSQUEEZY_API_KEY;
  return v ?? '';
}

export function isLsApiConfigured(env?: Record<string, string | undefined>): boolean {
  return apiKey(env).trim().length > 0;
}
