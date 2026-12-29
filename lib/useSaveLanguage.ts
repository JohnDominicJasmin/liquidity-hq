'use client';
/* ONE PLACE WRITES A LANGUAGE CHOICE (PM, X1). The account's setting (user_settings.language: the app, our own mails, Telegram) and the account's
 * metadata (`lang`: the sign-in provider's own mails, password reset and change of address) are written together, English included, so the two
 * never name different languages. Called by both language pickers and by LanguageSync's first save. Signed out: nothing is written.
 * writeLanguageMeta writes the metadata alone: LanguageSync uses it to bring an account whose metadata names another language in line with its
 * saved setting (the setting always wins). */
import { useCallback } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useSettings } from '@/lib/settings';
import { getSupabase } from '@/lib/supabase';
import type { Locale } from '@/lib/locales';

export function writeLanguageMeta(l: Locale): void {
  void getSupabase()?.auth.updateUser({ data: { lang: l } }).catch(() => { /* best effort: the next page load or choice writes it again */ });
}

export function useSaveLanguage(): (l: Locale) => void {
  const { user } = useAuth();
  const { update } = useSettings();
  return useCallback((l: Locale) => {
    if (!user) return;
    update({ language: l });
    writeLanguageMeta(l);
  }, [user, update]);
}
