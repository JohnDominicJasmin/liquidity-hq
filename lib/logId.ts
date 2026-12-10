// SERVER ONLY. A short one-way tag for an account id, for the rare server log line that has to say "the same account again" without naming the account.
import { createHash } from 'node:crypto';

export function logId(id: string | null | undefined): string {
  return id ? createHash('sha256').update(id).digest('hex').slice(0, 8) : 'none';
}
