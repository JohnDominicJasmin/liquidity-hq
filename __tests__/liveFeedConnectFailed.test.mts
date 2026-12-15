/* #2420, source anchors (the components have no DOM harness here; the rendered proof is qa/e2e/live-feed-connect-failed.spec.ts):
 *   the 8 s timer runs only while NO socket is live and is cleared when one goes live (the line goes away); a connected quiet market keeps its "Watching" line; the failure line replaces the skeletons at the same
 *   106 px height (no layout shift); both new keys have English text. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const read = (rel: string) => strip(readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n'));
const LIQ = read('components/LiqFeed.tsx'), WHALE = read('components/WhaleTradesFeed.tsx');
const en = JSON.parse(readFileSync(new URL('../lib/labelDefaults.en.json', import.meta.url), 'utf8')) as Record<string, string>;

test('C1. LiqFeed: the 8 s timer runs only while neither socket is live, is cleared on cleanup, and resets when one goes live', () => {
  assert.ok(LIQ.includes("const noneLive = bnStatus !== 'live' && bbStatus !== 'live';"), 'CONTROL: noneLive moved');
  assert.ok(LIQ.includes('if (!noneLive) { setConnectWaited(false); return; }'), 'the failure line does not go away when a socket goes live');
  assert.ok(LIQ.includes('const id = setTimeout(() => setConnectWaited(true), 8_000);') && LIQ.includes('return () => clearTimeout(id);'), 'the 8 s wait or its cleanup changed');
  assert.ok(LIQ.includes('}, [noneLive]);'), 'the effect does not re-run when liveness changes');
});
test('C2. WhaleTradesFeed: the same rule on its own status, and the failure line replaces the skeletons only after the wait', () => {
  assert.ok(WHALE.includes("if (status === 'live') { setConnectWaited(false); return; }"), 'the line does not go away when the socket is live');
  assert.ok(WHALE.includes('const id = setTimeout(() => setConnectWaited(true), 8_000);'), 'the 8 s wait changed');
  assert.ok(WHALE.includes("feed.length === 0 && status !== 'live' && connectWaited"), 'the failure line is not tied to a feed that is still empty and not live');
  assert.ok(WHALE.includes("feed.length === 0 && status === 'connecting' && !connectWaited"), 'the skeletons are no longer limited to the first 8 s');
});
test('C3. no layout shift (same 106 px height), the test ids exist, and both keys have English text that says it is retrying', () => {
  assert.equal((LIQ.match(/data-testid="liq-feed-connect-failed" style=\{\{ minHeight: 106/g) ?? []).length, 1); assert.equal((WHALE.match(/data-testid="whale-feed-connect-failed" style=\{\{ color: 'var\(--txt3\)', fontSize: 'var\(--fs-caption\)' \}\}>\{t\('WHALE_TRADES_FEED_WAITING_FOR_TRADES'\)\}/g) ?? []).length, 1, 'the whale card is no longer one muted waiting line (#3306)');
  assert.match(en.LIQ_FEED_CONNECT_FAILED ?? '', /could not connect/i, 'LIQ_FEED_CONNECT_FAILED: no English text'); assert.match(en.LIQ_FEED_CONNECT_FAILED, /retry/i, 'LIQ_FEED_CONNECT_FAILED does not say it is retrying'); assert.match(en.WHALE_TRADES_FEED_WAITING_FOR_TRADES ?? '', /waiting for trades/i, 'the whale waiting line has no English text');
});
test('C4. a connected, quiet market keeps the existing "Watching" copy (the connect-failed line is only after the wait AND while not live)', () => {
  assert.ok(LIQ.includes("anyLive ? t('LIQ_FEED_SR_WATCHING'"), 'the Watching line was lost');
  /* #2680 (audit A17): the connect-failed SENTENCE is gone from the Liquidations feed - the space is held empty and the socket keeps retrying - so a live feed can no longer read as failed. */
  assert.equal(LIQ.includes("t('LIQ_FEED_CONNECT_FAILED')"), false, 'the connect-failed sentence is rendered again'); assert.equal(LIQ.includes("connectWaited ? t('LIQ_FEED_SR_"), false, 'the screen-reader line still switches to a failure when the wait is over');
});
