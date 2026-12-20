import type { MetadataRoute } from 'next';
import { GLOSSARY_FLAT } from '@/lib/glossary';
import { CHANGELOG } from '@/lib/changelog';
import { isHiddenRoute } from '@/lib/hiddenRoutes';

// Public, unauthenticated, SEO-relevant routes only - not the ~30 authenticated
// app pages (dashboard, journal, etc.), which Google shouldn't index
// (they're behind sign-in and show live per-user data, not stable content).
const BASE = 'https://liquidity-hq.com';

export default function sitemap(): MetadataRoute.Sitemap {
  /* A hidden page (lib/hiddenRoutes.ts) is not offered to search engines: the edge redirects it. */
  const entries: MetadataRoute.Sitemap = [
    { url: BASE, changeFrequency: 'weekly', priority: 1 },
    /* The translated landing pages. Both are public and return 200. The hreflang links between them and `/`
       are already on the pages themselves (app/(main)/page.tsx and app/(intl)/[locale]/page.tsx). */
    { url: `${BASE}/ko`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${BASE}/zh`, changeFrequency: 'weekly', priority: 0.8 },
    /* #1740: /ru joined on 2026-11-08. One of the four lists that have to move together when a
       landing locale is added - see the hreflang comment in app/(main)/page.tsx. */
    { url: `${BASE}/ru`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${BASE}/learn`, changeFrequency: 'weekly', priority: 0.9 },
    /* One page per glossary term (the same terms /learn shows). */
    ...GLOSSARY_FLAT.map((e) => ({ url: `${BASE}/learn/${e.slug}`, changeFrequency: 'monthly' as const, priority: 0.5 })),
    { url: `${BASE}/about`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE}/contact`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE}/faq`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/upgrade`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/terms`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${BASE}/privacy`, changeFrequency: 'yearly', priority: 0.2 },
    /* Restored 2026-10-31, with the footer link and the next.config redirect removal: the page was
       withdrawn until payments went live and they went live 2026-10-28. Same frequency and priority
       as the other legal pages. */
    { url: `${BASE}/refund`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${BASE}/disclaimer`, changeFrequency: 'yearly', priority: 0.2 },

    /* #1810: the five new pages. All public, all 200, none behind sign-in and
       none showing per-user data, so they meet the "stable content a stranger
       can read" rule above rather than merely returning 200.
       /status is the one judgement call: it changes on every request, but what
       it changes is four state words, and the page itself is stable content, so
       it is listed monthly rather than daily - a crawler has no reason to come
       back for it hourly. */
    /* The one page whose last change is known without guessing: the date of its newest entry. A made-up lastmod on the others would teach a crawler to ignore it, so they carry none. */
    { url: `${BASE}/changelog`,     changeFrequency: 'weekly',  priority: 0.6, ...(CHANGELOG[0]?.date ? { lastModified: CHANGELOG[0].date } : {}) },
    { url: `${BASE}/help`,          changeFrequency: 'monthly', priority: 0.6 },
    { url: `${BASE}/security`,      changeFrequency: 'yearly',  priority: 0.4 },
    { url: `${BASE}/status`,        changeFrequency: 'monthly', priority: 0.3 },
    { url: `${BASE}/accessibility`, changeFrequency: 'yearly',  priority: 0.2 },

    /* #1740 item 1: the content-bearing tool pages. All public, all 200, none carrying noindex, and all of them
       were missing - the sitemap listed 9 of the 33 public routes and none of the pages people would actually
       search for. Ordered by the word count measured on production 2026-10-24, which is also roughly the order
       of how much there is for a crawler to index.

       NOT ADDED, AND THE OMISSIONS ARE THE DELIBERATE PART: /settings, /journal, /dashboard, /login,
       /forgot-password, /reset-password and /offline. Personal or transient - a sitemap entry for a page that
       shows per-user data or redirects to sign-in is worse than no entry, because it invites a crawl that can
       only end in a bounce. The rule is "stable content a stranger can read", not "returns 200". */
    /* The signed-out Arena (owner yes, item #132). */
    { url: `${BASE}/arena`,         changeFrequency: 'daily',   priority: 0.7 },
    { url: `${BASE}/playbook`,      changeFrequency: 'weekly',  priority: 0.8 },
    { url: `${BASE}/scanner`,       changeFrequency: 'daily',   priority: 0.7 },
    { url: `${BASE}/markets`,       changeFrequency: 'daily',   priority: 0.7 },
    { url: `${BASE}/liq`,           changeFrequency: 'daily',   priority: 0.6 },
    { url: `${BASE}/funding`,       changeFrequency: 'daily',   priority: 0.6 },
    { url: `${BASE}/news`,          changeFrequency: 'daily',   priority: 0.6 },
    { url: `${BASE}/econ-calendar`, changeFrequency: 'daily',   priority: 0.6 },
    { url: `${BASE}/correlation`,   changeFrequency: 'weekly',  priority: 0.5 },
    { url: `${BASE}/hours`,         changeFrequency: 'monthly', priority: 0.5 },
    { url: `${BASE}/calc`,          changeFrequency: 'monthly', priority: 0.5 },
  ];
  return entries.filter(e => !isHiddenRoute(new URL(e.url).pathname));
}
