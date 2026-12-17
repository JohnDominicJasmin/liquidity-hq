'use client';
import { useLabels } from '@/lib/labels';
import DialogShell from '@/components/DialogShell';

/* OUR confirmation for a delete that cannot be undone (OWNER-RULES 30): it names what goes and says it cannot be undone. The two buttons name the thing
 * ("Keep trade", "Delete trade"), never a lone "Keep" or "Delete". The safe one is first and takes focus; Escape and the backdrop keep. Replaces the browser's
 * grey confirm box; the dialog itself is DialogShell. */
export default function ConfirmDialog({ open, title, body, keepLabel, confirmLabel, busy = false, onConfirm, onCancel }: {
  open: boolean;
  title: string;
  /** What goes, in one sentence; "This cannot be undone." is added. */
  body?: string;
  /** Names the thing kept ("Keep trade"); the plain "Keep" when not given. */
  keepLabel?: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useLabels();
  return (
    <DialogShell open={open} title={title} safeLabel={keepLabel ?? t('CONFIRM_KEEP_BUTTON')} actionLabel={confirmLabel} tone="danger" busy={busy}
                 onSafe={onCancel} onAction={onConfirm}>
      {body ? `${body} ` : ''}{t('CONFIRM_CANNOT_UNDO')}
    </DialogShell>
  );
}
