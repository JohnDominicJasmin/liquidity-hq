// Feed list + RSS parsing. Originally lived in app/api/news-rss/route.ts and
// was extracted here so the scheduled ingest route (app/api/news/ingest) could
// call it directly rather than over HTTP to this app's own origin. That route
// has since been deleted - the ingest cron is now the only consumer.

// Removed 2026-07-30, six feeds that had all been returning nothing:
//   - feeds.reuters.com x3 and feeds.apnews.com x2 fail at DNS ("Could not
//     resolve host"), not with an HTTP error. Both publishers retired these
//     public RSS endpoints, so they had been dead for as long as they were
//     listed here.
//   - truthsocial.com/@realDonaldTrump.rss answers 200 but serves the site's
//     HTML app shell, not a feed, so parseRSS finds zero <item> elements. The
//     worse failure of the two, since a 200 looks healthy from the outside.
// Confirmed against the live news table as well: no row has ever arrived from
// any of the six, while every feed still listed below is represented. Reuters
// coverage does still reach the app - through Finnhub's general category.
//
// Every remaining feed was re-checked the same day and returns real items.
// Note CoinDesk and Bitcoin Magazine answer 308/301 and only work because
// fetch() follows redirects by default - a redirect here is not a dead feed.
export const FEEDS = [
  // ── Global breaking / geopolitical ──────────────────────────────────────
  { url: 'https://feeds.bbci.co.uk/news/world/rss.xml',        source: 'BBC World',        cat: 'geo'    },
  { url: 'https://feeds.bbci.co.uk/news/business/rss.xml',     source: 'BBC Business',     cat: 'macro'  },
  { url: 'https://www.aljazeera.com/xml/rss/all.xml',          source: 'Al Jazeera',       cat: 'geo'    },
  // ── US political breaking news - fastest on Trump/policy/tariffs ────────
  { url: 'https://moxie.foxnews.com/google-publisher/politics.xml', source: 'Fox News Politics', cat: 'geo' },
  { url: 'https://feeds.nbcnews.com/nbcnews/public/news',      source: 'NBC News',         cat: 'geo'    },
  { url: 'https://rss.politico.com/politics-news.xml',         source: 'Politico',         cat: 'geo'    },
  // ── Crypto news ─────────────────────────────────────────────────────────
  { url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', source: 'CoinDesk',         cat: 'crypto' },
  { url: 'https://cointelegraph.com/rss',                   source: 'CoinTelegraph',    cat: 'crypto' },
  { url: 'https://decrypt.co/feed',                         source: 'Decrypt',          cat: 'crypto' },
  { url: 'https://www.theblock.co/rss.xml',                 source: 'The Block',        cat: 'crypto' },
  // CRYPTOSLATE REMOVED 2026-11-15 (#1651). It was kept on 2026-07-31 in case it recovered (403 from Render's IP, 200 from a home connection: their
  // CDN blocks datacenter ranges). It has now failed 154,041 consecutive times and never succeeded once from production, nine other crypto feeds cover
  // the gap, and every failed attempt is a request, a health write and a failure on /ops. If it is ever wanted again, add the line back:
  //   { url: 'https://cryptoslate.com/feed/', source: 'CryptoSlate', cat: 'crypto' },
  { url: 'https://bitcoinmagazine.com/.rss/full/',          source: 'Bitcoin Magazine', cat: 'crypto' },
];

export interface RSSItem {
  title:   string;
  source:  string;
  pubDate: number;
  link?:   string;
  image?:  string;   // thumbnail URL from <media:content>, <enclosure>, or description <img>
  cat:     'geo' | 'macro' | 'crypto';
}

function extractCDATA(text: string): string {
  const m = text.match(/<!\[CDATA\[([\s\S]*?)\]\]>/);
  return m ? m[1].trim() : text.trim();
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»',
  pound: '£', euro: '€', yen: '¥', cent: '¢', copy: '©', reg: '®', trade: '™', deg: '°', middot: '·', bull: '•',
  eacute: 'é', egrave: 'è', agrave: 'à', aacute: 'á', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', ccedil: 'ç', uuml: 'ü', ouml: 'ö', auml: 'ä',
};

// RSS titles carry HTML/XML entities (curly quotes, en/em dashes, &amp; etc.)
// that render as literal "&#8216;" text in plain-text contexts like desktop
// Notifications, which don't parse HTML - decode them here before display.
function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (m, name) => NAMED_ENTITIES[name] ?? m);
}

function extractLink(block: string): string | undefined {
  // Prefer <link> that's not an <atom:link>
  // RSS uses bare <link>URL</link> or <link href="..."/>
  const plain = block.match(/<link>(?:<!\[CDATA\[)?(https?:\/\/[^\s<"]+?)(?:\]\]>)?<\/link>/i)?.[1];
  /* The link is an XML attribute / text node, so its &amp; is an entity: a stored "?a=1&amp;b=2" opened with a broken second parameter (N11). */
  if (plain) return decodeEntities(plain.trim());
  const href = block.match(/<link[^>]+href=["'](https?:\/\/[^"']+)["']/i)?.[1];
  if (href) return decodeEntities(href.trim());
  // guid is often the article URL
  const guid = block.match(/<guid[^>]*>(?:<!\[CDATA\[)?(https?:\/\/[^\s<"]+?)(?:\]\]>)?<\/guid>/i)?.[1];
  if (guid) return decodeEntities(guid.trim());
  return undefined;
}

function extractImage(block: string): string | undefined {
  // 1. <media:content url="..." medium="image" .../>
  const mc = block.match(/<media:content[^>]+url=["']([^"']+)["'][^>]*(?:medium=["']image["']|type=["']image[^"']*["'])/i)?.[1]
          ?? block.match(/<media:content[^>]+url=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i)?.[1];
  if (mc) return mc;
  // 2. <media:thumbnail url="..."/>  (BBC)
  const mt = block.match(/<media:thumbnail[^>]+url=["'](https?:\/\/[^"']+)["']/i)?.[1];
  if (mt) return mt;
  // 3. <enclosure url="..." type="image/..."/>
  const enc = block.match(/<enclosure[^>]+type=["']image\/[^"']*["'][^>]+url=["'](https?:\/\/[^"']+)["']/i)?.[1]
           ?? block.match(/<enclosure[^>]+url=["'](https?:\/\/[^"']+)["'][^>]+type=["']image\/[^"']*["']/i)?.[1];
  if (enc) return enc;
  // 4. First <img src="..."> inside <description> CDATA
  const desc = block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '';
  const img = desc.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i)?.[1];
  if (img) return img;
  return undefined;
}

export function parseRSS(xml: string, source: string, cat: RSSItem['cat']): RSSItem[] {
  const items: RSSItem[] = [];
  /* RSS <item>, RSS 1.0 <item rdf:about=...> and Atom <entry>. */
  const itemRx = /<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g;
  let m: RegExpExecArray | null;
  while ((m = itemRx.exec(xml)) !== null) {
    const block = m[2];

    const titleRaw = block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '';
    const title = decodeEntities(extractCDATA(titleRaw));
    if (!title) continue;

    /* THE PUBLICATION DATE, OR NO ITEM (N4). A missing date used to become "now", so an old undated story first seen today sorted to the top as fresh; a CDATA-wrapped date parsed to NaN and the item was silently dropped; only
       <pubDate> was read. Now <pubDate>, <dc:date>, <published> and <updated> are tried, CDATA is stripped, and an item with no parseable date is skipped rather than invented. */
    const dateRaw = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]
      ?? block.match(/<dc:date>([\s\S]*?)<\/dc:date>/)?.[1]
      ?? block.match(/<published>([\s\S]*?)<\/published>/)?.[1]
      ?? block.match(/<updated>([\s\S]*?)<\/updated>/)?.[1]
      ?? '';
    const dateStr = extractCDATA(dateRaw);
    const parsed = dateStr ? new Date(dateStr).getTime() : NaN;
    const pubDate = Math.floor(parsed / 1000);
    if (!Number.isFinite(pubDate) || pubDate <= 0) continue;

    const link  = extractLink(block);
    const image = extractImage(block);

    items.push({ title, source, pubDate, link, image, cat });
  }
  return items;
}

/** Outcome of a single feed fetch, for health reporting. */
export interface FeedOutcome {
  source: string;
  ok: boolean;
  detail: string;
  items: number;
}

/**
 * Fetches every feed concurrently, tolerating individual failures, then sorts
 * newest-first and drops same-story duplicates across sources.
 *
 * Returns per-feed outcomes alongside the items. This used to swallow failures
 * entirely - which is precisely how five dead feeds sat in the list unnoticed
 * for months. A feed that parses to zero items counts as failed even on HTTP
 * 200: that is the TruthSocial case, where the server answered 200 with an
 * HTML app shell containing no <item> elements at all.
 */
/* A FEED THAT ANSWERS 429 IS READ MORE SLOWLY (row 256). Every feed is read on every ingest run, once a minute; a feed that answers "too many
 * requests" was asked again the next minute, for weeks. Now a 429 puts that feed on a cool-down, in this process: 5 minutes, doubling on each
 * further 429 up to 60 minutes, or its Retry-After when that is longer (honoured up to 24 h, never longer; an unreadable value counts as none). The first good read (200 with items) clears it. While a feed cools down it is not asked and reports no outcome, so its
 * health row counts one failure per real attempt; the failed attempt's own text says when the next read is due. Only 429 does this: a 403, a
 * 5xx or a timeout keeps the minute-by-minute retry. A restart forgets the cool-downs and reads each feed once more. Applies to every feed. */
export const FEED_COOLDOWN_BASE_MS = 5 * 60_000;
export const FEED_COOLDOWN_MAX_MS = 60 * 60_000;
export const RETRY_AFTER_MAX_MS = 24 * 3_600_000;
interface FeedCooldown { until: number; strikes: number }
const feedCooldowns: Map<string, FeedCooldown> = ((globalThis as { __lhqFeedCooldowns?: Map<string, FeedCooldown> }).__lhqFeedCooldowns ??= new Map());

/** A Retry-After header as a wait in milliseconds: delta-seconds or an HTTP date, capped at 24 h; null when absent, unreadable, or not in the future. */
export function retryAfterMs(header: string | null | undefined, nowMs: number): number | null {
  const v = (header ?? '').trim();
  if (!v) return null;
  let ms: number;
  if (/^\d+$/.test(v)) ms = Number(v) * 1000;
  else {
    const at = Date.parse(v);
    if (!Number.isFinite(at)) return null;
    ms = at - nowMs;
  }
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return Math.min(ms, RETRY_AFTER_MAX_MS);
}

/** How long a feed waits after its Nth 429 in a row: the longer of its Retry-After (when given) and 5 min doubling to at most 60 min, so a short
 *  Retry-After sent on every read cannot bring back the minute-by-minute asking. */
export function cooldownMs(strikes: number, retryAfter: number | null): number {
  const doubling = Math.min(FEED_COOLDOWN_BASE_MS * 2 ** Math.max(0, strikes - 1), FEED_COOLDOWN_MAX_MS);
  return retryAfter != null ? Math.max(retryAfter, doubling) : doubling;
}

/** "40 min", "3 h": the wait as the health text shows it. */
export function fmtWait(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  return min < 120 ? `${min} min` : `${Math.round(min / 60)} h`;
}

/** Test seam: forget every cool-down. */
/* AN UNCHANGED FEED IS NOT DOWNLOADED AGAIN. Each feed's own validators (ETag, Last-Modified) from its last good answer are sent on the next read
   (If-None-Match, If-Modified-Since); a feed with nothing new answers 304 without a body, which counts as a good read with no new items. The validators
   of a run are kept only after that run stored its stories (keepFeedValidators, called by the ingest job), so a run that failed to store reads its
   feeds in full again and no story is skipped. After a restart none are kept, so the first run reads every feed in full. */
export interface FeedValidator { url: string; source: string; etag: string | null; lastModified: string | null }
const feedValidators: Map<string, FeedValidator> = ((globalThis as { __lhqFeedValidators?: Map<string, FeedValidator> }).__lhqFeedValidators ??= new Map());
export function keepFeedValidators(list: readonly FeedValidator[]): void { for (const v of list) feedValidators.set(v.url, v); }
/** Test seam: forget every kept validator. */
export function clearFeedValidators(): void { feedValidators.clear(); }

export function clearFeedCooldowns(): void {
  feedCooldowns.clear();
}

export async function fetchAllFeeds(nowMs: number = Date.now()): Promise<{ items: RSSItem[]; outcomes: FeedOutcome[]; validators: FeedValidator[] }> {
  const all: RSSItem[] = [];
  const outcomes: FeedOutcome[] = [];
  const validators: FeedValidator[] = [];

  await Promise.allSettled(
    FEEDS.map(async ({ url, source, cat }) => {
      const cool = feedCooldowns.get(url);
      if (cool && nowMs < cool.until) return;   // cooling down after a 429: not asked, no outcome this run
      try {
        const known = feedValidators.get(url);
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; LiquidityHQ/1.0; +https://liquidity-hq.com)',
            ...(known?.etag ? { 'If-None-Match': known.etag } : {}),
            ...(known?.lastModified ? { 'If-Modified-Since': known.lastModified } : {}),
          },
          signal: AbortSignal.timeout(6000),
          next: { revalidate: 0 },
        });
        if (res.status === 429) {
          const strikes = (cool?.strikes ?? 0) + 1;
          const wait = cooldownMs(strikes, retryAfterMs(res.headers.get('retry-after'), nowMs));
          feedCooldowns.set(url, { until: nowMs + wait, strikes });
          outcomes.push({ source, ok: false, detail: `HTTP 429, next read in ${fmtWait(wait)}`, items: 0 });
          return;
        }
        if (res.status === 304) {   // nothing new since the last good read: a good read with no new items
          if (cool) feedCooldowns.delete(url);
          outcomes.push({ source, ok: true, detail: 'not changed since the last read', items: 0 });
          return;
        }
        if (!res.ok) {
          outcomes.push({ source, ok: false, detail: `HTTP ${res.status}`, items: 0 });
          return;
        }
        const xml = await res.text();
        const parsed = parseRSS(xml, source, cat as RSSItem['cat']);
        if (parsed.length > 0) feedCooldowns.delete(url);   // a good read clears the cool-down
        const etag = res.headers?.get?.('etag') ?? null, lastModified = res.headers?.get?.('last-modified') ?? null;   // an answer without headers keeps no validator
        if (parsed.length > 0 && (etag || lastModified)) validators.push({ url, source, etag, lastModified });
        all.push(...parsed);
        outcomes.push(
          parsed.length > 0
            ? { source, ok: true, detail: `${parsed.length} items`, items: parsed.length }
            : { source, ok: false, detail: 'HTTP 200 but no items parsed', items: 0 },
        );
      } catch (e) {
        // Includes DNS failure and the 6s timeout - the shape the retired
        // Reuters and AP hostnames produced.
        const msg = e instanceof Error ? e.message : String(e);
        outcomes.push({ source, ok: false, detail: msg.slice(0, 140), items: 0 });
      }
    })
  );

  all.sort((a, b) => b.pubDate - a.pubDate);
  /* NO DEDUP HERE (path 11 hunt): the ingest job removes duplicates on the story's two identities (lib/newsDedup.ts: the link and the FULL normalised headline). This used to drop any item whose first 60 characters
     matched an earlier one, BEFORE that check ran, so templated headlines ("... on Monday" and "... on Tuesday") were collapsed again after the headline key had been fixed to keep them. */
  return { items: all.slice(0, 150), outcomes, validators };
}

export interface FinnhubArticle {
  headline?: string;
  summary?:  string;
  source?:   string;
  datetime?: number;
  image?:    string;
  url?:      string;
}

export async function fetchFinnhubCategory(category: 'crypto' | 'general'): Promise<FinnhubArticle[]> {
  const key = process.env.FINNHUB_KEY ?? '';
  if (!key) return [];
  try {
    const qs = category === 'general' ? 'category=general&minId=0' : 'category=crypto';
    const r = await fetch(`https://finnhub.io/api/v1/news?${qs}&token=${key}`, {
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (!r.ok) return [];
    const data = await r.json();
    return Array.isArray(data) ? data as FinnhubArticle[] : [];
  } catch {
    return [];
  }
}
