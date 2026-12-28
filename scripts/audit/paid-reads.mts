/* PAID AI READS FOR THE STRATEGY AUDIT (PM's plan, 2026-12-28). A read makes exactly one outgoing AI request, so only that request travels:
 *
 *   record  <bodiesDir> <outDir>     (or: watch, which takes each new slot file as it appears until a file DONE)
 *                                    LAPTOP, no AI key. Each request body QA caught is played into the real read handler (app/api/grok/route.ts) with the
 *                                    clock frozen at the body's own time and the database stubbed (one Pro test user, nothing read or written anywhere).
 *                                    Every market read is fetched for real and saved; the one outgoing AI request is caught and answered with a failure.
 *                                    Writes <outDir>/bundle.json (private, never committed).
 *   pack    <bundle.json> <runnerPub.pem> <dir>
 *                                    Only slot, mode, language, body time and the caught AI request, sealed to the runner's public key as ONE file named
 *                                    by its own SHA-256 (nothing about coins, strategies or results).
 *   keygen  <prefix>                 RUNNER: its own key pair; prints only the public key.
 *   send    <file.enc> <runner.key> <answerPub.pem> <outDir> [--dry] [--stop-at <epoch ms>]
 *                                    RUNNER. Every request is checked before the first call (model, output limit, tools, URL, at most 100 slots). Then each
 *                                    is sent as caught; the raw answer, status, usage and send time are kept. The cost comes from the app's own price
 *                                    function on the returned usage. Fail closed: before each call its worst case is reserved and a call that could pass
 *                                    the cap is not made; an answer without a price, or a call that failed in transit, is charged at its worst case.
 *                                    Grok cap $4.50. Quick slots are also answered by Claude Haiku 5.5 through the app's callClaude, cap $0.25, own counter;
 *                                    a Haiku failure never stops Grok. --dry: the checks and counts only, no key, no AI call. Output: answers.enc, sealed
 *                                    to the answer key.
 *   finish  <bundle.json> <answers.enc> <answer.key> <out.json> [--haiku]
 *                                    LAPTOP. The handler runs again on the saved market answers and gets the saved AI answer: the request it makes must
 *                                    equal the one sent. Parsing, result checks and refusals then happen as for a customer. A second, different AI request
 *                                    (the verdict asked again) is not answered: the slot is marked "asked again". --haiku replays Haiku's answers instead
 *                                    (its own process, so the engine choice is read fresh).
 *
 * THE PUBLIC LOG CARRIES ONLY COUNTS, COSTS AND MINUTES: the handler's own console lines are silenced; `say` is the only output. */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, renameSync, existsSync } from 'node:fs';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import path from 'node:path';

const [cmd, ...args] = process.argv.slice(2);
const dry = args.includes('--dry');
const haikuPass = args.includes('--haiku');
const CAP_GROK_USD = 4.5, CAP_HAIKU_USD = 0.25, MAX_SLOTS = 100, MAX_BODY_CHARS = 200_000;
const okLimit = (v: unknown, cap: number) => Number.isInteger(v) && (v as number) > 0 && (v as number) <= cap;
const GROK_MODEL = 'grok-4.3', HAIKU_MODEL = 'claude-haiku-5-5';
const URL_FOR = { quick: 'https://api.x.ai/v1/chat/completions', deep: 'https://api.x.ai/v1/responses' } as const;

const say = console.log.bind(console);
for (const k of ['log', 'info', 'warn', 'error', 'debug'] as const) (console as unknown as Record<string, () => void>)[k] = () => {};

/* ---------- sealing: 4 bytes of header length, the header (the AES key wrapped with RSA-OAEP SHA-256, iv, tag), then AES-256-GCM of the gzipped text ---------- */
function seal(plain: Buffer, pubPem: string): Buffer {
  const key = crypto.randomBytes(32), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(zlib.gzipSync(plain, { level: 9 })), c.final()]), tag = c.getAuthTag();
  const wrapped = crypto.publicEncrypt({ key: pubPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key);
  const head = Buffer.from(JSON.stringify({ v: 2, key: wrapped.toString('base64'), iv: iv.toString('base64'), tag: tag.toString('base64') }));
  const len = Buffer.alloc(4); len.writeUInt32BE(head.length);
  return Buffer.concat([len, head, body]);
}
function unseal(sealed: Buffer, privPem: string): Buffer {
  const hl = sealed.readUInt32BE(0);
  const e = JSON.parse(sealed.subarray(4, 4 + hl).toString('utf8')) as { key: string; iv: string; tag: string };
  const key = crypto.privateDecrypt({ key: privPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(e.key, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(e.iv, 'base64'));
  d.setAuthTag(Buffer.from(e.tag, 'base64'));
  return zlib.gunzipSync(Buffer.concat([d.update(sealed.subarray(4 + hl)), d.final()]));
}
const sha256 = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');

if (cmd === 'keygen') {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  writeFileSync(`${args[0]}.key`, privateKey, { mode: 0o600 });
  writeFileSync(`${args[0]}.pub.pem`, publicKey);
  say(publicKey.trim());
  process.exit(0);
}

type Mode = 'quick' | 'deep';
type Rec = { url: string; status: number; body: string; error?: string };
type BundleSlot = { slot: number; mode: Mode; locale: string; recordedAtMs: number; minutesLate: number; dropped: boolean; body: unknown; ai: { url: string; body: string } | null; aiCalls: number; responses: Rec[]; handlerStatus: number };
type Packed = { slot: number; mode: Mode; locale: string; recordedAtMs: number; url: string; body: string };
type Sent = { slot: number; engine: 'grok' | 'haiku'; sentAtMs: number; request: string; status: number; raw: string; usage: unknown; costUsd: number; priced: boolean; failed?: string };

if (cmd === 'pack') {
  const b = JSON.parse(readFileSync(args[0], 'utf8')) as { slots: BundleSlot[] };
  const slots: Packed[] = b.slots.filter(s => !s.dropped && s.ai && s.aiCalls === 1).map(s => ({ slot: s.slot, mode: s.mode, locale: s.locale, recordedAtMs: s.recordedAtMs, url: s.ai!.url, body: s.ai!.body }));
  const sealed = seal(Buffer.from(JSON.stringify({ v: 3, slots })), readFileSync(args[1], 'utf8'));
  mkdirSync(args[2], { recursive: true });
  const file = path.join(args[2], `paid-reads-${sha256(sealed)}.enc`);
  writeFileSync(file, sealed);
  say(`${slots.length} of ${b.slots.length} slots packed (${b.slots.length - slots.length} left out: dropped, no AI request or more than one), ${(sealed.length / 1e6).toFixed(2)} MB -> ${file}`);
  process.exit(0);
}
if (!['record', 'watch', 'send', 'finish'].includes(cmd)) { say('usage: record | watch | pack | keygen | send | finish'); process.exit(2); }

/* ---------- the handler's world: a stub database, a frozen clock (record and finish), every fetch through here ---------- */
const STUB_DB = 'https://stub-db.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = STUB_DB;           // never a real database, whatever the environment holds
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'stub-anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'stub-service';
if (cmd === 'record' || cmd === 'watch' || cmd === 'finish' || dry) { delete process.env.GROK_API_KEY; delete process.env.ANTHROPIC_API_KEY; }
if (cmd === 'record' || cmd === 'watch' || cmd === 'finish') process.env.GROK_API_KEY = 'no-key-on-this-run';
if (cmd === 'finish' && haikuPass) process.env.ANTHROPIC_API_KEY = 'no-key-on-this-run';
const USER = '00000000-0000-4000-8000-0000000000aa';
const FLAGS = { grok: true, telegram: true, signups: true, structure_alerts: false };
const ENGINES = cmd === 'finish' && haikuPass ? { quick: HAIKU_MODEL } : {};

const RealDate = Date;
let frozen = RealDate.now();
if (cmd !== 'send') {
  class FrozenDate extends RealDate {
    constructor(...a: unknown[]) { if (a.length === 0) super(frozen); else super(...(a as [number])); }
    static now() { return frozen; }
  }
  (globalThis as { Date: DateConstructor }).Date = FrozenDate as unknown as DateConstructor;
}

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
function dbStub(u: URL, init: RequestInit | undefined): Response {
  const method = (init?.method ?? 'GET').toUpperCase();
  if (u.pathname.startsWith('/auth/v1/user')) return json({ id: USER, aud: 'authenticated', role: 'authenticated', email: '', app_metadata: {}, user_metadata: {} });
  if (u.pathname.startsWith('/rest/v1/rpc/')) return json((u.pathname.split('/').pop() ?? '').startsWith('refund') ? true : 1);
  if (method !== 'GET' && method !== 'HEAD') return new Response('', { status: 201 });
  const table = decodeURIComponent(u.pathname.replace('/rest/v1/', ''));
  let rows: unknown[] = [];
  if (table.endsWith('user_subscriptions')) rows = [{ role: 'pro', trial_ends_at: null, current_period_end: '2099-12-31T00:00:00Z' }];
  else if (table.endsWith('app_config')) rows = [{ value: u.search.includes('ai_engines') ? ENGINES : FLAGS }];
  else if (table.endsWith('user_status')) rows = [{ banned: false }];
  const accept = new Headers(init?.headers).get('accept') ?? '';
  if (accept.includes('vnd.pgrst.object')) return rows.length ? json(rows[0]) : json({ code: 'PGRST116', message: 'no rows' }, 406);
  return new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json', 'content-range': `0-${Math.max(0, rows.length - 1)}/${rows.length}` } });
}
const isAiHost = (h: string) => h === 'api.x.ai' || h === 'api.anthropic.com';
const bodyText = async (input: RequestInfo | URL, init?: RequestInit) => typeof init?.body === 'string' ? init.body : input instanceof Request ? await input.clone().text() : init?.body ? await new Response(init.body).text() : '';

/* per-run state the fetch hook reads */
let saved: Rec[] = [];                                   // record: market answers
let queue = new Map<string, Rec[]>();                    // finish: market answers by URL, in order
let aiSeen: { url: string; body: string }[] = [];        // every AI request the handler made this slot
let aiReply: ((n: number, req: { url: string; body: string }) => Response) | null = null;   // finish: how to answer the n-th AI request
let sendCapture: { request: string; status: number; raw: string } | null = null;           // send: the Haiku request and raw answer
let anthropicRequests = 0;                               // send: Anthropic requests for the current slot (one at most: the SDK's retry is refused)
const realFetch = globalThis.fetch;

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const u = new URL(url);
  if (u.origin === STUB_DB) return dbStub(u, init);
  if (isAiHost(u.hostname)) {
    const req = { url, body: await bodyText(input, init) };
    aiSeen.push(req);
    if (cmd === 'record' || cmd === 'watch' || dry) return json({ error: 'not sent on this run' }, 503);
    if (cmd === 'finish') return aiReply ? aiReply(aiSeen.length, req) : json({ error: 'no answer' }, 503);
    /* send: only the app's callClaude goes through here; the checked Grok requests are sent with realFetch directly */
    if (u.hostname !== 'api.anthropic.com') throw new TypeError('refused: only the checked Grok requests leave this run');
    if (++anthropicRequests > 1) throw new TypeError('refused: one Haiku request per slot, no retry');   // a retry would be a second billed call outside the reservation
    const r = await realFetch(input, init);
    sendCapture = { request: req.body, status: r.status, raw: await r.clone().text() };
    return r;
  }
  if (cmd === 'send') throw new TypeError('refused: nothing but the AI hosts on the runner');
  if (cmd === 'record' || cmd === 'watch') {
    try {
      const r = await realFetch(input, init);
      const text = await r.text();
      saved.push({ url, status: r.status, body: text });
      return new Response(text, { status: r.status, headers: { 'content-type': r.headers.get('content-type') ?? 'application/json' } });
    } catch (e) {
      saved.push({ url, status: 0, body: '', error: e instanceof Error ? e.name : 'error' });
      throw e;
    }
  }
  const rec = queue.get(url)?.shift();
  if (!rec) throw new TypeError('fetch failed: not recorded');
  if (rec.status === 0) throw new TypeError('fetch failed: failed when recorded');
  return new Response(rec.body, { status: rec.status, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;

async function runHandler(body: unknown): Promise<{ status: number; answer: unknown }> {
  const { NextRequest } = await import('next/server');
  const { POST } = await import('../../app/api/grok/route.ts');
  const req = new NextRequest('http://localhost/api/grok', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer stub-token' }, body: JSON.stringify(body) });
  const res = await POST(req);
  let answer: unknown = null;
  try { answer = await res.json(); } catch { answer = null; }
  return { status: res.status, answer };
}

/* ---------------- RECORD ---------------- */
/* RECORD takes every slot file in the folder once; WATCH takes each new one as it appears (QA writes slot-NNN.json.tmp and renames it, so a slot-*.json is
   whole; *.tmp is ignored) until QA writes an empty file DONE there. Either way a body reached more than 10 minutes after its catch is kept, marked
   dropped, and not played (it would read today's markets for an older body). The bundle is rewritten after every slot (temporary file, then renamed). */
if (cmd === 'record' || cmd === 'watch') {
  const [dir, out] = args;
  const slots: BundleSlot[] = [];
  const seen = new Set<string>();
  mkdirSync(out, { recursive: true });
  const keepBundle = () => { const f = path.join(out, 'bundle.json'); writeFileSync(`${f}.tmp`, JSON.stringify({ v: 3, slots })); renameSync(`${f}.tmp`, f); };
  const take = async (f: string) => {
    seen.add(f);
    const s = JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as { slot: number; recordedAtMs: number; body: { type?: string; locale?: string } };
    const late = (RealDate.now() - s.recordedAtMs) / 60_000;
    const mode: Mode = s.body.type === 'deep' ? 'deep' : 'quick';
    if (late > 10) {
      slots.push({ slot: s.slot, mode, locale: s.body.locale ?? 'en', recordedAtMs: s.recordedAtMs, minutesLate: Math.round(late * 10) / 10, dropped: true, body: s.body, ai: null, aiCalls: 0, responses: [], handlerStatus: 0 });
      say(`slot ${s.slot}: ${late.toFixed(1)} min after the body, DROPPED (not played)`);
    } else {
      frozen = s.recordedAtMs; saved = []; aiSeen = [];
      const r = await runHandler(s.body);
      slots.push({ slot: s.slot, mode, locale: s.body.locale ?? 'en', recordedAtMs: s.recordedAtMs, minutesLate: Math.round(late * 10) / 10, dropped: false, body: s.body, ai: aiSeen[0] ?? null, aiCalls: aiSeen.length, responses: saved, handlerStatus: r.status });
      const failed = saved.filter(x => x.status === 0 || x.status >= 400).length;
      say(`slot ${s.slot}: ${saved.length} market reads (${failed} failed), ${aiSeen.length} AI request(s), ${late.toFixed(1)} min after the body`);
    }
    slots.sort((x, y) => x.slot - y.slot);
    keepBundle();
  };
  const fresh = () => readdirSync(dir).filter(f => /^slot-\d+\.json$/.test(f) && !seen.has(f)).sort();
  if (cmd === 'record') { for (const f of fresh()) await take(f); }
  else {
    say(`watching ${dir} (an empty file DONE there ends the watch)`);
    for (;;) {
      const next = fresh();
      for (const f of next) await take(f);
      if (!next.length && existsSync(path.join(dir, 'DONE'))) { for (const f of fresh()) await take(f); break; }
      if (!next.length) await new Promise(res => setTimeout(res, 2000));
    }
  }
  keepBundle();
  say(`bundle: ${slots.length} slots (${slots.filter(x => x.dropped).length} dropped) -> ${path.join(out, 'bundle.json')}`);
  process.exit(0);
}

/* ---------------- SEND (runner) ---------------- */
if (cmd === 'send') {
  const [encFile, runnerKey, answerPub, outDir] = args;
  const { readOutputCap } = await import('../../lib/grok.ts');
  const { parseAiUsage, XAI_RATES_BY_MODEL, ANTHROPIC_RATES_BY_MODEL } = await import('../../lib/aiCost.ts');
  const { claudeShape } = await import('../../lib/claudeRequest.ts');
  const { callClaude, claudeConfigured } = await import('../../lib/aiProvider.ts');
  const { AI_GUARDRAIL } = await import('../../lib/aiGuardrail.ts');
  /* the app sends the shared guardrail as a system message first (lib/aiGuardrail.ts, added by lib/xai.ts), then the prompt as the one user message */
  const userOf = (m: unknown): string | null => {
    const a = m as Array<{ role?: string; content?: unknown }>;
    if (!Array.isArray(a) || a.length !== 2 || a[0].role !== 'system' || a[0].content !== AI_GUARDRAIL || a[1].role !== 'user' || typeof a[1].content !== 'string') return null;
    return a[1].content;
  };

  const sealed = readFileSync(encFile);
  if (!path.basename(encFile).includes(sha256(sealed))) { say('refused: the file does not match the checksum in its name'); process.exit(1); }
  const { slots } = JSON.parse(unseal(sealed, readFileSync(runnerKey, 'utf8')).toString('utf8')) as { slots: Packed[] };

  /* 1. EVERY REQUEST IS CHECKED BEFORE THE FIRST CALL; one bad request stops the whole run */
  const bad: string[] = [];
  if (slots.length > MAX_SLOTS) bad.push(`${slots.length} slots, more than ${MAX_SLOTS}`);
  const prompts = new Map<number, string>();
  for (const s of slots) {
    const why = (m: string) => bad.push(`slot ${s.slot}: ${m}`);
    if (s.mode !== 'quick' && s.mode !== 'deep') { why('unknown mode'); continue; }
    if (s.url !== URL_FOR[s.mode]) { why('not the URL of its mode'); continue; }
    if (typeof s.body !== 'string' || s.body.length > MAX_BODY_CHARS) { why(`body over ${MAX_BODY_CHARS} characters`); continue; }
    let b: Record<string, unknown>;
    try { b = JSON.parse(s.body); } catch { why('body is not JSON'); continue; }
    if (b.model !== GROK_MODEL) why('model is not grok-4.3');
    const keys = Object.keys(b).sort().join(',');
    if (s.mode === 'quick') {
      if (keys !== 'max_tokens,messages,model') why('quick body has other fields (tools are Deep only)');
      if (!okLimit(b.max_tokens, readOutputCap('quick', 'grok', s.locale as 'en'))) why('output limit not a whole number from 1 to the quick cap');
      const p = userOf(b.messages);
      if (p === null) why('not the guardrail and one user message');
      else prompts.set(s.slot, p);
    } else {
      if (keys !== 'input,max_output_tokens,model,tools') why('deep body has other fields');
      if (!okLimit(b.max_output_tokens, readOutputCap('deep', 'grok', s.locale as 'en'))) why('output limit not a whole number from 1 to the deep cap');
      const tools = b.tools as Array<Record<string, unknown>> | undefined;
      const okTool = (t: Record<string, unknown>) => (t.type === 'web_search' && Object.keys(t).length === 1) || (t.type === 'x_search' && Object.keys(t).every(k => ['type', 'from_date', 'to_date'].includes(k)));
      if (!Array.isArray(tools) || tools.length > 2 || !tools.every(okTool)) why('tools other than the app\'s web and X search');
      const p = userOf(b.input);
      if (p === null) why('not the guardrail and one user input');
      else prompts.set(s.slot, p);
    }
  }
  if (bad.length) { say(`refused before any call: ${bad.length} problem(s)`); for (const x of bad.slice(0, 20)) say(`  ${x}`); process.exit(1); }

  /* 2. WORST CASES, reserved before each call and charged when an answer carries no price. About 3 characters a token (as blind-pairs.mjs). Grok's
        reasoning tokens are billed as output and are not bounded by max_tokens on chat/completions (lib/aiCost.ts), so 8,000 of them are allowed for;
        a Deep read also gets 60,000 search input tokens and $0.05 of search calls. Haiku gets 4,000 tokens of system prompt (the shared guardrail). */
  const gr = XAI_RATES_BY_MODEL[GROK_MODEL], hr = ANTHROPIC_RATES_BY_MODEL[HAIKU_MODEL];
  const worstGrok = (s: Packed) => {
    const b = JSON.parse(s.body) as { max_tokens?: number; max_output_tokens?: number };
    const inTok = Math.ceil(s.body.length / 3) + (s.mode === 'deep' ? 60_000 : 0);
    return (inTok * gr.input + ((b.max_tokens ?? b.max_output_tokens ?? 0) + 8_000) * gr.output) / 1e6 + (s.mode === 'deep' ? 0.05 : 0);
  };
  const haikuMax = (s: Packed) => readOutputCap('quick', 'claude', s.locale as 'en');
  const worstHaiku = (s: Packed) => (Math.ceil((prompts.get(s.slot) ?? '').length / 3 + 4_000) * hr.input + claudeShape(HAIKU_MODEL, haikuMax(s)).maxTokens * hr.output) / 1e6;
  const okCost = (v: number) => Number.isFinite(v) && v > 0;
  for (const s of slots) if (!okCost(worstGrok(s)) || (s.mode === 'quick' && !okCost(worstHaiku(s)))) { say(`refused before any call: slot ${s.slot} has no finite worst case`); process.exit(1); }

  const quick = slots.filter(s => s.mode === 'quick').length;
  const lastBody = Math.max(...slots.map(s => s.recordedAtMs));
  if (dry) {
    const sum = (f: (s: Packed) => number, m: Mode) => slots.filter(s => s.mode === m).reduce((a, s) => a + f(s), 0);
    const gd = sum(worstGrok, 'deep'), gq = sum(worstGrok, 'quick'), hq = sum(worstHaiku, 'quick');
    say(`DRY RUN: ${slots.length} slots (${slots.length - quick} deep, sent first; ${quick} quick), every request checked, no AI call made`);
    say(`worst case if every call hit every limit: Grok Deep $${gd.toFixed(2)} + Grok Quick $${gq.toFixed(2)} = $${(gd + gq).toFixed(2)} (cap $${CAP_GROK_USD}); Haiku Quick $${hq.toFixed(2)} (cap $${CAP_HAIKU_USD})`);
    say(`minutes since the last body: ${Math.round((RealDate.now() - lastBody) / 60_000)}`);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, 'answers.enc'), seal(Buffer.from(JSON.stringify({ v: 3, dry: true, results: [] })), readFileSync(answerPub, 'utf8')));
    process.exit(0);
  }

  /* 3. SEND. Deep first (it reads the day's news and must follow its body soon), then Quick; Grok and Haiku of one slot at the same time, both reserved
        before either starts. answers.enc is rewritten after every slot (to a temporary file, then renamed), so a run cut short keeps every paid answer.
        --stop-at <epoch ms>: no slot starts unless it can end before then (the job limit, less a margin, from the workflow). */
  const key = process.env.GROK_API_KEY;
  if (!key) { say('refused: no GROK_API_KEY on a send run'); process.exit(1); }
  const haikuOn = claudeConfigured();
  const stopAt = args.includes('--stop-at') ? Number(args[args.indexOf('--stop-at') + 1]) || Infinity : Infinity;
  const results: Sent[] = [];
  let spentGrok = 0, spentHaiku = 0, grokSent = 0, grokCapped = 0, grokUnpriced = 0, grokFailed = 0, haikuSent = 0, haikuCapped = 0, haikuFailed = 0, haikuUnpriced = 0, timeLeftOut = 0;
  mkdirSync(outDir, { recursive: true });
  const pub = readFileSync(answerPub, 'utf8');
  const keep = () => {
    const f = path.join(outDir, 'answers.enc');
    writeFileSync(`${f}.tmp`, seal(Buffer.from(JSON.stringify({ v: 3, dry: false, results })), pub));
    renameSync(`${f}.tmp`, f);
  };
  keep();
  const ordered = [...slots.filter(x => x.mode === 'deep'), ...slots.filter(x => x.mode === 'quick')];
  const firstSend = RealDate.now();

  const sendGrok = async (s: Packed, wg: number) => {
    const sentAtMs = RealDate.now();
    try {
      const r = await realFetch(s.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: s.body, signal: AbortSignal.timeout(s.mode === 'deep' ? 200_000 : 90_000) });
      const raw = await r.text();
      let usage: unknown = null;
      try { usage = (JSON.parse(raw) as { usage?: unknown }).usage ?? null; } catch { /* not JSON */ }
      const c = parseAiUsage(GROK_MODEL, usage).costUsd;
      const priced = typeof c === 'number' && Number.isFinite(c) && c >= 0;
      const cost = priced ? Math.max(c, 0) : wg;   // no price, whatever the status: charged at its worst case
      if (!priced) grokUnpriced++;
      grokSent++;
      return { sent: { slot: s.slot, engine: 'grok', sentAtMs, request: s.body, status: r.status, raw, usage, costUsd: cost, priced } as Sent, cost };
    } catch (e) {
      grokFailed++;   // failed in transit, may still have been billed: charged at its worst case
      return { sent: { slot: s.slot, engine: 'grok', sentAtMs, request: s.body, status: 0, raw: '', usage: null, costUsd: wg, priced: false, failed: e instanceof Error ? e.name : 'error' } as Sent, cost: wg };
    }
  };
  const sendHaiku = async (s: Packed, wh: number) => {
    const sentAtMs = RealDate.now();
    sendCapture = null; anthropicRequests = 0;
    try {
      const c = await callClaude({ model: HAIKU_MODEL, user: prompts.get(s.slot)!, maxTokens: haikuMax(s), signal: AbortSignal.timeout(90_000) });
      const p = parseAiUsage(HAIKU_MODEL, c.usage).costUsd;
      const priced = typeof p === 'number' && Number.isFinite(p) && p >= 0;
      if (!priced) haikuUnpriced++;
      haikuSent++;
      const cost = priced ? Math.max(p, 0) : wh;
      const cap = sendCapture as { request: string; status: number; raw: string } | null;
      return { sent: { slot: s.slot, engine: 'haiku', sentAtMs, request: cap?.request ?? '', status: cap?.status ?? 0, raw: cap?.raw ?? '', usage: c.usage, costUsd: cost, priced } as Sent, cost };
    } catch (e) {
      haikuFailed++;
      const cap = sendCapture as { request: string; status: number; raw: string } | null;
      return { sent: { slot: s.slot, engine: 'haiku', sentAtMs, request: cap?.request ?? '', status: cap?.status ?? 0, raw: cap?.raw ?? '', usage: null, costUsd: wh, priced: false, failed: e instanceof Error ? e.name : 'error' } as Sent, cost: wh };
    }
  };

  for (let i = 0; i < ordered.length; i++) {
    const s = ordered[i];
    const longest = s.mode === 'deep' ? 200_000 : 90_000;
    if (RealDate.now() + longest + 30_000 > stopAt) { timeLeftOut = ordered.length - i; break; }
    const wg = worstGrok(s), wh = s.mode === 'quick' && haikuOn ? worstHaiku(s) : 0;
    const doGrok = spentGrok + wg <= CAP_GROK_USD, doHaiku = wh > 0 && spentHaiku + wh <= CAP_HAIKU_USD;
    if (!doGrok) grokCapped++;
    if (wh > 0 && !doHaiku) haikuCapped++;
    /* both worst cases are reserved before either call starts, so the two running together can never pass a cap; each is then replaced by its real cost */
    if (doGrok) spentGrok += wg;
    if (doHaiku) spentHaiku += wh;
    const [g, h] = await Promise.all([doGrok ? sendGrok(s, wg) : null, doHaiku ? sendHaiku(s, wh) : null]);
    if (g) { spentGrok += g.cost - wg; results.push(g.sent); }
    if (h) { spentHaiku += h.cost - wh; results.push(h.sent); }
    if (g || h) keep();
  }
  keep();
  say(`SENT Grok: ${grokSent} of ${slots.length} (${grokCapped} not sent for the cap, ${grokFailed} failed in transit, ${grokUnpriced} without a price and charged at worst case), total $${spentGrok.toFixed(4)}`);
  say(`SENT Haiku: ${haikuOn ? `${haikuSent} of ${quick} quick (${haikuCapped} not sent for the cap, ${haikuFailed} failed, ${haikuUnpriced} without a price), total $${spentHaiku.toFixed(4)}` : 'no key on this run, none sent'}`);
  if (timeLeftOut) say(`NOT SENT for time: ${timeLeftOut} slots (the run stopped before the job limit; every answer before them is kept)`);
  say(`minutes from the last body to the first send ${Math.round((firstSend - lastBody) / 60_000)}, to the last send ${Math.round((RealDate.now() - lastBody) / 60_000)}`);
  process.exit(0);
}

/* ---------------- FINISH (laptop) ---------------- */
{
  const [bundleFile, answersFile, answerKey, outFile] = args;
  const bundle = JSON.parse(readFileSync(bundleFile, 'utf8')) as { slots: BundleSlot[] };
  const { results } = JSON.parse(unseal(readFileSync(answersFile), readFileSync(answerKey, 'utf8')).toString('utf8')) as { results: Sent[] };
  const engine = haikuPass ? 'haiku' : 'grok';
  const bySlot = new Map(results.filter(r => r.engine === engine).map(r => [r.slot, r]));
  const out: unknown[] = [];
  let same = 0, differ = 0, askedAgain = 0, none = 0;
  for (const s of bundle.slots) {
    const a = bySlot.get(s.slot);
    if (!a || !s.ai) { none++; continue; }
    frozen = s.recordedAtMs; aiSeen = [];
    queue = new Map();
    for (const r of s.responses) { const q = queue.get(r.url) ?? []; q.push(r); queue.set(r.url, q); }
    let identical = false, again = false;
    const answer = () => new Response(a.raw, { status: a.status || 503, headers: { 'content-type': 'application/json' } });
    aiReply = (n, req) => {
      if (n === 1) { identical = req.body === a.request; return identical ? answer() : json({ error: 'the request differs from the one sent' }, 503); }
      if (req.body === aiSeen[0].body) return identical ? answer() : json({ error: 'the request differs from the one sent' }, 503);   // the SDK's own retry of the same request
      again = true;
      return json({ error: 'asked again: not sent in this test' }, 503);
    };
    const r = await runHandler(s.body);
    if (identical) same++; else differ++;
    if (again) askedAgain++;
    out.push({ slot: s.slot, mode: s.mode, engine, identical, askedAgain: again, sentAtMs: a.sentAtMs, costUsd: a.costUsd, status: r.status, answer: r.answer });
  }
  writeFileSync(outFile, JSON.stringify({ v: 3, engine, results: out }, null, 1));
  say(`FINISH ${engine}: ${out.length} slots replayed, ${same} requests identical to the sent one, ${differ} different, ${askedAgain} asked again, ${none} without an answer -> ${outFile}`);
  process.exit(0);
}
