// SERVER ONLY. Pulls in lib/apiHealth, which pulls in supabase-admin and the
// service-role key - never import this from a client component.
//
// The one place the app notices xAI stopping. It deliberately does NOT live in
// lib/grok.ts: that module is imported by Arena, KLineProChart, UsageRings and
// GrokUsageProvider, so anything it imports lands in a client bundle.
//
// The failure this exists for has already happened - a credit outage in July
// 2026 that was found by going looking, not by being told. That arrives as a
// non-2xx, which is why transport status is the signal worth having and why
// every caller already throws on it.
//
// Known limit: a 2xx carrying empty text still counts as healthy. Judging that
// would mean parsing each endpoint's differently-shaped body in here, and the
// callers already check their own parse results. This answers "is xAI
// answering us", not "was the answer any good".
/* Server only: the build refuses this file in anything the browser loads. */
import 'server-only';
import { reportHealth, healthError } from '@/lib/apiHealth';
import { withGuardrail } from '@/lib/aiGuardrail';
import { readStopSignal, aiCallStarted } from '@/lib/shutdownSignal';

const XAI_SOURCE = 'xai:grok';

/**
 * Drop-in replacement for `fetch` against api.x.ai. Returns the Response
 * untouched and rethrows transport errors, so existing `if (!res.ok)` handling
 * at every call site keeps working exactly as before.
 */
export async function xaiFetch(url: string, init: RequestInit): Promise<Response> {
  /* THE SERVER'S OWN SHUTDOWN STOPS THE CALL (PM, item P; lib/shutdownSignal.ts): joined to the caller's signal, so a call still running READ_GRACE_MS after
     SIGTERM ends with the same TimeoutError as the caller's own deadline and takes the route's existing give-back path. A caller-supplied signal wins over
     the floor below; the 180 s floor is only for the call sites that set none. Generous on purpose - a deep-research call legitimately runs minutes - but
     finite, because an xAI request that never settles holds the worker until the platform kills it. */
  const stop = readStopSignal();
  const signal = AbortSignal.any([init.signal ?? AbortSignal.timeout(180_000), stop]);
  const settle = aiCallStarted();
  try {
    /* #1631 item 1: the guardrail goes in HERE rather than at the 14 call sites, because this is the one place every xAI request
       passes through and the fifteenth route will not remember. Non-chat bodies and unparsable ones are returned untouched. */
    const res = await fetch(url, {
      ...init,
      signal,
      body: withGuardrail(init.body),
    });
    reportHealth(XAI_SOURCE, 'ai', res.ok, res.ok ? 'ok' : `HTTP ${res.status}`);
    return trackBody(res, stop, settle);
  } catch (e) {
    /* Our own shutdown is not xAI failing: no health row, so the AI provider is not marked down for a deploy. */
    if (stop.aborted) settle('stopped');
    else { settle('failed'); reportHealth(XAI_SOURCE, 'ai', false, healthError(e)); }
    throw e;
  }
}

/* THE CALL IS FINISHED WHEN ITS WHOLE ANSWER HAS BEEN READ, not when its headers came (PM's review of P): a stop that cuts the body halfway is counted as a
   stop. The body is passed through unchanged (status, headers and bytes), so every caller's res.ok / res.json() / res.text() reads exactly as before. */
function trackBody(res: Response, stop: AbortSignal, settle: (o: 'finished' | 'stopped' | 'failed') => void): Response {
  if (!res.body) { settle('finished'); return res; }
  let done = false;
  const onStop = () => { if (!done) { done = true; settle('stopped'); } };
  stop.addEventListener('abort', onStop, { once: true });
  const body = res.body.pipeThrough(new TransformStream({
    flush() { done = true; stop.removeEventListener('abort', onStop); settle('finished'); },
  }));
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
}
