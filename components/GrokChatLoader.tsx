'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useLabels } from '@/lib/labels';
import { useLazyPart } from '@/lib/useLazyPart';
import GrokFabIcon from '@/components/GrokFabIcon';

/* THE ASK AI CHAT, LOADED AFTER THE PAGE, AND A FAILED LOAD NEVER TAKES THE PAGE WITH IT (PM, Z5). It was `next/dynamic`: a chat file that failed to load
 * threw while rendering, and with no boundary in between the whole page turned into the site error screen. Now the page stays as it is. While the chat
 * is missing, its button still stands, in the same place and look; a tap (or an "Ask AI" on the page) tries the file again, and the open request it
 * carried is handed to the chat once it is there. If the try fails again, an existing line says so. A reload happens only from a tap, and only when our
 * server answers (lib/lazyPart.ts): never by itself. */
export default function GrokChatLoader() {
  const { t } = useLabels();
  const onArena = usePathname() === '/arena';
  const [attempt, setAttempt] = useState(0);
  const [tapped, setTapped] = useState(false);
  const { Comp, failed, everFailed: hasFailed } = useLazyPart('chat', () => import('./GrokChat'), attempt);
  const held = useRef<unknown>(null);   // the last open request made while the chat was missing
  /* Once a load has failed, the button stays until the chat is there: while a try runs it is busy (disabled), and the line stays until that try's result
     is known. The first, quiet load shows nothing, as before. */
  const trying = hasFailed && !failed && !Comp;

  useEffect(() => {
    if (Comp || !hasFailed) return;
    const onAsk = (e: Event) => { held.current = (e as CustomEvent).detail ?? {}; setTapped(true); if (!trying) setAttempt(a => a + 1); };
    window.addEventListener('grok-chat', onAsk);
    return () => window.removeEventListener('grok-chat', onAsk);
  }, [Comp, hasFailed, trying]);

  /* The chat's own listener is installed when its file runs, after the request was made: the request is sent again once the chat is there. */
  useEffect(() => {
    if (!Comp || held.current == null) return;
    const detail = held.current; held.current = null;
    window.dispatchEvent(new CustomEvent('grok-chat', { detail }));
  }, [Comp]);

  if (Comp) return <Comp />;
  if (!hasFailed) return null;   // the first load: nothing, as before
  return (
    <>
      <button
        type="button"
        data-testid="grok-launcher"
        className={`gchat-fab${onArena ? ' gchat-fab-arena' : ''}`}
        disabled={trying}
        aria-busy={trying || undefined}
        style={trying ? { opacity: 0.5, cursor: 'default' } : undefined}
        onClick={() => { setTapped(true); setAttempt(a => a + 1); }}
        title={t('GROK_FAB_LABEL')}
        aria-label={t('GROK_FAB_LABEL')}
      >
        <GrokFabIcon />
      </button>
      {tapped && (
        <div role="status" className="feed-status-chip" data-testid="grok-load-failed" style={{ position: 'fixed', right: 20, bottom: 80, zIndex: 9995 }}>
          {t('MARKET_STRUCTURE_FAILED')}
        </div>
      )}
    </>
  );
}
