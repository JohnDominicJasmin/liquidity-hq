/* SERVER ONLY. The briefing's figures the server reads itself (PM, R row 3), from the SAME routes and tables the Briefing page reads, so the AI and the page
 * show one number from one source: Fear & Greed and the ETF flow from /api/proxy, BTC dominance from /api/cmc, DXY from /api/macro, USD/JPY from /api/forex/jpy
 * (each route's own handler, called in this process, so its cache and its last-good rule apply), the calendar from the econ snapshot table and the headlines
 * from lib/newsRecent.ts (the list /api/news/recent serves).
 *
 * ALL IN PARALLEL UNDER ONE DEADLINE (BRIEFING_READ_DEADLINE_MS). A source that fails, answers nothing usable or is late is null, which the prompt writes as
 * missing; a failed read never fails the briefing. */
import 'server-only';
import { NextRequest } from 'next/server';
import { GET as proxyGET } from '@/app/api/proxy/route';
import { GET as cmcGET } from '@/app/api/cmc/route';
import { GET as macroGET } from '@/app/api/macro/route';
import { GET as jpyGET } from '@/app/api/forex/jpy/route';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { getRecentNews } from '@/lib/newsRecent';
import { GEO_KEYWORDS, hasAnyKeyword } from '@/lib/classify';
import type { BriefingServerData } from '@/lib/briefingContext';

export const BRIEFING_READ_DEADLINE_MS = 3_000;
/** The page calls a calendar older than this unavailable (components/NewsProvider.tsx ECON_STALE_MS). */
const ECON_STALE_MS = 24 * 60 * 60 * 1000;

function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(null); });
  });
}

/* A request made in this process has no client address, so each route's per-address limit counts every briefing in one shared bucket (120 a minute for
   /api/cmc, /api/macro and /api/forex/jpy, 600 for /api/proxy). */
async function routeJson(get: (req: NextRequest) => Promise<Response>, path: string): Promise<unknown> {
  const res = await get(new NextRequest(new URL(path, 'http://briefing.internal')));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

async function readFng(): Promise<BriefingServerData['fng']> {
  const d = await routeJson(proxyGET, '/api/proxy?type=fng&limit=2&format=json') as { data?: Array<{ value?: string; value_classification?: string; timestamp?: string }> };
  const it = d?.data?.[0];
  const value = it?.value != null ? parseInt(it.value, 10) : NaN;
  const ts = Number(it?.timestamp);
  if (!Number.isFinite(value) || value < 0 || value > 100 || !Number.isFinite(ts) || ts <= 0) return null;
  return { value, label: String(it?.value_classification ?? '').slice(0, 40), day: new Date(ts * 1000).toISOString().slice(0, 10) };
}

async function readEtf(): Promise<BriefingServerData['etf']> {
  const d = await routeJson(proxyGET, '/api/proxy?type=etf') as { btc?: unknown; btcDays?: Array<{ date?: unknown }> };
  const flowM = finite(d?.btc);
  const day = d?.btcDays?.[0]?.date;
  /* The page shows the latest flow with its session day; without the day it shows none, and so does the prompt. */
  return flowM != null && typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? { flowM, day } : null;
}

async function readDominance(): Promise<BriefingServerData['btcDom']> {
  const d = await routeJson(cmcGET, '/api/cmc?type=global') as { data?: { btc_dominance?: unknown; last_updated?: unknown } };
  const pct = finite(d?.data?.btc_dominance);
  if (pct == null || pct <= 0 || pct >= 100) return null;
  const at = typeof d?.data?.last_updated === 'string' ? Date.parse(d.data.last_updated) : NaN;
  return { pct, at: Number.isFinite(at) ? at : null };
}

async function readDxy(): Promise<BriefingServerData['dxy']> {
  const d = await routeJson(macroGET, '/api/macro') as { dxy?: { price?: unknown; chg?: unknown; asOf?: unknown } | null };
  const price = finite(d?.dxy?.price);
  if (price == null || price <= 0) return null;
  return { price, chg: finite(d?.dxy?.chg), asOf: finite(d?.dxy?.asOf) };
}

async function readJpy(): Promise<BriefingServerData['jpy']> {
  const d = await routeJson(jpyGET, '/api/forex/jpy') as { jpy?: unknown; asOf?: unknown; source?: unknown };
  const rate = finite(d?.jpy);
  if (rate == null || rate <= 0) return null;
  const asOf = finite(d?.asOf);
  /* The same source names the page shows (components/BriefingTerminal.tsx). */
  const source = d?.source === 'yahoo' ? 'Yahoo Finance' : d?.source === 'er-api' ? 'ExchangeRate-API' : null;
  return { rate, asOf: asOf != null && asOf > 0 ? asOf : null, source };
}

/** The calendar snapshot the page reads (components/NewsProvider.tsx hydrateEcon and applyEconSnapshot): one event per name and date, none older than 24 h. */
async function readEcon(): Promise<BriefingServerData['econ']> {
  const { data, error } = await getSupabaseAdmin().from(T.econ_snapshot).select('events, updated_at').eq('key', 'us_high_impact').maybeSingle();
  if (error || !data) return null;
  const snap = data as { events?: Array<{ name?: unknown; type?: unknown; impact?: unknown; isoDate?: unknown; actual?: unknown; estimate?: unknown; previous?: unknown }>; updated_at?: string };
  /* The figures as the calendar shows them (Y2): a value only when the snapshot has one. */
  const fig = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() && v.trim() !== '-' ? v.trim().slice(0, 40) : undefined);
  const writtenAt = snap.updated_at ? Date.parse(snap.updated_at) : NaN;
  if (!Number.isFinite(writtenAt) || Date.now() - writtenAt > ECON_STALE_MS) return null;
  const now = Date.now(), seen = new Set<string>();
  const events = (snap.events ?? []).flatMap((e) => {
    if (typeof e?.name !== 'string' || typeof e.isoDate !== 'string') return [];
    const key = `${e.name}|${e.isoDate}`, at = Date.parse(e.isoDate);
    if (seen.has(key) || !Number.isFinite(at) || (at - now) / 3600000 < -24) return [];
    seen.add(key);
    return [{ name: e.name.slice(0, 120), type: typeof e.type === 'string' ? e.type.slice(0, 20) : '-', impact: typeof e.impact === 'string' ? e.impact.slice(0, 20) : '-', at, actual: fig(e.actual), estimate: fig(e.estimate), previous: fig(e.previous) }];
  }).sort((a, b) => a.at - b.at);
  return { events, writtenAt };
}

/** War and politics stories of the last 12 hours, newest first, the same rule as the page's geoEvents (components/NewsProvider.tsx): a GEO_KEYWORDS match, one per first 50 characters. */
async function readNews(): Promise<BriefingServerData['news']> {
  const list = await getRecentNews();
  const now = Date.now(), seen = new Set<string>();
  const items: NonNullable<BriefingServerData['news']>['items'] = [];
  for (const row of [...list.rows].sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))) {
    if (items.length >= 8) break;
    const at = Date.parse(row.published_at);
    if (!Number.isFinite(at) || now - at > 12 * 3600_000) continue;
    const g = GEO_KEYWORDS.find((group) => hasAnyKeyword(row.headline.toLowerCase(), group.kw));
    if (!g) continue;
    const key = row.headline.slice(0, 50);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ tag: g.tag, headline: row.headline.slice(0, 240), source: String(row.source ?? '').slice(0, 60), at });
  }
  return { items, stale: list.stale };
}

/** Every server figure, each null when its read failed or ran past the deadline. Never throws. */
export async function readBriefingServerData(deadlineMs = BRIEFING_READ_DEADLINE_MS): Promise<BriefingServerData> {
  const [fng, etf, btcDom, dxy, jpy, econ, news] = await Promise.all([
    within(readFng(), deadlineMs), within(readEtf(), deadlineMs), within(readDominance(), deadlineMs), within(readDxy(), deadlineMs),
    within(readJpy(), deadlineMs), within(readEcon(), deadlineMs), within(readNews(), deadlineMs),
  ]);
  return { fng, etf, btcDom, dxy, jpy, econ, news };
}
