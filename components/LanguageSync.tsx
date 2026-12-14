'use client';
import { useEffect, useRef } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { getSupabase } from '@/lib/supabase';
import { useSettings } from '@/lib/settings';
import { useLabels, resolveOfferedLocale } from '@/lib/labels';

// One-way sync: a signed-in user's saved language (user_settings.language)
// applies to the label system on load/login, so the choice follows them
// across devices. Renders nothing - mounted once inside AppShell, inside
// both SettingsProvider and LabelsProvider so it can read one and write the
// other. The write direction (user picks a language -> persisted to
// user_settings) lives in LanguageSelect, next to where the choice is made.
//
// One more write, once per account: a visitor who arrived on /ko, /zh or /ru and signed up has no saved language, so the welcome email,
// the reminders and the Telegram alerts were all English and a second device opened in English. When the saved row has been read
// (settingsLoadStatus 'ready') and its language is still empty, the language the page is showing is saved as the account's language.
// English is not saved: an empty language already reads as English, and writing it would only mark every account.
export default function LanguageSync() {
  const { settings, settingsLoadStatus, update } = useSettings();
  const { locale, setLocale } = useLabels();
  const { user } = useAuth();
  const savedFirstLanguageFor = useRef<string | null>(null);

  useEffect(() => {
    /* Clamped the same way as the localStorage path: a saved user_settings
       .language that is no longer offered resolves to English rather than
       reinstating a language with no picker entry (#165). */
    const wanted = resolveOfferedLocale(settings.language);
    if (settings.language && wanted !== locale) {
      setLocale(wanted);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.language]);

  useEffect(() => {
    if (!user || settingsLoadStatus !== 'ready' || settings.language) return;
    if (savedFirstLanguageFor.current === user.id || locale === 'en') return;
    savedFirstLanguageFor.current = user.id;
    update({ language: locale });
    /* The same language on the account's own metadata, so the Supabase reset-password and change-email templates (which read the user's metadata, not user_settings) can speak it. Best effort: the settings write above is the record. */
    void getSupabase()?.auth.updateUser({ data: { lang: locale } }).catch(() => {});
  }, [user, settingsLoadStatus, settings.language, locale, update]);

  return null;
}
