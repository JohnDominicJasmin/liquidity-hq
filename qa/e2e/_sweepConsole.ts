/* THE SWEEP'S CONSOLE RULE, as a pure function so it can be tested (PM, 26 Dec, after the live check: a cell that is always red on noise can hide a real error).
 * A cell fails on ANY console error, except exactly these, each named by its full address:
 *   1. the failed WebSocket to Binance's spot stream, wss://stream.binance.com:9443/stream?streams= and wss://stream.binance.com/stream?streams= (a runner in a region Binance's spot stream does not serve; the app falls back);
 *      on a runner against the LOCAL build also the futures stream wss://fstream.binance.com/ (no feed there)
 *   2. Cloudflare's own challenge answering 401 on /login and /forgot-password in a headless browser: two console lines, "%c%d font-size:0;color:transparent NaN" and "%c%o font-size:0;color:transparent {}" (they arrive as two entries on the runner, or as one joined entry), each TWICE per 401 answer (measured: one 401 gives four console errors) from
 *      https://challenges.cloudflare.com/cdn-cgi/challenge-platform/ , and only on those two pages
 *   3. (unchanged) "Failed to load resource ... 500|502|503" once per own request that failed with a status the runner explains
 * Anything else, including a Binance address of another form, another host's socket, the same Cloudflare line on another page or without a 401, and every error of the site's own, stays. */
export const BINANCE_SPOT_SOCKET = /^WebSocket connection to 'wss:\/\/stream\.binance\.com(?::9443)?\/stream\?streams=/;
export const BINANCE_FUTURES_SOCKET = /^WebSocket connection to 'wss:\/\/fstream\.binance\.com\/(?:market\/)?(?:stream|ws)/;
/** MEASURED on the live site (probe run, /login and /forgot-password at 390 and 1280): ONE 401 from the challenge gives FOUR console errors, two of each kind. */
const CF_PER_401 = 2;
const CF_LINE_D = /^%c%d font-size:0;color:transparent NaN/;
const CF_LINE_O = /^%c%o font-size:0;color:transparent \{\}/;
const CF_401 = /^401 https:\/\/challenges\.cloudflare\.com\/cdn-cgi\/challenge-platform\//;
const CF_PAGES = new Set(['/login', '/forgot-password']);

export function consoleLeftOver(consoleErr: readonly string[], o: { path: string; runnerLocalBuild: boolean; foreign: readonly string[]; explainedFailures: number }): string[] {
  const cf401 = CF_PAGES.has(o.path) ? o.foreign.filter((f) => CF_401.test(f)).length : 0; let cfD = cf401 * CF_PER_401, cfO = cf401 * CF_PER_401; let explained = o.explainedFailures;
  return consoleErr.filter((c) => {
    if (BINANCE_SPOT_SOCKET.test(c)) return false;
    if (o.runnerLocalBuild && BINANCE_FUTURES_SOCKET.test(c)) return false;
    if (cfD > 0 && CF_LINE_D.test(c)) { cfD--; return false; }
    if (cfO > 0 && CF_LINE_O.test(c)) { cfO--; return false; }
    if (explained > 0 && /^Failed to load resource: the server responded with a status of (500|502|503)/.test(c)) { explained--; return false; }
    return true;
  });
}
