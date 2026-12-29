'use client';
import { useEffect, useRef } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useSaveLanguage } from '@/lib/useSaveLanguage';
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
// English is saved too (X1): an account whose metadata names no language had its provider mails in whatever the first save said, or nothing.
export default function LanguageSync() {
  const { settings, settingsLoadStatus } = useSettings();
  const { locale, setLocale } = useLabels();
  const { user } = useAuth();
  const savedFirstLanguageFor = useRef<string | null>(null);
  const saveLanguage = useSaveLanguage();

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
    if (savedFirstLanguageFor.current === user.id) return;
    savedFirstLanguageFor.current = user.id;
    /* The setting and the account's own metadata together, English included (X1, lib/useSaveLanguage.ts): the Supabase reset-password and change-email
       templates read the metadata, not user_settings. The settings write is the record; the metadata write is best effort. */
    saveLanguage(locale);
  }, [user, settingsLoadStatus, settings.language, locale, saveLanguage]);

  return null;
}
