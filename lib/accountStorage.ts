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

export const ARENA_RESULTS_NAME = 'arena-results-v2';
export const ARENA_HISTORY_NAME = 'arena-session-history-v1';
export const BRIEF_NAME = 'lhq_brief';
export const BRIEF_AT_NAME = 'lhq_brief_ts';

const NAMES = [THESES_NAME, RULES_NAME, CHAT_HISTORY_NAME, ARENA_RESULTS_NAME];
/** The read history and the briefing: kept in this browser under the account's id (they survive closing the tab) and removed at a deliberate sign-out (142dd). */
const TAB_NAMES = [ARENA_HISTORY_NAME, BRIEF_NAME, BRIEF_AT_NAME];
const keyFor = (name: string, userId: string): string => `${name}:${userId}`;

/** Move the old fixed-name copies to this account. Safe to call any number of times; a copy that cannot be written stays where it was. */
export function adoptDeviceCopies(userId: string): void {
  adoptTabCopies(userId);
  for (const name of NAMES) {
    try {
      const old = localStorage.getItem(name);
      if (old === null) continue;
      if (localStorage.getItem(keyFor(name, userId)) === null) localStorage.setItem(keyFor(name, userId), old);
      localStorage.removeItem(name);
    } catch { /* storage blocked or full */ }
  }
}

/** Copies kept for the tab only (fixed names, or named by account) move into this account's browser copy, once. */
function adoptTabCopies(userId: string): void {
  for (const name of TAB_NAMES) {
    try {
      for (const from of [keyFor(name, userId), name]) {
        const old = sessionStorage.getItem(from);
        if (old === null) continue;
        if (localStorage.getItem(keyFor(name, userId)) === null) localStorage.setItem(keyFor(name, userId), old);
        sessionStorage.removeItem(from);
      }
    } catch { /* storage blocked or full */ }
  }
}

/** This account's copy. Signed out, only a tab copy saved before copies were named by account (it is removed at sign-out). */
export function readTabItem(name: string, userId: string | null | undefined): string | null {
  if (userId) adoptTabCopies(userId);
  try { return userId ? localStorage.getItem(keyFor(name, userId)) : sessionStorage.getItem(name); } catch { return null; }
}

/** Keep, or with null drop, this account's copy. Does nothing when signed out. */
export function writeTabItem(name: string, userId: string | null | undefined, value: string | null): void {
  if (!userId) return;
  try {
    if (value === null) localStorage.removeItem(keyFor(name, userId));
    else localStorage.setItem(keyFor(name, userId), value);
  } catch { /* storage blocked or full */ }
}

/** A deliberate sign-out removes this account's read history, last results and briefing from this browser (142dd). An idle sign-out does not call this. */
export function clearReadCopies(userId: string): void {
  for (const name of [...TAB_NAMES, ARENA_RESULTS_NAME]) {
    try { localStorage.removeItem(keyFor(name, userId)); sessionStorage.removeItem(keyFor(name, userId)); } catch { /* storage blocked */ }
  }
}

export function removeDeviceCopies(): void {
  for (const name of TAB_NAMES) {
    try { sessionStorage.removeItem(name); } catch { /* storage blocked */ }
  }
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
