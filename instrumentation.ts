import * as Sentry from '@sentry/nextjs';
import { monitoringOptions } from '@/lib/monitoring';
import { checkEnv, reportEnv } from '@/lib/envCheck';

// Server + edge init. NEXT_PUBLIC_SENTRY_DSN doubles as the server-side DSN
// (Sentry DSNs are not secret - they're meant to be public) so one env var
// covers both instrumentation.ts and instrumentation-client.ts. Unset DSN =
// Sentry.init no-ops, same "off until configured" pattern as lib/email.ts.
//
// Everything that was spelled out per-runtime here now comes from
// lib/monitoring.ts: environment, release tag, PII scrubbing, and the
// tracesSampleRate: 0 quota decision with the reasoning behind it. The node and
// edge blocks were byte-identical duplicates of each other and a near-duplicate
// of the client's, which is how the client ended up without the same guarantees.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' || process.env.NEXT_RUNTIME === 'edge') {
    Sentry.init(monitoringOptions());
  }
  // Node only. The edge runtime boots per-request in some deployments, so
  // running it there would repeat the same lines on every request, and it is
  // the node process that reads the server-side variables anyway.
  //
  // Runs AFTER Sentry.init so a fatal misconfiguration is still reported to
  // whatever monitoring is configured, rather than dying silently before the
  // client exists. See lib/envCheck.ts for why only one rule throws.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    reportEnv(checkEnv());
    /* ROW 347: how long Node waits for one address before it tries the host's next one (autoSelectFamily). Node 24's default is 250 ms: from Singapore an IPv4
       connect to api.telegram.org could take longer, its IPv6 address has no route, and the send failed ("fetch failed", AggregateError ETIMEDOUT) although the
       IPv4 connect would have come through. 2 s, for every outgoing connection of this process: a host whose first address is really dead now waits up to 2 s
       (instead of 0.25 s) before the next address, still inside the 5 to 10 s deadlines of our outgoing calls; an address with no route at all still fails at once. */
    const { setDefaultAutoSelectFamilyAttemptTimeout } = await import('node:net');
    setDefaultAutoSelectFamilyAttemptTimeout(2_000);
    // Row 217: note SIGTERM from the start, so "[shutdown] SIGTERM received" prints at every stop and the Telegram Undo can stop with it (lib/shutdownSignal.ts).
    const { armShutdownSignal } = await import('@/lib/shutdownSignal');
    armShutdownSignal();
    /* #1185: prod logs "MaxListenersExceededWarning: 11 close listeners added to [ServerResponse]" about every 6 s with no stack, and Node only prints the stack under --trace-warnings (an env change on the
       prod service, not made). The warning object carries its own stack, taken where the 11th listener was added, so this prints it, plus the request's METHOD and PATH (no query, no headers) the
       response belongs to. This one warning only, at most 20 times per process, so it cannot flood the log. Reading only: nothing is changed or suppressed, and the default warning line still prints. */
    let listenerWarnings = 0;
    process.on('warning', (w: Error & { emitter?: { req?: { method?: string; url?: string } }; type?: string; count?: number }) => {
      if (w.name !== 'MaxListenersExceededWarning' || ++listenerWarnings > 20) return;
      const req = w.emitter?.req;
      console.warn(`[listener-leak] ${req?.method ?? '?'} ${(req?.url ?? '').split('?')[0].slice(0, 120) || '?'} type=${w.type ?? '?'} count=${w.count ?? '?'}\n${w.stack ?? '(no stack)'}`);
    });
    // #1397: a memory line in the log every 10 minutes (lib/memWatch.ts), so a rise in the instance's memory names what grew.
    const { startMemWatch } = await import('@/lib/memWatch');
    startMemWatch();
    // #1263: load the label tables once at server start, so the first visitor after a deploy or a restart does not pay the 2.5-3 s read (lib/labelsServer.ts). Never throws; a failed warm leaves it cold.
    const { warmLabels } = await import('@/lib/labelsServer');
    warmLabels();
    // #1632 item 4: the liquidation collector runs in this process, on the production service only (LIQ_COLLECTOR=1; a no-op otherwise). See lib/liqCollector.ts.
    const { startLiqCollector } = await import('@/lib/liqCollector');
    startLiqCollector();
    // The stablecoin supply series behind /research is cached a day; warm it so the first visitor does not wait on DeFi Llama (lib/dryPowderSeries.ts). Never throws.
    const { warmDryPowderSeries } = await import('@/lib/dryPowderSeries');
    warmDryPowderSeries();
    // A ban an exchange gave this IP before the restart still applies: read the saved breaker state now, before the warm-ups below call
    // any exchange (lib/exchangeBreakerStore.ts). Not awaited; the first exchange call waits for it briefly. Never throws.
    const { hydrateExchangeBreaker } = await import('@/lib/exchangeGuard');
    void hydrateExchangeBreaker();
    /* The market snapshot, the RSI map and the funding history are cold after every deploy and restart, and the first visitors were served partial data
       while the fan-out filled (owner sweep 2026-11-18). Started a few seconds after boot so the server is up first; never throws, and a
       failed warm simply leaves the cache cold as before. Not in tests or builds (NEXT_RUNTIME is only set by a running server). */
    setTimeout(() => {
      void import('@/lib/marketSnapshotData').then(m => m.marketSnapshotData()).catch(() => {});
      void import('@/lib/marketRsi').then(m => m.rsiGroups()).catch(() => {});
      // 200 is the limit the /funding page asks for (components/FundingTerminal.tsx): the same cache entry.
      void import('@/lib/fundingRateData').then(m => m.fundingRates(200)).catch(() => {});
    }, 5_000).unref?.();
  }
}

export const onRequestError = Sentry.captureRequestError;
