'use client';
import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDialogFocusTrap } from '@/lib/useDialogFocusTrap';
import { useBackCloses } from '@/lib/useBackCloses';

/* THE ONE CONFIRMATION DIALOG (page 1 design review, 2026-12-10). A bottom sheet on a phone, a centred modal from 640px up.
 *
 *  - role="alertdialog", named by its title and described by its body.
 *  - The SAFE choice is on the left and takes focus first (it is the first button); the action is on the right. Escape, a click on the dimmed backdrop and the
 *    safe button all do the same thing: onSafe. Tab stays inside, and focus goes back to what opened it (useDialogFocusTrap).
 *  - `tone` is "danger" only for something destructive; anything else uses "primary".
 *  - While `busy`, nothing closes it.
 * It replaces the hand-built `.smod-panel` dialogs of the cancel, delete, switch-to-yearly and confirm-delete flows; their inline width made the phone sheet a
 * card hard against the left edge. */
export default function DialogShell({ open, title, children, safeLabel, actionLabel, onSafe, onAction, tone = 'primary', busy = false, hideActions = false, testId = 'settings-modal' }: {
  open: boolean;
  title: string;
  children?: ReactNode;
  safeLabel: string;
  actionLabel: string;
  onSafe: () => void;
  onAction: () => void;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  /** For a final state (done): the text stays, the buttons go. */
  hideActions?: boolean;
  testId?: string;
}) {
  const titleId = useId();
  const bodyId = useId();
  const close = () => { if (!busy) onSafe(); };
  // V7 (navigation plan): Back closes this window only; the page behind it does not change (lib/useBackCloses.ts). While busy, Back does not cancel it.
  const ref = useDialogFocusTrap<HTMLDivElement>(open, close);
  useBackCloses(open, close, `dialog-${titleId}`, { container: ref });
  if (!open) return null;
  return createPortal(
    <>
      <div className="dlg-backdrop" onClick={close} />
      <div ref={ref} tabIndex={-1} className="dlg-sheet" role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={bodyId} data-testid={testId}>
        <h2 id={titleId} className="dlg-title">{title}</h2>
        <div id={bodyId} className="dlg-body">{children}</div>
        {!hideActions && (
          <div className="dlg-actions">
            <button type="button" className="dlg-btn dlg-btn-safe" disabled={busy} onClick={close}>{safeLabel}</button>
            <button type="button" className={`dlg-btn ${tone === 'danger' ? 'dlg-btn-danger' : 'dlg-btn-primary'}`} disabled={busy} onClick={onAction}>{actionLabel}</button>
          </div>
        )}
      </div>
    </>,
    document.body,
  );
}
