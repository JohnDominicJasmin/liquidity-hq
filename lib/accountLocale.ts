/* THE LANGUAGE AN ACCOUNT CHOSE, FOR THE EMAILS THE SERVER SENDS (#2962 item 142aj part 2). It is the `language` of the account's settings row; no row, no value or a language the emails do not carry is English. A failed read is English too:
 * an email in the wrong language is better than none, and the sender must never fail on this. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { T } from './tables.ts';
import { emailLocale, type EmailLocale } from './emailCopy.ts';

export async function accountEmailLocale(admin: SupabaseClient, userId: string): Promise<EmailLocale> {
  try {
    const { data } = await admin.from(T.user_settings).select('language').eq('user_id', userId).maybeSingle();
    return emailLocale((data as { language?: unknown } | null)?.language);
  } catch {
    return 'en';
  }
}
