/* Seeds the label rows of the LOCAL e2e database (qa/localdb) from the public labels endpoint of a deployed site (read-only, no secret):
 *   node qa/localdb/seed-labels.mjs [source-site]        default https://liquidity-hq.com
 *   env: LOCAL_SUPABASE_URL (default http://127.0.0.1:54321), LOCAL_SERVICE_ROLE_KEY
 * /api/labels serves English layered under the locale, so a locale's rows are only the keys whose value differs from English.
 * The app renders English from its shipped defaults even with an empty table; the other nine languages exist only as these rows. */
const SRC = (process.argv[2] || 'https://liquidity-hq.com').replace(/\/$/, '');
const URL_ = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54321').replace(/\/$/, '');
const KEY = process.env.LOCAL_SERVICE_ROLE_KEY || '';
if (!KEY) { console.error('LOCAL_SERVICE_ROLE_KEY is required'); process.exit(1); }
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(URL_)) { console.error('refusing to seed anything but a local database: ' + URL_); process.exit(1); }
const LOCALES = ['en', 'ko', 'zh', 'ar', 'vi', 'pt-BR', 'tr', 'es', 'id', 'ru'];

async function labels(locale) {
  const res = await fetch(`${SRC}/api/labels?locale=${encodeURIComponent(locale)}`, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${locale}: HTTP ${res.status}`);
  const d = await res.json();
  return d.labels ?? d;
}
async function upsert(rows) {
  for (let i = 0; i < rows.length; i += 1000) {
    const res = await fetch(`${URL_}/rest/v1/lhq_dev_labels?on_conflict=key,locale`, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(rows.slice(i, i + 1000)),
    });
    if (!res.ok) throw new Error(`insert ${res.status} ${(await res.text()).slice(0, 200)}`);
  }
}
const en = await labels('en');
await upsert(Object.entries(en).map(([key, value]) => ({ key, locale: 'en', value })));
console.log(`[labels] en: ${Object.keys(en).length} rows`);
for (const loc of LOCALES.filter((l) => l !== 'en')) {
  const d = await labels(loc);
  const rows = Object.entries(d).filter(([k, v]) => en[k] !== v).map(([key, value]) => ({ key, locale: loc, value }));
  await upsert(rows);
  console.log(`[labels] ${loc}: ${rows.length} rows`);
}
