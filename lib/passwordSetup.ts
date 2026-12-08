/* A PASSWORD IS CHOSEN AFTER THE ADDRESS IS CONFIRMED. The confirmation link hands this tab a one-time pass into the password screen,
 * for the account that has just been confirmed and nobody else. It lives in this tab only and goes once the password is saved. */
import { safeNextPath } from './safeNext.ts';

const KEY = 'lhq_password_setup_v1';

export interface PasswordSetup { userId: string; next: string }

export function startPasswordSetup(setup: PasswordSetup): void {
  try { sessionStorage.setItem(KEY, JSON.stringify(setup)); } catch { /* no storage: the password screen asks for a reset link */ }
}

export function readPasswordSetup(): PasswordSetup | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<PasswordSetup> | null;
    if (!raw || typeof raw.userId !== 'string' || !raw.userId) return null;
    return { userId: raw.userId, next: safeNextPath(typeof raw.next === 'string' ? raw.next : null, '/dashboard') };
  } catch { return null; }
}

export function endPasswordSetup(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* nothing was kept */ }
}
