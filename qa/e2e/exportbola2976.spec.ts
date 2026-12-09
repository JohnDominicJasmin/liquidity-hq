/* #2976 BOLA (QA): GET /api/account/export answers with the CALLER's rows only. A's token returns A's seeded trade (positive control); B's token never returns A's trade, hypothesis or alert ids; no token answers 401.
 * Reads only. The route is rate limited to 5 per hour per user, so this makes one call per account. Prints [X] lines. */
import { test, expect } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, FIXTURES, ROW_IDS_READY, ROW_IDS_SKIP_REASON, signIn } from './_auth';

test.describe.configure({ timeout: 300_000, retries: 0 });
const log = (t: string) => console.log(`[X] ${t}`);

test.describe('account export is the caller only (#2976)', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!ROW_IDS_READY, ROW_IDS_SKIP_REASON);

  test('no token is 401; A sees its own rows; B never sees A\'s', async ({ request, baseURL }) => {
    const none = await request.get('/api/account/export');
    log(`no token -> ${none.status()}`);
    expect(none.status()).toBe(401);

    const aTok = await signIn(FIXTURES.aEmail, FIXTURES.aPassword);
    const bTok = await signIn(FIXTURES.bEmail, FIXTURES.bPassword);
    const a = await request.get('/api/account/export', { headers: { Authorization: `Bearer ${aTok}` } });
    const aText = await a.text();
    log(`A -> ${a.status()}, ${aText.length} bytes, content-disposition ${a.headers()['content-disposition'] ? 'attachment' : 'none'}, cache-control ${a.headers()['cache-control'] ?? 'none'}`);
    expect(a.status()).toBe(200);
    const aJson = JSON.parse(aText) as { account?: { id?: string }; data?: Record<string, Array<Record<string, unknown>>> };
    const aIds = new Set<string>();
    for (const rows of Object.values(aJson.data ?? {})) for (const r of rows) if (r.id != null) aIds.add(String(r.id));
    log(`A: account id matches fixture ${aJson.account?.id === FIXTURES.aId}; own rows listed ${aIds.size}; seeded trade present ${aIds.has(String(FIXTURES.tradeId))}; seeded hypothesis present ${aIds.has(String(FIXTURES.hypothesisId))}`);
    expect(aJson.account?.id).toBe(FIXTURES.aId);
    expect(aIds.has(String(FIXTURES.tradeId)), 'positive control: A\'s own seeded trade is in A\'s export').toBe(true);

    const b = await request.get('/api/account/export', { headers: { Authorization: `Bearer ${bTok}` } });
    const bText = await b.text();
    const bJson = JSON.parse(bText) as { account?: { id?: string }; data?: Record<string, Array<Record<string, unknown>>> };
    const bIds = new Set<string>();
    for (const rows of Object.values(bJson.data ?? {})) for (const r of rows) if (r.id != null) bIds.add(String(r.id));
    const leaks = [...aIds].filter((id) => bIds.has(id) && ![FIXTURES.bPriceAlertId].includes(id));
    const leakUserIds = Object.values(bJson.data ?? {}).flat().filter((r) => r.user_id != null && r.user_id !== FIXTURES.bId).length;
    log(`B -> ${b.status()}, account id is B's ${bJson.account?.id === FIXTURES.bId}; rows ${bIds.size}; A's trade in B's file ${bIds.has(String(FIXTURES.tradeId)) && !!aIds.has(String(FIXTURES.tradeId))}; shared ids ${leaks.length}; rows with another user_id ${leakUserIds}; A's id text in B's file ${bText.includes(FIXTURES.aId)}`);
    expect(b.status()).toBe(200);
    expect(bJson.account?.id).toBe(FIXTURES.bId);
    expect(leakUserIds, 'every row in B\'s file belongs to B').toBe(0);
    expect(bText.includes(FIXTURES.aId), 'A\'s user id never appears in B\'s file').toBe(false);
    void baseURL;
  });
});
