/* QA: PR #3095 (page 3, follow-up to #3020): a Pro account landing on /upgrade after paying sees the confirmation and its Arena button, and nothing to buy; a Free or signed-out visitor sees the page as before; the tap targets on this page are 44px.
 *   P1  the sales part (hero, quote, plan cards, the billing choices and every checkout button, the pending and reveal rows) sits inside ONE `{!isPro && ( <> ... </> )}` block; the confirmation banner and its Arena button sit before it, outside it
 *   P2  the footer links (refund, security, back to Arena), the confirmation's button and the payment-method close X are 44px, none below
 * WHAT IT CANNOT PROVE: what the page looks like (QA's runner pictures are on the PR) or that isPro is true for a paid account (that is the entitlement read, pinned elsewhere). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/(main)/upgrade/page.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
/* the confirmation's content and its Arena button live in ProWelcome since the page 3 rebuild */
const welcome = readFileSync(new URL('../components/ProWelcome.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const open = src.indexOf('{!isPro && (\n          <>'); assert.ok(open > 0, 'CONTROL: the isPro block is not there');
const close = src.indexOf('\n          </>\n        )}', open); assert.ok(close > open, 'CONTROL: the isPro block does not close');
const inside = src.slice(open, close), before = src.slice(0, open), after = src.slice(close);

test('P1. the sales part is inside the one not-Pro block; the confirmation is outside it, before it', () => {
  /* #3654: the sales part is the offer (title, rows, button), the table, the quote line, the launching-soon block and the checkout panel; the heading lives in the offer component. */
  const offerSrc = readFileSync(new URL('../components/UpgradeOffer.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const sales = ['<UpgradeOffer', '<PlanCompareTable />', "t('UPGRADE_HERO_QUOTE')", 'data-testid="upgrade-coming-soon"', '{!nothingToSell && methodPanel &&'];
  for (const k of sales) assert.ok(inside.includes(k), `${k} is not inside the not-Pro block`);
  for (const k of ['<UpgradeOffer', '<PlanCompareTable />', 'data-testid="upgrade-coming-soon"']) assert.equal(before.includes(k) || after.includes(k), false, `${k} also appears outside the not-Pro block`);
  assert.equal((src.match(/<UpgradeOffer/g) ?? []).length, 1, 'the offer is mounted more than once');
  const nc = (x: string) => x.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal((nc(offerSrc).match(/<h1/g) ?? []).length, 1, 'the offer has not exactly one heading');
  assert.equal(nc(src).includes('<h1'), false, 'the page types a heading outside the offer: it could show to a Pro account');
  assert.ok(before.includes('data-testid="upgrade-purchase-banner"') && before.includes('{isPro ? <ProWelcome />') && /href="\/arena"[^>]*data-testid="upgrade-purchase-cta"/.test(welcome), 'the confirmation and its Arena button are not before the block');
  assert.equal(inside.includes('upgrade-purchase-banner') || inside.includes('<ProWelcome'), false, 'the confirmation is inside the not-Pro block: a Pro account would lose it');
  assert.ok(before.includes('{(isPro || (arrivedFromPurchase'), 'CONTROL: the banner is no longer shown for isPro');
});

test('P2. tap targets: the footer links, the Arena button and the close X are 44px', () => {
  for (const h of ['/refund', '/security']) assert.ok(new RegExp(String.raw`<Link href="${h}" style=\{\{[^}]*minHeight: 44 \}\}>`).test(src), `the ${h} footer link is not minHeight 44`);
  assert.ok(/<Link href="\/arena" style=\{\{[^}]*gap: 6, minHeight: 44 \}\}>/.test(src), 'the back-to-Arena link is not minHeight 44');
  for (const id of ['upgrade-purchase-cta', 'upgrade-welcome-alerts']) assert.ok(new RegExp('data-testid="' + id + '" style=\\{\\{ minHeight: 44[,} ]').test(welcome), id + ' is below 44');
  const x = src.slice(src.indexOf('data-testid="checkout-method-close"'), src.indexOf('data-testid="checkout-method-close"') + 700); assert.ok(/width: 44, height: 44/.test(x), 'the payment-method close X is below 44x44');
  assert.equal(/width: 32, height: 32/.test(src), false, 'a 32 px target is back on the page');
  /* The only 24 px target left is the sign-up link INSIDE a sentence of the "coming soon" box (inline exception, WCAG 2.5.8); the back link there is 44 (Dev, bd8fb6de0). */
  const soon = src.indexOf("t('UPGRADE_COMING_SOON_TITLE')"); const small = [...src.matchAll(/minHeight: 24/g)].map((m) => m.index!);
  assert.ok(soon > 0 && small.every((i) => i > soon), 'a 24 px target is back outside the coming-soon box');
  assert.equal(small.length, 1, `${small.length} targets of 24 px: only the sign-up link inside its sentence (the inline exception) may stay`);
  const back = src.indexOf('href="/arena"', src.indexOf("t('UPGRADE_COMING_SOON_SIGNED_OUT_POST')")); assert.ok(back > 0 && /minHeight: 44/.test(src.slice(back, back + 400)), 'the coming-soon Back to Arena link is below 44');
});
