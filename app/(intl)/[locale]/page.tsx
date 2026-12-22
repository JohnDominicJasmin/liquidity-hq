import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import LandingContent from '@/components/LandingContent';
import { getDictionary, dirForLocale, isSupportedLocale, SUPPORTED_LOCALES } from '@/lib/i18n/dictionaries';
import { LANDING_SEO } from '@/lib/i18n/landingSeo';
import { OG_IMAGES } from '@/lib/seo';
import { aiAnalysisBodyFor } from '@/lib/legalDefaults';

interface Params { locale: string }

/* Derived from SUPPORTED_LOCALES rather than listed, so removing a locale
   cannot leave a prerendered route behind. `ar` was in this literal and in that
   array, and the two would have had to be edited together - see #138. */
export function generateStaticParams() {
  return SUPPORTED_LOCALES.map(locale => ({ locale }));
}

/* THIS IS WHAT MAKES A BAD URL A REAL 404 (#157).
 *
 * `[locale]` is a single-segment dynamic route, so it matches EVERY
 * single-segment path - /nope, /pricing, /admin-typo. Every one of them reached
 * this page, hit the `notFound()` below, and answered **200**, because by then
 * the response had already started streaming and per Next's docs "the status
 * code of the response cannot be updated".
 *
 * That is the whole of #157: the site was not missing a 404 page, it had a
 * catch-all in front of one. Multi-segment paths like /nope/deeper were
 * genuinely unmatched and did return 404 all along.
 *
 * `dynamicParams = false` moves the decision to routing: a locale not in
 * generateStaticParams 404s before anything renders. From the docs -
 *
 *   > **false**: Dynamic route segments not included in `generateStaticParams`
 *   > will return a 404.
 *
 * The `isSupportedLocale` guard below stays as defence. It is now unreachable
 * in production, and that is fine - it costs nothing and it is the thing that
 * still works if this line is ever removed. */
export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const dict = getDictionary(locale);
  /* THE TITLE IS LOCALISED, AND IT IS BUILT FROM COPY THE OWNER ALREADY APPROVED.
   *
   * `/ko` and `/zh` both served the bare `'LiquidityHQ'` - 11 characters, in English, on the two
   * pages most likely to be shared into a chat app, and the one line a search result shows. The
   * English root sets a descriptive title and the template gives every other route one; these two
   * got neither, because a local `title` REPLACES the root's rather than merging.
   *
   * COMPOSED FROM `hero.h1Line1` + `h1Line2` rather than written here. Those are the page's own
   * headline, already translated and already approved in the copy batch, so this invents no new
   * Korean or Chinese marketing copy - which is not mine to write. A translated equivalent of the
   * English title ("Crypto Liquidity, Funding, Squeeze Analytics") would be exactly that.
   *
   * Twitter was absent entirely, so those two pages fell back to the root's English card. */
  /* THE SEARCH TITLE AND DESCRIPTION ARE WRITTEN FOR SEARCH (lib/i18n/landingSeo.ts), no longer composed from the headline: a headline slogan ("Read the map") carries none of the words a trader types, so the three
     translated pages could not match a local search for a liquidation map or a funding rate (SEO read, 2026-12-09). Each title is under 60 characters with the brand. The headline copy on the page is unchanged. */
  const seo = LANDING_SEO[locale];
  const localisedTitle = seo?.title ?? `${dict.hero.h1Line1} ${dict.hero.h1Line2} - LiquidityHQ`;
  const localisedDescription = seo?.description ?? dict.hero.sub;
  return {
    title: localisedTitle,
    description: localisedDescription,
    /* #1740 item 3: `images` was missing here for the same reason it was missing on /learn - a local openGraph object REPLACES the
       root layout's rather than merging with it, so naming a title and description dropped the root's picture. The Korean and
       Chinese landing pages are the two most likely to be shared into a chat app, and they were the two with no preview image. */
    openGraph: { title: localisedTitle, description: localisedDescription, images: OG_IMAGES },
    /* Twitter's card REPLACES rather than merges too, same as openGraph - so with no entry here
       these two pages advertised themselves in English. `summary_large_image`, matching the root (the share image is 1200x630). */
    twitter: { card: 'summary_large_image', title: localisedTitle, description: localisedDescription, images: OG_IMAGES },
    /* #1740: SELF-referencing - `/ko` canonicalises to `/ko`, not to `/`.
     *
     * Pointing a translation at the English page is the obvious-looking move and it is the wrong one: a
     * canonical is a request to index the OTHER url instead, so `/ko -> /` asks Google to drop the Korean
     * page. These are translations of the same content, not duplicates of it, and the mechanism for saying
     * so is `hreflang`, not `canonical`.
     *
     * The `hreflang` set below is what says they are translations. It lists only the three that exist, so it
     * is correct whatever the owner decides about `ar` and `ru` - adding a locale later means adding a
     * dictionary and a list entry, not revisiting this.
     *
     * FIXED, #1740 item 2: `<html lang>` was hardcoded `en` in app/layout.tsx, so `/ko` and `/zh` declared
     * the wrong language in their server HTML and only three client components corrected it after mount -
     * too late for a crawler that runs no JavaScript. The route restructure predicted here is what landed:
     * this route moved under the (intl) route group and `app/(intl)/[locale]/layout.tsx` is now a second
     * ROOT layout, which is what lets it read this segment's `locale` and render `<html lang={locale}>`.
     * Not middleware, and no dynamic API in a root layout - both were rejected, see that file. */
    alternates: {
      canonical: `/${locale}`,
      /* #1740: hreflang for the three landing locales that ACTUALLY EXIST. Reciprocal on all three, with
         x-default on the English one, so they stop competing with each other for the same queries.

         `ar` is NOT listed, and that is the point rather than an omission. It 404s: SUPPORTED_LOCALES in
         lib/i18n/dictionaries.ts does not carry it and generateStaticParams with dynamicParams=false
         rejects everything else before it renders. Prod lhq_labels holds 2,679 rows for ar, but ZERO
         landing strings - the landing copy lives only in dictionaries.ts and LandingContent takes it as a
         prop, not from the label table. So adding it is a translation job, not a list change, and listing
         an hreflang that 404s is worse than omitting it.

         THIS PARAGRAPH NAMED `ru` TOO UNTIL 2026-11-08, and the note below already said ru had been
         added - one comment block asserting both. Corrected rather than left, because the stale half is
         the half a reader greps and believes: "ru is NOT listed, and that is the point" reads as a
         decision, not as a fact that expired.

         ONLY THE LANDING CARRIES THIS. /about, /faq and the rest have no translations, so claiming
         alternates for them would point a crawler at pages that do not exist in that language.

         THIS MAP AND `<html lang>` COME FROM DIFFERENT SOURCES, and a reader will assume otherwise.
         The keys below are hardcoded here; `lang` is derived from this route's `[locale]` segment in
         app/(intl)/[locale]/layout.tsx. So a change to one does NOT move the other, and a test that
         checks only one cannot detect them disagreeing. They agree today - `ko`/`zh` both ways, both
         lowercase - and keeping them in step is a manual obligation of editing either. If this map
         ever grows a locale, SUPPORTED_LOCALES has to grow it too or the hreflang points at a 404.
         `ru` was added on 2026-11-08 and that is exactly what happened. SIX places had to move in one
         commit, and this list is now complete because an incomplete one is what caused the defect:
         this map, the identical one in app/(main)/page.tsx, SUPPORTED_LOCALES, the `dictionaries` map,
         app/sitemap.ts, and LANDING_LOCALES in lib/navRoutes.ts.

         THAT LAST ONE WAS MISSING FROM THIS LIST AND WAS THE ONE THAT GOT MISSED. /ru shipped to CI
         with the app nav over the marketing page; `__tests__/navOwnNavRoutes.test.mts` caught it, which
         is the only reason this paragraph can name it. The others here are unenforced - a test binds
         LANDING_LOCALES to SUPPORTED_LOCALES, and nothing binds these two hreflang maps or the sitemap
         to either. So the enumeration above is the whole safety net for four of the six. */
      languages: {
        en: '/',
        ko: '/ko',
        zh: '/zh',
        ru: '/ru',
        'x-default': '/',
      },
    },
  };
}

export default async function LocalizedLandingPage({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return <LandingContent dict={dict} locale={locale} dir={dirForLocale(locale)} aiAnalysisBody={aiAnalysisBodyFor(locale)} />;
}
