// The app-wide locale list, kept in its own module with NO react import so
// server code can use it. lib/labels.ts pulls in createContext/useContext, so
// importing the list from there drags React's client runtime into any API
// route that needs it and the build fails at the client/server boundary.
// lib/labels.ts re-exports these, so existing client imports are unchanged.
//
// Matches the landing page's SUPPORTED_LOCALES (lib/i18n/dictionaries.ts) plus
// the additional languages picked for the app-wide rollout - the two systems
// are deliberately separate (landing stays build-time static) but share the
// same locale codes. Note dictionaries.ts carries only the landing subset, so
// it is NOT a substitute for this list.
export type Locale = 'en' | 'ko' | 'zh' | 'ar' | 'vi' | 'pt-BR' | 'tr' | 'es' | 'id' | 'ru';

// Every locale the app KNOWS about. Stays complete on purpose: it is the
// validation list, so a preference already saved as 'tr' still resolves
// instead of erroring, and re-adding a language later is a one-line change
// to AVAILABLE_LOCALES rather than a migration.
export const SUPPORTED_LOCALES: Locale[] = ['en', 'ko', 'zh', 'ar', 'vi', 'pt-BR', 'tr', 'es', 'id', 'ru'];

// Locales that actually have translations in the labels table, and therefore
// the only ones worth OFFERING in a picker.
//
// Measured 2026-08-03, identical in dev and prod: en 2570 rows, ko/zh/ar/ru
// 2416 each, and vi/pt-BR/tr/es/id ZERO. The pickers listed all ten, so
// choosing Türkçe stored the preference, flipped the label to TR, and then
// rendered English - the labels API layers English under every locale, so an
// unseeded language degrades silently rather than visibly failing. Offering a
// language and then ignoring the choice is worse than not offering it.
//
// Add a locale back here the moment its rows land; nothing else needs to
// change. See the i18n section of pendings/PENDING.md.
//
// `ar` is NOT here, and it is the one exception to "add it back when the rows
// land" - its rows landed long ago. Arabic is fully translated (2,416 label
// rows) and deliberately not offered, because RTL is unimplemented: ~597
// physical positioning sites against zero logical properties, so choosing it
// produced Arabic text in a left-to-right layout. Owner decision, #138.
//
// It stayed here after #147 removed it from the LANDING picker, because these
// are two separate systems and that PR only knew about one. So Arabic remained
// selectable from the nav and from /settings for the whole app - the exact
// state #138 was filed about. Removing it here is the other 80% of that fix.
//
// It REMAINS in SUPPORTED_LOCALES above on purpose. That list is validation,
// not an offer: a preference already stored as 'ar' by someone who picked it
// before this shipped must still RESOLVE rather than fail.
//
// A stored 'ar' IS shown in English. Every place that reads the language
// goes through resolveOfferedLocale below, which answers 'en' for anything not
// in this list: the saved preference (lib/labels.ts loadLocalLocale), the
// lhq_lang cookie on the server (app/(main)/arena/layout.tsx) and the account's
// saved language (components/LanguageSync.tsx, lib/emailCopy.ts). So the page
// is English and left to right, with <html lang="en" dir="ltr">, and the head
// script in components/RootDocument.tsx marks data-lang for 'ru' only. (This
// comment said until 31 Dec 2026 that a stored 'ar' still rendered Arabic with
// dir="rtl"; that stopped being true when the readers moved to
// resolveOfferedLocale.)
export const AVAILABLE_LOCALES: Locale[] = ['en', 'ko', 'zh', 'ru'];

export function isSupportedLocale(v: string): v is Locale {
  return (SUPPORTED_LOCALES as string[]).includes(v);
}

/**
 * The locale to actually USE for a stored or synced preference.
 *
 * `isSupportedLocale` answers "is this a code we recognise". That is the wrong
 * question for a saved preference, and #165 is why: Arabic is recognised, fully
 * translated, and no longer offered. A user who chose it before it was withdrawn
 * kept getting Arabic, with no way back to English except clearing storage,
 * because every picker had stopped listing it.
 *
 * QA measured the end state and it is the same defect as #164 with the operands
 * swapped - a declared language that does not match the rendered one. Clamping
 * `lang` alone would only move the mismatch: the labels would still resolve to
 * Arabic while the document claimed English.
 *
 * So the clamp belongs to the LOCALE, once, here. A preference that is no longer
 * offered resolves to English - labels, `lang`, `dir` and the nav chip all agree,
 * and the user can pick again from a picker that lists what they get.
 *
 * Unrecognised values ('tr', junk, a future code) resolve to English too, which
 * is what SUPPORTED_LOCALES was already for.
 */
export function resolveOfferedLocale(v: string | null | undefined): Locale {
  if (!v) return 'en';
  return (AVAILABLE_LOCALES as string[]).includes(v) ? (v as Locale) : 'en';
}

/**
 * The offered locale named by a URL's first path segment, or null when that
 * segment is not one. Used by the global 404 so /ko/nope and /ru/nope render
 * in the language the URL asks for.
 *
 * AVAILABLE_LOCALES, not SUPPORTED_LOCALES, for the same reason as
 * resolveOfferedLocale above: /ar/nope must not render Arabic in a layout
 * that is not mirrored (#138, #165). null rather than 'en' so the caller can
 * tell "the URL names no language" from "the URL names English" and fall back
 * to the visitor's saved preference.
 */
export function offeredLocaleFromPath(pathname: string | null | undefined): Locale | null {
  const first = pathname?.split('/')[1] ?? '';
  return (AVAILABLE_LOCALES as string[]).includes(first) ? (first as Locale) : null;
}
