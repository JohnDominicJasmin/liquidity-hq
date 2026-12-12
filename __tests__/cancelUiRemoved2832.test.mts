/* QA: PR #2832 (#1630 owner item 61). The switched-off payment pieces a customer could reach are gone from Settings; what a Whop subscriber sees stays.
 * Replaces cancelPanelButtons (the sizing and wording pins of the removed confirm buttons).
 *   R1 the old Lemon Squeezy cancel stays gone; the in-product cancel that came back (#2959) is the Whop one, offered only to a Whop row that can cancel or resume here
 *   R2 a Whop Pro still sees status, renewal date and "Manage on Whop"
 *   R3 every view the panel rules can answer still draws something truthful: a row the rules call "cancellable" falls to "Active" */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { subscriptionPanelView } from '../lib/subscriptionPanel.ts';
import { appPath } from './_appPath.mts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').split(/\r?\n/).join('\n');
const page = read(appPath('app/settings/page.tsx'));
const from = page.indexOf('{subView && subView.kind !== ');
const panel = page.slice(from, page.indexOf("t('SETTINGS_SECTION_WATCHLIST2')", from));

test('R1. the old cancel stays gone; the Whop cancel is offered only to a Whop row that can cancel or resume here', () => {
  const component = read('components/SubscriptionCancel.tsx');
  for (const gone of ['/api/lemonsqueezy/cancel', 'doCancel', 'cancelConfirm']) assert.equal(page.includes(gone) || component.includes(gone), false, gone);
  assert.match(panel, /sub\?\.provider === 'whop' && \(subView\.kind === 'cancellable' \|\| \(subView\.kind === 'cancelled' && sub\.canResume\)\) \? \(\s*<SubscriptionCancel/);
  assert.match(component, /fetch\('\/api\/subscription\/cancel'/);
  assert.match(component, /body: JSON\.stringify\(resume \? \{ resume: true \} : \{\}\)/, 'the page must not name a membership or an account: the server finds it from the sign-in');
  assert.equal(read(appPath('app/globals.css')).replace(/\/\*[\s\S]*?\*\//g, '').includes('.st-confirm-btn'), false);
});

test('R2. the Whop panel is as it was', () => {
  assert.ok(panel.length > 200, 'CONTROL: the panel was found');
  const whop = panel.slice(panel.indexOf("kind === 'providerManaged'"), panel.indexOf("kind === 'managed'"));
  for (const part of ["t('SETTINGS_SUB_ACTIVE')", "t('SETTINGS_SUB_RENEWS_ON'", 'href={WHOP_MANAGE_URL}', "t('SETTINGS_SUB_MANAGE_ON_WHOP')", "t('SETTINGS_SUB_CANCEL_KEEPS_ACCESS')"]) assert.ok(whop.includes(part), part);
});

test('R3. a cancellable row reads Active, with no button', () => {
  const view = subscriptionPanelView({ role: 'pro', lsStatus: 'active', currentPeriodEnd: '2099-01-01T00:00:00Z', hasSubscription: true, canCancel: true }, Date.parse('2026-11-25T00:00:00Z'));
  assert.equal(view.kind, 'cancellable', 'CONTROL: the rules still answer it');
  const rest = panel.slice(panel.lastIndexOf(') : ('));
  assert.ok(rest.includes("t('SETTINGS_SUB_ACTIVE')"));
  assert.equal(/<button|<a /.test(rest), false);
});
