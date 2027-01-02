/* AI CHAT: AN ANSWER STAYS IN ITS OWN CONVERSATION (Dev's branch fix/chat-answer-stays-in-its-conversation 8842913c7; PM 2 Jan 2027). Ask a question, press New chat BEFORE the answer arrives, let the answer arrive: the NEW chat stays empty and the FIRST conversation (from the history) holds the question and the answer, each once. The chat's own request (/api/grok-chat) is answered by the test, held until the test lets it go (no AI is called: the route is stubbed in this browser, the reply is {"text": ...}). Then the second case: delete the conversation that is waiting for its answer, let the answer arrive: the deleted conversation does not come back in the history. RED on 4305493e5 when the answer lands in the chat that is open at that moment. Signed in (account A), local build, dispatch-only; the launcher is data-testid grok-launcher, the panel grok-panel. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[CHAT] ${s}`);
async function open(browser: import('@playwright/test').Browser) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.removeItem('lhq_chat_history'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); let release: () => void = () => undefined; const gate = new Promise<void>((res) => { release = res; }); let asked = 0;
  await page.route(/\/api\/grok-chat/, async (r) => { asked += 1; const quick = /QA question older/.test(r.request().postData() ?? ''); if (!quick) await gate; await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ text: quick ? 'QA ANSWER OLD: the older conversation.' : 'QA ANSWER ONE: the stub answer of this test.' }) }); });
  await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(6000); await page.locator('[data-testid="grok-launcher"]').first().evaluate((e) => (e as HTMLElement).click());   /* a real click waits for the button to be stable: the launcher floats over the Arena and never settles */ await page.locator('[data-testid="grok-panel"]').waitFor({ timeout: 15_000 });
  return { ctx, page, release, asked: () => asked };
}
const panelText = async (page: Page) => ((await page.locator('[data-testid="grok-panel"]').innerText().catch(() => '')) || '').replace(/\s+/g, ' ');
const occurrences = (hay: string, needle: string) => hay.split(needle).length - 1;
const ask = async (page: Page, text: string) => { await page.locator('.gchat-input').fill(text); await page.locator('.gchat-send').click({ timeout: 10_000 }); await page.waitForTimeout(1500); };
/* "New chat" exists only in the HISTORY view (GrokChat.tsx: `histView &&`): open History first (title "Conversation history"), then press "Start a new chat" (+ New) */
const newChat = async (page: Page) => { await history(page); await page.locator('[data-testid="grok-panel"] button[title*="new" i]').first().click({ timeout: 10_000 }); await page.waitForTimeout(800); };
const history = async (page: Page) => { const b = page.locator('[data-testid="grok-panel"] button[title*="histor" i], [data-testid="grok-panel"] button[aria-label*="histor" i]').first(); await b.click({ timeout: 10_000 }); await page.waitForTimeout(800); };
test('C1. ask, press New chat before the answer, let it arrive: the new chat stays empty; the first conversation holds the question and the answer once', async ({ browser }) => {
  const { ctx, page, release, asked } = await open(browser); const bad: string[] = [];
  try {
    await ask(page, 'QA question one'); say('asked ' + asked() + ' request(s) held'); await newChat(page); release(); await page.waitForTimeout(3000);
    const fresh = await panelText(page); say('the NEW chat after the answer arrived: ' + JSON.stringify(fresh.slice(0, 160))); if (/QA ANSWER ONE|QA question one/.test(fresh)) bad.push('the new chat shows the first conversation\'s question or answer: ' + JSON.stringify(fresh.slice(0, 120)));
    await history(page); const list = await panelText(page); say('history view: ' + JSON.stringify(list.slice(0, 160))); await page.locator('[data-testid="grok-panel"]').getByText(/QA question one/).first().click({ timeout: 10_000 }).catch(() => bad.push('the first conversation is not in the history list'));
    await page.waitForTimeout(1500); const first = await panelText(page); const q = occurrences(first, 'QA question one'), a = occurrences(first, 'QA ANSWER ONE'); say(`the first conversation: question ${q}x, answer ${a}x`); if (q !== 1 || a !== 1) bad.push(`the first conversation holds the question ${q}x and the answer ${a}x (wanted once each)`);
  } finally { await ctx.close().catch(() => undefined); }
  expect(bad, bad.join('\n')).toEqual([]);
});

test('C2. the customer case: ask, open History and open an OLDER conversation before the answer arrives: the answer lands in the first one and the older one stays as it was', async ({ browser }) => {
  const { ctx, page, release } = await open(browser); const bad: string[] = [];
  try {
    await ask(page, 'QA question older'); await page.waitForTimeout(2500);   // answered at once (not held): this is the older conversation
    const oldText = await panelText(page); say('older conversation after its answer: ' + JSON.stringify(oldText.slice(0, 160))); if (occurrences(oldText, 'QA ANSWER OLD') !== 1) bad.push('CONTROL: the older conversation did not get its own answer once: ' + occurrences(oldText, 'QA ANSWER OLD'));
    await newChat(page); await ask(page, 'QA question one'); say('first conversation asked, answer held');
    await history(page); await page.locator('[data-testid="grok-panel"]').getByText(/QA question older/).first().click({ timeout: 10_000 }).catch(() => bad.push('the older conversation is not in the history list'));
    await page.waitForTimeout(1000); release(); await page.waitForTimeout(3500);
    const shown = await panelText(page); say('the OLDER conversation after the held answer arrived: ' + JSON.stringify(shown.slice(0, 200)));
    if (/QA ANSWER ONE|QA question one/.test(shown)) bad.push('the older conversation shows the other conversation\'s question or answer: ' + JSON.stringify(shown.slice(0, 160)));
    if (occurrences(shown, 'QA ANSWER OLD') !== 1) bad.push('the older conversation does not hold its own answer exactly once: ' + occurrences(shown, 'QA ANSWER OLD'));
    await history(page); await page.locator('[data-testid="grok-panel"]').getByText(/QA question one/).first().click({ timeout: 10_000 }).catch(() => bad.push('the first conversation is not in the history list'));
    await page.waitForTimeout(1500); const first = await panelText(page); const q = occurrences(first, 'QA question one'), a = occurrences(first, 'QA ANSWER ONE'); say(`the first conversation: question ${q}x, answer ${a}x`); if (q !== 1 || a !== 1) bad.push(`the first conversation holds the question ${q}x and the answer ${a}x (wanted once each)`);
  } finally { await ctx.close().catch(() => undefined); }
  expect(bad, bad.join('\n')).toEqual([]);
});
