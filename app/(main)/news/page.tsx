'use client';
import { QuietFeed } from '@/components/StateArt';
import { useState, useEffect, useMemo } from 'react';
import { eventName } from '@/lib/eventName';
import { useNews, type CalEvent, type EconEvent, type GeoEvent } from '@/components/NewsProvider';
import { useNow } from '@/lib/useNow';
import { useGraceElapsed } from '@/lib/useGrace';
import { calendarFromResponse } from '@/lib/econCalendarFeed';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { GEO_KEYWORDS, ECON_NOTES, getCoinsInHeadline, hasAnyKeyword, econImpactKey, isBreaking, tickerEligible } from '@/lib/classify';
import { GEO_TAG_KEYS, GEO_NOTE_KEYS, ECON_NOTE_KEYS } from '@/lib/newsGeoLabels';
import { isSafeHttpUrl } from '@/lib/safeUrl';
import LoadingState from '@/components/LoadingState';
import { SkeletonBar } from '@/components/Skeleton';
import { useLabels } from '@/lib/labels';
import type { LabelKey } from '@/lib/labelKeys';
import PageHint from '@/components/PageHint';
import { dateLocale } from '@/lib/dateLocale';
import { sentenceCase } from '@/lib/sentenceCase';
import { useKeptChoice } from '@/lib/useKeptChoice';
import { useMoreToRight } from '@/lib/useMoreToRight';

type Tab = 'foryou' | 'breaking' | 'all' | 'geo' | 'crypto' | 'events';

/** Row 371: the most market stories Top stories leads with. */
const TOP_MARKET_MAX = 15;

const TABS: { id: Tab; labelKey: LabelKey }[] = [
  { id: 'foryou',   labelKey: 'NEWS_TAB_TOP'      },
  { id: 'breaking', labelKey: 'NEWS_TAB_BREAKING'  },
  { id: 'all',      labelKey: 'NEWS_TAB_ALL'       },
  { id: 'geo',      labelKey: 'NEWS_TAB_GEO' },
  { id: 'crypto',   labelKey: 'NEWS_TAB_CRYPTO'    },
  { id: 'events',   labelKey: 'NEWS_TAB_EVENTS'  },
];

/* ── Decode HTML entities in headlines (&#39; → ' etc.) ── */
function decodeEntities(str: string): string {
  return str
    .replace(/&#8216;|&#8217;|&lsquo;|&rsquo;/g, "'")
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '-')
    .replace(/&#38;|&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#\d+;/g, c => {
      const n = parseInt(c.slice(2, -1), 10);
      return isNaN(n) ? c : String.fromCharCode(n);
    });
}

type TFn = (key: LabelKey, vars?: Record<string, string | number>) => string;

/* `nowMs` is the page's own one-minute tick (useNow), so a card's age keeps counting while the tab is open instead of freezing at the render it was drawn in. */
function timeAgo(ts: number, t: TFn, nowMs: number): string {
  const s = Math.max(0, Math.floor(nowMs / 1000 - ts));
  if (s < 60)    return t('NEWS_TIME_JUST_NOW');
  if (s < 3600)  return t('NEWS_TIME_MINUTES_AGO', { n: Math.floor(s / 60) });
  if (s < 86400) return t('NEWS_TIME_HOURS_AGO', { n: Math.floor(s / 3600) });
  return t('NEWS_TIME_DAYS_AGO', { n: Math.floor(s / 86400) });
}

function getGeoMeta(headline: string): { tag: string; note: string } | null {
  const h = headline.toLowerCase();
  for (const g of GEO_KEYWORDS) {
    if (hasAnyKeyword(h, g.kw)) return { tag: g.tag, note: g.note };
  }
  return null;
}

function fmtUSD(v: number): string {
  if (v >= 1_000_000) return '$' + (v / 1_000_000).toFixed(2) + 'M';
  return '$' + (v / 1000).toFixed(0) + 'K';
}

function askGrok(a: { headline: string; source: string; ts: number; type: 'red' | 'amber' | 'purple' }, t: TFn, nowMs: number) {
  /* THE QUESTION SAYS WHAT IT IS ABOUT (path 11 hunt): the headline's own source and age, its coin tag (BTC only when the headline names none), the word "Breaking" only when the card is breaking, and a neutral ending
     instead of "should I adjust my position?". The chat takes the coin only when the app tracks it. */
  const coin = getCoinsInHeadline(a.headline)[0] ?? 'BTC';
  const prompt = t(isBreaking(a.type, a.headline, nowMs / 1000 - a.ts) ? 'NEWS_ASK_AI_PROMPT_BREAKING' : 'NEWS_ASK_AI_PROMPT2',
    { headline: decodeEntities(a.headline), source: a.source, age: timeAgo(a.ts, t, nowMs), coin });
  window.dispatchEvent(new CustomEvent('grok-chat', {
    detail: {
      coin: coin.toLowerCase(),
      prompt,
      // #1631 (owner 2026-10-21, applied here by PM): fill the question in and wait for Send - a click spends no AI use.
      prefillOnly: true,
      origin: 'news',   // a question about a news story: it may start a live search (lib/searchTriggers.ts, item V)
    },
  }));
}

/* ── BTC sentiment from headline keywords ── */
type BtcSentiment = 'bullish' | 'bearish' | 'neutral';

/* #1309 item 18: these were matched with `h.includes(kw)`, so a keyword hit INSIDE another word - "ban" in
   "bank", "war" in "toward" and "reward" - tagged the headline Bearish (and skewed Coin Buzz, which reads the
   same function). Two match modes now:
     STEMS  match at the START of a word (`\bcrash` still catches "crashes" and "crashed", but a stem no
            longer matches from the middle of another word);
     WORDS  are short stems that are also the front of unrelated words, so they must be the whole word or a
            plain inflection: "ban"/"bans"/"banned"..., "war"/"wars", "ath". */
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const startOfWord = (kws: readonly string[]) => new RegExp(`\\b(?:${kws.map(escapeRe).join('|')})`, 'i');
const wholeWord   = (kws: readonly string[]) => new RegExp(`\\b(?:${kws.map(escapeRe).join('|')})\\b`, 'i');
const BEARISH_STEMS = startOfWord([
  'crash','dump','plunge','collapse','decline','drop','slump',
  'banned','restriction','crackdown','sanction',
  'hack','exploit','theft','stolen','robbery','kidnapping','arrested',
  'controversy','flaw','underperform','suspicious','warning','risk-off',
  /* QA, #1501: "bankrupt"/"bankruptcy", "warns" and "bank run" read Bearish only by accident
     while "ban" and "war" were substring matches; moving those to whole words lost them.
     "warn" is a whole word below, not a stem, so "Warner" stays neutral. */
  'bankrupt','bank run',
  'tightening','rate hike','hawkish','inflation rise','pressured',
  'attack','conflict','missile','invasion','airstrike',
  'lawsuit','charges','seized','fraud','scam',
  'bearish','bear market','sell-off','liquidation wave','weakening',
]);
const BEARISH_WORDS = wholeWord(['ban','bans','banning','war','wars','warn','warns','warned','fall','falls','falling','fell']);
const BULLISH_STEMS = startOfWord([
  'rally','surge','pump','breakout','record high','record-high','record inflow','record buy','all-time high',
  'buy','bought','purchase','accumulate','inflow','flows into','flowing into','returns to crypto',
  'etf approved','approval','approved','adoption','launch',
  'institutional','strategic reserve',
  'rate cut','dovish','easing',
  'saylor','microstrategy','blackrock buys','grayscale',
  'bullish','bull run','upside','relief rally',
  'super pac','crypto-friendly','pro-crypto','crypto pac',
]);
const BULLISH_WORDS = wholeWord(['ath']);

/* CONTEXT THE KEYWORD LISTS CANNOT SEE (N9). A keyword hit says nothing about negation or about what was dropped: "ETF not approved" read Bullish ('approved'), "SEC drops lawsuit against Coinbase" read Bearish ('lawsuit'), "record outflows"
   read Bullish ('record', now only record high / inflows), "risk-on rally" read Bearish ('risk', now only risk-off), and "fall" matched "fallout" (now whole words). A NEGATED approval or launch is Bearish; a lawsuit, charge or case that is
   dropped, dismissed, ended, settled or won is not a bearish keyword. */
const NEGATED_APPROVAL = /\b(?:not|no|denied|denies|deny|rejects?|rejected|delays?|delayed|blocks?|blocked|postpones?|postponed|without)\b(?:\s+\w+){0,2}\s+(?:approv\w*|launch\w*)/i;
/* The same negation AFTER the word (QA B6): "Launch delayed again", "ETF approval denied", "ETF launch postponed" read Bullish because only a negator BEFORE the word counted. A real approval ("ETF approved") has no negator either side and stays Bullish. */
const NEGATED_APPROVAL_AFTER = /\b(?:approv\w*|launch\w*)\b(?:\s+\w+){0,2}\s+(?:denied|rejected|delayed|postponed|blocked|halted|suspended|cancell?ed|shelved|withheld)\b/i;
const RESOLVED_CASE = /\b(?:drops?|dropped|dismiss\w*|ends?|ended|settles?|settled|wins?|won|closes?|closed|withdraws?|withdrew)\b(?:\s+\w+){0,3}\s+(?:lawsuits?|charges|case|probe|investigation)\b/gi;

function getBtcSentiment(headline: string): BtcSentiment {
  if (NEGATED_APPROVAL.test(headline) || NEGATED_APPROVAL_AFTER.test(headline)) return 'bearish';
  const h = headline.replace(RESOLVED_CASE, ' ').toLowerCase();
  if (BEARISH_STEMS.test(h) || BEARISH_WORDS.test(h)) return 'bearish';
  if (BULLISH_STEMS.test(h) || BULLISH_WORDS.test(h)) return 'bullish';
  return 'neutral';
}

function SentimentBadge({ headline }: { headline: string }) {
  const { t } = useLabels();
  const s = getBtcSentiment(headline);
  // Neutral is the default for most non-crypto headlines - rendering a grey
  // "Neutral" pill on the majority of cards is pure noise, so only surface a
  // sentiment badge when there's an actual directional read.
  if (s === 'neutral') return null;
  const coins = getCoinsInHeadline(headline);
  /* Row 371: the Bullish / Bearish word reads a headline about the market, so it shows only on a market story (lib/classify.ts tickerEligible) or one that
     names a coin; "ban" in a gun story says nothing about the market. Coin Buzz keeps its own count. */
  if (coins.length === 0 && !tickerEligible(headline).ok) return null;
  const prefix = coins.length === 1 ? `${coins[0]}: ` : '';
  const cfg = s === 'bullish'
    ? { bg: 'rgba(52,211,153,0.12)',  border: 'rgba(52,211,153,0.3)',   color: 'var(--green-2)', label: t('NEWS_SENTIMENT_BULLISH', { prefix }) }
    : { bg: 'rgba(248,113,113,0.08)', border: 'rgba(248,113,113,0.3)',  color: 'var(--red-soft)', label: t('NEWS_SENTIMENT_BEARISH', { prefix }) };
  return (
    <span title={t('NEWS_FROM_KEYWORDS')} style={{
      fontSize: 'var(--fs-caption)', color: cfg.color, fontWeight: 700,
      lineHeight: 1.6, whiteSpace: 'nowrap',
    }}>
      {cfg.label}
    </span>
  );
}

/* ── Coin Buzz Bar - summary of coin mentions across all alerts ── */
function CoinBuzzBar({ mentions }: { mentions: { symbol: string; total: number; bullish: number; bearish: number }[] }) {
  const { t } = useLabels();
  const [rowRef, more] = useMoreToRight<HTMLDivElement>();
  if (mentions.length < 2) return null;
  return (
    <div className={`hscroll-fade-outer${more ? ' more' : ''}`}>
    <div ref={rowRef} style={{
      display: 'flex', alignItems: 'center', gap: 6,
      padding: '8px 0 10px', overflowX: 'auto', scrollbarWidth: 'none',
    }}>
      <span title={t('NEWS_FROM_KEYWORDS')} style={{
        fontSize: 'var(--fs-micro)', color: 'var(--txt3)', fontWeight: 600,
        flexShrink: 0,
      }}>
        {t('NEWS_COIN_BUZZ_LABEL')}
      </span>
      {mentions.map(m => {
        const pctBull = m.total > 0 ? m.bullish / m.total : 0;
        const pctBear = m.total > 0 ? m.bearish / m.total : 0;
        const sentiment = pctBull >= 0.55 ? 'bull' : pctBear >= 0.55 ? 'bear' : 'mix';
        const col = sentiment === 'bull' ? 'var(--green-2)' : sentiment === 'bear' ? 'var(--red)' : 'var(--txt-dim)';
        /* Kept: the arrow is the only mark of bullish or bearish besides colour (colour is never the only signal). */
        const arrow = sentiment === 'bull' ? '↗' : sentiment === 'bear' ? '↘' : '';
        return (
          <span key={m.symbol} style={{
            display: 'inline-flex', alignItems: 'center', gap: 3,
            fontSize: 'var(--fs-caption)', color: col, fontWeight: 700,
            whiteSpace: 'nowrap', flexShrink: 0,
          }}>
            {m.symbol}
            {/* Inherits the chip's own signal colour (#752). It was
                rgba(255,255,255,0.3), which measured 1.09-2.64 against the
                chip in every theme - worst 1.09 in light, so the divider
                simply was not there and the chip read "BTC 12".

                Measured three ways before picking. The chip is its signal
                colour at 8% over the page ground, and against that:

                  rgba(255,255,255,0.3)   1.09 - 2.64   fails all four
                  var(--txt3)             4.46          fails terminal light
                  var(--txt2)             4.81 - 6.68   passes
                  inherited (no colour)   4.62 - 10.02  passes

                Inheriting wins on being a deletion rather than a new
                declaration, and the symbol beside it already proves that
                colour is legible on this chip - it is the same measurement.
                fontWeight 400 against the symbol's 700 still separates them. */}
            <span style={{ fontWeight: 500, fontSize: 'var(--fs-caption)' }}>{m.total}</span>
            {arrow && <span aria-hidden="true" style={{ fontSize: 'var(--fs-caption)', marginLeft: 2 }}>{arrow}</span>}
            {/* Said to a screen reader in words (no look change): the arrow and the colour are only for the eye. */}
            {sentiment !== 'mix' && <span className="sr-only">, {t(sentiment === 'bull' ? 'MARKET_READ_DIR_BULL' : 'MARKET_READ_DIR_BEAR')}</span>}
          </span>
        );
      })}
    </div>
    <div className="hscroll-fade" />
    </div>
  );
}

/* THE SOURCE COLOUR MAP IS GONE (#752). It was fourteen brand colours used as
   TEXT at --fs-micro, and six of them failed:

     source            value       cur dark  cur light  term dark  term light
     Reuters (x3)      #f59e0b       7.68      2.00       7.08       1.68
     The Block         #38bdf8       7.70      1.99       7.10       1.68
     CryptoSlate       #818cf8       5.61      2.64       5.18       2.23
     CoinDesk          #1a7aff       4.26      3.47       3.93       2.94
     BBC (x2)          #e11d48       3.62      4.26       3.33       3.60
     (unmapped)        --txt3        4.43      6.43       4.05       4.14

   QA confirmed three of these on liquidity-hq.com by rendering - The Block
   1.99, Reuters 2.00, BBC Business 4.26 - matching the arithmetic above to two
   decimal places. `#e11d48` and `#1a7aff` fail in ALL FOUR contexts, so this
   was never only a light-theme problem.

   The three Reuters entries are the same `#f59e0b` #739 was opened for and
   #742 was supposed to remove; that sweep matched on a hex string and missed
   the ones held in this map.

   WHY PLAIN TEXT AND NOT A COLOURED DOT. The owner ruled the identical
   question on #734 - keep the coloured dot, make the text plain - and the
   obvious move was to apply it here. Measured first: as a DOT these same
   colours sit at 1.68-2.94 against the light grounds, so half of them would
   be decoration nobody can see. A dot is worth keeping where one already
   exists and is visible; inventing one at 1.68 is not. The source NAME is
   spelled out either way, so the colour was redundant encoding, not
   information.

   --txt2 clears everywhere: 5.03 / 9.15 / 5.62 / 5.56 across the four
   contexts. The `opacity: 0.9` had to go with it - at 0.9 the same token
   measures 4.24 and 4.48 in current dark and terminal light, below the bar.
   That is the second time today a decorative fade was the thing standing
   between a correct colour and a passing measurement (#707 was the first). */

/* ── Card type config ── */
const TYPE_CFG: Record<'red' | 'amber' | 'purple', { dot: string; labelKey: LabelKey; accentBg: string }> = {
  red:    { dot: 'var(--red)', labelKey: 'NEWS_TYPE_BADGE_BREAKING', accentBg: 'rgba(248,113,113,0.08)'  },
  amber:  { dot: 'var(--amber)', labelKey: 'NEWS_TYPE_BADGE_MACRO',    accentBg: 'rgba(251,191,36,0.07)'  },
  /* `dot` is a misnomer inherited from an earlier design - all three are used
     as `color:` on .ncard-type-badge, which is TEXT. Found while sweeping
     #752 rather than by looking at the badge, because the field name says
     otherwise. --red and --amber clear everywhere (5.24-12.07). The blue did
     not: `#1a7aff` measured 3.98 in current light and 3.29 in terminal light
     on --bg1, and the card's own 7% tint sits under it, which moves it down
     rather than up. --accent-2 is the palette's blue and clears all four
     contexts at 6.09-8.21. */
  purple: { dot: 'var(--accent-2)', labelKey: 'NEWS_TYPE_BADGE_CRYPTO',   accentBg: 'rgba(26,122,255,0.07)' },
};

/* ── Market impact chip - first 6 words of note ── */
function ImpactChip({ note, color, whole }: { note: string; color: string; whole?: boolean }) {
  // derive a very short label: first 5 words. A translated note is a whole sentence of its own, so the caller can ask for it unshortened.
  const short = whole ? note : note.split(' ').slice(0, 7).join(' ').replace(/-.*/, '').trim();
  return (
    <span style={{
      /* A LINE OF ITS OWN above the buttons, whole (owner, page 9: it was cut beside Ask AI). */
      flex: '1 0 100%', minWidth: 0,
      fontSize: 'var(--fs-caption)', color, fontWeight: 600,
      lineHeight: 1.6,
    }}>
      {short}
    </span>
  );
}

/* ── Source pill ── */
function SourcePill({ source }: { source: string }) {
  return (
    <span style={{
      fontSize: 'var(--fs-micro)', fontWeight: 700,
      color: 'var(--txt2)',
    }}>{source}</span>
  );
}

type AlertItem = ReturnType<typeof useNews>['alerts'][0];

/* A PUBLISHER'S LOGO IS NOT A PHOTO (#2875 News item 1): the Reuters feed sends one logo file for every story. A story with no photo of
   its own is a text card, known before it is drawn; a real photo that fails to load keeps its box, so nothing moves. */
const isLogo = (url: string) => /\/logo\/|[_-]logo\.[a-z]+($|\?)/i.test(url);
const usablePhoto = (a: AlertItem): string | null => (a.image && isSafeHttpUrl(a.image) && !isLogo(a.image) ? a.image : null);

/* Category words arrive in capitals; shown in sentence case, names kept (#2875 News item 3). */
/** The tag as the reader's language writes it; a tag with no label keeps the English words it always had. */
const geoTagText = (tag: string, t: (k: LabelKey) => string) => { const k = GEO_TAG_KEYS[tag]; return k ? t(k) : categoryWords(tag); };
const geoNoteText = (tag: string, note: string, t: (k: LabelKey) => string) => { const k = GEO_NOTE_KEYS[tag]; return k ? t(k) : note; };

const categoryWords = (tag: string) => tag.split(' ').map((w, i) => (['FED', 'OPEC', 'US', 'EU'].includes(w) ? w : i === 0 ? w.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase())).join(' ');

/* ────────────────────────────────────────────────
   HERO CARD - first story, spans all 3 columns
──────────────────────────────────────────────── */
function HeroCard({ a, nowMs }: { a: AlertItem; nowMs: number }) {
  const { t } = useLabels();
  const cfg   = TYPE_CFG[a.type];
  const geo   = getGeoMeta(a.headline);
  /* THE BREAKING BADGE NEEDS A MARKET-MOVING HEADLINE AND AN AGE OF AT MOST AN HOUR (lib/classify.ts isBreaking); an older or non-market red headline reads "News". */
  const label = geo ? geoTagText(geo.tag, t) : a.type === 'red' && !isBreaking(a.type, a.headline, nowMs / 1000 - a.ts) ? t('NEWS_TYPE_BADGE_GENERAL') : t(cfg.labelKey);
  const photo = usablePhoto(a);
  const title = decodeEntities(a.headline);

  return (
    <article className={`ncard-grid ncard-grid-hero${photo ? '' : ' ncard-grid-text'}`}>
      {photo && (
        <div className="ncard-grid-img-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo} alt="" loading="lazy" className="ncard-grid-img" onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
        </div>
      )}
      <div className="ncard-grid-body">
        <div className="ncard-grid-top">
          <div className="ncard-tags">
            <span className="ncard-type-badge" style={{ color: cfg.dot }}>{label}</span>
            <SourcePill source={a.source} />
            <SentimentBadge headline={a.headline} />
          </div>
          <span className="ncard-meta">{timeAgo(a.ts, t, nowMs)}</span>
        </div>
        <h2 className="ncard-grid-headline">
          {a.link
            ? <a className="ncard-headline-link" href={a.link} target="_blank" rel="noopener noreferrer">{title}</a>
            : title}
        </h2>
        <div className="ncard-grid-actions">
          <button className="ncard-ask-btn" onClick={() => askGrok(a, t, nowMs)}>
            {t('NEWS_ASK_AI_BUTTON')}
          </button>
          {a.link && (
            <a className="ncard-open-btn" href={a.link} target="_blank" rel="noopener noreferrer">
              {t('NEWS_READ_ARTICLE_LINK').replace(/ *↗$/, '')}
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

/* ────────────────────────────────────────────────
   GRID NEWS CARD - one cell in the 3-col grid
──────────────────────────────────────────────── */
function NewsCard({ a, nowMs, hero = false }: { a: AlertItem & { geo?: { tag: string; note: string } | null }; nowMs: number; hero?: boolean }) {
  const { t } = useLabels();
  if (hero) return <HeroCard a={a} nowMs={nowMs} />;

  const cfg    = TYPE_CFG[a.type];
  const geo    = getGeoMeta(a.headline);
  const label  = geo ? geoTagText(geo.tag, t) : a.type === 'red' && !isBreaking(a.type, a.headline, nowMs / 1000 - a.ts) ? t('NEWS_TYPE_BADGE_GENERAL') : t(cfg.labelKey);
  const photo  = usablePhoto(a);
  const title  = decodeEntities(a.headline);

  return (
    <article className={`ncard-grid${photo ? '' : ' ncard-grid-text'}`}>
      {photo && (
        <div className="ncard-grid-img-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo} alt="" className="ncard-grid-img" onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
        </div>
      )}
      <div className="ncard-grid-body">
        <div className="ncard-grid-top">
          <div className="ncard-tags">
            <span className="ncard-type-badge" style={{ color: cfg.dot }}>{label}</span>
            <SourcePill source={a.source} />
            <SentimentBadge headline={a.headline} />
          </div>
          <span className="ncard-meta">{timeAgo(a.ts, t, nowMs)}</span>
        </div>
        <h3 className="ncard-grid-headline">
          {a.link
            ? <a className="ncard-headline-link" href={a.link} target="_blank" rel="noopener noreferrer">{title}</a>
            : title}
        </h3>
        <div className="ncard-grid-actions">
          <button className="ncard-ask-btn" onClick={() => askGrok(a, t, nowMs)}>
            {t('NEWS_ASK_AI_BUTTON')}
          </button>
          {a.link && (
            <a className="ncard-open-btn" href={a.link} target="_blank" rel="noopener noreferrer">
              {t('NEWS_READ_ARTICLE_LINK').replace(/ *↗$/, '')}
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

/* THE EVENTS TAB'S SECOND SOURCE. The provider's snapshot read ignores a read error, so a failed read looked like an empty calendar and the tab said
   "No upcoming events" (a false claim). While the provider has no usable events, the tab reads the calendar route itself (10 s deadline, retried
   5 s / 15 s / 45 s, then every minute) and draws its high-impact US events in the same rows. `answered` is true once the route returned a real
   calendar, so an empty list from it is a true "none". Off while the provider has events. */
const RETRY_DELAYS_MS = [5_000, 15_000, 45_000];
const RETRY_STEADY_MS = 60_000;

function useEconRouteFallback(needed: boolean): { events: EconEvent[]; answered: boolean } {
  const [raw, setRaw] = useState<CalEvent[] | null>(null);
  const nowMs = useNow(60_000);

  useEffect(() => {
    if (!needed) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    function retryLater() {
      timer = setTimeout(load, RETRY_DELAYS_MS[attempt] ?? RETRY_STEADY_MS);
      attempt += 1;
    }
    function load() {
      fetch('/api/econ-calendar', { signal: deadlineSignal(10_000) })
        .then(async r => calendarFromResponse<CalEvent>(r.ok, await r.json().catch(() => null)))
        .then(cal => {
          if (cancelled) return;
          if (!cal) { retryLater(); return; }
          setRaw(cal.events);
        })
        .catch(() => { if (!cancelled) retryLater(); });
    }
    load();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [needed]);

  const events = useMemo<EconEvent[]>(() => {
    if (!raw) return [];
    const seen = new Set<string>();
    return raw
      .flatMap<EconEvent>(e => {
        if (econImpactKey(e.impact) !== 'HIGH') return [];
        const key = `${e.name}|${e.isoDate}`;
        if (seen.has(key)) return [];
        const dt = new Date(e.isoDate);
        if (isNaN(dt.getTime())) return [];
        const h = (dt.getTime() - nowMs) / 3_600_000;
        if (h < -24) return [];
        seen.add(key);
        return [{ name: e.name, type: e.type, impact: 'high', dt, h, dateStr: '', previous: e.previous, estimate: e.estimate, actual: e.actual, estimated: e.estimated }];
      })
      .sort((a, b) => a.dt.getTime() - b.dt.getTime());
  }, [raw, nowMs]);

  return { events, answered: raw !== null };
}

/* ────────────────────────────────────────────────
   PAGE
──────────────────────────────────────────────── */
/* ── A war or politics story (geoEvents): the same card in Top stories and in All (row 210) ──
   At module level like NewsCard, so React keeps the same component between renders: declared inside NewsPage it was a new component at every render,
   the cards were rebuilt each time, keyboard focus on Ask AI was lost and a click could land on a button that had just been replaced. */
function GeoCard({ g, nowMs }: { g: GeoEvent; nowMs: number }) {
  const { t } = useLabels();
  return (
    <article className="ncard-grid ncard-grid-text">
      <div className="ncard-grid-body">
        <div className="ncard-grid-top">
          <div className="ncard-tags">
            <span className="ncard-type-badge" style={{ color: 'var(--accent)' }}>{geoTagText(g.tag, t)}</span>
            <SourcePill source={g.source} />
          </div>
          <span className="ncard-meta">{timeAgo(g.ts, t, nowMs)}</span>
        </div>
        <h3 className="ncard-grid-headline">{decodeEntities(g.headline)}</h3>
        <div className="ncard-grid-actions">
          <ImpactChip note={geoNoteText(g.tag, g.note, t)} color="var(--txt3)" whole />
          <button className="ncard-ask-btn" onClick={() => askGrok({ headline: g.headline, source: g.source, ts: g.ts, type: 'amber' }, t, nowMs)}>{t('NEWS_ASK_AI_BUTTON')}</button>
        </div>
      </div>
    </article>
  );
}

export default function NewsPage() {
  const { t, locale } = useLabels();
  const { alerts, geoEvents, econEvents: providerEconEvents, econStale, eventsLoaded, whaleAlerts, alertsLoaded, alertsFailed, retryNews } = useNews();
  /* The provider's calendar is trusted only when it holds events, or read cleanly from a fresh snapshot. A failed read leaves it empty AND stale
     (unknown age counts as stale), which is not "no events". */
  const providerTrusted = providerEconEvents.length > 0 || (eventsLoaded && !econStale);
  /* Give the provider's own read a few seconds before the second source starts, so a normal visit makes no extra request. */
  const providerGraceOver = useGraceElapsed(6_000);
  const econFallback = useEconRouteFallback(!providerTrusted && (eventsLoaded || providerGraceOver));
  const econEvents = providerEconEvents.length > 0 ? providerEconEvents : econFallback.events;
  const econEmptyIsTrue = providerTrusted || econFallback.answered;
  // V8 (navigation plan): the picked tab stays when the visitor comes back (lib/useKeptChoice.ts).
  const [tab, setTab] = useKeptChoice<Tab>('news-tab', 'foryou', TABS.map(x => x.id));
  /* ONE MINUTE TICK FOR EVERY AGE AND THE BREAKING RULE ON THE PAGE (path 11 hunt). */
  const nowMs = useNow(60_000);
  const nowSec = nowMs / 1000;
  /* Row 233: the fade at the right end of the tabs shows only while more tabs are off to the right. */
  const [tabsRef, tabsMore] = useMoreToRight<HTMLDivElement>();

  /* ── Coin mention tally ── */
  const coinMentions = (() => {
    const map: Record<string, { total: number; bullish: number; bearish: number }> = {};
    alerts.forEach(a => {
      const coins = getCoinsInHeadline(a.headline);
      const sent = getBtcSentiment(a.headline);
      coins.forEach(c => {
        if (!map[c]) map[c] = { total: 0, bullish: 0, bearish: 0 };
        map[c].total++;
        if (sent === 'bullish') map[c].bullish++;
        else if (sent === 'bearish') map[c].bearish++;
      });
    });
    return Object.entries(map)
      .map(([symbol, v]) => ({ symbol, ...v }))
      .sort((a, b) => b.total - a.total);
  })();

  /* ── Categorise ── */
  const breaking = alerts
    .filter(a => isBreaking(a.type, a.headline, nowSec - a.ts))
    .sort((a, b) => b.ts - a.ts);

  const catalysts = alerts
    .filter(a => a.type === 'red' || a.type === 'amber')
    .map(a => ({ ...a, geo: getGeoMeta(a.headline) }))
    .sort((a, b) => b.ts - a.ts);

  const cryptoNews = alerts
    .filter(a => a.type === 'purple')
    .sort((a, b) => b.ts - a.ts);

  /* ROW 371: TOP STORIES LEADS WITH THE MARKET. Every story in `alerts` passed the market rule (lib/classify.ts tickerEligible, components/NewsProvider.tsx) or
     is an economic calendar line, so red, amber and purple come first together, newest first, at most TOP_MARKET_MAX; whale transfers and the war and
     politics stories follow as before. With no red or amber story the list is the latest crypto news, as the fallback line says. */
  const topMarket = [...catalysts, ...cryptoNews.map(a => ({ ...a, geo: getGeoMeta(a.headline) }))]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, TOP_MARKET_MAX);
  const geoAlertKeys = new Set(topMarket.map(c => c.headline.slice(0, 50)));
  const extraGeo = geoEvents.filter(g => !geoAlertKeys.has(g.headline.slice(0, 50)));

  /* ROW 210: ALL IS EVERY STORY THE PAGE HAS. The war and politics stories (geoEvents) were shown in Top stories but not in All, and "Stories loaded"
     did not count them, so All could show 1 while Top stories showed 7. All now holds every alert plus every geo story no alert already carries (the
     same first-50-characters key Top stories uses, against ALL alerts here), newest first, and the count is the length of that same list. Each geo
     story keeps the card it has in Top stories. Whale transfers are not stories and stay in Top stories only. */
  const anyAlertKeys = new Set(alerts.map(a => a.headline.slice(0, 50)));
  const allGeo = geoEvents.filter(g => !anyAlertKeys.has(g.headline.slice(0, 50)));
  type AllItem = { kind: 'alert'; a: (typeof alerts)[number]; ts: number } | { kind: 'geo'; g: (typeof geoEvents)[number]; ts: number };
  const allItems: AllItem[] = [
    ...alerts.map(a => ({ kind: 'alert' as const, a, ts: a.ts })),
    ...allGeo.map(g => ({ kind: 'geo' as const, g, ts: g.ts })),
  ].sort((x, y) => y.ts - x.ts);
  const storyCount = allItems.length;

  const hasHighImpact = catalysts.length > 0 || whaleAlerts.length > 0 || extraGeo.length > 0;
  const foryouFallback = !hasHighImpact && cryptoNews.length > 0;

  const tabContent: Record<Exclude<Tab, 'events' | 'breaking'>, typeof alerts> = {
    foryou:  topMarket,
    all:     [...alerts].sort((a, b) => b.ts - a.ts),
    // War & Geo: actually geo-classified headlines (war/conflict/sanctions/etc)
    // via getGeoMeta - previously this was `type === 'red'`, identical to the
    // Breaking tab, so the two tabs showed the exact same list.
    geo:     alerts.filter(a => getGeoMeta(a.headline) !== null).sort((a, b) => b.ts - a.ts),
    crypto:  cryptoNews,
  };

  /* ROW 389: the Top stories count is the number of cards the tab shows: its stories, the whale transfers it draws (at most 8) and the war and politics
     stories no story already carries. It counted the red and amber stories and every whale transfer, so it did not match the cards. */
  const topCount = topMarket.length + Math.min(8, whaleAlerts.length) + extraGeo.length;
  const hasBadge = (tabId: Tab) => {
    if (tabId === 'foryou')   return topCount > 0;
    if (tabId === 'breaking') return breaking.length > 0;
    return false;
  };

  const isEmpty = (tab !== 'events' && tab !== 'foryou' && tab !== 'breaking') &&
    (tab === 'all' ? allItems.length : tabContent[tab as Exclude<Tab,'events'|'breaking'>].length) === 0;
  const foryouEmpty = tab === 'foryou' && !hasHighImpact && cryptoNews.length === 0;

  /* ── Render a feed with optional hero treatment for first card ── */
  function Feed({ items, showHero = false }: { items: typeof alerts; showHero?: boolean }) {
    return (
      <div className="nfeed">
        {items.map((a, i) => (
          <NewsCard key={a.id} a={a} nowMs={nowMs} hero={showHero && i === 0} />
        ))}
      </div>
    );
  }

  return (
    <div className="news-term-wrap">
      <PageHint pageKey="news" title={t('NEWS_HINT_TITLE')} body={t('NEWS_HINT_BODY')} />
      {/* ── Header ── */}
      <div style={{ padding: '1rem 0 0.5rem' }}>
        <h1 style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)', marginBottom: 2 }}>
          {t('NEWS_PAGE_TITLE')}
        </h1>
        <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginBottom: 12 }}>
          {t('NEWS_SOURCE_LIST2')}
          {/* THE STATUS TEXT HAS A LINE OF ITS OWN ON A PHONE, its height held from the first frame (#1185 box 11, QA run 51961305925): text arriving late
              wrapped the caption to a second line and pushed the feed down. On a phone the line is always there, so text coming early, late or never moves
              nothing. Wide screens keep it inline after the source list.
              NO COUNT OF SOURCES THAT ARE DOWN (owner, 27 Dec): a visitor is never told how many news sources are not answering, on screen or to a screen
              reader. The team still sees it (each source's api_health row, on /ops); when NO news can be loaded the page says so below. */}
          <span className="news-status-line">
          {/* NO "0 alerts" BEFORE THE FEED HAS ANSWERED (bounty PM-B16, unknown is not zero): the count shows once the alerts have loaded or some are in; a feed that failed says nothing here (the page says it below). */}
          {(alertsLoaded || alerts.length > 0) && (
            <span className="news-status-count" style={{ fontWeight: 700, color: storyCount > 0 ? 'var(--green)' : 'var(--txt3)' }}>
              {t('NEWS_ALERT_COUNT2', { count: storyCount })}
            </span>
          )}
          </span>
        </div>
      </div>

      {/* ── Tab bar ── */}
      <div className={`hscroll-fade-outer${tabsMore ? ' more' : ''}`}>
        <div className="ntab-bar" ref={tabsRef}>
          {TABS.map(tabItem => (
            <button
              key={tabItem.id}
              className={`ntab-btn${tab === tabItem.id ? ' on' : ''}`}
              onClick={() => setTab(tabItem.id)}
            >
              {t(tabItem.labelKey)}
              {hasBadge(tabItem.id) && (
                <span className="ntab-count">
                  {tabItem.id === 'breaking' ? breaking.length : topCount}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="hscroll-fade" />
      </div>

      {/* ── Coin buzz summary ── */}
      {/* THE SPACE ABOVE AND OF THE FEED IS HELD WHILE IT LOADS (#2875 item 17): the buzz row and then the stories used to arrive and push the
          feed and the text under it down (layout shift 0.6 to 0.7). The feed itself is held at a screen's height below (nfeed-held). */}
      {tab !== 'events' && (!alertsLoaded && alerts.length === 0 && !alertsFailed
        ? <div aria-hidden="true" style={{ height: 44 }} />
        : <CoinBuzzBar mentions={coinMentions} />)}

      {/* ── Breaking ── */}
      {tab === 'breaking' && (
        <div className="nfeed">
          {breaking.length === 0 ? (
            <div className="nfeed-empty">

              <div style={{ fontSize: 'var(--fs-body)', color: 'var(--txt2)', fontWeight: 600, marginBottom: 4 }}>{t('NEWS_BREAKING_EMPTY_TITLE')}</div>
              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('NEWS_BREAKING_EMPTY_BODY')}</div>
            </div>
          ) : (
            breaking.map((a, i) => <NewsCard key={a.id} a={a} nowMs={nowMs} hero={i === 0} />)
          )}
        </div>
      )}

      {/* ── For You ── */}
      {tab === 'foryou' && (
        /* nfeed-held: at least a screen tall in every state, so the text under the feed never jumps into view when the feed settles short or empty. */
        <div className="nfeed nfeed-held">
          {foryouFallback && (
            <div style={{
              padding: '8px 12px', borderRadius: 0, marginBottom: 8,
              background: 'var(--bg2)', border: '0.5px solid var(--bdr)',
              fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.5,
            }}>
              {t('NEWS_FORYOU_FALLBACK_BANNER')}
            </div>
          )}

          {!alertsLoaded && alerts.length === 0 && !alertsFailed && (
            <LoadingState message={t('NEWS_LOADING_FEEDS')} />
          )}
          {/* A failed read ends the wait with the same line the other tabs show (OWNER-RULES 21), never a loader for ever. */}
          {!alertsLoaded && alerts.length === 0 && alertsFailed && (
            <div style={{ fontSize: 'var(--fs-label)', color: 'var(--txt3)' }}>
              {t('NEWS_FEED_FAILED')}{' '}
              <button type="button" data-testid="news-feed-retry" onClick={retryNews} style={{ minHeight: 44, padding: '0 12px', background: 'none', border: '1px solid var(--border-input)', borderRadius: 0, color: 'var(--txt)', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>{t('COMMON_TRY_AGAIN')}</button>
            </div>
          )}

          {/* THE GATING HERE IS CORRECT AND WAS NOT THE BUG (#1651). `alertsLoaded` already keeps
              this branch off a feed that has not answered - #2119 and #2125 did that work. What was
              wrong was the COPY: `NEWS_FORYOU_EMPTY_TITLE` read "Scanning for catalysts…" and it
              renders only once the feed HAS finished, so a reader watching a settled empty feed was
              told work was still in progress. The title now states the finished state, matching the
              house phrasing already used by the fallback banner above.

              A LABEL ROW BEATS THE SHIPPED DEFAULT, so this file change alone does NOT fix
              production: `/api/labels` carries a row for this key whose value is the same old
              "Scanning for catalysts…" string. Production needs that ROW updated, which is a write
              to the shared database and therefore the owner's call, not ours. Until that happens
              this fix reaches dev, qa and staging only. */}
          {foryouEmpty && alertsLoaded && (
            <div className="nfeed-empty">
              <div style={{ marginBottom: 12 }}><QuietFeed /></div>

              <div style={{ fontSize: 'var(--fs-body)', color: 'var(--txt2)', fontWeight: 600, marginBottom: 4 }}>{t('NEWS_FORYOU_EMPTY_TITLE')}</div>
              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('NEWS_FORYOU_EMPTY_BODY')}</div>
              <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 12 }}>
                {t('NEWS_SOURCE_LIST2')}
              </div>
            </div>
          )}

          {/* Market stories first (row 371), the first one as the hero */}
          {tabContent.foryou.map((a, i) => <NewsCard key={a.id} a={a} nowMs={nowMs} hero={i === 0} />)}

          {/* Whale alerts */}
          {whaleAlerts.slice(0, 8).map((w) => {   /* 8: the same number topCount counts */
            const isBuy = w.side === 'BUY';
            const col   = isBuy ? 'var(--green)' : 'var(--red)';
            return (
              <article key={w.id} className="ncard-grid ncard-grid-text">
                <div className="ncard-grid-body">
                  <div className="ncard-grid-top">
                    <span className="ncard-type-badge" style={{ color: col }}>
                      {t('NEWS_WHALE_BADGE', { arrow: '', symbol: w.symbol, side: sentenceCase(isBuy ? t('NEWS_WHALE_SIDE_BUY') : t('NEWS_WHALE_SIDE_SELL')) }).trim()}
                    </span>
                    <span className="ncard-meta">{timeAgo(w.ts, t, nowMs)}</span>
                  </div>
                  <h3 className="ncard-grid-headline" style={{ color: col }}>
                    {t('NEWS_WHALE_HEADLINE', { usd: fmtUSD(w.usdValue), action: isBuy ? t('NEWS_WHALE_BOUGHT') : t('NEWS_WHALE_SOLD'), price: w.price.toLocaleString(dateLocale(locale)) })}
                    <span style={{ color: 'var(--txt3)', fontSize: 'var(--fs-caption)', fontWeight: 400, marginLeft: 6 }}>
                      ({w.qty.toFixed(3)} {w.symbol})
                    </span>
                  </h3>
                  <div className="ncard-grid-actions">
                    <ImpactChip
                      note={isBuy ? t('NEWS_WHALE_NOTE_BUY2') : t('NEWS_WHALE_NOTE_SELL2')}
                      color={col}
                    />
                    <button className="ncard-ask-btn" onClick={() =>
                      window.dispatchEvent(new CustomEvent('grok-chat', {
                        detail: { coin: w.symbol.toLowerCase() as 'btc' | 'eth', prompt: t('NEWS_WHALE_ASK_PROMPT', { action: isBuy ? t('NEWS_WHALE_BOUGHT') : t('NEWS_WHALE_SOLD'), usd: fmtUSD(w.usdValue), symbol: w.symbol, price: w.price.toLocaleString() }), prefillOnly: true },
                      }))
                    }>{t('NEWS_ASK_AI_BUTTON')}</button>
                  </div>
                </div>
              </article>
            );
          })}


          {/* Extra geo events */}
          {extraGeo.map((g, i) => <GeoCard key={i} g={g} nowMs={nowMs} />)}
        </div>
      )}

      {/* ── All / Geo / Crypto ── */}
      {(tab === 'all' || tab === 'geo' || tab === 'crypto') && (
        <div className="nfeed">
          {/* ROW 210: THE FAILURE LINE DOES NOT DISAPPEAR BEHIND THE GEO STORIES. The alert read failed and nothing ever arrived, but war and politics
              stories exist (they come from their own read): All shows the same failure line and Try again as an empty All does, above those cards. */}
          {tab === 'all' && !isEmpty && alertsFailed && !alertsLoaded && (
            <div className="nfeed-empty">
              <div style={{ fontSize: 'var(--fs-label)', color: 'var(--txt3)' }}>
                {t('NEWS_FEED_FAILED')}{' '}
                <button type="button" data-testid="news-feed-retry" onClick={retryNews} style={{ minHeight: 44, padding: '0 12px', background: 'none', border: '1px solid var(--border-input)', borderRadius: 0, color: 'var(--txt)', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>{t('COMMON_TRY_AGAIN')}</button>
              </div>
            </div>
          )}
          {isEmpty && (
            <div className="nfeed-empty">
              {tab === 'geo' ? (
                <div style={{ fontSize: 'var(--fs-label)', color: 'var(--txt3)' }}>{t('NEWS_GEO_EMPTY')}</div>
              ) : tab === 'crypto' ? (
                <div style={{ fontSize: 'var(--fs-label)', color: 'var(--txt3)' }}>{t('NEWS_CRYPTO_EMPTY')}</div>
              ) : alertsFailed && !alertsLoaded ? (
                /* FAILED, AND NOTHING EVER ARRIVED. The comment below used to end by saying this
                   branch could not exist without a failure flag on the provider; the flag is now
                   there (`alertsFailed`), so it does. Gated on `!alertsLoaded` as well, because a
                   feed that succeeded once and then started failing still has real headlines to
                   show - an error over existing content would be a worse lie than stale content. */
                <div style={{ fontSize: 'var(--fs-label)', color: 'var(--txt3)' }}>
              {t('NEWS_FEED_FAILED')}{' '}
              <button type="button" data-testid="news-feed-retry" onClick={retryNews} style={{ minHeight: 44, padding: '0 12px', background: 'none', border: '1px solid var(--border-input)', borderRadius: 0, color: 'var(--txt)', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>{t('COMMON_TRY_AGAIN')}</button>
            </div>
              ) : !alertsLoaded ? (
                /* STILL LOADING - the skeleton is honest here and only here. */
                <>
                  <SkeletonBar width={210} height={15} style={{ margin: '0 auto' }} />
                  <span className="sr-only">{t('NEWS_ALL_LOADING_SR')}</span>
                </>
              ) : (
                /* LOADED AND EMPTY (#1185). This branch did not exist: the All tab showed the
                   loading skeleton whenever it had nothing, so a feed that had finished and come
                   back empty looked identical to one still arriving, for as long as
                   the reader stared at it. The Geo and Crypto tabs beside it already say so
                   plainly, and the For You tab above already gates on `alertsLoaded` (`:549`/`:553`);
                   this is the same pattern, which is why it reuses `NEWS_CRYPTO_EMPTY` rather than
                   inventing a fourth string for the same fact.

                   LOADED-AND-EMPTY ONLY, NOT A FAILED READ - and an earlier version of this comment
                   claimed otherwise, which QA caught. `NewsProvider` returns on error at :342 and
                   reaches `setAlertsLoaded(true)` only at :348, deliberately: its own comment there
                   says "a failed read is not an empty feed". So a persistent failure never arrives
                   at this branch. CLOSED by the branch above, which reads `alertsFailed` - the flag that
                   comment asked for. From here "not loaded" and "failed" really are the same
                   absence, which is why the distinction had to come from the provider. */
                <div style={{ fontSize: 'var(--fs-label)', color: 'var(--txt3)' }}>{t('NEWS_CRYPTO_EMPTY')}</div>
              )}
            </div>
          )}
          {tab === 'all'
            ? allItems.map((it, i) => it.kind === 'alert'
              ? <NewsCard key={it.a.id} a={it.a} nowMs={nowMs} hero={i === 0} />
              : <GeoCard key={`geo-${it.g.ts}-${it.g.headline.slice(0, 50)}`} g={it.g} nowMs={nowMs} />)
            : tabContent[tab as Exclude<Tab,'events'|'breaking'>].map((a, i) => (
              <NewsCard key={a.id} a={a} nowMs={nowMs} hero={i === 0} />
            ))}
        </div>
      )}

      {/* ── Economic Calendar ── */}
      {tab === 'events' && (
        <div style={{ paddingBottom: 24 }}>
          {econEvents.length === 0 && econEmptyIsTrue && (
            <div className="nfeed-empty">
              <div style={{ fontSize: 'var(--fs-label)', color: 'var(--txt3)' }}>{t('NEWS_EVENTS_EMPTY')}</div>
            </div>
          )}
          {(() => {
            // Group events by the VIEWER'S own calendar date. This used to force
            // a single fixed locale and zone, so a trader in New York saw every release at
            // one fixed zone's clock AND filed under that zone's date - an 8:30 AM ET print
            // showed as 9:30 PM and landed under the *next* day's heading, with
            // "TODAY" pointing at the wrong group. Passing undefined as the locale
            // also lets the date format follow the viewer, not wherever the app is run from.
            const groups: { dateLabel: string; isToday: boolean; events: typeof econEvents }[] = [];
            const dateFmt: Intl.DateTimeFormatOptions = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
            const dl = dateLocale(locale);
            const todayLocal = new Date().toLocaleDateString(dl, dateFmt);
            econEvents.forEach(e => {
              const label = e.dt.toLocaleDateString(dl, dateFmt);
              const last = groups[groups.length - 1];
              if (last && last.dateLabel === label) { last.events.push(e); }
              else groups.push({ dateLabel: label, isToday: label === todayLocal, events: [e] });
            });
            return groups.map((g, gi) => (
              <div key={gi} style={{ marginBottom: 20 }}>
                {/* Date header */}
                {/* var(--bdr), not var(--border) (#798). --border has NEVER been
                    declared - `git log -S"--border:"` on globals.css returns
                    nothing, so it is not a rename casualty, it is a typo. All
                    three uses arrived in one commit, "Redesign Events tab as
                    Economic Calendar with date-grouped rows", which modelled
                    this block on /econ-calendar - and that screen writes the
                    same divider as `0.5px solid var(--bdr)`.

                    An unresolvable var() with no fallback invalidates the WHOLE
                    declaration, and an invalid `border` shorthand does not
                    degrade to a default: there was no divider here at all. That
                    is why nothing measured it - a missing border leaves no
                    element behind to measure.

                    Widths left as written, 1px and 3px rather than
                    /econ-calendar's 0.5px. Only the colour was broken, and
                    changing the width would be a visual decision riding along
                    with a defect fix. */}
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0 8px',
                  borderBottom: '1px solid var(--bdr)',
                }}>
                  <span style={{ fontSize: 'var(--fs-label)', fontWeight: 700, color: g.isToday ? 'var(--amber)' : 'var(--txt)' }}>
                    {g.isToday ? t('NEWS_EVENTS_TODAY_PREFIX', { date: g.dateLabel }) : g.dateLabel}
                  </span>
                  {g.isToday && <span style={{ fontSize: 'var(--fs-caption)', color: 'var(--amber)', fontWeight: 600 }}>{sentenceCase(t('NEWS_EVENTS_LIVE_BADGE'))}</span>}
                </div>
                <div style={{ overflowX: 'auto' }}>
                {/* Column headers */}
                <div className="ne-row" style={{ padding: '4px 8px', fontSize: 'var(--fs-caption)', color: 'var(--txt3)', fontWeight: 600 }}>
                  <span>{sentenceCase(t('NEWS_EVENTS_COL_TIME'))}</span><span>{sentenceCase(t('NEWS_EVENTS_COL_EVENT'))}</span><span className="ne-prev" style={{ textAlign: 'right' }}>{sentenceCase(t('NEWS_EVENTS_COL_PREV'))}</span><span style={{ textAlign: 'right' }}>{sentenceCase(t('NEWS_EVENTS_COL_ACTUAL'))}</span><span className="ne-imp" style={{ textAlign: 'center' }}>{sentenceCase(t('NEWS_EVENTS_COL_IMPACT'))}</span>
                </div>
                {/* Rows */}
                {g.events.map((e, ei) => {
                  const urgent = e.h >= -0.5 && e.h < 2;
                  /* NOW only from the event time to 30 minutes after it (it showed from two hours before). Under two hours ahead
                     the time stays, still red. */
                  const live = e.h <= 0 && e.h >= -0.5;
                  const soon = e.h < 24;
                  const past = e.h < 0;
                  const timeLocal = e.dt.toLocaleTimeString(dl, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
                  const noteKey = ECON_NOTE_KEYS[e.type];
                  const note = noteKey ? t(noteKey) : ECON_NOTES[e.type];
                  return (
                    <div key={ei} className="ne-row" style={{
                      padding: '10px 8px',
                      borderBottom: '1px solid var(--bdr)',
                      alignItems: 'start',
                    }}>
                      <span style={{ fontSize: 'var(--fs-caption)', color: urgent ? 'var(--red)' : soon ? 'var(--amber)' : past ? 'var(--txt3)' : 'var(--txt2)', fontWeight: 600, paddingTop: 1 }}>
                        {live ? t('NEWS_EVENTS_NOW_BADGE') : timeLocal}
                      </span>
                      <div>
                        <div style={{ fontSize: 'var(--fs-label)', fontWeight: 600, color: 'var(--txt)', marginBottom: note ? 4 : 0 }}>{eventName(decodeEntities(e.name), t)}</div>
                        {note && <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.4 }}>{noteKey ? note : `${note.split('.')[0]}.`}</div>}
                      </div>
                      <span className="ne-prev" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', textAlign: 'right', paddingTop: 1 }}>{e.previous ?? '-'}</span>
                      {/* THE FORECAST COLUMN IS GONE (#1185, PM next batch E): no free source has consensus numbers, so it read "-" on every row. Previous is
                          filled from the same FRED rows as Actual (lib/econActual.ts fredPrevious). */}
                      <span style={{ fontSize: 'var(--fs-caption)', fontWeight: e.actual ? 700 : 400, color: e.actual ? 'var(--green)' : 'var(--txt3)', textAlign: 'right', paddingTop: 1 }}>{e.actual ?? '-'}</span>
                      {/* THE ROUTE'S OWN VALUE, in plain words (never the raw 'med'); a row with no impact shows a dash, never a default of high (#2454 made impact real per event type). Drops under 480 px like Prev. */}
                      <span className="ne-imp" style={{ fontSize: 'var(--fs-caption)', fontWeight: 600, textAlign: 'center', paddingTop: 1, color: e.impact === 'high' ? 'var(--red)' : e.impact === 'med' ? 'var(--amber)' : 'var(--txt3)' }}>{e.impact === 'high' ? t('NEWS_EVENTS_IMPACT_WORD_HIGH') : e.impact === 'med' ? t('NEWS_EVENTS_IMPACT_WORD_MED') : '-'}</span>
                    </div>
                  );
                })}
                </div>
              </div>
            ));
          })()}
          <div style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', marginTop: 4, textAlign: 'center' }}>
            {t('NEWS_EVENTS_FOOTER_NOTE')}
          </div>
        </div>
      )}
    </div>
  );
}
