/* PAID AI READS FOR THE STRATEGY AUDIT (PM's plan, 2026-12-28). The real Arena read handler (app/api/grok/route.ts) is run in-process twice:
 *   RECORD (laptop, no AI key, no AI call): each request body QA recorded is played into the handler with the clock frozen at the body's own time. Every
 *     market read the handler makes is fetched for real and saved (URL, status, body); the outgoing AI request is caught and saved (the exact prompt and
 *     output limit) and answered with a failure, so nothing is spent. The database is stubbed: one Pro test user with no use, nothing written anywhere.
 *   SEND (GitHub runner, dispatched by QA): the same handler, the same stubs, the saved market answers served back by URL and order, the same frozen clock.
 *     The outgoing AI request must equal the recorded one byte for byte, or that slot stops. Only then is the real call made with GROK_API_KEY. The cost is
 *     added from the handler's own AI call log row; before each slot, a total at or above the cap stops the run. With --dry no AI call is made at all.
 * Nothing private leaves in plain text: the bundle reaches the runner encrypted to a key pair the runner makes itself (keygen), and the answers leave the
 * runner encrypted to PM's public key. The log carries only counts and the total cost.
 *
 *   record  <bodiesDir> <outDir>                 writes <outDir>/bundle.json (private; never committed in plain text)
 *   keygen  <prefix>                             runner: <prefix>.key (private, stays) and prints the public key
 *   pack    <bundle.json> <runnerPub.pem> <dir>   writes <dir>/paid-reads-pNN-<sha256 of the file>.enc, 10 slots a part, gzipped and sealed
 *   send    <encDir> <runner.key> <pmPub.pem> <outDir> [--dry]   reads every part, writes <outDir>/answers.enc and prints count + cost */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import path from 'node:path';

const [cmd, ...args] = process.argv.slice(2);
const CAP_USD = 4.5;

/* ---------- encryption (as scripts/bakeoff/quick/blind-pairs.mjs: AES-256-GCM, the key wrapped with RSA-OAEP SHA-256) ---------- */
/* A binary container: 4 bytes of header length, the header (JSON: the wrapped key, iv and tag), then the ciphertext of the GZIPPED plain text. */
function seal(plain: Buffer, pubPem: string): Buffer {
  const key = crypto.randomBytes(32), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(zlib.gzipSync(plain, { level: 9 })), c.final()]), tag = c.getAuthTag();
  const wrapped = crypto.publicEncrypt({ key: pubPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key);
  const head = Buffer.from(JSON.stringify({ v: 2, key: wrapped.toString('base64'), iv: iv.toString('base64'), tag: tag.toString('base64') }));
  const len = Buffer.alloc(4); len.writeUInt32BE(head.length);
  return Buffer.concat([len, head, body]);
}
function open(sealed: Buffer, privPem: string): Buffer {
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
  console.log(publicKey.trim());
  process.exit(0);
}
/* PACK: the bundle in parts of at most PART_SLOTS slots, each sealed on its own and named by its part number and the SHA-256 of its own bytes (nothing about
   coins, strategies or results). The runner refuses a part whose bytes do not match its name. */
const PART_SLOTS = 10;
if (cmd === 'pack') {
  const all = JSON.parse(readFileSync(args[0], 'utf8')) as { v: number; slots: unknown[] };
  mkdirSync(args[2], { recursive: true });
  for (let p = 0; p * PART_SLOTS < all.slots.length; p++) {
    const sealed = seal(Buffer.from(JSON.stringify({ v: all.v, part: p + 1, slots: all.slots.slice(p * PART_SLOTS, (p + 1) * PART_SLOTS) })), readFileSync(args[1], 'utf8'));
    const file = path.join(args[2], `paid-reads-p${String(p + 1).padStart(2, '0')}-${sha256(sealed)}.enc`);
    writeFileSync(file, sealed);
    console.log(`${file} ${(sealed.length / 1e6).toFixed(1)} MB`);
  }
  process.exit(0);
}
if (cmd !== 'record' && cmd !== 'send') { console.error('usage: record | keygen | pack | send'); process.exit(2); }

/* THE PUBLIC LOG CARRIES ONLY COUNTS AND THE TOTAL COST: the handler's own console lines (strategy, verdict, coin) are silenced; `say` is the only output. */
const say = console.log.bind(console);
for (const k of ['log', 'info', 'warn', 'error', 'debug'] as const) (console as unknown as Record<string, () => void>)[k] = () => {};

/* ---------- the handler's world: a stub database, a frozen clock, every fetch through here ---------- */
const STUB_DB = 'https://stub-db.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = STUB_DB;           // never a real database, whatever the environment holds
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'stub-anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'stub-service';
if (cmd === 'record' || args.includes('--dry')) process.env.GROK_API_KEY = 'no-key-on-this-run';
const USER = '00000000-0000-4000-8000-0000000000aa';
const FLAGS = { grok: true, telegram: true, signups: true, structure_alerts: false };

const RealDate = Date;
let frozen = RealDate.now();
class FrozenDate extends RealDate {
  constructor(...a: unknown[]) { if (a.length === 0) super(frozen); else super(...(a as [number])); }
  static now() { return frozen; }
}
(globalThis as { Date: DateConstructor }).Date = FrozenDate as unknown as DateConstructor;

type Rec = { url: string; status: number; body: string; error?: string };
let mode: 'record' | 'replay' = 'record';
let saved: Rec[] = [];
let queue = new Map<string, Rec[]>();
let aiBodies: string[] = [];
let aiExpected: string | null = null, aiMismatch = false, aiAnswered = false;
let costUsd = 0;
let unrecorded = 0;
const realFetch = globalThis.fetch;
const json = (v: unknown, status = 200) => new Response(v === undefined ? '' : JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });

function dbStub(u: URL, init: RequestInit | undefined): Response {
  const method = (init?.method ?? 'GET').toUpperCase();
  if (u.pathname.startsWith('/auth/v1/user')) return json({ id: USER, aud: 'authenticated', role: 'authenticated', email: '', app_metadata: {}, user_metadata: {} });
  if (u.pathname.startsWith('/rest/v1/rpc/')) {
    const fn = u.pathname.split('/').pop() ?? '';
    return json(fn.startsWith('refund') ? true : 1);
  }
  const table = decodeURIComponent(u.pathname.replace('/rest/v1/', ''));
  if (method === 'POST' || method === 'PATCH' || method === 'DELETE') {
    if (table.endsWith('ai_call_log') && typeof init?.body === 'string') {
      try { const rows = JSON.parse(init.body); for (const r of Array.isArray(rows) ? rows : [rows]) costUsd += Number(r.cost_usd) || 0; } catch { /* not a row */ }
    }
    return new Response('', { status: 201 });
  }
  let rows: unknown[] = [];
  if (table.endsWith('user_subscriptions')) rows = [{ role: 'pro', trial_ends_at: null, current_period_end: '2099-12-31T00:00:00Z' }];
  else if (table.endsWith('app_config')) rows = [{ value: FLAGS }];
  else if (table.endsWith('user_status')) rows = [{ banned: false }];
  const accept = new Headers(init?.headers).get('accept') ?? '';
  if (accept.includes('vnd.pgrst.object')) return rows.length ? json(rows[0]) : json({ code: 'PGRST116', message: 'no rows' }, 406);
  return new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json', 'content-range': `0-${Math.max(0, rows.length - 1)}/${rows.length}` } });
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const u = new URL(url);
  if (u.origin === STUB_DB) return dbStub(u, init);
  if (u.hostname === 'api.x.ai' || u.hostname.endsWith('anthropic.com')) {
    const body = typeof init?.body === 'string' ? init.body : '';
    aiBodies.push(body);
    if (cmd === 'record' || args.includes('--dry')) return json({ error: 'not sent on this run' }, 503);
    if (aiBodies.length === 1) {
      if (body !== aiExpected) { aiMismatch = true; return json({ error: 'prompt differs from the recorded one' }, 503); }
    }
    aiAnswered = true;
    return realFetch(input, init);
  }
  if (mode === 'record') {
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
  if (!rec) { unrecorded++; throw new TypeError('fetch failed: not recorded'); }
  if (rec.status === 0) throw new TypeError('fetch failed: failed when recorded');
  return new Response(rec.body, { status: rec.status, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;

const { NextRequest } = await import('next/server');
const { POST } = await import('../../app/api/grok/route.ts');
async function runSlot(body: unknown): Promise<{ status: number; answer: unknown }> {
  const req = new NextRequest('http://localhost/api/grok', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer stub-token' }, body: JSON.stringify(body) });
  const res = await POST(req);
  let answer: unknown = null;
  try { answer = await res.json(); } catch { answer = null; }
  return { status: res.status, answer };
}

if (cmd === 'record') {
  const [dir, out] = args;
  const files = readdirSync(dir).filter(f => /^slot-\d+\.json$/.test(f)).sort();
  const slots: unknown[] = [];
  for (const f of files) {
    const s = JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as { slot: number; recordedAtMs: number; page: Record<string, unknown>; body: unknown };
    const fetchedAt = RealDate.now();
    const late = (fetchedAt - s.recordedAtMs) / 60_000;
    frozen = s.recordedAtMs; mode = 'record'; saved = []; aiBodies = [];
    const r = await runSlot(s.body);
    const prompt = aiBodies[0] ?? null;
    let outputLimit: number | null = null;
    try { const p = prompt ? JSON.parse(prompt) : null; outputLimit = p?.max_output_tokens ?? p?.max_tokens ?? null; } catch { /* left null */ }
    const failed = saved.filter(x => x.status === 0 || x.status >= 400).map(x => `${new URL(x.url).hostname} ${x.status || x.error}`);
    slots.push({ slot: s.slot, page: s.page, recordedAtMs: s.recordedAtMs, minutesLate: Math.round(late * 10) / 10, dropped: late > 10, body: s.body, prompt, outputLimit, responses: saved, handlerStatus: r.status });
    say(`slot ${s.slot}: ${saved.length} market reads, ${failed.length} failed${failed.length ? ` (${failed.join(', ')})` : ''}, prompt ${prompt ? prompt.length + ' chars' : 'NONE'}, ${late.toFixed(1)} min after the body${late > 10 ? ' DROPPED' : ''}`);
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'bundle.json'), JSON.stringify({ v: 1, slots }));
  say(`bundle: ${slots.length} slots -> ${path.join(out, 'bundle.json')}`);
  process.exit(0);
}

/* SEND (or --dry): every part in <encDir>, in part order */
const [encDir, runnerKey, pmPub, outDir] = args;
const dry = args.includes('--dry');
type Slot = { slot: number; page?: { mode?: string }; recordedAtMs: number; dropped: boolean; body: unknown; prompt: string | null; outputLimit: number | null; responses: Rec[] };
const { PLAIN_CALL_COST_USD, SEARCH_CALL_COST_USD } = await import('../../lib/aiCost.ts');
const bundle: { slots: Slot[] } = { slots: [] };
for (const name of readdirSync(encDir).filter(f => /^paid-reads-p\d{2}-[0-9a-f]{64}\.enc$/.test(f)).sort()) {
  const sealed = readFileSync(path.join(encDir, name));
  if (!name.includes(sha256(sealed))) { say('refused: a part does not match the checksum in its name'); process.exit(1); }
  bundle.slots.push(...(JSON.parse(open(sealed, readFileSync(runnerKey, 'utf8')).toString('utf8')) as { slots: Slot[] }).slots);
}
const results: unknown[] = [];
let done = 0, identical = 0, stopped = 0, estUsd = 0;
for (const s of bundle.slots) {
  if (s.dropped || !s.prompt) continue;
  if (!dry && costUsd >= CAP_USD) { stopped = bundle.slots.length - done; break; }
  frozen = s.recordedAtMs; mode = 'replay'; aiBodies = []; aiExpected = s.prompt; aiMismatch = false; aiAnswered = false; unrecorded = 0;
  queue = new Map();
  for (const r of s.responses) { const q = queue.get(r.url) ?? []; q.push(r); queue.set(r.url, q); }
  const before = costUsd;
  const r = await runSlot(s.body);
  const same = aiBodies[0] === s.prompt;
  if (same) identical++;
  /* the dry run's estimate: about 4 characters a token in and the whole output limit out, at the read engine's listed rates (lib/aiCost.ts grok-4.3: $1.25
     and $2.50 per million), plus, for a Deep read, the search surcharge the app's own estimate uses (SEARCH_CALL_COST_USD - PLAIN_CALL_COST_USD) */
  if (dry) estUsd += (s.prompt.length / 4) * 1.25e-6 + (s.outputLimit ?? 2000) * 2.5e-6 + (s.page?.mode === 'deep' ? Math.max(0, SEARCH_CALL_COST_USD - PLAIN_CALL_COST_USD) : 0);
  results.push({ slot: s.slot, identical: same, unrecorded, status: r.status, answer: dry ? null : r.answer, costUsd: costUsd - before, aiAnswered });
  done++;
}
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, 'answers.enc'), seal(Buffer.from(JSON.stringify({ v: 1, dry, results })), readFileSync(pmPub, 'utf8')));
say(`${dry ? 'DRY RUN' : 'SENT'}: ${done} slots, ${identical} prompts identical on replay${stopped ? `, ${stopped} not sent (cap)` : ''}, total cost $${costUsd.toFixed(4)}${dry ? `, estimate for these slots $${estUsd.toFixed(3)} (100 slots like them: $${(done ? estUsd / done * 100 : 0).toFixed(2)})` : ''}`);
