'use client';
import { useEffect, useRef } from 'react';
import { useUserDraft } from '@/lib/userDraft';

/* AN UNSENT FORM SURVIVES LEAVING THE PAGE OR A RELOAD (142at, OWNER-RULES 30). The whole form is kept as one draft of the account (lib/userDraft.ts: per account, removed on a
 * deliberate sign-out). It is brought back once when the account is known, kept as the person types, and forgotten when the form is empty again, which is what sending it does. */
export function useFormDraft<F>(name: string, userId: string | undefined, form: F, empty: boolean, restore: (kept: F) => void): void {
  const draft = useUserDraft(name, userId);
  const readyFor = useRef('');
  const skipOnce = useRef(false);
  const json = JSON.stringify(form);

  useEffect(() => {
    if (!userId || readyFor.current === userId) return;
    readyFor.current = userId;
    const kept = draft.stored();
    if (!kept) return;
    // The save below runs in this same pass with the form as it was before the restore: it must not write that over the draft.
    skipOnce.current = true;
    try { restore(JSON.parse(kept) as F); } catch { /* unreadable draft: ignored */ }
    // Once per account; draft and restore are read as they are then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    if (!userId || readyFor.current !== userId) return;
    if (skipOnce.current) { skipOnce.current = false; return; }
    if (empty) draft.clear();
    else draft.type(json);
    // Follows the form's content, not the draft object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [json, empty, userId]);
}
