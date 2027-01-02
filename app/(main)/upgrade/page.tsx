'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TRIAL_DAYS } from '@/lib/limits';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { useServerNow } from '@/lib/useNow';
import { trialDaysLeft } from '@/lib/trialDays';
import { useLazyPart } from '@/lib/useLazyPart';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { WHOP_MANAGE_URL, askCheckoutPlan, hostedCheckoutUrlFor } from '@/lib/checkout';
import UpgradeOffer from '@/components/UpgradeOffer';
import PlanCompareTable from '@/components/PlanCompareTable';
import { usePriceQuote } from '@/lib/usePriceQuote';
import { usd, type BillingPeriod, type PlanId } from '@/lib/pricing';
import { signInWallHref } from '@/lib/signInWall';
import LoadingState from '@/components/LoadingState';
import { PaymentReceived } from '@/components/StateArt';
import ProWelcome from '@/components/ProWelcome';
import { EntitlementUnknownCard } from '@/components/UpgradeGateModal';
import { useLabels } from '@/lib/labels';
import { reportShownError } from '@/lib/shownErrors';
import { getAuthToken } from '@/lib/supabase';
import EmailLinked from '@/components/EmailLinked';
import { currentBackMark, useBackCloses } from '@/lib/useBackCloses';
import { PICKED_PLAN_KEY } from '@/lib/userDraft';

/* #1606: the embedded Whop checkout. Loaded only when a plan is picked (client only), so the Whop SDK is not part of this page's first load. */
/** Stands in for the address while the sentence label is split around it, so the address can be rendered bold. */
const EMAIL_TOKEN = '\u0000EMAIL\u0000';

/* #1630: WHAT CAN BE BOUGHT, AND AT WHAT PRICE, COMES FROM THE SERVER. The four new plans' checkout links are server-only settings, so the page
   asks /api/pricing for the prices (lib/usePriceQuote.ts) and /api/checkout/plan for the plan to open when the button is pressed (N1: if that
   answer has another price than the button, nothing opens and the button shows the new price). No plan is sold every two weeks any more. */
const parsePeriod = (raw: string | null | undefined): BillingPeriod | null => (raw === 'monthly' || raw === 'annual' ? raw : null);
/** The renewal sentence next to the pay form, with the price of the plan that is opening (PM, 2026-12-23: read before paying). */
const RENEWAL_NOTE = { monthly: 'UPGRADE_RENEWAL_NOTE_MONTHLY', annual: 'UPGRADE_RENEWAL_NOTE_ANNUAL' } as const;
/** The plan the server chose for this checkout: its Whop plan and the price it opens at. */
interface CheckoutChoice { plan: PlanId; period: BillingPeriod; usd: number; whopPlanId: string; environment: 'production' | 'sandbox' }


export default function UpgradePage() {
  const { user, loading, isPro, isTrial, paidLapsed, trialEndsAt, entitlementsLoading, entitlementStatus, retryEntitlements } = useAuth();
  /* Past the paid period with a renewal Whop could not charge (GET /api/subscription: paymentFailed): the card update is shown first, above the
     plans. The plans stay on sale: a new plan's payment ends the old subscription at Whop (lib/whopGrant.ts stopSupersededMemberships; a past-due
     one ends at once), and the flag turns off once Whop says the old one is over. Asked only for an account whose stored plan is Pro. */
  const [renewalUnpaid, setRenewalUnpaid] = useState(false);
  useEffect(() => {
    if (!user?.id || !paidLapsed) { setRenewalUnpaid(false); return; }
    let live = true;
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) return;
        const r = await fetch('/api/subscription', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
        const j = r.ok ? ((await r.json().catch(() => null)) as { paymentFailed?: boolean } | null) : null;
        if (live) setRenewalUnpaid(j?.paymentFailed === true);
      } catch { /* nothing to say */ }
    })();
    return () => { live = false; };
  }, [user?.id, paidLapsed]);
  const router = useRouter();
  /* READ IN A MOUNT EFFECT, GUARDED - superseding the two headings below, which say the opposite and
     are kept because the race they describe is real and the guard exists to answer it. The sequence was:
     read in an effect (lost the race), read during render (fixed the race, broke hydration), and now
     read in an effect with the redirect refusing to decide until it has landed. Only the third gets
     both. Heading text left in place rather than rewritten, so the next person sees why "just read it
     during render" was tried and what it cost.

     ORIGINAL NOTE (#1630, QA's finding). These three used to be set by the
     `useEffect` further down, and React runs effects in DECLARATION order - so on any mount where auth
     was already resolved, the redirect effect above fired with `arrivedFromPurchase` still false and
     bounced a Pro buyer to /arena before the marker had ever been read. It presented as width-specific
     and was not: it depends on whether the session is resolved at first commit, which varies with cache
     and timing, not with viewport.
     `useSearchParams` is SSR-safe and gives the right value on the FIRST render, so no effect can lose
     the race. The same race applied to `status`/`payment`, so those move too rather than leaving one
     half fixed. */
  /* SUPERSEDED HEADING, accurate only about `useSearchParams`: "READ ONCE DURING THE FIRST RENDER,
   * not with useSearchParams and not in an effect." The useSearchParams half still holds and is the
   * reason this is not the obvious one-liner. The "not in an effect" half is what caused #1630
   * defect 2 and is corrected below.
   *
   * `useSearchParams()` was the obvious tool and it BREAKS THE BUILD: it opts a client component out
   * of static prerendering unless the whole thing sits inside <Suspense>, and `next build` fails with
   * "useSearchParams() should be wrapped in a suspense boundary at page /upgrade". tsc and `next dev`
   * both pass - only the production prerender catches it. Wrapping a 722-line page in Suspense would
   * make its entire prerendered HTML a fallback, and `force-dynamic` would give up this page's static
   * render and be the first in app/(main) to do so. Neither cost is worth paying for three query
   * params.
   *
   * A lazy useState initializer runs during the FIRST render on the client, which is all the race
   * needed - the redirect effect can no longer run before the marker is known. On the server it
   * returns the empty string, so the prerender is unchanged.
   *
   * ON HYDRATION, which is the thing to check before copying this: nothing these three values affect
   * is rendered during hydration. The banner is gated on `purchaseReady`, which requires auth and the
   * entitlement read to have settled, and neither has on the first client render. The redirect guard
   * is not rendered output at all. So the server's HTML and the client's first render agree. */
  /* CORRECTION TO THE PARAGRAPH ABOVE, WHICH WAS WRONG ABOUT HYDRATION (#1630 defect 2). It said
     "the server's HTML and the client's first render agree". They do not. A lazy initializer runs
     during the first CLIENT render, so that render saw `?status=canceled` while the server's HTML was
     built without it - React #418, a text mismatch, reported on /upgrade?status=canceled. The reasoning
     that failed is worth keeping: it checked that nothing these values GATE is rendered during
     hydration (true - the banner needs `purchaseReady`), and concluded the renders agree. But
     `returnStatus` also feeds COPY further down, and "nothing I thought of renders it" is not the same
     measurement as "the two renders are identical".

     So the first client render is now identical to the server's by construction: '' on both, with the
     URL read in a mount effect. `queryRead` is what keeps #2073's race fixed - see the redirect effect. */
  const [rawQuery, setRawQuery] = useState('');
  const [queryRead, setQueryRead] = useState(false);
  useEffect(() => {
    /* Declared BEFORE the redirect effect, but that is not what makes this safe: state set in an
       effect is not visible to ANY effect in the same commit, so the redirect effect below cannot see
       `rawQuery` on this pass regardless of order. `queryRead` is the guard that does the work. */
    setRawQuery(window.location.search);
    setQueryRead(true);
  }, []);
  const searchParams = useMemo(() => new URLSearchParams(rawQuery), [rawQuery]);
  const rawStatus = searchParams.get('status');
  const returnStatusRaw: null | 'succeeded' | 'failed' | 'canceled' =
    rawStatus === 'succeeded' || rawStatus === 'failed' || rawStatus === 'canceled' ? rawStatus : null;
  const returnHasPaymentId = /^pay_[A-Za-z0-9]+$/.test(searchParams.get('payment') ?? '');
  const arrivedFromPurchase = searchParams.get('purchase') === 'whop';
  /* The query is now the source of truth, so a banner cannot be cleared by setting state to null the
     way `choosePlan` used to. Picking a new plan still dismisses whatever the previous visit's return
     said - a stale "that payment did not go through" above a fresh checkout panel is worse than no
     line at all - so the dismissal is its own flag rather than a mutation of the parsed query. */
  const [bannersDismissed, setBannersDismissed] = useState(false);
  /* WHICH plan is redirecting, not just whether one is (#1423). A single boolean
     drove every button's label, so clicking one plan made all three read
     "Redirecting to checkout…". Holding the plan lets only the clicked button
     change label while all three still disable, so a second plan cannot be
     clicked mid-navigation. */
  const [redirecting, setRedirecting] = useState<null | BillingPeriod>(null);
  const isRedirecting = redirecting !== null;
  const redirectingRef = useRef(false);
  redirectingRef.current = isRedirecting;
  /* #861: paying is two steps. A plan button no longer navigates - it picks the
     plan, and a panel then asks HOW to pay. One payment method exists today, and
     the panel still shows, so the page does not change shape for the buyer on
     the day a second method is added. */
  const [selectedPlan, setSelectedPlan] = useState<null | BillingPeriod>(null);
  /* #1630: the row picked on the page (yearly or monthly), the price the server quotes for each, and the plan the server chose for the open checkout. */
  const [period, setPeriod] = useState<BillingPeriod>('monthly');
  const quote = usePriceQuote();
  const [choice, setChoice] = useState<CheckoutChoice | null>(null);
  const [asking, setAsking] = useState(false);
  const [offerAlert, setOfferAlert] = useState<string | null>(null);
  /* V2 (navigation plan, 2026-12-25): the checkout panel being OPEN is its own state, apart from the plan picked. Back (or the X, or Escape) closes the panel and the
     picked plan stays; the pick is also kept for this tab, so coming back from the refund policy finds it picked. */
  const [panelOpen, setPanelOpen] = useState(false);
  /* #1606: the embedded checkout could not load (Whop's script blocked, network down): the panel shows the hosted link instead. */
  const [embedFailed, setEmbedFailed] = useState(false);
  /* Z5: the checkout's file is loaded by lib/useLazyPart.ts, not React.lazy: a file that fails to load shows the existing fallback (its line and the
     hosted checkout) and a Try again, instead of the page's error screen while someone is about to pay. */
  const [embedAttempt, setEmbedAttempt] = useState(0);
  /* #1606 follow-up: at phone width the embedded checkout gets the full width (owner, "this look squeezed"). Our page gutter, our box padding and Whop's own band and
     card used to stack to a ~262 px form at 390 px; now only a 12 px gutter is left around it. Desktop is unchanged. */
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 480px)');
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  /* #1606: where Whop sent the buyer back from the embedded checkout. `status` is read BEFORE anything is said (a declined or abandoned off-site step
     lands here too). Pro is granted by the webhook only, so even 'succeeded' says only that the payment arrived. */
  /* #1614: "Payment received" is the one line that claims something good, so it also needs the payment id Whop adds to the return (pay_...). A bare
     /upgrade?status=succeeded, typed or crafted by anyone, shows nothing. It is still only a line: Pro comes from the webhook, never from this. */
  const returnStatus = bannersDismissed ? null
    : returnStatusRaw === 'succeeded' && !returnHasPaymentId ? null
    : returnStatusRaw;
  /* #1630: Whop's HOSTED checkout sends the buyer to /upgrade with NO params at all, so none of the
     #1606/#1614 machinery above fires and nobody is told the purchase worked. Signed out they see the
     bare pricing page; a Pro account gets the silent bounce to /arena below. `?purchase=whop` is the
     marker PM sets on that redirect so the page at least knows the visitor came from a checkout.

     IT IS DISPLAY-ONLY AND MUST NEVER CLAIM A PAYMENT. Unlike `status=succeeded`, which #1614 pairs
     with a `pay_...` id precisely so a crafted URL says nothing, this carries NO evidence - anyone can
     type it. So it never grants anything (Pro comes from the webhook, as before) and its copy is
     conditional on what we can actually verify: the entitlement. QA's control is the rule here - a
     visit without paying must produce no false claim - which is why the strings below say "if you've
     just completed a purchase" rather than "payment received". The one line that does state a fact,
     "You're on Pro", is gated on `isPro`, which comes from the entitlement read and not from the URL. */
  /** A visitor who came back from a checkout, by either route. Suppresses the silent bounce. */
  const fromCheckout = arrivedFromPurchase || returnStatus !== null;
  /** The plan button that opened the panel, so closing it can return focus there. */
  const panelOpener = useRef<HTMLElement | null>(null);
  /* "Upgrade to Pro" on the Pro card reveals the billing choices (Danivy's flow, #861). It only shows
     them: nothing is chosen, charged or navigated until a plan button is pressed. */
  const { t, locale } = useLabels();
  /* A trial account is on Pro features, not on Free: the Free card must not call Free its plan, and the Pro card says so with the trial days left. The buy buttons stay, so they can pay before the trial ends. */
  /* PM's words: paying during the trial adds the exact time left after the paid period (lhq_extend_subscription_keep_trial). The days are counted by
     lib/trialDays.ts, the same count as the plan badge and the trial banner, so one screen shows one number; the line promises "the rest of your trial",
     which is exactly what is added. */
  const nowMs = useServerNow(60_000);
  const trialMsLeft = isTrial && trialEndsAt ? trialEndsAt - nowMs : NaN;   // trialEndsAt is already ms since epoch (AuthProvider)
  const trialDays = Number.isFinite(trialMsLeft) ? trialDaysLeft(trialMsLeft) : 0;
  /* With no time left (0) the Pro card keeps the trial's end date, as before. */
  const trialEnds = isTrial && trialEndsAt ? new Date(trialEndsAt).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  useEffect(() => {
    if (loading) return;
    // Pro users already have everything this page sells - send them
    // onward. Logged-out visitors see the pricing itself (no redirect);
    // login is only required at the actual "Get Pro" click, in
    // handleCheckout below - a pricing page that bounces anonymous
    // visitors before they've seen a price is pure conversion friction.
    /* #1630: NOT when the visitor just came back from a checkout. This redirect doubles as the
       success signal for the embedded flow - the poll below re-reads the plan and the moment it says
       Pro, this fires - and that is exactly the defect QA found: the buyer is dumped into Arena with
       nothing having confirmed the purchase worked. A Pro account that arrived from a checkout gets
       the confirmation below and a button; it chooses when to leave. A Pro account that merely
       navigated to /upgrade still goes straight on, because for them this page sells nothing. */
    /* #2073's race, re-guarded after #1630 moved the URL read into an effect. `fromCheckout` is
       false until that effect lands, so without this a Pro buyer would be bounced to /arena one
       commit before the marker was read - which is the bug the `!fromCheckout` guard exists to stop.
       Deciding nothing until the URL is known is the only correct order here. */
    if (!queryRead) return;
    if (isPro && !fromCheckout) { router.replace('/arena'); return; }
    // `loading` has to be here, not just read. The effect bails out while auth
    // is still resolving, and without loading in the list it never re-runs when
    // that resolves - it only re-runs if isPro itself changes. A Pro user whose
    // role landed before the loading flag cleared would hit the early return
    // once and then never be redirected, sitting on a pricing page for a plan
    // they already pay for.
    // fromCheckout (#1630): it resolves from the URL in an effect, so it is false on the very first
    // run. Without it here the effect would not re-run when it flips true, and a Pro buyer would be
    // bounced to /arena a tick before the marker was read - the exact bug this guard exists to stop.
  }, [isPro, loading, router, fromCheckout, queryRead]);

  /* Coming BACK from the payment page. The browser can restore this page from
     its back/forward cache with its state intact, which would leave
     `redirecting` set and every button disabled with no way to clear it but a
     reload. A restored page is one the buyer returned to, so nothing is
     redirecting any more. */
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) setRedirecting(null); };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  /* Step 1. An account is still required before paying: the payment is matched
     to it afterwards by the account id bound to the link, so a payer with no
     account has nothing to unlock. */
  async function choosePlan(plan: BillingPeriod) {
    /* The plan the visitor chose travels through the sign-up and the setup, and is chosen again on the way back (?plan=, preselected below). */
    if (!user) { router.push(signInWallHref(`/upgrade?plan=${plan}`, '/upgrade')); return; }
    if (document.activeElement instanceof HTMLElement) panelOpener.current = document.activeElement;
    setOfferAlert(null);
    setAsking(true);
    /* #1630 N1: the server says which plan opens and at what price. If that is not the price on the button, nothing opens: the button shows the
       new price and the person presses it again. A 401 sends them to sign in again; anything else says try again. */
    let answer: CheckoutChoice | null = null;
    {
      const a = await askCheckoutPlan(plan, (await getAuthToken().catch(() => null)) ?? null);
      if (a.kind === 'sign-in') { setAsking(false); router.push(signInWallHref(`/upgrade?plan=${plan}`, '/upgrade')); return; }
      const j = a.kind === 'ok' ? a.choice : null;
      if (j) {
        if (j.usd !== quote[plan]?.usd) {
          // U6 (PM): ask for the whole quote again, so both rows, the button and the first-50 line move together.
          quote.reload();
          setOfferAlert(t('UPGRADE_OFFER_PRICE_CHANGED', { price: usd(j.usd) }));
          setAsking(false);
          return;
        }
        answer = { plan: j.plan as PlanId, period: j.period, usd: j.usd, whopPlanId: j.whopPlanId, environment: j.environment };
      }
    }
    setAsking(false);
    if (!answer) { setOfferAlert(t('UPGRADE_OFFER_TRY_AGAIN')); return; }
    setChoice(answer);
    setEmbedFailed(false);
    setBannersDismissed(true);
    setSelectedPlan(plan);
    setPanelOpen(true);
    try { sessionStorage.setItem(PICKED_PLAN_KEY, plan); } catch { /* storage blocked: the pick lasts this visit */ }
  }

  /* Closing the panel (#861, owner 2026-09-30): an X, and Escape from anywhere
     on the page. Focus goes back to the plan button that opened it, so a
     keyboard user is not dropped at the top of the page. Not while redirecting:
     the payment page is already loading. */
  const closePanel = useCallback(() => {
    if (redirectingRef.current) return;   // N1: the payment page is already loading
    setPanelOpen(false);   // V2: the plan stays picked
    const opener = panelOpener.current;
    panelOpener.current = null;
    if (opener?.isConnected) opener.focus();
  }, []);
  useEffect(() => {
    if (!panelOpen || isRedirecting) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closePanel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panelOpen, isRedirecting, closePanel]);
  /* N1 (PM's review of #3590): `panelOpen` alone. With `&& !isRedirecting` the hook's cleanup ran when Pay started its navigation and took its own Back step a moment
     later, which a browser may treat as cancelling the way to the checkout. While redirecting, closePanel does nothing. */
  useBackCloses(panelOpen, closePanel, 'upgrade-checkout');   // V2: Back closes only the checkout
  /* U4 (PM): the checkout opens under the whole top part, below the chart on a phone. When it opens the page scrolls to it and the focus moves to
     its title, so a press never looks like nothing happened. No smooth scroll for a reader who asked for reduced motion. */
  const panelAnchor = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!panelOpen) return;
    const id = requestAnimationFrame(() => {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      panelAnchor.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      document.getElementById('checkout-method-title')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [panelOpen]);


  /* Coming back from the embedded checkout (#1606): Whop adds `payment` and `status` to the return URL. Anything other than the three documented values is
     ignored. The query is deliberately NOT stripped afterwards: history.replaceState here makes Next's router re-render the route and this state is lost
     (measured: the banner vanished), so a reload shows the line again, which is harmless (a Pro account is sent on to /arena anyway). */
  /* After a payment that went through, the webhook unlocks Pro a moment later. Ask for the plan again every few seconds for about two minutes; the
     existing effect above sends the account to /arena the moment it reads Pro. Nothing is claimed in the meantime. */
  /* #1630: the hosted-checkout marker polls too. A buyer who arrives via `?purchase=whop` is in the
     same position as one returning from the embedded flow - the webhook is about to land - so they
     get the same re-read rather than being told to refresh by hand. `isPro` ends it: once the plan
     reads Pro the confirmation below switches to "You're on Pro" and there is nothing left to poll. */
  /* OWNER-RULES 30 (142d): the page does the checking, for as long as a payment can reasonably take: every 6 s for 2 minutes, then every 30 s for 10 more.
     Only then does it say so and name the one thing that can still be wrong (a payment made with another email address). */
  const [checkGaveUp, setCheckGaveUp] = useState(false);
  const claimNow = useCallback(async () => {
    try {
      const token = await getAuthToken();
      if (!token) return;
      /* ROW 310: 15 s at most. A claim that runs out is NOT a failure: the waiting line stays and the next check asks again (and reads the plan, which shows a
         claim that was in fact made). Nothing here ever says the payment did not arrive. */
      const r = await fetch('/api/whop/claim', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ recheck: true }), signal: deadlineSignal(15_000) });
      const b = r.ok ? ((await r.json().catch(() => null)) as { granted?: number } | null) : null;
      if (b && typeof b.granted === 'number' && b.granted > 0) retryEntitlements();
    } catch { /* the next check asks again */ }
  }, [retryEntitlements]);
  /* The customer paid and the account still does not read Pro after the checks: the worst "couldn't" this page can show, so we are told (lib/shownErrors.ts). */
  useEffect(() => { if (checkGaveUp) reportShownError('payments', 'UPGRADE_PURCHASE_PENDING_LATE2', { source: 'server' }); }, [checkGaveUp]);
  useEffect(() => {
    if (!user || isPro) return;
    // A failed or canceled return is not checked for, even with the marker.
    if (returnStatus !== 'succeeded' && !(arrivedFromPurchase && !returnStatus)) return;
    setCheckGaveUp(false);
    let n = 0;
    let id: number | undefined;
    const tick = () => {
      if (++n > 40) { setCheckGaveUp(true); return; }
      retryEntitlements();
      /* 142y: every 5th check also asks for a claim on the account's CURRENT address (a payment made with another email, the address since changed). */
      if (n % 5 === 0) void claimNow();
      id = window.setTimeout(tick, n < 20 ? 6000 : 30000);
    };
    id = window.setTimeout(tick, 6000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returnStatus, arrivedFromPurchase, isPro, user?.id]);

  /* Step 2. The link is read for the plan that was picked, never another one. */
  /* #1606: the signed-in account's email goes to Whop filled and locked, so the payment is matched to THIS account. Signed out: no email, the plain link. */
  const accountEmail = user?.email ?? null;
  const whopUrl = choice && selectedPlan ? hostedCheckoutUrlFor(choice, accountEmail) : null;
  /* The embedded checkout opens the plan the server chose (#1630), never one read from the page. */
  const embed = choice && selectedPlan ? { planId: choice.whopPlanId, environment: choice.environment } : null;
  /* #1630 item 37, 142y: the signed account binding Whop records against the payment (lib/whopAccountBinding.ts), asked for once when a signed-in buyer opens the checkout. undefined = still asking,
     null = none (the payment is then matched by the typed email, as before). The embed waits for the answer because Whop takes metadata at create only; a slow or failed answer is `null` after 5 s. */
  const [binding, setBinding] = useState<Record<string, string> | null | undefined>(undefined);
  useEffect(() => { setBinding(undefined); }, [user?.id]);
  useEffect(() => {
    if (!user?.id || !selectedPlan || binding !== undefined) return;
    let live = true;
    (async () => {
      try {
        const token = await getAuthToken();
        const r = await fetch('/api/whop/binding', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(5000) });
        const j = r.ok ? ((await r.json().catch(() => null)) as { metadata?: Record<string, string> | null } | null) : null;
        if (live) setBinding(j?.metadata ?? null);
      } catch { if (live) setBinding(null); }
    })();
    return () => { live = false; };
  }, [user?.id, selectedPlan, binding]);
  /* `purchase=whop` marks the return: a payment finished in the element may come back with no `status`, and the marker starts the same checking as the hosted
     checkout's return, so Pro switches on without a reload. Display only, as the marker always is. */
  const embedReturnUrl = typeof window === 'undefined' ? '' : `${window.location.origin}/upgrade?purchase=whop`;
  function payWithWhop() {
    if (!selectedPlan || !whopUrl) return;
    setRedirecting(selectedPlan);
    window.location.href = whopUrl;
  }

  /* #1740: CAN WE SAFELY OFFER A PURCHASE YET? Separate from whether the page may RENDER.

     The page used to return a full-page spinner while auth or the entitlement read was outstanding, so the
     server sent no copy at all - production served 64 words and no <h1>, all of it shared chrome. The plan
     names, prices and comparison are public information a crawler should have; only the CONTROLS depend on
     knowing who is asking.

     SO THIS SPLITS THE #1309 item 12 GATE RATHER THAN REMOVING IT. That gate exists because `isPro` is false
     until the subscription read settles, and a Pro account was shown checkout buttons in the meantime - its
     own comment says "fix before they open", and Whop is the next thing to open. Relaxing it wholesale to
     server-render the page would re-open exactly that, for real money this time. Gating the controls instead
     keeps it closed: a subscriber never sees a buy button, and a crawler still gets the page.

     Undecided reads as NOT ready, deliberately. A crawler missing a button costs nothing; a subscriber being
     offered a purchase they already made costs a refund and a support thread. */
  const purchaseReady = !loading && !(user && entitlementsLoading);
  /* A PLAN CHOSEN BEFORE SIGNING UP IS CHOSEN AGAIN ON THE WAY BACK (PM 2026-12-11, conversion): ?plan= is allow-listed (lib/checkout.ts parseCheckoutPlan), acts once, and only for an account that can buy. */
  const planFromLink = parsePeriod(searchParams.get('plan'));
  const planPreselected = useRef(false);
  useEffect(() => {
    if (planPreselected.current || !planFromLink || !user || !purchaseReady || isPro || quote.status !== 'ready' || !quote[planFromLink]) return;
    planPreselected.current = true;
    setPeriod(planFromLink);
    void choosePlan(planFromLink);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planFromLink, user?.id, purchaseReady, isPro, quote.status]);
  /* V2: a plan picked earlier in this tab is picked again on return (the panel stays closed); a ?plan= link above wins. */
  const pickRestored = useRef(false);
  useEffect(() => {
    if (pickRestored.current || !queryRead || planFromLink || !user || !purchaseReady || isPro) return;
    pickRestored.current = true;
    let kept: string | null = null;
    try { kept = sessionStorage.getItem(PICKED_PLAN_KEY); } catch { /* storage blocked */ }
    const plan = parsePeriod(kept);
    if (plan) {
      setPeriod(plan);
      /* N4: back on the checkout's own history step (from the refund policy): the checkout opens again (asked of the server once more), so Back closes it and a further Back leaves. */
      if (currentBackMark() === 'lhq-back-upgrade-checkout') void choosePlan(plan);
    }
  }, [queryRead, planFromLink, user, purchaseReady, isPro]);
  /* 142bb: no plan is offered to an account that has Pro, or while a payment it just made is still being recorded. If the wait ends without Pro the buttons come back under
     the line that says what to do, so nobody is stuck. Signed out, the banner offers sign in and create account instead (142qa2). */
  /* FIRST-HOUR BUG HUNT #5 (PM 2026-12-11): a payment that came back as succeeded (it carries Whop's payment id) and has not unlocked Pro after the whole wait is NOT offered again: the buttons used to return
     under the line, and a buyer who followed them paid twice. The banner says so and offers Contact support; the account is matched by a person. */
  const nothingToSell = isPro || returnStatus === 'succeeded';
  const paidSignedOut = returnStatus === 'succeeded' && !loading && !user;


  const embedPart = useLazyPart('checkout', () => import('@/components/WhopCheckoutEmbed'), embed && accountEmail && !embedFailed ? embedAttempt : null);
  const WhopCheckoutEmbed = embedPart.Comp;
  useEffect(() => { if (embedPart.failed) setEmbedFailed(true); }, [embedPart.failed]);
  const embedded = !!(embed && accountEmail && !embedFailed);
  const embedPhone = embedded && narrow;
  const methodPanel = selectedPlan && panelOpen && (
    <div
      data-testid="checkout-method-panel"
      data-plan={selectedPlan}
      role="group"
      aria-labelledby="checkout-method-title"
      style={embedPhone
        // Phone, embedded: no side padding, no frame. The page's side space here is 16 px (main) + 24 px (page body) = 40 px; the negative margin takes it down to 12 px; the lines inside keep their own 12 px.
        ? { position: 'relative', width: 'calc(100% + 56px)', marginInline: -28, borderRadius: 0, padding: '12px 0', background: 'transparent', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }
        : { position: 'relative', width: '100%', maxWidth: embedded ? 520 : 440, borderRadius: 16, padding: '20px 24px', background: 'var(--bg1)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}
    >
      {/* 32x32 hit area, above SC 2.5.8's 24px minimum; the glyph stays small. */}
      <button
        type="button"
        data-testid="checkout-method-close"
        onClick={closePanel}
        disabled={isRedirecting}
        aria-label={t('UPGRADE_METHOD_PANEL_CLOSE_ARIA')}
        title={t('UPGRADE_METHOD_PANEL_CLOSE_ARIA')}
        style={{ position: 'absolute', top: 4, right: 4, width: 44, height: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 'var(--fs-body)', lineHeight: 1, color: 'var(--txt3)', background: 'transparent', border: 'none', borderRadius: 8, cursor: isRedirecting ? 'default' : 'pointer' }}
      >
        ✕
      </button>
      {/* Side padding keeps a long title clear of the X. */}
      <div id="checkout-method-title" tabIndex={-1} style={{ outline: 'none',  fontSize: 'var(--fs-label)', fontWeight: 700, color: 'var(--txt)', padding: '0 40px', textAlign: 'center' }}>
        {t('UPGRADE_WHOP_PANEL_TITLE')}
      </div>
      {/* One method, so the panel is the same height for every plan: the notes below are constant (the BoomFi-only "billed weekly" note and
          the ghost grid that held its height are gone, #1567). */}
      {/* Signed in: which email checkout uses and what it is for (#1606; Whop's own page cannot show our text, so it is said here, above the button).
          Signed out: the plain reminder, there is no address to show. */}
      {accountEmail ? (
        // One sentence, the email bold (owner, #1606). The label carries {email}; it is split on a token so the address can be bold without HTML in a label.
        <p data-testid="checkout-method-whop-email-note" data-prefilled="1" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', margin: 0, lineHeight: 1.6, textAlign: 'center', overflowWrap: 'anywhere', padding: embedPhone ? '0 12px' : 0 }}>
          {(() => {
            const parts = t('UPGRADE_WHOP_EMAIL_SENTENCE', { email: EMAIL_TOKEN }).split(EMAIL_TOKEN);
            return <>{parts[0]}<strong data-testid="checkout-method-whop-email-line" style={{ color: 'var(--txt)', fontWeight: 700 }}>{accountEmail}</strong>{parts.slice(1).join('')}</>;
          })()}
        </p>
      ) : (
        <p data-testid="checkout-method-whop-email-note" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', margin: 0, lineHeight: 1.6, textAlign: 'center' }}>
          {t('UPGRADE_WHOP_EMAIL_NOTE')}
        </p>
      )}
      {/* BEFORE THE PAY FORM, in the normal text colour: what the buyer signs up to is read before paying (PM, 2026-12-23). The price and period are the chosen plan's own labels. */}
      <p data-testid="checkout-method-renewal-note" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt)', margin: 0, lineHeight: 1.6, textAlign: 'center', padding: embedPhone ? '0 12px' : 0 }}>
        {t(RENEWAL_NOTE[selectedPlan], { price: usd(choice ? choice.usd : (quote[selectedPlan]?.usd ?? 0)) })}
      </p>
      {/* THE TAX IS NAMED BEFORE PAYING (owner via PM, 31 Dec, item 5): Whop is the seller on the receipt and adds the tax of the buyer's country at checkout. */}
      <p data-testid="checkout-method-tax-note" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt)', margin: 0, lineHeight: 1.6, textAlign: 'center', padding: embedPhone ? '0 12px' : 0 }}>
        {t('UPGRADE_CHECKOUT_TAX_NOTE')}
      </p>
      {embed && accountEmail && !embedFailed ? (
        <>
          {/* While the checkout is open the floating Ask AI button is hidden: on a phone it sat over the right end of Whop's Address field (owner,
              #1606 review). Scoped to this page and this state with an inline rule, so nothing global changes. */}
          <style>{'.gchat-fab{display:none !important}'}</style>
            {/* key: Whop's Checkout opens its session for the plan it first got and does not reload when the plan prop changes, so a second pick left the card on one plan and the payment on another. A new plan is a new mount. */}
            {binding === undefined || !WhopCheckoutEmbed
              ? <p style={{ margin: 0, padding: '24px 0', textAlign: 'center', fontSize: 'var(--fs-caption)', color: 'var(--txt3)' }}>{t('UPGRADE_WHOP_EMBED_LOADING')}</p>
              : <WhopCheckoutEmbed key={`${embed.planId}:${embedAttempt}`} planId={embed.planId} email={accountEmail} environment={embed.environment} returnUrl={embedReturnUrl} onFailed={() => setEmbedFailed(true)} metadata={binding ?? undefined} compact={narrow} />}
          {/* Near the Join button (owner, #1606): the payment is made in the element above, so it is not "finish on Whop" here. */}
          <p data-testid="checkout-method-whop-final-note" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', margin: 0, lineHeight: 1.6, textAlign: 'center', padding: embedPhone ? '0 12px' : 0 }}>
            {t('UPGRADE_WHOP_FINAL_NOTE')}
          </p>
        </>
      ) : (
        <>
          {embedFailed && (
            <button type="button" data-testid="checkout-method-whop-embed-retry" className="lt-inline-hit" onClick={() => { setEmbedFailed(false); setEmbedAttempt(a => a + 1); }}
              style={{ alignSelf: 'center', minHeight: 44, background: 'none', border: 'none', color: 'var(--accent)', fontSize: 'var(--fs-caption)', cursor: 'pointer' }}>{t('COMMON_TRY_AGAIN')}</button>
          )}
          {embedFailed && (
            <p data-testid="checkout-method-whop-embed-fallback" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt2)', margin: 0, lineHeight: 1.6, textAlign: 'center' }}>{t('UPGRADE_WHOP_EMBED_FALLBACK')}</p>
          )}
      {whopUrl && (
        <button
          data-testid="checkout-method-whop"
          onClick={payWithWhop}
          disabled={isRedirecting}
          style={{ fontSize: 'var(--fs-data)', fontWeight: 700, color: 'var(--on-accent)', background: 'var(--accent-solid)', padding: '14px 32px', borderRadius: 12, border: 'none', cursor: isRedirecting ? 'default' : 'pointer', opacity: isRedirecting ? 0.7 : 1 }}
        >
          {isRedirecting ? t('UPGRADE_CHECKOUT_BUTTON_REDIRECTING') : t('UPGRADE_WHOP_CTA')}
        </button>
      )}
      {/* The hosted link (the embedded checkout could not load, or this plan's link has no plan id): where payment happens and that sales are final. No cancel, refund, card or crypto claim: copy says only what the product does today. */}
      <p data-testid="checkout-method-whop-checkout-note" style={{ fontSize: 'var(--fs-caption)', color: 'var(--txt3)', margin: 0, lineHeight: 1.6, textAlign: 'center' }}>
        {t('UPGRADE_WHOP_CHECKOUT_NOTE')}
      </p>
        </>
      )}
    </div>
  );

  /* #1810 items 6 and 10: what a buyer must be able to see BEFORE paying - when
     the subscription starts, that payments are final, where the cancellation
     and EU withdrawal wording lives, and WHO THEY ARE BUYING FROM. EU and UK
     distance-selling rules expect the trader's identity and a contact route to
     be reachable before the purchase, not only inside Terms. Rendered in both
     checkout states and deliberately NOT in the coming-soon state, where there
     is nothing to buy and a seller disclosure would be noise.

     IT DOES NOT SAY "ACCESS STARTS IMMEDIATELY", although the tracker's wording
     for item 10 did. A Whop payment does not unlock the account by itself - the
     unlock waits for a recorded payload (#1567), which is the whole reason the
     owner had UPGRADE_TRUST_INSTANT_ACCESS taken out of TRUST_LABELS on
     2026-09-30. Promising instant access here would reinstate the exact claim
     he removed, one block further down the same page. "Once your payment is
     recorded" is what actually happens. */
  const purchaseTerms = (
    <div style={{ maxWidth: 520, textAlign: 'center', fontSize: 'var(--fs-caption)', color: 'var(--txt3)', lineHeight: 1.7 }}>
      <p style={{ margin: 0 }}>{t('UPGRADE_PURCHASE_TERMS_NOTE')}</p>
      <p style={{ margin: '8px 0 0' }}>
        {/* NO NAME AND NO COUNTRY, by the owner's decision of 2026-10-31: "don't reveal
            anything about me". He was shown the exact wording of three options and chose
            this one knowing the Privacy Policy states the country.

            This line used to interpolate TRADER_LEGAL_NAME and TRADER_COUNTRY, and the
            placeholder-warning block that stood under it is gone with them - not because
            the name was confirmed, but because there is no longer a name to confirm.
            lib/traderIdentity.ts is deleted; the disclosure it was built for in #1810 was
            reversed.

            WHAT THAT BLOCK WAS FOR, kept because the defect it records is the reason this
            line ever got special treatment (#1824, found by QA). /security showed the
            unconfirmed-name warning and this page did not, so the one line whose entire
            job is to say who is selling read "Sold by PLACEHOLDER - LEGAL NAME NOT YET
            CONFIRMED" directly above the checkout buttons, with nothing marking it. The
            design was never in dispute - it had been applied to one of the two surfaces.
            It was deliberately NOT solved by dropping the seller line while the name was
            unconfirmed: its absence is the exact thing the disclosure rule is about, so a
            silent omission would have traded a visible wrong name for an invisible missing
            one. None of that mechanism exists now, and the history is here rather than
            only in the git log because the next person to touch this line will want to
            know why it was ever load-bearing. */}
        <EmailLinked text={t('UPGRADE_SELLER_IDENTITY_NOTE')} />
      </p>
      {/* inline-flex + minHeight 44 (page 3 review: touch size): standalone links, so WCAG 2.2 SC 2.5.8's
          inline-in-a-sentence exception does not cover them. */}
      <p style={{ margin: '8px 0 0', display: 'flex', gap: 16, justifyContent: 'center', flexWrap: 'wrap' }}>
        <Link href="/refund" style={{ color: 'var(--txt3)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
          {t('PF_LINK_REFUND')}
        </Link>
        <Link href="/security" style={{ color: 'var(--txt3)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
          {t('UPGRADE_LINK_SECURITY_DATA')}
        </Link>
      </p>
    </div>
  );

  /* #1309 item 12: this used to wait only for sign-in. `isPro` is false until the subscription read settles,
     so a Pro account saw the checkout buttons for as long as that took (payments are not live, so nobody
     could be charged twice today - fix before they open). A signed-in visitor now waits for the plan; if it
     could not be read at all, the page says so and offers a retry rather than selling Pro to someone who may
     already have it. Signed-out visitors are unaffected: entitlementsLoading settles false for them. */
  /* Only `isPro` still replaces the whole page: a subscriber is being sent elsewhere, so there is nothing
     here for them. `loading` and `entitlementsLoading` now suppress the CONTROLS (see purchaseReady above)
     rather than the page, which is what puts the copy in the server HTML. */
  /* `!fromCheckout` IS LOAD-BEARING (#1630 defect 1). This said `if (isPro)`, which promised a
     redirect that the effect above deliberately does not perform when the visitor arrived from a
     checkout - so a Pro account on /upgrade?purchase=whop sat on "Redirecting..." forever (QA sampled
     24s), and UPGRADE_PURCHASE_PRO below was unreachable: the one screen that confirms a purchase
     worked could never be seen by the person who had just paid.
     The two conditions have to agree, because this copy is a PROMISE about what the effect will do.
     The `isPro ? ... : ...` here was also dead - it is inside `if (isPro)` - so it always read
     REDIRECTING; collapsed to the one message it actually showed. */
  if (isPro && !fromCheckout) {
    return <LoadingState message={t('UPGRADE_LOADING_REDIRECTING')} fullPage />;
  }
  if (user && entitlementStatus === 'unknown') {
    return (
      <div className="upgrade-term-wrap" style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--txt)', padding: '56px 24px' }}>
        <div style={{ maxWidth: 560, margin: '0 auto' }}>
          <EntitlementUnknownCard title={t('UPGRADE_HERO_TITLE2')} onRetry={retryEntitlements} />
        </div>
      </div>
    );
  }

  return (
    <div className="upgrade-term-wrap" style={{ minHeight: '100vh', background: 'var(--bg)', color: 'var(--txt)', fontFamily: 'inherit' }}>

      {/* Nav. Not on the welcome screen: a second bordered bar inside the app's own header was a box in a box (page 3). */}
      {!isPro && (
      <nav style={{ position: 'sticky', top: 0, zIndex: 100, background: 'var(--bg)', padding: '0 24px', height: 52, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {/* minHeight for WCAG 2.2 SC 2.5.8 - a standalone back link, not one
            inside a sentence, so the inline exception does not apply. Was 44x20. */}
        <Link href="/arena" style={{ fontSize: 'var(--fs-label)', color: 'var(--txt3)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6, minHeight: 44 }}>
          {t('UPGRADE_BACK_LABEL')}
        </Link>
        <span style={{ fontSize: 'var(--fs-card-title)', fontWeight: 800, color: 'var(--txt)' }}>
          LiquidityHQ
        </span>
        <div style={{ width: 48 }} />
      </nav>
      )}

      {/* Page body */}
      <div style={{ maxWidth: 1080, margin: '0 auto', padding: 'clamp(28px, 5vw, 56px) clamp(20px, 3vw, 32px) clamp(40px, 6vw, 72px)' }}>

        {/* #1606: where Whop sent the buyer back from the embedded checkout. Says only what is known: the payment arrived (Pro follows from the webhook),
            or it did not go through. It never says "you are Pro" from the URL: once the ACCOUNT reads Pro, the banner below takes over (142ba). */}
        {renewalUnpaid && !isPro && !returnStatus && (
          <div role="alert" data-testid="upgrade-renewal-unpaid" style={{ maxWidth: 520, margin: '0 auto 28px', padding: '14px 18px', color: 'var(--txt)', fontSize: 'var(--fs-label)', lineHeight: 1.5, textAlign: 'center' }}>
            {t('UPGRADE_RENEWAL_UNPAID')}
            <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center' }}>
              <a href={WHOP_MANAGE_URL} target="_blank" rel="noopener noreferrer" className="lp-btn-primary" aria-label={t('PAYMENT_FAILED_LINK_LABEL')} style={{ minHeight: 44 }}>{t('PAYMENT_FAILED_LINK')}</a>
            </div>
          </div>
        )}

        {returnStatus && !isPro && (
          <div role="status" data-testid="upgrade-return-banner" data-status={returnStatus} style={{ maxWidth: 520, margin: '0 auto 28px', padding: '14px 18px', color: 'var(--txt)', fontSize: 'var(--fs-label)', lineHeight: 1.5, textAlign: 'center' }}>
            {returnStatus === 'succeeded' && <div style={{ marginBottom: 12 }}><PaymentReceived /></div>}
            {paidSignedOut ? t('UPGRADE_RETURN_SIGNED_OUT') : returnStatus === 'succeeded' ? t(checkGaveUp ? 'UPGRADE_PURCHASE_PENDING_LATE2' : 'UPGRADE_RETURN_PENDING') : returnStatus === 'failed' ? t('UPGRADE_RETURN_FAILED') : t('UPGRADE_RETURN_CANCELED')}
            {returnStatus === 'succeeded' && checkGaveUp && !paidSignedOut && (
              <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center' }}>
                <Link href="/contact" className="lp-btn-primary" data-testid="upgrade-return-contact" style={{ minHeight: 44 }}>{t('UPGRADE_PURCHASE_CONTACT_LINK')}</Link>
              </div>
            )}
            {paidSignedOut && (
              <div style={{ marginTop: 12, display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                <Link href={`/login?next=${encodeURIComponent('/upgrade?purchase=whop')}`} className="lp-btn-primary" data-testid="upgrade-return-signin" style={{ minHeight: 44 }}>{t('UPGRADE_PURCHASE_SIGN_IN_CTA')}</Link>
                <Link href={`/login?signup=1&next=${encodeURIComponent('/upgrade?purchase=whop')}`} className="lp-btn-primary" data-testid="upgrade-return-signup" style={{ minHeight: 44 }}>{t('LOGIN_CREATE_ACCOUNT_BUTTON')}</Link>
              </div>
            )}
          </div>
        )}
        {/* #1630: the hosted checkout's own confirmation. Three states, and which one shows is decided
            by the ENTITLEMENT, never by the URL - the marker only says "this visitor came from a
            checkout", which anyone can fake by typing it.

            So: the only sentence that states a fact ("You're on Pro") is behind `isPro`, read from the
            entitlement. The other two are conditional - "if you've just completed a purchase" - and
            are true sentences to read even for someone who typed the URL and paid nothing, which is
            QA's control for this box.

            It is suppressed while the entitlement is still loading, because the pending line would
            otherwise flash at a Pro buyer for the moment before their plan resolves - telling them to
            wait a few minutes for something they already have. `returnStatus` takes precedence: a
            buyer with a real payment id gets the stronger banner above and does not need this. */}
        {/* A Pro account only gets this far on a return from a checkout, so it sees this confirmation whichever way it came back. */}
        {(isPro || (arrivedFromPurchase && !bannersDismissed && !returnStatus)) && purchaseReady && (
          <div
            role="status"
            data-testid="upgrade-purchase-banner"
            data-state={isPro ? 'pro' : user ? 'pending' : 'signed-out'}
            style={isPro ? { margin: '0 auto' } : { maxWidth: 520, margin: '0 auto 28px', padding: '14px 18px', color: 'var(--txt)', fontSize: 'var(--fs-label)', lineHeight: 1.5, textAlign: 'center' }}
          >
            {isPro ? <ProWelcome /> : user ? t(checkGaveUp ? 'UPGRADE_PURCHASE_PENDING_LATE' : 'UPGRADE_PURCHASE_PENDING') : t('UPGRADE_PURCHASE_SIGNED_OUT')}
            {/* 142y: a buyer who paid with another email (the Whop marketplace) is shown the in-app way: Settings > Account changes the sign-in email, and the claim runs when the new address is confirmed. */}
            {!isPro && user && checkGaveUp && (
              <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center' }}>
                <Link href="/settings" className="lp-btn-primary" data-testid="upgrade-purchase-settings" style={{ minHeight: 44 }}>{t('SETTINGS_PAGE_TITLE')}</Link>
              </div>
            )}
            {/* PM's review of #2068: the line told them to sign in and gave them nowhere to click.
                `next` carries the MARKER back, not a bare /upgrade, so after signing in they land on
                this same banner in whichever state their plan then puts them - Pro, or pending with
                the poll running - rather than on a pricing page with no mention of their purchase.

                ENCODED, because `next` here carries a query string of its own and `?purchase=whop`
                unencoded would terminate the outer one - the sign-in would succeed and silently drop
                them on /upgrade with no marker, which is the bug this button exists to fix. The
                existing `?next=/upgrade` call sites get away with it only because they have nothing
                after the path. `safeNextPath` (lib/safeNext.ts) allows query strings deliberately -
                "only the authority is the dangerous part" - and rejects the //evil.com and
                backslash forms, so carrying one through is supported rather than a loophole. */}
            {!isPro && !user && (
              <div style={{ marginTop: 12 }}>
                <Link
                  href={`/login?next=${encodeURIComponent('/upgrade?purchase=whop')}`}
                  className="lp-btn-primary"
                  data-testid="upgrade-purchase-signin"
                  style={{ minHeight: 44 }}
                >
                  {t('UPGRADE_PURCHASE_SIGN_IN_CTA')}
                </Link>
              </div>
            )}
          </div>
        )}

        {/* A Pro account sees the confirmation above and nothing to buy: no hero, plan cards or prices (page 3 review, #3020). */}
        {!isPro && (
          <>
        {/* #1630: the approved design (owner's yes on the picture, 25 Dec 2026). Prices from the server's quote; the checkout from the server's choice. */}
        <div className="uo-wrap">
          {quote.status === 'ready' && !quote.monthly && !quote.annual ? (
            /* Nothing can be bought on this environment: the launching-soon block, zero buttons. */
            <div style={{ borderRadius: 14, padding: '28px 36px', background: 'var(--accent-bg)', maxWidth: 400, width: '100%', margin: '0 auto' }} data-testid="upgrade-coming-soon">
              <div style={{ fontSize: 'var(--fs-data)', fontWeight: 700, color: 'var(--txt)', marginBottom: 8 }}>
                {t('UPGRADE_COMING_SOON_TITLE')}
              </div>
              <p style={{ fontSize: 'var(--fs-label)', color: 'var(--txt2)', lineHeight: 1.65, margin: '0 0 16px' }}>
                {user ? (
                  <>{t('UPGRADE_COMING_SOON_SIGNED_IN_PRE')}{' '}
                  <span style={{ color: 'var(--accent)' }}>{user.email}</span>{' '}
                  {t('UPGRADE_COMING_SOON_SIGNED_IN_POST')}</>
                ) : (
                  <>{t('UPGRADE_COMING_SOON_SIGNED_OUT_PRE')}{' '}
                  <Link href="/login?signup=1&next=/upgrade" style={{ color: 'var(--accent)', display: 'inline-block', padding: '4px 0', margin: '-4px 0', minHeight: 24 }}>{t('UPGRADE_COMING_SOON_SIGNUP_LINK')}</Link>{' '}
                  {t('UPGRADE_COMING_SOON_SIGNED_OUT_POST')}</>
                )}
              </p>
              <Link href="/arena" style={{ fontSize: 'var(--fs-label)', color: 'var(--txt3)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
                {t('UPGRADE_BACK_TO_ARENA_LINK')}
              </Link>
            </div>
          ) : (
            <>
              <UpgradeOffer
                quote={quote}
                period={period}
                onPeriod={(p) => {
                  setPeriod(p);
                  setOfferAlert(null);
                  // U3 (PM): another row closes an open checkout, so no checkout stays under a button with another price.
                  if (panelOpen && p !== selectedPlan) { closePanel(); setChoice(null); }
                }}
                onBuy={() => { void choosePlan(period); }}
                /* NO CHECKOUT UNTIL THE PLAN IS KNOWN (#1185 B3, #1740): a Pro account mid-read is never offered a purchase; nothing is sold while a payment it just made is being recorded. */
                canBuy={purchaseReady && !nothingToSell && quote.status === 'ready' && !!quote[period]}
                busyLabel={asking ? t('UPGRADE_LOADING') : redirecting ? t('UPGRADE_CHECKOUT_BUTTON_REDIRECTING') : null}
                alert={offerAlert}
                trialLine={trialDays >= 2 ? t('UPGRADE_TRIAL_DAYS_LEFT_ADDED', { n: trialDays }) : trialDays === 1 ? t('UPGRADE_TRIAL_DAY_LEFT_ADDED') : trialEnds ? t('UPGRADE_PRO_CARD_TRIAL', { date: trialEnds }) : null}
              />
              {/* THE TRIAL A NEW ACCOUNT GETS, UNDER THE PLANS (owner via PM, 31 Dec): only for a signed-out visitor. Every account gets its trial from the sign-up trigger
                  (supabase/migrations 20261208p: 14 days, none for a temporary address or a repeat), so a signed-in account has its trial, had it, has Pro, or got none:
                  none of them is told about a trial it will not get. Hidden while the sign-in is still being read. */}
              {!loading && !user && <p data-testid="upgrade-new-account-trial" style={{ margin: '16px 0 0', textAlign: 'center', fontSize: 'var(--fs-label)', lineHeight: 1.5, color: 'var(--txt2)' }}>{t('UPGRADE_GATE_TRIAL_LINE', { days: String(TRIAL_DAYS) })}</p>}
              {!nothingToSell && methodPanel && <div ref={panelAnchor} style={{ display: 'flex', justifyContent: 'center', marginTop: 28, scrollMarginTop: 72 }}>{methodPanel}</div>}
              {!nothingToSell && <div style={{ display: 'flex', justifyContent: 'center', marginTop: 24 }}>{purchaseTerms}</div>}
              <PlanCompareTable />
              <p className="uo-quote">{t('UPGRADE_HERO_QUOTE')}</p>
            </>
          )}
        </div>
          </>
        )}
      </div>
    </div>
  );
}
