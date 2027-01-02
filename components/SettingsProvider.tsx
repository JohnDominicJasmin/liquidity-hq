'use client';
import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useAuth } from './AuthProvider';
import { getSupabase, getAuthToken } from '@/lib/supabase';
import {
  UserSettings, SettingsContext, SettingsLoadStatus,
  DEFAULT_SETTINGS, loadLocalSettings, saveLocalSettings, forgetCachedArenaStrategy, rowToSettings,
  clearLocalSettings, localSettingsOwner, markLocalSettingsOwner,
  loadUnconfirmed, saveUnconfirmed, dropLegacyUnconfirmedKey, noteUnconfirmedAsOf, unconfirmedToResend, type UnconfirmedAsOf,
} from '@/lib/settings';
import { T } from '@/lib/tables';
import { retryWithBackoff } from '@/lib/retryWithBackoff';

/* #1188: retry-with-backoff before declaring a settings save failed, same
   shape as #1119's entitlements fetch - 3 attempts, 1s then 2s backoff. Not
   a new pattern invented for this: reusing #1119's exact numbers on purpose,
   since two different retry shapes in the same codebase is how a third one
   gets written the next time this comes up (#1199 later extracted the loop
   itself into lib/retryWithBackoff.ts, shared with AuthProvider's
   entitlements fetch - these numbers are this caller's own choice, not the
   shared utility's). Most saves that would have failed on a transient blip
   now succeed on attempt 2 or 3 instead of ever reaching the user - this is
   part 1 of #1188's fix; part 2 (this file's own comment on flushToDb below,
   and SettingsSaveToast.tsx) makes the ones that still fail visible; the
   reconciliation gap (a failed save silently overwritten by the next
   sign-in's read) is NOT fixed by either and stays open on #1188. */
const SETTINGS_SAVE_MAX_ATTEMPTS = 3;
const SETTINGS_SAVE_RETRY_BACKOFF_MS = [1000, 2000];

/** The account a session token belongs to (its JWT `sub`), or null when it cannot be read. Used to keep the page-hide save on its own account. */
function tokenSubject(token: string): string | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='))) as { sub?: unknown };
    return typeof json.sub === 'string' ? json.sub : null;
  } catch {
    return null;
  }
}

export default function SettingsProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [settings,   setSettings]   = useState<UserSettings>(DEFAULT_SETTINGS);
  const [loading,    setLoading]    = useState(true);
  /* Which fields are CHOSEN (lib/settings.ts `chosen`): the keys the server holds a write timestamp for, plus the ones edited on this device. */
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set<string>());
  const noteChosen = useCallback((keys: string[]) => { if (keys.length) setChosen(prev => (keys.every(k => prev.has(k)) ? prev : new Set([...prev, ...keys]))); }, []);
  /* THE CHOSEN FIELDS ARE KEPT IN THIS BROWSER, PER ACCOUNT (DATA-1 / QA's settings run): without it a reload showed an empty field for about a second until the settings row came back, and a customer who sees an
     empty box thinks it was lost. The browser's copy of the values is already shown at once; this says which of them are the customer's own. The server's list is still read and wins on the next load. */
  const chosenOwnerRef = useRef<string | null>(null);
  const skipChosenWrite = useRef(false);   // the pass right after an account change still holds the OLD account's set: it must not be written under the new key
  useEffect(() => {
    const id = user?.id ?? null;
    if (id === chosenOwnerRef.current) return;
    chosenOwnerRef.current = id;
    skipChosenWrite.current = true;
    let kept: string[] = [];
    if (id) { try { const j = JSON.parse(localStorage.getItem(`lhq_settings_chosen_v1:${id}`) ?? '[]'); if (Array.isArray(j)) kept = j.filter((k): k is string => typeof k === 'string'); } catch { /* unreadable: nothing kept */ } }
    setChosen(new Set(kept));
  }, [user?.id]);
  useEffect(() => {
    const id = user?.id;
    if (skipChosenWrite.current) { skipChosenWrite.current = false; return; }
    if (!id || chosenOwnerRef.current !== id || chosen.size === 0) return;
    try { localStorage.setItem(`lhq_settings_chosen_v1:${id}`, JSON.stringify([...chosen])); } catch { /* ignore */ }
  }, [chosen, user?.id]);
  // #1246/#1347: see lib/settings.ts's own comment on why this is separate
  // from `loading` and why it's a tri-state, not a boolean. 'loading' until
  // the authoritative source (DB row for a signed-in user, or a confirmed
  // sign-out) has actually been consulted once for the CURRENT account -
  // goes back to 'loading' if the account changes.
  const [settingsLoadStatus, setSettingsLoadStatus] = useState<SettingsLoadStatus>('loading');
  // #1285: 'conflict' joins the set - a save the server accepted but that lost
  // one or more fields to a newer write from another device (see lib/settings.ts).
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error' | 'conflict'>('idle');
  /** The patch of the last save that failed every attempt, for retrySave(). */
  const lastFailedRef = useRef<Partial<UserSettings> | null>(null);
  /* The pending "back to idle" timer of the last result. A new save clears it,
     so a retry started within 3s of a failure is not reset to idle mid-flight
     by the failure's own timer (QA, #1503 follow-up: it flickered). */
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** True while a retry from the toast is on its way into flushToDb. */
  const retryingRef = useRef(false);
  const settleToIdle = (ms: number) => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => { idleTimerRef.current = null; setSaveStatus('idle'); }, ms);
  };

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef  = useRef<Partial<UserSettings> | null>(null);
  /* ROW 391 (PM, 2 Jan 2027): whether an account read has answered in this session (a row applied, or "no row yet"). Until then a re-read whose answer is
     thrown away must not say "ready": the Arena would seed its coin, time frame and strategy from the defaults. */
  const accountReadRef = useRef(false);
  /* THE UNSAVED CHANGES LEFT OVER FROM BEFORE THIS PAGE OPENED (PM, 2 Jan 2027, QA run 53286591799): the only ones the first read sends again, once. A key edited on this
     page leaves the set (its own save sends it), and so does one carried over from the signed-out bucket (sent by the carry-over below). */
  const leftoverRef = useRef<Set<string>>(new Set());
  const saveEpochRef = useRef(0);   // W1: bumped by every edit and save, so a slower re-read can tell it is out of date
  // #1202 core: the last server-confirmed write timestamp per field, as of
  // the most recent DB read (sign-in fetch, refresh(), or a PATCH response).
  // Sent back as `knownAsOf` on the next save so the server can tell "I'm
  // writing based on the version I actually last saw" from "I'm writing
  // blind" - see app/api/settings/route.ts's own accept-rule comment. A ref,
  // not state: purely an outgoing-request input, never rendered.
  const fieldUpdatedAtRef = useRef<Record<string, string>>({});
  /* The last row the SERVER confirmed for this account (set when it is read at sign-in): a save the server refuses puts these values back instead of leaving the refused ones on screen and in this device's cache. */
  const serverSettingsRef = useRef<UserSettings | null>(null);
  /* B5: the token read when an edit is made, so a change still waiting when the page is hidden or closed can be sent at once, with no wait for a token read the closing page may not live to finish. */
  /* The page-hide send's token, with the account it belongs to: a token of another account is never used (security review of #3589). */
  const leaveTokenRef = useRef<{ u: string; tk: string } | undefined>(undefined);
  const currentUserRef = useRef<string | undefined>(user?.id);
  useEffect(() => { currentUserRef.current = user?.id; }, [user?.id]);

  // ── Debounced Supabase upsert ─────────────────────────────────────────────
  // Declared before the effects, not after them. The sign-in effect below calls
  // flushToDb from inside its anti-chop migration branch, and this used to sit
  // further down the file - so that effect closed over a const declared later.
  // It worked, because effects run after the whole component body has, but it is
  // what react-hooks/immutability flags as "cannot access variable before it is
  // declared", and it is only safe by accident: move that call anywhere that
  // runs during render and it becomes a real TDZ crash. Ordering it properly
  // costs nothing - it depends on `user`, which is already available here.
  /* `signal` (onboarding, QA #3133): a caller that gives up on a save aborts it. The request is cancelled, no more attempts are made, no error toast is raised for a save the caller abandoned, and the
     next save in the chain starts at once instead of waiting for the abandoned one to time out. */
  /* SAVES WAIT FOR THE ACCOUNT'S FIRST READ (Q3). An edit made before the sign-in read has landed would go out with no per-field stamps (knownAsOf), the
     route would refuse it as written blind, and the old value would come back. The sign-in effect below closes this gate when it starts the read and
     opens it again when the read lands or fails (at most 15 s), so the save then carries the stamps it has just learned. */
  const readGateRef = useRef<Promise<void>>(Promise.resolve());
  const flushNow = useCallback(async (partial: Partial<UserSettings>, signal?: AbortSignal) => {
    if (signal?.aborted) return false;
    await readGateRef.current;
    if (signal?.aborted) return false;
    /* Signed out (QA, #1503 follow-up): there is no account to save to. When
       this is a retry from the save toast, the toast already shows "Saving…",
       so say it failed rather than return silently and leave it there. The
       patch goes back into lastFailedRef: retrySave() emptied it, and without
       it the next "Try again" would send nothing and the change is lost (QA). */
    if (!user) { if (lastFailedRef.current === null && retryingRef.current) { retryingRef.current = false; lastFailedRef.current = partial; setSaveStatus('error'); settleToIdle(3000); } return false; }
    retryingRef.current = false;
    lastFailedRef.current = null;
    if (idleTimerRef.current) { clearTimeout(idleTimerRef.current); idleTimerRef.current = null; }
    setSaveStatus('saving');
    saveEpochRef.current += 1;   // W1: a save in flight makes an older re-read stand down
    /* S4 (PM's review of #3589): ONE ACCOUNT'S SETTINGS ARE NEVER WRITTEN TO ANOTHER. The save remembers whose edit it is; before every attempt it stops when
       the signed-in user, or the token's own subject, is someone else (an account switched while a retry was waiting). */
    const forUser = user.id;
    let accountChanged = false;
    const otherAccount = () => currentUserRef.current !== forUser;

    // getAuthToken(), not a raw getSession() - #1168. Every settings save in
    // the app runs through this (update() debounces into it), so an unbounded
    // call here left saveStatus stuck on 'saving' forever on a degraded auth
    // backend, with nothing downstream ever given a chance to reset it.
    type AttemptResult =
      | { failed: true }
      | { failed: false; accepted: string[]; rejected: string[]; settings: Record<string, unknown> | null };
    let permanentRefusal = false;
    async function attemptSave(_attemptNumber: number): Promise<AttemptResult> {
      try {
        if (otherAccount()) { accountChanged = true; return { failed: true }; }
        const token = await getAuthToken();
        if (!token) return { failed: true };
        if (otherAccount() || tokenSubject(token) !== forUser) { accountChanged = true; return { failed: true }; }
        // #1202 core: only send a knownAsOf entry for a field this client has
        // actually seen a server-confirmed timestamp for - omitting one for a
        // never-synced field is deliberate, not a gap; see the route's own
        // accept-rule comment for why sending nothing must not read as "no
        // conflict".
        const knownAsOf: Record<string, string> = {};
        for (const key of Object.keys(partial)) {
          const ts = fieldUpdatedAtRef.current[key];
          if (ts) knownAsOf[key] = ts;
        }
        const res = await fetch('/api/settings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ ...partial, knownAsOf }),
          signal,
        });
        if (!res.ok) {
          /* C4: a 4xx other than 401/408/429 is the server REFUSING this patch (an unknown strategy id from an older build, a bad timezone). Retrying it cannot help; it used to retry three times and then keep the key in the
             unconfirmed set for ever, so every later load showed this device's refused value instead of the saved one. */
          if (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 408 && res.status !== 429) permanentRefusal = true;
          return { failed: true };
        }
        const body = await res.json() as { accepted?: string[]; rejected?: string[]; settings?: Record<string, unknown> | null };
        /* #1347 item 10: the route ALWAYS answers a save with both lists (app/api/settings/route.ts). A 200
           without them - an error page, a proxy's body, `{}` - confirmed nothing, and defaulting them to []
           landed here as "nothing rejected", i.e. `saveStatus: 'saved'` for a write that was never
           acknowledged. Treat it as a failed attempt so it retries and, if it keeps happening, reads 'error'. */
        if (!Array.isArray(body.accepted) || !Array.isArray(body.rejected)) return { failed: true };
        return { failed: false, accepted: body.accepted, rejected: body.rejected, settings: body.settings ?? null };
      } catch {
        return { failed: true };
      }
    }

    const { result } = await retryWithBackoff(attemptSave, {
      maxAttempts: SETTINGS_SAVE_MAX_ATTEMPTS,
      backoffMs: SETTINGS_SAVE_RETRY_BACKOFF_MS,
      isCancelled: () => permanentRefusal || accountChanged || otherAccount() || !!signal?.aborted,
    });
    if (accountChanged || otherAccount()) { setSaveStatus('idle'); return false; }   // S4: nothing is kept or shown for the other account

    /* A save the caller abandoned is neither a success nor a failure to report: no toast, no "Try again" for it (the caller says what happened and keeps the answers). */
    if (signal?.aborted && result.failed) { setSaveStatus('idle'); return false; }

    if (permanentRefusal) {
      // Release this device's protection for the refused keys (the server's value wins on the next read) and do not offer "Try again" for a patch the server will refuse every time.
      const stuck = loadUnconfirmed(user.id);
      for (const key of Object.keys(partial)) delete stuck[key];
      saveUnconfirmed(user.id, stuck);
      /* THE REFUSED VALUE GOES BACK TO THE SERVER'S (#1185, "Settings, after a refused save (400) and a reload: the field shows the refused value for about 1 s"): this device's cache still held what the server refused, and the next
         load painted it until the sign-in read replaced it. The refused keys are put back to the last server-confirmed values, on screen and in the cache. */
      const confirmed = serverSettingsRef.current as Record<string, unknown> | null;
      /* a newer edit of the same key made while this save was in flight is left alone (the same "still equals what THIS attempt sent" check the success branch makes) */
      const sentSame = (obj: Record<string, unknown>, key: string) => JSON.stringify(obj[key]) === JSON.stringify((partial as Record<string, unknown>)[key]);
      if (confirmed) {
        setSettings(prev => {
          const next = { ...prev } as Record<string, unknown>;
          for (const key of Object.keys(partial)) if (key in confirmed && sentSame(next, key)) next[key] = confirmed[key];   // a newer edit made while this save was in flight is left alone
          saveLocalSettings(next as unknown as UserSettings, true);
          return next as unknown as UserSettings;
        });
      }
      lastFailedRef.current = null;
      setSaveStatus('error');
      settleToIdle(3000);
      return false;
    }

    if (!result.failed) {
      // The row the server actually holds now, regardless of which fields
      // this attempt won - authoritative ground truth for fieldUpdatedAtRef
      // and for reconciling anything rejected below.
      const freshRow = result.settings;
      if (freshRow?.field_updated_at && typeof freshRow.field_updated_at === 'object') {
        fieldUpdatedAtRef.current = freshRow.field_updated_at as Record<string, string>;
        noteChosen(Object.keys(fieldUpdatedAtRef.current));
      }

      const unconfirmed = loadUnconfirmed(user.id);
      /* THE LAST SERVER-CONFIRMED VALUES MOVE WITH EVERY ACCEPTED SAVE (QA, pin S5): a later refusal puts a key back to what the server holds NOW (timezone A accepted, then a bad timezone refused: back to A, not to the sign-in value). */
      if (serverSettingsRef.current) {
        const base = { ...serverSettingsRef.current } as Record<string, unknown>;
        for (const key of result.accepted) if (key in (partial as Record<string, unknown>)) base[key] = (partial as Record<string, unknown>)[key];
        serverSettingsRef.current = base as unknown as UserSettings;
      }
      for (const key of result.accepted) {
        // #1188 part 3 + PM/DevOps's #1202 catch: only clear the marker if
        // the stored value still equals what THIS attempt actually sent.
        // Without this check, a newer edit to the same key made WHILE this
        // attempt was in flight (update() already overwrote the map entry
        // with the newer value) would have its protection deleted here by
        // an older attempt confirming an older value - the newer edit is
        // then unprotected and never retried.
        if (JSON.stringify(unconfirmed[key]) === JSON.stringify((partial as Record<string, unknown>)[key])) {
          delete unconfirmed[key];
        }
      }
      // #1202 core: a rejected field lost to a newer confirmed write on
      // another device. The conflict is now resolved by an authoritative
      // answer, not a guess - adopt the server's actual value and release
      // this device's protection for it, the same way applyDbSettings
      // would if this had arrived via a fresh sign-in instead.
      if (result.rejected.length > 0 && freshRow) {
        for (const key of result.rejected) delete unconfirmed[key];
        setSettings(prev => {
          const merged = { ...prev } as Record<string, unknown>;
          for (const key of result.rejected) if (key in freshRow) merged[key] = freshRow[key];
          saveLocalSettings(merged as unknown as UserSettings);
          return merged as unknown as UserSettings;
        });
      }
      saveUnconfirmed(user.id, unconfirmed);

      // #1285: 'conflict', not 'error' - this attempt succeeded (the server
      // answered and this device's local state was just brought current
      // via freshRow/the rejected-key merge above), it just didn't win every
      // field. Tab B in the issue's repro got a 200 and kept showing its own
      // stale value until reload; the fix is adopting the server's value
      // immediately (above) and surfacing that a value changed, not
      // silently, but also not as a failure the user would think to retry.
      saveEpochRef.current += 1;   // W1: and so does a save that has landed
      setSaveStatus(result.rejected.length > 0 ? 'conflict' : 'saved');
      settleToIdle(result.rejected.length > 0 ? 3000 : 2000);
      return true; // saved, or saved with a field the server kept from a newer write (#1285): either way the request landed
    }
    /* Every attempt failed. `saveStatus: 'error'` is #1188 part 2's signal -
       SettingsSaveToast.tsx renders it from anywhere, not just /settings.
       These keys stay in the unconfirmed set (update() already added them
       before this ever ran) - #1188 part 3's applyDbSettings below is what
       stops the next sign-in's DB read from silently overwriting them with
       the stale value this save was trying to replace. */
    lastFailedRef.current = partial;
    setSaveStatus('error');
    settleToIdle(3000);
    return false;
  // settleToIdle only touches refs and a state setter, both stable.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  /* SAVES RUN ONE AT A TIME (C1). Each save sends, per field, the server timestamp this tab last SAW (knownAsOf), and that timestamp is only updated when a save finishes, retries included. Two saves of the same field that
     overlapped (an edit made while the first was still sending or backing off, up to about 3 s) both carried the OLD timestamp: the second was rejected by the server as a conflict with the first, the user's newer edit was reverted to
     the older value and a conflict toast showed. A save now waits for the one before it, so it starts from the timestamp that save produced. */
  const flushChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const flushToDb = useCallback((partial: Partial<UserSettings>, signal?: AbortSignal, asOf?: UnconfirmedAsOf): Promise<boolean> => {
    /* `asOf`: an unsaved edit sent again after a read carries what this device knew when it was made (lib/settings.ts unconfirmedToResend). The screen keeps this
       device's value for those fields, so that is what it knows of them until the server answers; the answer's row then sets the times again. */
    if (asOf) flushChainRef.current = flushChainRef.current.then(() => {
      const known = { ...fieldUpdatedAtRef.current };
      for (const [k, ts] of Object.entries(asOf)) { if (ts) known[k] = ts; else delete known[k]; }
      fieldUpdatedAtRef.current = known;
    });
    const run = flushChainRef.current.then(() => flushNow(partial, signal));
    flushChainRef.current = run.catch(() => false);
    return run;
  }, [flushNow]);
  const flushRef = useRef(flushToDb);   // S1: the current save for the page-hide effect, which runs once per user
  useEffect(() => { flushRef.current = flushToDb; }, [flushToDb]);

  /* The save toast's "Try again" (#1498): the toast keeps an error on screen
     until the visitor acts, so this re-sends exactly the patch that failed.
     Its keys are still in the unconfirmed set (update() put them there), so
     a retry that fails again leaves them protected the same way. */
  const retrySave = useCallback(() => {
    const failed = lastFailedRef.current;
    if (!failed) return;
    lastFailedRef.current = null;
    retryingRef.current = true;
    void flushToDb(failed);
  }, [flushToDb]);

  // Applies a DB-confirmed row without letting it silently overwrite a field
  // this browser has an unconfirmed local write for - #1188 part 3. Shared by
  // the sign-in effect and refresh() below, which had the identical
  // unconditional-overwrite bug (refresh() exists specifically for
  // server-initiated writes like the Telegram webhook, so a poll landing
  // mid-edit on some OTHER field must not clobber that edit either).
  //
  // Deliberately does NOT re-push unconfirmed fields to the server. An
  // earlier version retried them automatically on every fresh sign-in, using
  // their current (stale) local value - QA traced the real consequence: on
  // device A, a failed save leaves a key unconfirmed with A's OLD value; if
  // device B then successfully saves a NEWER value for that same key, A's
  // next sign-in would keep A's stale value locally (correct, this function's
  // whole job) and then PUSH it back to the server (not this function's job),
  // silently overwriting B's newer, already-confirmed write - repeating on
  // every sign-in until it happened to land. Keeping the local value is the
  // fix; writing it back over someone else's newer change is a different,
  // unsolved problem (no timestamp exists to decide who actually wins) -
  // tracked on #1202, not solved here. This function's contract stays
  // narrow: protect the field locally, touch nothing server-side.
  //
  // Reads the protected value from the unconfirmed MAP itself, never from
  // `settings`/`lhq_settings_v1` - PM/DevOps caught a real cross-account leak
  // in an earlier version that read the value from there: that cache is
  // shared across whichever account most recently used this tab, so it could
  // hold account B's real value at the moment account A's own unconfirmed
  // field was being restored, showing B's setting as A's own, permanently.
  // Storing the value alongside the marker (lib/settings.ts) removes that
  // shared-cache dependency entirely.
  const applyDbSettings = useCallback((userId: string, dbSettings: UserSettings) => {
    serverSettingsRef.current = dbSettings;
    markLocalSettingsOwner(userId);
    const unconfirmed = loadUnconfirmed(userId);
    const keys = Object.keys(unconfirmed);
    if (keys.length === 0) {
      setSettings(dbSettings);
      saveLocalSettings(dbSettings);
      return;
    }
    // Record<string, unknown>, not a per-key generic like #1188 part 3 used
    // against `settingsRef` - the source here is `unconfirmed[key]`, which
    // has already crossed a JSON.parse boundary and is `unknown` by
    // construction, so there is no real UserSettings-typed value left to
    // type-check dest[key] against. Same trade rowToSettings already makes
    // for a DB row.
    const merged = { ...dbSettings } as Record<string, unknown>;
    for (const key of keys) {
      if (!(key in merged)) continue; // stale key from a removed field - ignore
      merged[key] = unconfirmed[key];
    }
    setSettings(merged as unknown as UserSettings);
    saveLocalSettings(merged as unknown as UserSettings);
  }, []);

  // ── Initialise from localStorage immediately (no flash of defaults) ──────
  useEffect(() => {
    setSettings(loadLocalSettings());
    setLoading(false);
  }, []);

  // ── When user signs in: fetch from Supabase and override localStorage ────
  useEffect(() => {
    // QA caught this, #1119-shaped: `user` starts null on every page load,
    // before AuthProvider's session check has resolved - `!user` alone
    // cannot tell "genuinely signed out" from "not known yet" and was
    // treating the second as the first. That wiped clearUnconfirmedKeys()
    // against a merely-not-yet-resolved session on every cold reload, before
    // the protection it exists for ever got a chance to run - reproduced as
    // 10000 -> 55555 -> reload -> back to 10000, marker already gone. Same
    // owner ruling as #1119 applies here: unknown is not a negative. Wait
    // for authLoading to actually settle before treating a null user as a
    // real sign-out.
    if (authLoading) return;
    // #1202 symptom 3: drops the pre-#1202 global unconfirmed-keys key once
    // authLoading settles, regardless of whether a real user resolves -
    // nothing can attribute that legacy key to any one account (see
    // dropLegacyUnconfirmedKey's own comment for why this drops rather than
    // migrates), so there is no "right" account to move it into.
    dropLegacyUnconfirmedKey();
    if (!user) {
      // #1202 symptom 3: used to call clearUnconfirmedKeys() here - needed
      // when the key was global, since a stale marker from THIS account
      // could otherwise wrongly protect a field for the NEXT account signed
      // in on a shared browser. Now namespaced by user id, so a different
      // account's sign-in reads its own key and never sees this one -
      // nothing left here to protect against.
      // #1246: a confirmed sign-out IS an authoritative answer - there is no
      // row to wait for, so DEFAULT_SETTINGS is correct as-is and a consumer
      // gating on settingsLoadStatus should not stay blocked forever here.
      // #1263 box 33: the cached Arena strategy belonged to the account that left; it must not tell the pre-paint hint "none" for the next one.
      forgetCachedArenaStrategy();
      // Settings are reset per account at sign-out.
      if (localSettingsOwner() !== null) { clearLocalSettings(); setSettings(DEFAULT_SETTINGS); }
      setSettingsLoadStatus('ready');
      return;
    }
    // Settings are reset per account at sign-out (and on a change of account).
    { const owner = localSettingsOwner(); if (owner !== null && owner !== user.id) { clearLocalSettings(); setSettings(DEFAULT_SETTINGS); } }
    const sb = getSupabase();
    // #1347 item 8: used to just `return` here, leaving settingsLoadStatus
    // at whatever it already was (permanently 'loading' on a fresh session)
    // with no error surfaced - a signed-in user with no client got a silent,
    // permanent skeleton. 'error' at least gives StrategyPanel a real state
    // to render instead of pretending the read is still in flight forever.
    if (!sb) { setSettingsLoadStatus('error'); return; }
    /* C2: an edit made before the account was known (auth still loading, or signed out) is held in the 'anon' unconfirmed bucket; the debounced save found no user and dropped its pending patch, and applyDbSettings never read
       that bucket, so the account's saved row overwrote the edit when the user resolved. It is now moved into the account's own unconfirmed set and saved once the account's row has been read. */
    let anonPatch: Record<string, unknown> | null = null;
    try { const own0 = loadUnconfirmed(user.id); const anon0 = loadUnconfirmed('anon'); leftoverRef.current = new Set(Object.keys(own0).filter(k => !(k in anon0))); }
    catch { leftoverRef.current = new Set(); }
    try {
      const anon = loadUnconfirmed('anon');
      if (Object.keys(anon).length > 0) {
        const own = loadUnconfirmed(user.id);
        for (const [k, v] of Object.entries(anon)) if (!(k in own)) own[k] = v;
        saveUnconfirmed(user.id, own);
        saveUnconfirmed('anon', {});
        anonPatch = anon;
      }
    } catch { /* storage unavailable: nothing to carry over */ }
    setLoading(true);
    // #1246: a new account id means its row hasn't been read yet, even
    // though the PREVIOUS account's had - without this, switching accounts
    // in one session would leave settingsLoadStatus 'ready' from the old
    // account for the instant before the new read resolves.
    setSettingsLoadStatus('loading');
    accountReadRef.current = false;   // row 391: a new account has not been read yet
    let openGate: () => void = () => {};
    readGateRef.current = new Promise<void>((resolve) => { openGate = resolve; });
    const gateTimer = setTimeout(() => openGate(), 15_000);
    const readSettled = () => { clearTimeout(gateTimer); openGate(); };
    sb.from(T.user_settings)
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        readSettled();
        if (data) {
          const row = data as Record<string, unknown>;
          const s   = rowToSettings(row);
          // #1202 core: seed the known-as-of map from this read before
          // anything else touches it, so the very first save this session
          // makes already carries real per-field timestamps.
          if (row.field_updated_at && typeof row.field_updated_at === 'object') {
            fieldUpdatedAtRef.current = row.field_updated_at as Record<string, string>;
            noteChosen(Object.keys(fieldUpdatedAtRef.current));
          }
          applyDbSettings(user.id, s);
          /* AN UNSAVED CHANGE IS SENT AGAIN (code review, PM 2 Jan 2027): it was laid over the server's value above and never sent after a reload. Sent with what the device
             knew when it was made, so a newer edit from another device still wins (and is then shown here). */
          { const resend = unconfirmedToResend(user.id, s as unknown as Record<string, unknown>, leftoverRef.current); leftoverRef.current = new Set(); if (resend) void flushToDb(resend.partial as Partial<UserSettings>, undefined, resend.asOf); }

          // One-time migration: Arena's Anti-Chop Filter toggle used to be a
          // localStorage-only setting the server (Telegram alerts) could
          // never see. The anti_chop_enabled column backfilled every
          // existing row to its default (false) on creation - not null - so
          // there's no way to tell "never set" apart from "explicitly off"
          // from the DB value alone. A dedicated migrated-marker is the only
          // reliable one-time gate; without it this would silently clobber
          // whatever this browser had the legacy key set to.
          try {
            if (!localStorage.getItem('lhq_anti_chop_migrated')) {
              const legacy = localStorage.getItem('lhq_anti_chop_enabled');
              if (legacy != null) {
                const legacyVal = legacy === 'true';
                setSettings(prev => ({ ...prev, anti_chop_enabled: legacyVal }));
                // #1188 part 3: this is a local write same as any update()
                // call, so it needs the same unconfirmed-until-saved marker -
                // otherwise a reload between now and this flush landing would
                // let applyDbSettings silently revert the migrated value.
                const unconfirmed = loadUnconfirmed(user.id);
                unconfirmed.anti_chop_enabled = legacyVal;
                saveUnconfirmed(user.id, unconfirmed);
                pendingRef.current = { ...(pendingRef.current ?? {}), anti_chop_enabled: legacyVal };
                if (debounceRef.current) clearTimeout(debounceRef.current);
                debounceRef.current = setTimeout(() => {
                  if (pendingRef.current) { flushToDb(pendingRef.current); pendingRef.current = null; }
                }, 800);
              }
              localStorage.setItem('lhq_anti_chop_migrated', '1');
            }
          } catch { /* ignore */ }
        } else if (!error) {
          // No row yet: the defaults, with this account's own unconfirmed choices (those made signed out in this browser included) on top.
          clearLocalSettings();
          applyDbSettings(user.id, DEFAULT_SETTINGS);
        }
        if (anonPatch && !error) void flushToDb(anonPatch as Partial<UserSettings>);
        setLoading(false);
        // #1347 item 2: `error` used to be dropped entirely by the
        // `{ data }` destructure above, so a real Postgrest-level failure
        // (RLS denial, transient DB error) was indistinguishable from "no
        // row yet for a new user" - both landed here and both reported
        // 'ready' with DEFAULT_SETTINGS standing in as a confirmed answer.
        // `data` with no `error` (a real row) and no `data` with no `error`
        // (genuinely new user, nothing saved yet) are both honest 'ready'
        // outcomes; only a real `error` is not.
        if (!error) accountReadRef.current = true;
        setSettingsLoadStatus(error ? 'error' : 'ready');
      }, () => { readSettled(); setLoading(false); setSettingsLoadStatus('error'); });
  }, [user?.id, authLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Re-read from Supabase on demand ───────────────────────────────────────
  // Same read as the sign-in effect above, minus the one-time anti-chop
  // migration (that must stay one-time). Exposed on the context for flows
  // where the server writes a setting behind the client's back - the Telegram
  // link code is redeemed by the bot webhook, so the Alerts page polls this to
  // notice the connection landed. Also StrategyPanel's Retry action once
  // settingsLoadStatus is 'error' (#1347 item 2).
  //
  // Deliberately does NOT set 'loading' at the start, unlike the sign-in
  // effect: this runs as a background poll (Alerts page) as well as an
  // explicit Retry, and flashing every settingsLoadStatus consumer's loading
  // state (StrategyPanel's skeleton) on each poll tick would be a new,
  // worse annoyance than the bug this fixes.
  //
  // STICKY 'ready' (#1347): a failed refresh must never demote a status that
  // has already reached 'ready' back to 'error' - `refresh` is consumed by
  // the Alerts page too, and that provider is app-wide, so a network blip on
  // an unrelated background poll would otherwise lock the Arena panel's
  // write guard even though `settings` still holds correct, already-loaded
  // data. 'error' means "we have never successfully read this," which is
  // only true the first time this fails, before anything has landed - the
  // functional setState form checks that rather than overwriting blindly.
  const refresh = useCallback(async (again?: unknown): Promise<boolean> => {   // `again` is true only for the one read-once-more below (a click handler may pass an event)
    if (!user) return false;
    const sb = getSupabase();
    if (!sb) { setSettingsLoadStatus(prev => prev === 'ready' ? prev : 'error'); return false; }
    /* W1 (navigation plan): a re-read that started before an edit or a save answers with the old row. Applied, it put the old value back on screen although
       the new one was saved. When anything was edited or saved while it ran, its answer is not applied (the screen already holds the newer value). */
    const epoch = saveEpochRef.current;
    const { data, error } = await sb.from(T.user_settings)
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) { setSettingsLoadStatus(prev => prev === 'ready' ? prev : 'error'); return false; }
    /* ROW 391: the answer is thrown away (an edit or a save landed meanwhile). "ready" only once an account read has answered this session; before that the
       status stays as it is and the account is read once more (a second thrown-away answer leaves it to the sign-in read, which is still running). */
    if (saveEpochRef.current !== epoch) {
      if (accountReadRef.current) { setSettingsLoadStatus('ready'); return false; }
      return again === true ? false : refresh(true);
    }
    if (data) {
      const row = data as Record<string, unknown>;
      const s = rowToSettings(row);
      if (row.field_updated_at && typeof row.field_updated_at === 'object') {
        fieldUpdatedAtRef.current = row.field_updated_at as Record<string, string>;
        noteChosen(Object.keys(fieldUpdatedAtRef.current));
      }
      applyDbSettings(user.id, s);
    }
    // A successful refresh always confirms 'ready', whether or not a row
    // came back - never a demotion, so unconditional is correct here.
    accountReadRef.current = true;
    setSettingsLoadStatus('ready');
    return !!data;
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* A STALE TAB BECOMES CURRENT BEFORE THE USER EDITS (path 11 hunt, PM 2026-12-12). There was no cross-tab or cross-device sync: a second tab or phone kept its old values until it wrote, and then the server rejected its edit
     (a newer value was stored) and the tab showed the "conflict" toast with the user's own click thrown away. Now a tab that becomes visible or gets focus reads the account again (at most every 30 s), unless an edit of
     its own is still waiting to be saved: that one saves first. The read is the existing refresh(), which keeps this device's unconfirmed edits. */
  const lastFocusRefreshRef = useRef(0);
  useEffect(() => {
    if (!user?.id) return;
    const onBack = () => {
      if (document.visibilityState === 'hidden') return;
      if (pendingRef.current) return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < 30_000) return;
      lastFocusRefreshRef.current = now;
      void refresh();
    };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    return () => { document.removeEventListener('visibilitychange', onBack); window.removeEventListener('focus', onBack); };
  }, [user?.id, refresh]);

  /* A CHANGE MADE JUST BEFORE CLOSING STILL REACHES THE ACCOUNT (B5). update() saves 800 ms after the last edit; a tab closed, or hidden and then discarded, inside that time lost the change on the
     server (it stayed only in this browser). When the page is hidden or goes away with a change still waiting, it is sent now, with a request the browser finishes after the page is gone (keepalive).
     If the page lives on (only hidden), the answer is used like any save: the field times move and the confirmed keys leave the unconfirmed set. Nothing is re-sent when the page loads again. */
  useEffect(() => {
    if (!user?.id) return;
    const forUser = user.id;
    /* S1 (PM's review of #3589): when that one request fails while the page lives on (only hidden), the keys not edited again since go back to the pending
       change and the normal save sends them when the page is shown again, so the account does not keep the old value. A refusal (400, 403, 409, 422) is final. */
    /* Only while this user's effect is live: a failed send that answers after a sign-out or an account switch puts nothing back (the patch is that user's). */
    let active = true;
    const putBack = (partial: Partial<UserSettings>) => {
      if (!active) return;
      const back: Partial<UserSettings> = { ...partial, ...(pendingRef.current ?? {}) };
      pendingRef.current = back;
      // S3: the failed answer arrived after the page was shown again: the normal save runs at once rather than waiting for the next hide and show.
      if (document.visibilityState === 'visible' && !debounceRef.current) { pendingRef.current = null; void flushRef.current(back); }
    };
    const sendNow = () => {
      const partial = pendingRef.current;
      const kept = leaveTokenRef.current;
      const token = kept && kept.u === forUser && tokenSubject(kept.tk) === forUser ? kept.tk : undefined;
      if (!partial || !token) return;
      if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null; }
      pendingRef.current = null;
      const knownAsOf: Record<string, string> = {};
      for (const key of Object.keys(partial)) { const ts = fieldUpdatedAtRef.current[key]; if (ts) knownAsOf[key] = ts; }
      void fetch('/api/settings', {
        method: 'PATCH', keepalive: true,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...partial, knownAsOf }),
      }).then(async res => {
        if (!res.ok) { if (![400, 403, 409, 422].includes(res.status)) putBack(partial); return; }
        const body = await res.json() as { accepted?: string[]; settings?: Record<string, unknown> | null };
        const row = body.settings;
        if (row?.field_updated_at && typeof row.field_updated_at === 'object') fieldUpdatedAtRef.current = row.field_updated_at as Record<string, string>;
        if (!Array.isArray(body.accepted)) return;
        const unconfirmed = loadUnconfirmed(forUser);
        for (const key of body.accepted) if (JSON.stringify(unconfirmed[key]) === JSON.stringify((partial as Record<string, unknown>)[key])) delete unconfirmed[key];
        saveUnconfirmed(forUser, unconfirmed);
      }).catch(() => { putBack(partial); /* not confirmed: the keys stay unconfirmed, so the next read keeps this device's value; sent again when shown */ });
    };
    const onHidden = () => {
      if (document.visibilityState === 'hidden') { sendNow(); return; }
      // Shown again: a change put back after a failed send goes through the normal save, with its retries.
      const waiting = pendingRef.current;
      if (active && waiting && !debounceRef.current) { pendingRef.current = null; void flushRef.current(waiting); }
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', sendNow);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onHidden); window.removeEventListener('pagehide', sendNow);
      // The account changed or signed out: a change still waiting, its token and its failed save belong to the old one and are never sent for the next.
      if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null; }
      pendingRef.current = null;
      leaveTokenRef.current = undefined;
      lastFailedRef.current = null;
    };
  }, [user?.id]);

  const update = useCallback((partial: Partial<UserSettings>) => {
    // 0. Whatever is edited here is now chosen
    noteChosen(Object.keys(partial));
    // 1. Update local state immediately
    setSettings(prev => {
      const next = { ...prev, ...partial };
      saveLocalSettings(next, !!user?.id);
      return next;
    });

    // #1188 part 3: mark these keys unconfirmed SYNCHRONOUSLY, before the
    // debounce below even fires - a reload that happens before the save is
    // ever attempted (not just before it completes) must still protect this
    // field from applyDbSettings' next DB read.
    //
    // #1202 symptom 3: 'anon' is a deliberate shared bucket, not a namespacing
    // gap - a signed-out edit has no account row to reconcile against yet
    // (applyDbSettings only ever runs once a real user.id resolves), so there
    // is nothing for a shared anonymous bucket to wrongly protect. Matches
    // this key's pre-#1202 behaviour exactly for that one case.
    const unconfirmedUserId = user?.id ?? 'anon';
    const unconfirmed = loadUnconfirmed(unconfirmedUserId);
    noteUnconfirmedAsOf(unconfirmedUserId, unconfirmed, Object.keys(partial), fieldUpdatedAtRef.current);   // what this device knew when the edit was made
    for (const k of Object.keys(partial)) leftoverRef.current.delete(k);   // its own save below sends it, not the first read's resend
    for (const [key, val] of Object.entries(partial)) unconfirmed[key] = val;
    saveUnconfirmed(unconfirmedUserId, unconfirmed);

    // 2. Merge into pending batch and schedule debounced save
    pendingRef.current = { ...(pendingRef.current ?? {}), ...partial };
    saveEpochRef.current += 1;   // W1: an edit too
    if (user?.id) { const forU = user.id; void getAuthToken().then(tk => { if (tk && currentUserRef.current === forU && tokenSubject(tk) === forU) leaveTokenRef.current = { u: forU, tk }; }).catch(() => {}); }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      if (pendingRef.current) {
        flushToDb(pendingRef.current);
        pendingRef.current = null;
      }
    }, 800);
  }, [flushToDb, user?.id]);

  /* SAVE AND WAIT (onboarding, #1113). `update()` returns at once and saves 800ms later, so a caller that must not
     act until the write has LANDED had nothing to wait on. This does exactly what `update()` does to local state and to
     the unconfirmed marker, then flushes now (taking along anything `update()` had batched and not yet sent) and
     resolves true when the server accepted the save, false when every attempt failed. A failed save stays in
     `lastFailedRef`, so the save toast's "Try again" still works. Signed out: false, there is no account to save to. */
  const saveNow = useCallback(async (partial: Partial<UserSettings>, signal?: AbortSignal): Promise<boolean> => {
    setSettings(prev => {
      const next = { ...prev, ...partial };
      saveLocalSettings(next, !!user?.id);
      return next;
    });
    const unconfirmedUserId = user?.id ?? 'anon';
    const unconfirmed = loadUnconfirmed(unconfirmedUserId);
    noteUnconfirmedAsOf(unconfirmedUserId, unconfirmed, Object.keys(partial), fieldUpdatedAtRef.current);
    for (const k of Object.keys(partial)) leftoverRef.current.delete(k);   // sent by this save, not by the first read's resend
    for (const [key, val] of Object.entries(partial)) unconfirmed[key] = val;
    saveUnconfirmed(unconfirmedUserId, unconfirmed);
    if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null; }
    const batch = { ...(pendingRef.current ?? {}), ...partial };
    pendingRef.current = null;
    return flushToDb(batch, signal);
  }, [flushToDb, user?.id]);

  // Memoized for the same reason LabelsProvider's is: this provider wraps the
  // whole app, so a fresh object literal here re-rendered every useSettings()
  // consumer on every render of this component, regardless of whether any
  // setting actually changed. update/refresh/flushToDb are already useCallback'd,
  // so the identity is stable until the values genuinely move.
  const value = useMemo(
    () => ({ settings, loading, settingsLoadStatus, saveStatus, update, saveNow, refresh, retrySave, chosen }),
    [settings, loading, settingsLoadStatus, saveStatus, update, saveNow, refresh, retrySave, chosen],
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}
