'use client';
import { useState, useEffect } from 'react';
import { useLabels } from '@/lib/labels';
import CloseIcon from '@/components/CloseIcon';

interface Props {
  pageKey: string;
  title: string;
  body: string;
}

export default function PageHint({ pageKey, body }: Props) {
  const key = `lhq_hint_${pageKey}`;
  /* Three states, not two: 'pending' matters.
   *
   * This used to start at "hidden", then flip to "shown" after reading
   * localStorage on mount. For a first-time visitor that inserted ~62px at the
   * very top of the page a beat after paint, pushing every card below it down
   * - about 7% of /scanner's layout shift, and it applied to every page this
   * component is on.
   *
   * Rendering an invisible spacer during 'pending' means the space is already
   * reserved when the answer arrives: the hint fades in where the gap was, or
   * the gap collapses for a returning visitor who dismissed it. The collapse
   * is a shift too, but it happens for people who have seen the hint before
   * and are scrolling past it, and it is one frame rather than a reflow of
   * everything below. */
  // #1113 (owner option 4): the hint is now REPLAYABLE. Dismissing it no longer
  // removes it for good - it collapses to a small "?" affordance that reopens
  // it, so the "I skipped it and now I'm lost" case has a way back. A returning
  // visitor (localStorage marker set) starts collapsed, not gone.
  const [state, setState] = useState<'pending' | 'show' | 'collapsed'>('pending');
  const { t } = useLabels();

  useEffect(() => {
    try {
      setState(localStorage.getItem(key) ? 'collapsed' : 'show');
    } catch {
      setState('show');
    }
  }, [key]);

  function dismiss() {
    try { localStorage.setItem(key, '1'); } catch {}
    setState('collapsed');
  }
  function reopen() {
    // Reopen for this session; the seen-marker stays set so the next visit still
    // starts collapsed rather than re-showing the full banner unprompted.
    setState('show');
  }

  /* NO BOX (#2875 G2, G3, G4): the tip is one plain line with a close button, the look the Journal and Alerts already have (PageHintLine), and a closed tip is a plain underlined "How this page works" link. The gold-bordered box that opened every page is gone; the marker is still per page in this browser. The title is not drawn (the page title above it says the same). */
  if (state === 'collapsed') {
    return (
      <button type="button" data-page-hint={pageKey} className="ph-replay ph-gap" onClick={reopen} aria-label={t('PAGE_HINT_REPLAY_LABEL')}>
        <span aria-hidden="true">?</span> {t('PAGE_HINT_REPLAY_LABEL')}
      </button>
    );
  }

  /* data-page-hint marks the hint's root in both states, so a layout check can
     find it and ask what its parent does with it (#1487: inside the dashboard's
     grid it took a column track and broke the page). The line keeps its full height (hidden) until the marker is read, so nothing moves when it arrives. */
  return (
    <p data-page-hint={pageKey} className={`ph-line ph-gap${state === 'pending' ? ' pending' : ''}`}>
      <span>{body}</span>
      <button type="button" className="ph-line-x" onClick={dismiss} aria-label={t('PAGE_HINT_DISMISS_LABEL')}><CloseIcon /></button>
    </p>
  );
}

/* THE ARENA'S HINT AS A LINK ON THE TITLE ROW (#2500, PM 2026-11-17, rule 22): the page used to spend a whole row (60 px, 38 px once dismissed) on the hint box above the chart, which pushed the Strategy panel's run row below the first screen at 1280x800. The page now shows only this small
   "How this page works" link beside the title, and the box (PageHintBox, the same words) opens under the title row on a tap and closes with its x. Nothing is stored: it is always collapsed on arrival. */
export function PageHintLink({ pageKey, onClick, open }: { pageKey: string; onClick: () => void; open: boolean }) {
  const { t } = useLabels();
  return (
    <button
      type="button"
      data-page-hint={pageKey}
      onClick={onClick}
      aria-expanded={open}
      className="ph-replay"
      style={{ minHeight: 24, whiteSpace: 'nowrap', flexShrink: 1, minWidth: 0 }}
    >
      <span aria-hidden="true">?</span>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('PAGE_HINT_REPLAY_LABEL')}</span>
    </button>
  );
}
export function PageHintBox({ body, onClose }: { title?: string; body: string; onClose: () => void }) {
  const { t } = useLabels();
  return (
    <p role="note" className="ph-line" style={{ marginBottom: 10 }}>
      <span>{body}</span>
      <button type="button" className="ph-line-x" onClick={onClose} aria-label={t('PAGE_HINT_DISMISS_LABEL')}><CloseIcon /></button>
    </p>
  );
}
