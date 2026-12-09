'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLabels } from '@/lib/labels';
import { useGraceElapsed } from '@/lib/useGrace';

/* WHAT THE CLOUDFLARE WIDGET HAS TOLD US (PM-B63, prod 2026-12-09: the red "did not load" line showed WHILE the check's own "Verify you are human" box waited for a click).
   The widget's iframe sits inside a closed shadow root, so looking for it in the container cannot see it and the old rule called a widget that was on screen "not loaded". Its own callbacks are the
   source instead: `onWidgetLoad` (it rendered), `onBeforeInteractive` / `onAfterInteractive` (it is asking the visitor to tick a box). Spread `handlers` onto the <Turnstile>. */
export function useCaptchaWidget() {
  const [rendered, setRendered] = useState(false);
  const [interactive, setInteractive] = useState(false);
  const handlers = useMemo(() => ({
    onWidgetLoad: () => setRendered(true),
    onBeforeInteractive: () => setInteractive(true),
    onAfterInteractive: () => setInteractive(false),
  }), []);
  const reset = useCallback(() => { setRendered(false); setInteractive(false); }, []);
  return { rendered, interactive, handlers, reset };
}

/* Try again after the check's script FAILED TO LOAD (blocked by the browser or a content blocker) did nothing: the widget library skips adding its script when a script element with its id
   already exists, even a failed one, so the new widget waited for a script that was never asked for again. Taking the dead element out lets the library request it again. A script that
   did load (window.turnstile exists) is left alone. */
function retryScript() {
  if (typeof document === 'undefined' || (window as unknown as { turnstile?: unknown }).turnstile) return;
  document.getElementById('cf-turnstile-script')?.remove();
}

/* The sign-in button stays disabled until the security check hands back a token. If its script is blocked or never loads, that is a button
   disabled for ever with no reason (OWNER-RULES 21), so this says what is wrong and what to do.

   IT SPEAKS ONLY WHEN THE CHECK REALLY FAILED. Before, it showed after 6 s without a token even when the Cloudflare widget HAD rendered and was just waiting for the visitor (an interactive
   challenge, a slow solve), a red error on a page that was working. Now it shows when (a) the widget reported an error (`errored`), or (b) 6 s passed and no widget iframe exists inside
   the widget's container (`widgetId`: the script was blocked or never loaded). A visible widget that is simply waiting gets no red text; one that is asking for a click gets a plain line saying so. */
export default function CaptchaStuckHint({ waiting, widgetId, errored = false, onRetry, googleAbove = false, rendered = false, interactive = false }: { waiting: boolean; widgetId: string; errored?: boolean; onRetry?: () => void; googleAbove?: boolean; rendered?: boolean; interactive?: boolean }) {
  const { t } = useLabels();
  const over = useGraceElapsed(6_000);
  const [hasFrame, setHasFrame] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const check = () => setHasFrame(!!document.getElementById(widgetId)?.querySelector('iframe'));
    check();
    const id = setInterval(check, 1_000);
    return () => clearInterval(id);
  }, [waiting, widgetId]);
  /* An error the widget reported is a failure whatever else is true. Otherwise, a widget that rendered (or is asking for a click) is not stuck: it is waiting for the visitor. */
  const failed = waiting && (errored || (over && !hasFrame && !rendered && !interactive));
  const tick = waiting && interactive && !errored;
  return (
    <>
    <div role="status" data-testid="captcha-tick-hint" style={{ display: tick ? undefined : 'none', color: 'var(--txt2)', fontSize: 'var(--fs-caption)', marginTop: 8 }}>
      {t('LOGIN_CAPTCHA_TICK')}
    </div>
    <div role="status" data-testid="captcha-stuck-hint" style={{ display: failed ? undefined : 'none', color: 'var(--red)', fontSize: 'var(--fs-caption)', marginTop: 8 }}>
      {t('LOGIN_CAPTCHA_STUCK')}
      {onRetry && (
        <button type="button" data-testid="captcha-retry" onClick={() => { retryScript(); onRetry(); }}
                style={{ display: 'block', marginTop: 8, minHeight: 36, padding: '0 12px', background: 'none', border: '1px solid currentColor', borderRadius: 6, color: 'inherit', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>
          {t('COMMON_TRY_AGAIN')}
        </button>
      )}
      {/* A stuck check must never let a sign-in through without it. Google sign-in does not use the check, and its button is already at the top of the card, so this points to it instead of repeating it. */}
      {googleAbove && <div style={{ marginTop: 12, color: 'var(--txt2)' }}>{t('LOGIN_CAPTCHA_STUCK_GOOGLE')}</div>}
    </div>
    </>
  );
}
