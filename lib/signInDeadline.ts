/* A SIGN-IN CALL HAS A TIME LIMIT (#2875 item 14). The auth client has none of its own, so a slow or dead connection left the button
 * spinning for ever. Past the limit the call answers with an error the screen words as "taking too long"; the form is usable again.
 * The request itself is not cancelled: if it lands late, the sign-in still takes effect through onAuthStateChange. */

import { SIGN_IN_TIMED_OUT } from './authErrors.ts';

export const SIGN_IN_LIMIT_MS = 15_000;

type TimedOut = { data: { user: null; session: null }; error: { message: string } };

export async function withSignInLimit<T>(call: Promise<T>, ms: number = SIGN_IN_LIMIT_MS): Promise<T | TimedOut> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<TimedOut>((resolve) => {
    timer = setTimeout(() => resolve({ data: { user: null, session: null }, error: { message: SIGN_IN_TIMED_OUT } }), ms);
  });
  try {
    return await Promise.race([call, late]);
  } finally {
    clearTimeout(timer);
  }
}
