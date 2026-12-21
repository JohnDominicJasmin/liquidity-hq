'use client';
import { useLabels } from '@/lib/labels';

/* THE ASK AI ENTRY ON THE ARENA (owner via PM, 2026-12-21: "it should always be there"). On /arena the floating circle is not drawn (it steps aside whenever any control or table cell is under it, and the Arena's dense
 * right column put one under it at most scroll positions; below 769 px it was hidden altogether). This is the same entry as an ordinary button that opens the SAME chat panel (the `grok-chat` event GrokChat already
 * listens for, with the page's coin and no prompt, so nothing is sent and no daily use is spent):
 *   variant 'rail'  981 px and up: the last item of the right column, sticky at the bottom of the screen, full column width, 44 px;
 *   variant 'dock'  up to 980 px: at the end of the tab row, an icon and "Ask", 44 px.
 * Nothing sits under either, so it is visible at every scroll position and costs no page width. Other pages keep the floating circle. */
export default function ArenaAskEntry({ coin, variant }: { coin: string; variant: 'rail' | 'dock' }) {
  const { t } = useLabels();
  return (
    <button
      type="button"
      className={`arena-ask arena-ask-${variant}`}
      data-testid={`arena-ask-${variant}`}
      data-arena-part="ask-entry"
      aria-haspopup="dialog"
      aria-controls="gchat-panel"
      onClick={() => window.dispatchEvent(new CustomEvent('grok-chat', { detail: { coin } }))}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 4.5H20V16.5H11L6.5 20.5V16.5H4Z" />
        <path d="M7.5 13L10.5 9.5L13.5 12L17 8" />
      </svg>
      <span>{t('GROK_FAB_LABEL')}</span>
    </button>
  );
}
