/* QA: #3715 "Telegram Undo stops when the server is shutting down" (row 217). The three asserts of the PR's "How to test", each in a CHILD Node process that gets a REAL SIGTERM
 * (the real files lib/shutdownSignal.ts and lib/telegramRestore.ts are imported by Node itself, nothing mocked or transpiled by the test).
 *   S1 after the signal, sealRestore and openRestore both return null; BEFORE it (same process) both worked, so the null is the signal's doing (control)
 *   S2 the process still exits after the signal: (a) with no other listener, it ends by the signal itself (the default action, raised again by the listener);
 *      (b) with another listener that exits, it ends with THAT listener's exit code (7), not by the signal
 *   S3 the line "[shutdown] SIGTERM received" is printed once, although the signal is armed twice (once per process)
 * SIGTERM does not behave like Linux on Windows (a parent's kill ends the child with no handler run), so these cells run on Linux (the PR's GitHub check) and are skipped on Windows. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SHUT = pathToFileURL(`${root}lib/shutdownSignal.ts`).href;
const REST = pathToFileURL(`${root}lib/telegramRestore.ts`).href;
const LINE = '[shutdown] SIGTERM received';
const cell = process.platform === 'win32' ? test.skip : test;

/** The child's program: both files loaded, a value sealed (control), then `body`; it prints READY and waits for the signal. */
const program = (body: string) => `
process.env.SUPABASE_SERVICE_ROLE_KEY = 'qa-test-key-3715';
const { armShutdownSignal } = await import(${JSON.stringify(SHUT)});
const { sealRestore, openRestore } = await import(${JSON.stringify(REST)});
const facts = { userId: '11111111-1111-4111-8111-111111111111', chatId: '123456', updatedAt: '2026-12-29T00:00:00Z' };
const started = Date.now() - 3_600_000;   /* an hour after start: past the start margin, so a value is offered */
setInterval(() => {}, 1000);               /* keeps the process alive until the signal */
${body}
console.log('READY');
`;

interface Ended { out: string; err: string; code: number | null; signal: string | null; hung: boolean; ready: boolean }
function run(body: string): Promise<Ended> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', program(body)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '', ready = false, hung = false, sent = false;
    const wait = setTimeout(() => { hung = true; child.kill('SIGKILL'); }, 30_000);
    child.stdout.on('data', (d) => {
      out += String(d);
      if (!sent && /^READY$/m.test(out)) { sent = true; ready = true; clearTimeout(wait); const end = setTimeout(() => { hung = true; child.kill('SIGKILL'); }, 8_000); child.once('close', () => clearTimeout(end)); child.kill('SIGTERM'); }
    });
    child.stderr.on('data', (d) => { err += String(d); });
    child.once('close', (code, signal) => { clearTimeout(wait); resolve({ out, err, code, signal, hung, ready }); });
  });
}
const why = (e: Ended) => `exit code ${e.code}, signal ${e.signal}, hung ${e.hung}, ready ${e.ready}; stdout: ${e.out.slice(0, 400)}; stderr: ${e.err.replace(/\(node:\d+\)[^\n]*\n?/g, '').slice(0, 600)}`;
const lines = (e: Ended, what: string) => e.out.split('\n').filter((l) => l.trim() === what).length;

cell('S1 after a real SIGTERM sealRestore and openRestore return null (and worked before it)', async () => {
  const e = await run(`
    armShutdownSignal(); armShutdownSignal();
    const value = sealRestore(facts, process.env, Date.now(), started);
    const opened = openRestore(value, process.env, Date.now(), started);
    process.on('SIGTERM', () => setImmediate(() => {
      const s = sealRestore(facts, process.env, Date.now(), started); const o = openRestore(value, process.env, Date.now(), started);
      console.log('RESULT ' + JSON.stringify({ beforeSeal: typeof value === 'string' && value.length > 20, beforeOpen: opened !== null && opened.chatId === '123456', afterSeal: s, afterOpen: o }));
      process.exit(0);
    }));`);
  const m = /^RESULT (.*)$/m.exec(e.out); assert.ok(m, `the child printed no RESULT: ${why(e)}`);
  const r = JSON.parse(m![1]) as { beforeSeal: boolean; beforeOpen: boolean; afterSeal: unknown; afterOpen: unknown };
  assert.equal(r.beforeSeal, true, 'CONTROL: before the signal a value is sealed');
  assert.equal(r.beforeOpen, true, 'CONTROL: before the signal that value opens');
  assert.equal(r.afterSeal, null, 'sealRestore after SIGTERM must be null');
  assert.equal(r.afterOpen, null, 'openRestore after SIGTERM must be null (a value sealed before the signal)');
});

cell('S2a with no other listener the process still ends, by the signal itself', async () => {
  const e = await run('armShutdownSignal();');
  assert.equal(e.ready, true, `CONTROL: the child got ready: ${why(e)}`);
  assert.equal(e.hung, false, `the process did not exit after SIGTERM (it had to be killed): ${why(e)}`);
  assert.equal(e.signal, 'SIGTERM', `no other listener: the default exit by SIGTERM was expected: ${why(e)}`);
  assert.equal(lines(e, LINE), 1, `the line must print once: ${why(e)}`);
});

cell('S2b with another listener that exits, the process ends with that listener\'s exit code', async () => {
  const e = await run(`armShutdownSignal(); process.on('SIGTERM', () => setImmediate(() => process.exit(7)));`);
  assert.equal(e.ready, true, `CONTROL: the child got ready: ${why(e)}`);
  assert.equal(e.hung, false, `the process did not exit after SIGTERM (it had to be killed): ${why(e)}`);
  assert.equal(e.signal, null, `the other listener handles the signal, so the process must not be ended by it: ${why(e)}`);
  assert.equal(e.code, 7, `the exit code must be the other listener's: ${why(e)}`);
});

cell('S3 the line is printed once although the signal is armed twice', async () => {
  const e = await run(`armShutdownSignal(); armShutdownSignal(); armShutdownSignal(); process.on('SIGTERM', () => setImmediate(() => process.exit(0)));`);
  assert.equal(e.ready, true, `CONTROL: the child got ready: ${why(e)}`);
  assert.equal(e.hung, false, `the process did not exit after SIGTERM: ${why(e)}`);
  assert.equal(lines(e, LINE), 1, `the line "${LINE}" must print exactly once: ${why(e)}`);
});
