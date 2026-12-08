'use client';
import { createPortal } from 'react-dom';
import { useLabels } from '@/lib/labels';
import { useDialogFocusTrap } from '@/lib/useDialogFocusTrap';

/* OUR confirmation for a delete that cannot be undone (OWNER-RULES 30): it names what goes and says it cannot be undone. The SAFE choice comes first in
 * the page, so it takes focus; Escape and the backdrop keep. Replaces the browser's grey confirm box. */
export default function ConfirmDialog({ open, title, body, confirmLabel, busy = false, onConfirm, onCancel }: {
  open: boolean;
  title: string;
  /** What goes, in one sentence; "This cannot be undone." is added. */
  body?: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useLabels();
  const close = () => { if (!busy) onCancel(); };
  const ref = useDialogFocusTrap<HTMLDivElement>(open, close);
  if (!open) return null;
  return createPortal(
    <>
      <div className="smod-backdrop" onClick={close} />
      <div ref={ref} tabIndex={-1} className="smod-panel" role="dialog" aria-modal="true" aria-label={title}
           data-testid="settings-modal" style={{ width: 'min(420px, calc(100% - 24px))' }}>
        <div className="smod-header"><span className="smod-title">{title}</span></div>
        <div className="smod-body">
          <div className="st-field-value" style={{ fontWeight: 400, lineHeight: 1.6 }}>
            {body ? `${body} ` : ''}{t('CONFIRM_CANNOT_UNDO')}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
            <button type="button" className="st-save-btn" disabled={busy} onClick={close} style={{ marginTop: 0 }}>{t('CONFIRM_KEEP_BUTTON')}</button>
            <button type="button" className="st-signout-btn" disabled={busy} onClick={onConfirm} style={{ marginTop: 0 }}>{confirmLabel}</button>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
