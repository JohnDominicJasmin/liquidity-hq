/* QA: PR #2821 (#1651 owner item 32), a chip says when prices are not live. The REAL feedState runs; the component and provider wiring are read from source.
 *   F1 nothing while live or on a page with no feed
 *   F2 "backup" while the backup answers
 *   F3 "delayed" after exactly 10 s of connecting (not at 9.999 s), or whenever the price read failed
 *   F4 the chip draws only with a state, keeps its live region mounted, and leaves "as of" out when no price was seen
 *   F5 a dropped live socket stops reading "Live"; it is mounted once, in the app shell */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { feedState, CONNECTING_GRACE_MS } from '../lib/feedStatus.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('F1. live and no-feed pages say nothing', () => {
  for (const ms of [0, CONNECTING_GRACE_MS, 10 * 60_000]) assert.equal(feedState('Live', false, ms), null);
  for (const failed of [false, true]) assert.equal(feedState('Idle', failed, 10 * 60_000), null, 'a page with no market feed');
});

test('F2. the backup is named', () => { assert.equal(feedState('Live · backup feed', false, 0), 'backup'); });

test('F3. delayed after ten seconds of connecting, or on a failed read', () => {
  assert.equal(CONNECTING_GRACE_MS, 10_000);
  assert.equal(feedState('Connecting...', false, 0), null); assert.equal(feedState('Connecting...', false, 9_999), null); assert.equal(feedState('Connecting...', false, 10_000), 'delayed');
  for (const status of ['Connecting...', 'Live', 'Live · backup feed']) assert.equal(feedState(status, true, 0), 'delayed', status);
});

test('F4. the chip: Delayed stays a chip at the top, Backup feed is a note in the footer, both live regions stay mounted', () => {
  /* RE-ANCHORED for #3147 (PM-B50): Delayed is a fault and stays a chip with its live region at the top; Backup feed is a working second source and is a plain note in the footer (where=footer), in its own always-mounted live region. */
  const s = read('components/FeedStatusChip.tsx');
  assert.match(s, /<div role="status" className="feed-status-region" data-testid="feed-status-region">[^<]*[{]state === 'delayed' && !onOwnLinePage && [(]/, 'the top live region must stay mounted with only the Delayed chip inside it (hidden where the page says Delayed on its own line, #3336)');
  assert.match(s, /<div role="status" className="feed-note-region" data-testid="feed-note-region">[^<]*[{]state === 'backup' && <p className="feed-note"/, 'the footer live region must stay mounted with only the Backup note inside it');
  assert.ok(s.includes("if (where === 'footer') {") && s.indexOf("if (where === 'footer') {") < s.indexOf('feed-status-region'), 'the footer variant must be chosen before the top chip is built');
  assert.ok(s.includes("{time != null && <> {t('FEED_STATUS_AS_OF', { time })}</>}"), 'the Delayed chip no longer carries the as-of time');
  /* LIST 2 (Y1): the reading of the feed moved to lib/usePriceFeed.ts, shared with the data age; the chip calls it */
  const hook = read('lib/usePriceFeed.ts'); assert.ok(s.includes('usePriceFeed()'), 'the chip does not read the shared feed hook');
  assert.ok(hook.includes('const state = feedState(store.wsStatus, store.pricesFailed, connecting && waited ? CONNECTING_GRACE_MS : 0, priceAgeMs);'));
  assert.ok(hook.includes('setTimeout(() => setWaited(true), CONNECTING_GRACE_MS)') && hook.includes('return () => clearTimeout(timer);'));
});

test('F5. wiring', () => {
  assert.ok(read('components/MarketProvider.tsx').includes("setStore(s => (s.wsStatus === 'Live' ? { ...s, wsStatus: 'Connecting...' } : s));"));
  const shell = read('components/AppShell.tsx');
  assert.equal((shell.match(/<FeedStatusChip \/>/g) ?? []).length, 1);
  const d = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  assert.ok(d.FEED_STATUS_BACKUP && d.FEED_STATUS_DELAYED && d.FEED_STATUS_AS_OF.includes('{time}'));
});
