/* The local e2e database (qa/localdb) must behave like dev for the two things the full suite got wrong on it (run 50269304490, 11 mobile failures):
 *   H1  anon writes: the local migration revokes insert/update/delete/truncate on every public table from anon FIRST, then grants back exactly one thing, insert on lhq_dev_liq_events
 *   H2  the ops second factor switch (OPS_SECOND_FACTOR_OFF=1) is set in the local-db e2e workflow's "Run the specs" step
 *   H3  ...and NOWHERE ELSE that is deployed or shared: no other workflow, render.yaml, env template, package script or next.config sets it (it is the production break-glass flag in lib/admin-auth.ts).
 *       The one other place is ci.yml's Run E2E step, and only as the exact expression that is '1' when base_url is empty AND cloud_db is off (the local-database leg), empty otherwise
 *   H4  the checkers themselves: each planted defect is caught
 * WHAT IT CANNOT PROVE: that the specs pass. That is the local-database run. The MFA gate itself is pinned by opsSecondFactor2803. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const read = (p: string): string => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const MIGRATION = 'qa/localdb/supabase/migrations/20260101000001_local_grants_match_dev.sql';
const LOCAL_WF = '.github/workflows/local-db-e2e.yml';
const FLAG = 'OPS_SECOND_FACTOR_OFF';

const code = (sql: string): string[] => sql.split('\n').map((l) => l.replace(/--.*$/, '').trim()).filter(Boolean);

export function grantProblems(sql: string): string[] {
  const out: string[] = [];
  const stmts = code(sql).join(' ').split(';').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const revoke = stmts.findIndex((s) => /^revoke insert, update, delete, truncate on all tables in schema public from anon$/i.test(s));
  if (revoke < 0) out.push('no "revoke insert, update, delete, truncate on all tables in schema public from anon"');
  const grants = stmts.map((s, i) => [s, i] as const).filter(([s]) => /^grant\b/i.test(s));
  if (grants.length !== 1) out.push(`want exactly one grant, found ${grants.length}`);
  else {
    if (!/^grant insert on public\.lhq_dev_liq_events to anon$/i.test(grants[0][0])) out.push(`the one grant must be "grant insert on public.lhq_dev_liq_events to anon", found: ${grants[0][0]}`);
    if (revoke >= 0 && grants[0][1] < revoke) out.push('the grant comes before the revoke, so the revoke removes it');
  }
  const other = stmts.filter((s) => !/^(revoke|grant)\b/i.test(s));
  if (other.length) out.push(`unexpected statements: ${other.join(' | ').slice(0, 120)}`);
  if (stmts.some((s) => /\bto (authenticated|service_role|public)\b|\bfrom (authenticated|service_role|public)\b/i.test(s))) out.push('touches a role other than anon');
  return out;
}

/** Lines of `text` that set the flag (a mapping or an assignment), comments excluded. */
const setsFlag = (text: string): string[] => text.split('\n').filter((l) => !/^\s*(#|\/\/|\*|\/\*)/.test(l) && new RegExp(`${FLAG}\\s*[:=]\\s*['"]?[^\\s'"]`).test(l));

export function workflowProblems(wf: string): string[] {
  const out: string[] = [];
  const at = wf.indexOf('- name: Run the specs against the local database');
  if (at < 0) return ['"Run the specs against the local database" step not found'];
  const next = wf.indexOf('\n      - ', at + 10);
  const step = wf.slice(at, next < 0 ? undefined : next);
  const sets = setsFlag(step);
  if (sets.length !== 1 || !/:\s*'1'\s*$/.test(sets[0])) out.push(`the Run step must set ${FLAG}: '1' once, found ${JSON.stringify(sets)}`);
  if (setsFlag(wf).length !== sets.length) out.push(`${FLAG} is set outside the Run step in the same workflow`);
  return out;
}

/** The only line ci.yml may carry: '1' for the local-database leg, empty for a deployed target or the cloud dev database. */
export const CI_LINE = `OPS_SECOND_FACTOR_OFF: \${{ (inputs.base_url == '' && !inputs.cloud_db) && '1' || '' }}`;

export function ciProblems(ci: string): string[] {
  const sets = setsFlag(ci);
  const at = ci.indexOf('- name: Run E2E');
  const out: string[] = [];
  if (sets.length !== 1 || sets[0].trim() !== CI_LINE) out.push(`ci.yml must set the switch exactly once, as: ${CI_LINE}; found ${JSON.stringify(sets.map((s) => s.trim()))}`);
  else if (at < 0 || ci.indexOf(sets[0]) < at) out.push('the switch in ci.yml is not inside the Run E2E step');
  return out;
}

/** Every file that could ship or share the flag, other than the two e2e workflows. */
function elsewhere(): string[] {
  const hits: string[] = [];
  const files = ['render.yaml', '.env.example', '.env.local.example', 'next.config.ts', 'package.json', 'Dockerfile', 'playwright.config.ts'];
  for (const d of ['.github/workflows']) for (const f of readdirSync(new URL(`../${d}/`, import.meta.url))) if (f !== 'local-db-e2e.yml' && f !== 'ci.yml' && /\.ya?ml$/.test(f)) files.push(`${d}/${f}`);
  for (const f of files) if (existsSync(new URL(`../${f}`, import.meta.url)) && setsFlag(read(f)).length) hits.push(f);
  return hits;
}

test('H1 the local grants migration revokes anon writes and re-grants only the liq_events insert', () => {
  assert.deepEqual(grantProblems(read(MIGRATION)), []);
});

test('H2 the local-db e2e Run step sets the ops second factor switch, once', () => {
  assert.deepEqual(workflowProblems(read(LOCAL_WF)), []);
});

test('H3 no deployed or shared config sets the ops second factor switch, and ci.yml only for the local-database leg', () => {
  assert.deepEqual(elsewhere(), []);
  assert.deepEqual(ciProblems(read('.github/workflows/ci.yml')), []);
});

test('H4 the checkers fail on each planted defect', () => {
  const sql = read(MIGRATION);
  const wf = read(LOCAL_WF);
  const must = (src: string, from: string | RegExp, to: string, what: string, caught: (s: string) => boolean) => {
    const bad = src.replace(from, () => to);
    assert.notEqual(bad, src, `mutation did not change the source: ${what}`);
    assert.ok(caught(bad), `not caught: ${what}`);
  };
  must(sql, /^revoke .*$/m, '', 'revoke removed', (s) => grantProblems(s).some((m) => /no "revoke/.test(m)));
  must(sql, 'revoke insert, update, delete, truncate', 'revoke insert, update, delete', 'truncate dropped from the revoke', (s) => grantProblems(s).some((m) => /no "revoke/.test(m)));
  must(sql, /^grant .*$/m, '', 'liq_events grant removed', (s) => grantProblems(s).some((m) => /exactly one grant/.test(m)));
  must(sql, 'grant insert on public.lhq_dev_liq_events to anon;', 'grant insert, update on public.lhq_dev_liq_events to anon;', 'grant widened', (s) => grantProblems(s).some((m) => /the one grant must be/.test(m)));
  must(sql, 'grant insert on public.lhq_dev_liq_events to anon;', 'grant insert on public.lhq_dev_liq_events to anon;\ngrant insert on public.lhq_dev_trades to anon;', 'a second grant', (s) => grantProblems(s).some((m) => /exactly one grant/.test(m)));
  must(sql, 'from anon;', 'from anon, authenticated;', 'authenticated revoked too', (s) => grantProblems(s).some((m) => /role other than anon|no "revoke/.test(m)));
  const swapped = sql.replace(/(^revoke [^;]*;)([\s\S]*?)(^grant [^;]*;)/m, (_m, r, mid, g) => `${g}${mid}${r}`);
  assert.notEqual(swapped, sql, 'swap mutation did not change the source');
  assert.ok(grantProblems(swapped).some((m) => /comes before the revoke/.test(m)), 'grant before revoke not caught');
  must(wf, `${FLAG}: '1'`, '', 'flag removed from the Run step', (s) => workflowProblems(s).some((m) => /must set/.test(m)));
  must(wf, `${FLAG}: '1'`, `${FLAG}: '0'`, 'flag set to 0', (s) => workflowProblems(s).some((m) => /must set/.test(m)));
  must(wf, '      - name: Run the specs against the local database', `      - name: Elsewhere\n        env:\n          ${FLAG}: '1'\n      - name: Run the specs against the local database`, 'flag set in another step', (s) => workflowProblems(s).some((m) => /outside the Run step/.test(m)));
  // ci.yml
  const ci = read('.github/workflows/ci.yml');
  must(ci, CI_LINE, '', 'ci.yml no longer sets the switch', (s) => ciProblems(s).some((m) => /exactly once/.test(m)));
  must(ci, CI_LINE, `${FLAG}: '1'`, 'ci.yml sets it for every run, deployed target included', (s) => ciProblems(s).some((m) => /exactly once/.test(m)));
  must(ci, CI_LINE, `${FLAG}: \${{ (inputs.base_url == '') && '1' || '' }}`, 'ci.yml ignores cloud_db', (s) => ciProblems(s).some((m) => /exactly once/.test(m)));
  must(ci, CI_LINE, `${CI_LINE}\n          ${FLAG}: '1'`, 'ci.yml sets it twice', (s) => ciProblems(s).some((m) => /exactly once/.test(m)));
  assert.deepEqual(setsFlag(`# ${FLAG}: '1'\n  // ${FLAG}=1`), [], 'a comment counted as setting the flag');
  assert.equal(setsFlag(`env:\n  ${FLAG}: '1'`).length, 1, 'a real mapping was not seen');
  assert.equal(setsFlag(`${FLAG}=1 next start`).length, 1, 'a shell assignment was not seen');
});
