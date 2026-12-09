/* WHAT THIS BROWSER KEEPS FOR AN ACCOUNT: journal theses, trading rules and AI chat history. Each is stored under the account's id and read back for that id.
 *
 * Copies saved before this change are moved, once, to the account that is signed in at the first load after the update; the old names are then removed (also at sign-out, as
 * lib/userDraft.ts clears what was typed). The per-account copies stay on sign-out: they are the only copy of a person's theses and rules (moving them into the account itself is
 * a separate item). */

export const THESES_NAME = 'lhq_theses';
export const RULES_NAME = 'lhq_trading_rules';
export const CHAT_HISTORY_NAME = 'grok-chat-history-v1';
/** The browser cache of starred plays (lib/useAccountNotes.ts keeps the account's own list). */
export const PLAYS_NAME = 'lhq_playbook_stars';

const NAMES = [THESES_NAME, RULES_NAME, CHAT_HISTORY_NAME];
const keyFor = (name: string, userId: string): string => `${name}:${userId}`;

/** Move the old fixed-name copies to this account. Safe to call any number of times; a copy that cannot be written stays where it was. */
export function adoptDeviceCopies(userId: string): void {
  for (const name of NAMES) {
    try {
      const old = localStorage.getItem(name);
      if (old === null) continue;
      if (localStorage.getItem(keyFor(name, userId)) === null) localStorage.setItem(keyFor(name, userId), old);
      localStorage.removeItem(name);
    } catch { /* storage blocked or full */ }
  }
}

export function removeDeviceCopies(): void {
  for (const name of NAMES) {
    try { localStorage.removeItem(name); } catch { /* storage blocked */ }
  }
}

/** This account's copy, or null (signed out, nothing kept, or storage blocked). */
export function readAccountItem(name: string, userId: string | null | undefined): string | null {
  if (!userId) return null;
  adoptDeviceCopies(userId);
  try { return localStorage.getItem(keyFor(name, userId)); } catch { return null; }
}

/** Keep a copy for this account. Does nothing when signed out. */
export function writeAccountItem(name: string, userId: string | null | undefined, value: string): void {
  if (!userId) return;
  try { localStorage.setItem(keyFor(name, userId), value); } catch { /* storage blocked or full */ }
}
