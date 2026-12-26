/* THE LABEL CHECK (PM 2026-12-25): the database's text WINS over the code's default, so a changed default with no migration never reaches the visitor and nothing notices.
 * This compares what the live /api/labels answers with what the deployed commit ships (lib/labelDefaults.en.json), and reports the DIFFERENCES as counts and key names.
 *   en            a key the table has whose text is not the shipped default ("text"); a key only the table has ("db-only", shown, not counted: a dead row, no component can ask for it)
 *   ko zh ru      a shipped key the answer lacks or leaves empty ("missing"); a key whose {placeholders} differ from the shipped English ("placeholder")
 * A difference a HELD migration explains is allowed, one line per key with the file name (qa/labelCheckExplained.json); a DEAD key may be listed as an exception with its reason (PM 2026-12-25); anything else is red.
 * No text is ever returned from here: only locale, key and kind. The caller prints text only when asked, on a local machine. Pure: no network, no file. */
export const PLACEHOLDER = /\{[A-Za-z0-9_]+\}/g;
export const placeholders = (s) => [...String(s ?? '').matchAll(PLACEHOLDER)].map((m) => m[0]).sort().join(',');

/** defaults: { KEY: english text }; tables: { en|ko|zh|ru: { KEY: text } } (the table the page is served);
 *  explained: [{ locale, key, kind, file }]. Returns { differences, explained, unexplained, stale, info }. */
export function compareLabels({ defaults, tables, explained = /** @type {Array<{ locale: string, key: string, kind: string, file?: string, exception?: string }>} */ ([]) }) {
  const differences = [];
  const info = { enNotInTable: 0, dbOnly: [], untranslated: {} };
  const en = tables.en ?? {};
  for (const key of Object.keys(defaults)) if (!(key in en)) info.enNotInTable += 1;
  for (const key of Object.keys(en)) {
    if (!(key in defaults)) { info.dbOnly.push(key); continue; }
    if (en[key] !== defaults[key]) differences.push({ locale: 'en', key, kind: 'text' });
  }
  for (const locale of ['ko', 'zh', 'ru']) {
    const t = tables[locale] ?? {};
    let sameAsEn = 0;
    for (const key of Object.keys(defaults)) {
      const v = t[key];
      if (v === undefined || v === null || String(v).trim() === '') { differences.push({ locale, key, kind: 'missing' }); continue; }
      if (placeholders(v) !== placeholders(defaults[key])) differences.push({ locale, key, kind: 'placeholder' });
      if (v === defaults[key]) sameAsEn += 1;
    }
    info.untranslated[locale] = sameAsEn;
  }
  const idx = new Map(explained.map((e) => [`${e.locale}|${e.key}|${e.kind}`, e]));
  const hit = new Set();
  const explainedOut = [], unexplained = [];
  for (const d of differences) {
    const e = idx.get(`${d.locale}|${d.key}|${d.kind}`);
    if (e && typeof e.file === 'string' && e.file.length > 5) { explainedOut.push({ ...d, file: e.file }); hit.add(`${d.locale}|${d.key}|${d.kind}`); }
    else if (e && typeof e.exception === 'string' && e.exception.length > 20) { explainedOut.push({ ...d, exception: e.exception }); hit.add(`${d.locale}|${d.key}|${d.kind}`); }
    else unexplained.push(d);
  }
  const stale = explained.filter((e) => !hit.has(`${e.locale}|${e.key}|${e.kind}`));
  return { differences, explained: explainedOut, unexplained, stale, info };
}
