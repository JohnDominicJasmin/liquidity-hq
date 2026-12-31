/* QA (1 Jan): the unsubscribe page in the reader's language (#3778, row 312). The REAL pieces run: lib/unsubscribeCopy.ts (unsubLang, unsubWords), lib/emailOptOut.ts (unsubscribeUrl),
 * the route app/api/email/unsubscribe (GET and POST, in process), and lib/email.ts (the senders' footer link), against a stand-in network and a stand-in label table. No database, no mail, no network.
 *   A1  unsubLang: exactly 'ko' | 'zh' | 'ru' pass; everything else (KO, de, null, undefined, '', injected text) is 'en'
 *   A2  the shipped words: four languages, the same sixteen keys; some words pinned by their literal text
 *   B1  unsubWords with a label table that cannot be read: every key is the shipped word of that language
 *   B2  unsubWords with a label table that is slower than the wait: every key is the shipped word, and the call comes back
 *   B3  a non-empty label row for that language wins (blank and empty rows do not); other keys stay shipped
 *   B4  the output is HTML-escaped (a label row with markup is shown as text)
 *   B5  {settings} takes the link as given (not escaped); an unknown {name} stays as written
 *   C1  unsubscribeUrl adds &l= only for ko / zh / ru; English, unknown and empty give the old link; the address is lowercased and trimmed before the fingerprint
 *   C2  emailCopy carries `locale` (ko / zh / ru as asked, anything not offered reads en)
 *   C3  lib/email.ts: the welcome mail and the second kind of mail carry the language in the List-Unsubscribe header and in the footer link
 *   D1  GET: <html lang>, the words and the button's form action (f, then l only for ko / zh / ru) in each language
 *   D2  GET with no l, with an unknown l, with KO and with injected text: English, no l in the action, nothing injected
 *   D3  GET never changes the choice (valid link, invalid link); an invalid link is a page with the Settings link, status 200
 *   D4  POST: saved, the page says so in the language, the form to subscribe again keeps f, resubscribe=1 and l
 *   D5  POST with resubscribe=1: the choice is removed, the page says so, no form
 *   D6  POST that cannot be saved: 503, the page says so in the language, the form keeps f and l (and resubscribe when it was one)
 *   D7  POST with a link that is not a fingerprint: 400, no write, the page in the language
 *   D8  POST past 30 in a minute from one address: 429, no write for the 31st, the form keeps resubscribe and l
 *   D9  POST saves the choice BEFORE any word is read (the event order of the save and the label read)
 *   D10 POST with a label table that never answers: still saved, 200, the shipped words
 *   D11 POST with an edited label row: the page shows it, the rest stays shipped
 * WHAT IT CANNOT PROVE: the real label table or its migration, the real mail provider, the real database, how a mail app draws the page. The words themselves are pinned for six keys by their literal text; the rest are read from the
 * shipped table, so a translation slip in the other keys is for a human reader (the owner's rule: the words are PM's). */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createHmac } from 'node:crypto';
import { NextRequest } from 'next/server';

const SUPABASE = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder-service';
process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.test/';
process.env.BREVO_API_KEY = 'placeholder-provider-key'; process.env.BREVO_SENDER_EMAIL = 'sender@example.test';
delete process.env.ORIGIN_AUTH_SECRET;
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

/* ---- the stand-in network: the opt-out tables, the key row, the mail provider; every other request is a stray ---- */
const KEY_HEX = 'a1'.repeat(32);
const fingerprintOf = (email: string) => createHmac('sha256', Buffer.from(KEY_HEX, 'hex')).update(email.trim().toLowerCase()).digest('hex');
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const world = {
  saveFails: false,
  order: [] as string[],                                   // 'save' and 'labels', in the order they happened
  writes: [] as { method: string; fp: string }[],          // every write to the opt-out list
  mails: [] as { headers?: Record<string, string>; htmlContent?: string; to?: { email: string }[] }[],
};
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.host === 'api.brevo.com') { world.mails.push(JSON.parse(await req.text())); return json(201, { messageId: 'stand-in' }); }
  if (url.origin !== SUPABASE) throw new Error(`stray request ${req.method} ${req.url}`);
  const table = url.pathname.replace('/rest/v1/', '');
  const object = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object');
  if (table.endsWith('email_optout_key')) { const row = { key: '\\x' + KEY_HEX }; return json(200, object ? row : [row]); }
  if (table.endsWith('email_optouts')) {
    if (req.method === 'GET') return json(200, []);
    const sent = req.method === 'POST' ? (JSON.parse(await req.text()) as { fingerprint: string } | { fingerprint: string }[]) : null;
    const fp = sent ? (Array.isArray(sent) ? sent[0] : sent).fingerprint : (url.searchParams.get('fingerprint') ?? '').replace(/^eq\./, '');
    world.order.push('save'); world.writes.push({ method: req.method, fp });
    return world.saveFails ? json(500, { message: 'stand-in write failure' }) : new Response(null, { status: req.method === 'POST' ? 201 : 204 });
  }
  return req.method === 'GET' ? json(200, []) : new Response(null, { status: 201 });
}) as typeof fetch;

const { unsubLang, unsubWords, SHIPPED } = await import('../lib/unsubscribeCopy.ts');
const { __labelsTestSeam } = await import('../lib/labelsServer.ts');
const { _resetApiHealthQueue } = await import('../lib/apiHealth.ts');
const { unsubscribeUrl } = await import('../lib/emailOptOut.ts');
const { emailCopy } = await import('../lib/emailCopy.ts');
const { sendWelcomeEmail, sendProWaitingEmail } = await import('../lib/email.ts');
const route = await import('../app/api/email/unsubscribe/route.ts') as unknown as { GET: (r: NextRequest) => Promise<Response>; POST: (r: NextRequest) => Promise<Response> };
after(() => { _resetApiHealthQueue(); __labelsTestSeam(); globalThis.fetch = realFetch; });

/* ---- the stand-in label table: English rows are always there; `own` are the rows of the asked language; 'down' answers an error; 'hang' never answers ---- */
type Mode = 'ok' | 'down' | 'hang';
type Q = { select: () => Q; order: () => Q; in: (col: string, vals: string[]) => Q; range: () => Promise<unknown> };
function labelsAdmin(mode: Mode, own: Record<string, Record<string, string>> = {}) {
  return () => {
    let locale = '';
    const q: Q = {
      select: () => q, order: () => q,
      in: (_col, vals) => { locale = vals[0]; return q; },
      range: async () => {
        world.order.push('labels');
        if (mode === 'hang') return new Promise(() => { /* never answers */ });
        if (mode === 'down') return { data: null, error: { message: 'stand-in label failure' }, count: null };
        const rows = [...(locale === 'en' ? [['NAV_SIGN_IN', 'Sign in']] : []), ...Object.entries(own[locale] ?? {})].map(([key, value]) => ({ key, value }));
        return { data: rows, error: null, count: rows.length };
      },
    };
    return { from: () => q } as never;
  };
}
const setLabelWorld = (mode: Mode, own: Record<string, Record<string, string>> = {}) => __labelsTestSeam(labelsAdmin(mode, own));
beforeEach(() => { world.saveFails = false; world.order = []; world.writes = []; world.mails = []; _resetApiHealthQueue(); setLabelWorld('down'); });

const LANGS = ['en', 'ko', 'zh', 'ru'] as const;
type Lang = (typeof LANGS)[number];
type Key = keyof typeof SHIPPED['en'];
const KEYS = Object.keys(SHIPPED.en) as Key[];

/* ───────────── A: the language and the shipped words ───────────── */
test('unsubscribePage3778 A1. unsubLang: only ko, zh and ru pass; everything else reads English', () => {
  for (const ok of ['ko', 'zh', 'ru'] as const) assert.equal(unsubLang(ok), ok, `${ok} did not pass`);
  assert.equal(unsubLang('en'), 'en', 'CONTROL: en is en');
  for (const other of ['KO', 'Ko', 'zh-CN', 'ru ', ' ko', 'de', 'ar', 'pt-BR', '', 'ko"><script>', '../ko', null, undefined]) {
    assert.equal(unsubLang(other as string | null | undefined), 'en', `${JSON.stringify(other)} did not read English`);
  }
});

test('unsubscribePage3778 A2. the shipped words: four languages with the same sixteen keys, and six words pinned by their text', () => {
  assert.equal(KEYS.length, 16, 'CONTROL: the English table has sixteen keys');
  for (const lang of LANGS) assert.deepEqual(Object.keys(SHIPPED[lang]).sort(), [...KEYS].sort(), `${lang} has other keys than English`);
  for (const lang of ['ko', 'zh', 'ru'] as const) for (const key of KEYS) assert.notEqual(SHIPPED[lang][key], SHIPPED.en[key], `${lang} ${key} is still the English sentence`);
  assert.equal(SHIPPED.en.EMAIL_UNSUB_DONE_TITLE, 'You are unsubscribed');
  assert.equal(SHIPPED.ko.EMAIL_UNSUB_BUTTON, '수신 해지');
  assert.equal(SHIPPED.zh.EMAIL_UNSUB_ASK_TITLE, '要退订产品邮件吗？');
  assert.equal(SHIPPED.ru.EMAIL_UNSUB_BUTTON_AGAIN, 'Подписаться снова');
  assert.equal(SHIPPED.ko.EMAIL_UNSUB_FAILED_TITLE, '저장하지 못했습니다');
  assert.equal(SHIPPED.ru.EMAIL_UNSUB_TOO_MANY_TITLE, 'Слишком много попыток');
});

/* ───────────── B: unsubWords ───────────── */
test('unsubscribePage3778 B1. a label table that cannot be read: every key is the shipped word of that language', async () => {
  for (const lang of LANGS) {
    setLabelWorld('down');
    const w = await unsubWords(lang);
    for (const key of KEYS) assert.equal(w(key), SHIPPED[lang][key], `${lang} ${key}`);
  }
});

test('unsubscribePage3778 B2. a label table slower than the wait: the shipped words, and the call comes back', { timeout: 20_000 }, async () => {
  for (const lang of LANGS) {
    setLabelWorld('hang');
    const w = await unsubWords(lang, 20);   // a never-answering read: only the wait ends it
    for (const key of KEYS) assert.equal(w(key), SHIPPED[lang][key], `${lang} ${key}`);
  }
});

test('unsubscribePage3778 B3. a non-empty label row for that language wins; a blank or empty row does not; other keys stay shipped', async () => {
  setLabelWorld('ok', { ko: { EMAIL_UNSUB_BUTTON: 'EDITED-BUTTON', EMAIL_UNSUB_DONE_TITLE: '   ', EMAIL_UNSUB_ASK_TITLE: '' } });
  const w = await unsubWords('ko');
  assert.equal(w('EMAIL_UNSUB_BUTTON'), 'EDITED-BUTTON', 'the label row did not win');
  assert.equal(w('EMAIL_UNSUB_DONE_TITLE'), SHIPPED.ko.EMAIL_UNSUB_DONE_TITLE, 'a blank row replaced the shipped word');
  assert.equal(w('EMAIL_UNSUB_ASK_TITLE'), SHIPPED.ko.EMAIL_UNSUB_ASK_TITLE, 'an empty row replaced the shipped word');
  assert.equal(w('EMAIL_UNSUB_BAD_TITLE'), SHIPPED.ko.EMAIL_UNSUB_BAD_TITLE, 'a key with no row is not the shipped word');
});

test('unsubscribePage3778 B4. the output is escaped: a label row with markup is shown as text', async () => {
  setLabelWorld('ok', { ru: { EMAIL_UNSUB_BUTTON: `<b onclick="x()">Tom & 'Jerry'</b>` } });
  const w = await unsubWords('ru');
  assert.equal(w('EMAIL_UNSUB_BUTTON'), '&lt;b onclick=&quot;x()&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/b&gt;');
});

test('unsubscribePage3778 B5. {settings} takes the link as given, not escaped; an unknown {name} stays as written', async () => {
  setLabelWorld('down');
  const w = await unsubWords('en');
  const link = '<a href="/settings">Settings</a>';
  assert.equal(w('EMAIL_UNSUB_BAD_BODY', { settings: link }), 'Open the link in our email again, or turn product emails off in <a href="/settings">Settings</a>.');
  assert.equal(w('EMAIL_UNSUB_BAD_BODY', { other: 'x' }), 'Open the link in our email again, or turn product emails off in {settings}.');
  assert.equal(w('EMAIL_UNSUB_BAD_BODY'), 'Open the link in our email again, or turn product emails off in {settings}.', 'CONTROL: no html argument leaves the braces');
});

/* ───────────── C: the link and the mails ───────────── */
test('unsubscribePage3778 C1. unsubscribeUrl adds &l= only for ko, zh and ru', async () => {
  const fp = fingerprintOf('reader@example.test');
  const env = { NEXT_PUBLIC_APP_URL: 'https://app.example.test/' };
  for (const l of ['ko', 'zh', 'ru'] as const) assert.equal(await unsubscribeUrl('reader@example.test', env, l), `https://app.example.test/api/email/unsubscribe?f=${fp}&l=${l}`, l);
  for (const other of ['en', 'de', 'ar', 'KO', '', null, undefined]) assert.equal(await unsubscribeUrl('reader@example.test', env, other), `https://app.example.test/api/email/unsubscribe?f=${fp}`, `${JSON.stringify(other)} gave a language`);
  assert.equal(await unsubscribeUrl('reader@example.test', env), `https://app.example.test/api/email/unsubscribe?f=${fp}`, 'CONTROL: no third argument is the old link');
  assert.equal(await unsubscribeUrl('  Reader@Example.TEST ', env, 'ko'), `https://app.example.test/api/email/unsubscribe?f=${fp}&l=ko`, 'the address was not lowercased and trimmed before the fingerprint');
});

test('unsubscribePage3778 C2. emailCopy carries the language it speaks', async () => {
  for (const l of ['ko', 'zh', 'ru', 'en'] as const) assert.equal((await emailCopy(l)).locale, l, l);
  for (const other of ['ar', 'tr', null, undefined]) assert.equal((await emailCopy(other as never)).locale, 'en', `${JSON.stringify(other)} is not an offered language`);
});

test('unsubscribePage3778 C3. the welcome mail and the second kind of mail carry the language in the header and in the footer link', async () => {
  const fp = fingerprintOf('reader@example.test');
  const linkOf = (l: string) => `https://app.example.test/api/email/unsubscribe?f=${fp}${l}`;
  for (const [loc, suffix] of [['ko', '&l=ko'], ['zh', '&l=zh'], ['ru', '&l=ru'], ['en', '']] as const) {
    world.mails = [];
    assert.equal(await sendWelcomeEmail({ to: 'Reader@Example.test', locale: loc }), true, `CONTROL: the welcome mail (${loc}) was not accepted`);
    assert.equal(world.mails.length, 1, `CONTROL: one mail for ${loc}`);
    assert.equal(world.mails[0].headers?.['List-Unsubscribe'], `<${linkOf(suffix)}>`, `welcome ${loc}: the header`);
    assert.ok((world.mails[0].htmlContent ?? '').includes(`href="${linkOf(suffix)}"`), `welcome ${loc}: the footer link`);
    world.mails = [];
    assert.equal(await sendProWaitingEmail({ to: 'Reader@Example.test', why: 'no_account', locale: loc }), true, `CONTROL: the second kind (${loc}) was not accepted`);
    assert.equal(world.mails[0].headers?.['List-Unsubscribe'], `<${linkOf(suffix)}>`, `second kind ${loc}: the header`);
    assert.ok((world.mails[0].htmlContent ?? '').includes(`href="${linkOf(suffix)}"`), `second kind ${loc}: the footer link`);
  }
});

/* ───────────── D: the route ───────────── */
const FP = 'ab'.repeat(32);
let ipSeq = 0;
const nextIp = () => `203.0.113.${(ipSeq++ % 250) + 1}`;
const call = (method: 'GET' | 'POST', query: string, ip = nextIp()) => route[method](new NextRequest(`http://localhost/api/email/unsubscribe?${query}`, { method, headers: { 'cf-connecting-ip': ip } }));
const textOf = async (r: Response) => r.text();
const tail = (l: Lang) => (l === 'en' ? '' : `&l=${l}`);

test('unsubscribePage3778 D1. GET: <html lang>, the words and the form action in each language', async () => {
  const asked: Record<Lang, string> = { en: '', ko: '&l=ko', zh: '&l=zh', ru: '&l=ru' };
  for (const lang of LANGS) {
    const r = await call('GET', `f=${FP}${asked[lang]}`); const html = await textOf(r);
    assert.equal(r.status, 200, lang);
    assert.ok(html.startsWith(`<!doctype html><html lang="${lang}">`), `${lang}: the page says another language: ${html.slice(0, 60)}`);
    assert.ok(html.includes(`<title>${SHIPPED[lang].EMAIL_UNSUB_PAGE_TITLE}</title>`), `${lang}: the title`);
    assert.ok(html.includes(`<h1>${SHIPPED[lang].EMAIL_UNSUB_ASK_TITLE}</h1><p>${SHIPPED[lang].EMAIL_UNSUB_ASK_BODY}</p>`), `${lang}: the question`);
    assert.ok(html.includes(`<form method="post" action="/api/email/unsubscribe?f=${FP}${tail(lang)}"><button type="submit">${SHIPPED[lang].EMAIL_UNSUB_BUTTON}</button></form>`), `${lang}: the form`);
    assert.ok(!html.includes('resubscribe'), `${lang}: the first form asks to subscribe again`);
  }
  const ko = await call('GET', `f=${FP}&l=ko`);
  assert.equal(ko.headers.get('cache-control'), 'no-store'); assert.equal(ko.headers.get('x-robots-tag'), 'noindex'); assert.match(ko.headers.get('content-type') ?? '', /^text\/html; charset=utf-8/);
  assert.ok((await textOf(await call('GET', `f=${FP}&l=ko`))).includes('제품 이메일 수신을 해지할까요?'), 'the Korean question is not the Korean text');
});

test('unsubscribePage3778 D2. GET with no l, an unknown l, KO or injected text reads English and carries no l', async () => {
  for (const l of ['', '&l=de', '&l=KO', '&l=ar', '&l=', `&l=${encodeURIComponent('ko"><script>alert(1)</script>')}`]) {
    const html = await textOf(await call('GET', `f=${FP}${l}`));
    assert.ok(html.startsWith('<!doctype html><html lang="en">'), `${JSON.stringify(l)}: not English`);
    assert.ok(html.includes(`action="/api/email/unsubscribe?f=${FP}"`), `${JSON.stringify(l)}: the action carries a language`);
    assert.ok(html.includes('<h1>Unsubscribe from product emails?</h1>'), `${JSON.stringify(l)}: the words are not English`);
    assert.ok(!html.includes('<script>'), `${JSON.stringify(l)}: the text was written into the page`);
  }
});

test('unsubscribePage3778 D3. GET never changes the choice; an invalid link is a page with the Settings link, status 200', async () => {
  for (const q of [`f=${FP}`, `f=${FP}&l=ru`, `f=${FP}&resubscribe=1`, 'f=nope', '']) await call('GET', q);
  assert.deepEqual(world.writes, [], 'a GET wrote to the opt-out list');
  const bad = await call('GET', 'f=nope&l=ko'); const html = await textOf(bad);
  assert.equal(bad.status, 200);
  assert.ok(html.startsWith('<!doctype html><html lang="ko">'));
  assert.ok(html.includes(`<h1>이 링크는 유효하지 않습니다</h1>`), 'the Korean "not valid" title');
  assert.ok(html.includes('<a href="/settings">설정</a>'), 'the Settings link in Korean');
  assert.ok(!html.includes('<form'), 'a page for a bad link has a form');
  const badEn = await textOf(await call('GET', 'f=AB'.concat('ab'.repeat(31))));   // upper case is not a fingerprint
  assert.ok(badEn.includes('<h1>This link is not valid</h1>') && badEn.includes('<a href="/settings">Settings</a>'), 'an upper-case link is not refused');
});

test('unsubscribePage3778 D4. POST saves, says so in the language, and the form to subscribe again keeps f, resubscribe and l', async () => {
  for (const lang of LANGS) {
    world.writes = [];
    const r = await call('POST', `f=${FP}${tail(lang)}`); const html = await textOf(r);
    assert.equal(r.status, 200, lang);
    assert.deepEqual(world.writes, [{ method: 'POST', fp: FP }], `${lang}: the save`);
    assert.ok(html.startsWith(`<!doctype html><html lang="${lang}">`), `${lang}: lang`);
    assert.ok(html.includes(`<h1>${SHIPPED[lang].EMAIL_UNSUB_DONE_TITLE}</h1><p>${SHIPPED[lang].EMAIL_UNSUB_DONE_BODY}</p>`), `${lang}: the answer`);
    assert.ok(html.includes(`<form method="post" action="/api/email/unsubscribe?f=${FP}&resubscribe=1${tail(lang)}"><button type="submit">${SHIPPED[lang].EMAIL_UNSUB_BUTTON_AGAIN}</button></form>`), `${lang}: the way back`);
  }
});

test('unsubscribePage3778 D5. POST with resubscribe=1 removes the choice, says so in the language, and has no form', async () => {
  for (const lang of LANGS) {
    world.writes = [];
    const r = await call('POST', `f=${FP}&resubscribe=1${tail(lang)}`); const html = await textOf(r);
    assert.equal(r.status, 200, lang);
    assert.deepEqual(world.writes, [{ method: 'DELETE', fp: FP }], `${lang}: the removal`);
    assert.ok(html.includes(`<h1>${SHIPPED[lang].EMAIL_UNSUB_AGAIN_TITLE}</h1><p>${SHIPPED[lang].EMAIL_UNSUB_AGAIN_BODY}</p>`), `${lang}: the answer`);
    assert.ok(!html.includes('<form'), `${lang}: a form after subscribing again`);
  }
  assert.ok((await textOf(await call('POST', `f=${FP}&resubscribe=1&l=ko`))).includes('다시 구독되었습니다'), 'the Korean answer is not the Korean text');
});

test('unsubscribePage3778 D6. a POST that cannot be saved is 503 and says so in the language; the form keeps f, l and (for a resubscribe) resubscribe', async () => {
  world.saveFails = true;
  for (const lang of LANGS) {
    const a = await call('POST', `f=${FP}${tail(lang)}`); const htmlA = await textOf(a);
    assert.equal(a.status, 503, `${lang}: unsubscribe`);
    assert.ok(htmlA.includes(`<h1>${SHIPPED[lang].EMAIL_UNSUB_FAILED_TITLE}</h1><p>${SHIPPED[lang].EMAIL_UNSUB_FAILED_BODY}</p>`), `${lang}: the answer`);
    assert.ok(htmlA.includes(`action="/api/email/unsubscribe?f=${FP}${tail(lang)}"><button type="submit">${SHIPPED[lang].EMAIL_UNSUB_BUTTON}</button>`), `${lang}: the form`);
    const b = await call('POST', `f=${FP}&resubscribe=1${tail(lang)}`); const htmlB = await textOf(b);
    assert.equal(b.status, 503, `${lang}: resubscribe`);
    assert.ok(htmlB.includes(`action="/api/email/unsubscribe?f=${FP}&resubscribe=1${tail(lang)}"><button type="submit">${SHIPPED[lang].EMAIL_UNSUB_BUTTON_AGAIN}</button>`), `${lang}: the form of a resubscribe`);
  }
});

test('unsubscribePage3778 D7. a POST with a link that is not a fingerprint is 400, writes nothing, and answers in the language', async () => {
  for (const f of ['nope', 'AB'.repeat(32), 'ab'.repeat(31), '']) {
    const r = await call('POST', `f=${f}&l=ru`); const html = await textOf(r);
    assert.equal(r.status, 400, JSON.stringify(f));
    assert.ok(html.startsWith('<!doctype html><html lang="ru">'), `${JSON.stringify(f)}: lang`);
    assert.ok(html.includes(`<h1>${SHIPPED.ru.EMAIL_UNSUB_BAD_TITLE}</h1>`), `${JSON.stringify(f)}: the answer`);
  }
  assert.equal((await call('POST', '')).status, 400, 'no f at all');
  assert.deepEqual(world.writes, [], 'a bad link wrote to the opt-out list');
});

test('unsubscribePage3778 D8. past 30 in a minute from one address: 429 for the 31st, no write, the form keeps resubscribe and l', async () => {
  const ip = '198.51.100.7';
  for (let i = 0; i < 30; i++) assert.equal((await call('POST', `f=${FP}&resubscribe=1&l=ru`, ip)).status, 200, `request ${i + 1}`);
  assert.equal(world.writes.length, 30, 'CONTROL: thirty writes so far');
  const r = await call('POST', `f=${FP}&resubscribe=1&l=ru`, ip); const html = await textOf(r);
  assert.equal(r.status, 429);
  assert.equal(world.writes.length, 30, 'the 31st request wrote');
  assert.ok(html.startsWith('<!doctype html><html lang="ru">'));
  assert.ok(html.includes(`<h1>${SHIPPED.ru.EMAIL_UNSUB_TOO_MANY_TITLE}</h1><p>${SHIPPED.ru.EMAIL_UNSUB_TOO_MANY_BODY}</p>`), 'the answer');
  assert.ok(html.includes(`action="/api/email/unsubscribe?f=${FP}&resubscribe=1&l=ru"><button type="submit">${SHIPPED.ru.EMAIL_UNSUB_BUTTON_AGAIN}</button>`), 'the form');
  assert.equal((await call('POST', `f=${FP}`, '198.51.100.8')).status, 200, 'CONTROL: another address is not limited');
});

test('unsubscribePage3778 D9. a POST saves the choice before any word is read', async () => {
  setLabelWorld('ok', { ko: { EMAIL_UNSUB_DONE_TITLE: 'x' } });
  const r = await call('POST', `f=${FP}&l=ko`); await textOf(r);
  assert.equal(r.status, 200);
  assert.ok(world.order.includes('labels'), 'CONTROL: the label table was read at all');
  assert.equal(world.order[0], 'save', `the first event was ${world.order[0]}: ${JSON.stringify(world.order)}`);
  assert.ok(world.order.indexOf('save') < world.order.indexOf('labels'), JSON.stringify(world.order));
});

test('unsubscribePage3778 D10. a label table that never answers: the choice is saved, the page is 200 with the shipped words', { timeout: 20_000 }, async () => {
  setLabelWorld('hang');
  const r = await call('POST', `f=${FP}&l=ko`); const html = await textOf(r);
  assert.equal(r.status, 200);
  assert.deepEqual(world.writes, [{ method: 'POST', fp: FP }], 'the save waited for the label table');
  assert.ok(html.includes(`<h1>${SHIPPED.ko.EMAIL_UNSUB_DONE_TITLE}</h1>`), 'the page is not the shipped Korean');
});

test('unsubscribePage3778 D11. an edited label row shows on the page; the rest stays shipped', async () => {
  setLabelWorld('ok', { ko: { EMAIL_UNSUB_DONE_TITLE: 'EDITED-TITLE' } });
  const html = await textOf(await call('POST', `f=${FP}&l=ko`));
  assert.ok(html.includes('<h1>EDITED-TITLE</h1>'), 'the edited row is not shown');
  assert.ok(html.includes(`<p>${SHIPPED.ko.EMAIL_UNSUB_DONE_BODY}</p>`), 'the rest is not the shipped Korean');
});
