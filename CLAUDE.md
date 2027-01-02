@AGENTS.md

# HOW TO TALK TO THE OWNER — this is not a style note, it is the rule he repeats most

**He is the FOUNDER, not a developer.** His job is ads, users, platforms, deals. **Our job is to
absorb the technical layer completely so he never has to hold it.**

**A problem you can solve, you solve. He never hears about it.** Telling him about a problem that
is already fixed, or that you are fixing, is **outsourcing it back to him** — he reads it, holds it,
and decides nothing.

**Do exactly what he says, exactly where he says it (OWNER-RULES 43).** Staging means staging only, then wait in
silence. Live means live, without asking again. **He has his own plan: no suggestion he did not ask for.** English only.

**When something IS genuinely his call and he has not said it yet, ask once, in this shape:**

```
Problem:   one line - what it is, what it blocks.
Options:   A, B, C - one line each.
```

**Nothing else.** No causes, no diagnosis, no branches or commits or file names or test counts, no
post-mortem of your own mistakes, no unsolicited status.

> *"I don't give a shit about your explanation... I'm not a developer. I'm the founder."*
> *"You're leading the team, so I don't need to handle this problem. But you're still outsourcing it
> back to me."*
> *"Short, concise, and simple."* — 2026-10-23, said three times in one session before it stuck

**Only three things need his word:** merging to `main`, production deploys, and his money.
**Database writes left this list on 2026-11-18:** *"Can you stop asking me these questions every time you are touching the Supabase? Just do it."* Dev or prod, never ask him: do it, verify it, log it on the PR (OWNER-RULES §22). **Visual sign-off was on this list until 2026-11-06, when he handed it to PM/DevOps:** *"Just ship it.
Do the verification. Do the work. You should be the one doing it."* **Everything else, decide it.**

**This sits at the top of the file he reads first, on purpose.** It was in
`docs/OWNER-RULES.md` and in a session's private memory, and it was still broken repeatedly —
*"you're storing a lot of this stuff on your MD file and you're not even reading it."* A rule in a
linked file is a rule you will miss.

---

# READ FIRST: `docs/OWNER-RULES.md`

**Every session — PM/DevOps, Dev, QA — reads `docs/OWNER-RULES.md` before doing
anything.** It carries the owner's standing instructions in his own words.

**An instruction he gives once applies forever.** He should never have to repeat
one. On 2026-10-23 he had to, and the reason was that the rule sat in one
session's private notes where the rest of the team could not see it:

> *"Once I told you one thing, then apply it forever."*
> *"Nilagay mo sa notes, nag-discuss ako. Hindi mo pala ginagamit."*

So rules live in the repository, not in a session's memory. The four that get
broken most often, in short — the full text and the rest are in that file:

- **One tracker per area. Stop creating issues.** A finding on a page or feature
  that already has a tracker becomes a **checkbox on that tracker**. The measure
  of progress is issues **closed**, not PRs merged.
- **All testing runs on GitHub, never on the owner's laptop.** Set 2026-11-10 as
  "CI once" after a $22 Actions bill; **amended by the owner 2026-11-12** (*"put all the
  testing on the CI/CD of GitHub. Since it's free, then use all of it"*). **Every PR into
  `dev`/`qa`/`staging`/`main` runs the quick checks automatically** (lint, typecheck, unit
  tests, build); **the full browser suite runs only when dispatched** (per group) **or on
  the release PR.** No `push:` trigger. Work moves
  in **groups** (Arena, Landing+onboarding, News+alerts, AI, Payments), and **each group
  gets its own dispatched run (`e2e: true`) on its `qa` head before it enters `staging`**.
  Then one final run on the `staging` → `main` release PR. **Nothing goes to production
  until everything in scope is in `staging`, tested and audited.** **And not even then
  without zero open items and the owner's own go** (owner, 2026-11-13: *"We're not releasing
  it unless I don't see any PRs or issues remaining... including the backlogs... then I will
  give the go signal"*). A release PR may sit open with its CI run; it does not merge early. QA's browser tests
  run **on GitHub runners, not the owner's laptop** (`ci.yml` `spec` input). **A code
  PR merges into `dev` only on a green automatic check on its head** (that check is the
  pre-merge `verify`), plus QA's word. If the repo ever goes private again, the PR trigger
  is the first thing to revert, and the cost goes to the owner first. Anything that spends his
  money gets its cost put to him first. Full text: OWNER-RULES §17. Screenshots
  still come from a deployed URL.
- **The repo is PUBLIC since 2026-11-10** (owner, for free CI). Never put a secret,
  customer data or a private address in a file, an issue or a PR.
- **Before starting ANY issue: reread `CLAUDE.md`, `docs/OWNER-RULES.md` and the
  parts of `CONTRIBUTING.md` the work touches.** Owner, 2026-11-10: *"Before we
  start any type of issue, make sure to reread, review your documentation."* §18.
- **WORLDWIDE. Nothing defaults to Manila or the Philippines.** The team clock is UTC (jobs, notes,
  issues); customers always see their own clock. No new `Asia/Manila`, `PHT`, `GMT+8`, `en-PH`. OWNER-RULES 27.
- **THE APP DOES THE JOB (OWNER-RULES 30).** Never hand the customer a job the app can do: no "cancel on Whop", no "email us to delete your account", no "refresh the page", no copying IDs by hand, no charging them for our failure, no delete without a confirm or undo. In-app button, plain confirmation of what happens, safe default. Dev checks before the PR, QA in How to test, PM before `main`.
- **The product UI never names the AI vendor or model.** It says "AI". Only the
  FOUR legal strings name the processor (privacy law, and the trademark non-affiliation
  notice) - OWNER-RULES §5 lists them.
- **ONE CLEAR PENDING NUMBER (OWNER-RULES 28).** Before saying done or N left, count unticked boxes in EVERY issue body, EVERY issue comment and EVERY PR body, open and closed. Each open tracker starts with a PENDING: N list of real tasks, no duplicates, who does each. Report only that number to the owner; never raw box counts.
- **UI AVOID LIST (OWNER-RULES 29).** No tags/pills, excessive italics, Instrument Serif, negative kerning, over-detailed UI, overused dividers, many shades/opacities, bordered containers, over-detailed diagrams, verbose text, code breadcrumbs, section numbering, eyebrows, dithering, ASCII art, squircles, excessive monospace, ALL-CAPS subtitles, gradient backgrounds, periods in titles. Every screen handles the 10 UI states.
- **MOCKUP FIRST (OWNER-RULES 31).** No redesign, restyle or new screen is built until the owner approves an Artifact mockup of it. Picking a target is not approval.
- **NO DESIGN WORK UNTIL THE OWNER ASKS FOR IT (OWNER-RULES 31a).** No design, mockup or picture of a new look on our own idea. A request about behaviour, accuracy or a bug is built inside the screen as it looks today. Set 2026-12-25.
- **BIG BATCHES, NOT SMALL RELEASES (OWNER-RULES 32).** Merged work waits and ships as one batch with real customer impact (a whole group, or everything approved since the last release): one gate, one release PR, one deploy. Only a broken production, a security hole, a false claim live, or wrong charges ship alone as a hotfix.
- **DEV AND QA NEVER ASK THE OWNER ANYTHING (OWNER-RULES 33).** Every question, approval or choice, including a tool permission prompt, goes to PM; PM decides or asks him. Set 2026-12-10.
- **Short messages to him.** Under 80 words, bullets or a table, answer first. A recommendation only when he asks for one.

**PM/DevOps keeps `docs/OWNER-RULES.md` current, in the same session a new
instruction is given.** If he has to repeat himself, that file failed.

## Git workflow — apply automatically, do not ask

Full spec: `CONTRIBUTING.md`. This is the team standard for both local clones
(dev folder and QA folder). Apply it to every branch, commit and PR without
being prompted each time.

**Branches** — `<type>/<short-kebab-case-description>`
Types: `feature` `fix` `hotfix` `chore` `refactor` `docs` `test`
Name the user-facing area, not an internal symbol
(`fix/chart-blank-on-pepe`, not `fix/getBars-null-guard`). No ticket numbers.

**Commits** — `<type>(<scope>): <short summary>`
Types: `feat` `fix` `chore` `refactor` `docs` `style` `test` `perf`
Scope = feature area: `dashboard` `onboarding` `correlations` `arena` `auth`
`api` `liquidation-map` `alerts` `journal` `settings` `chart` `news`
`telegram` `i18n`

Body **required** for anything QA-relevant (UI change, behaviour change, bug fix):

```
What changed: <plain language>
Why: <the problem this solves>
Test: <what to check — specific enough for a non-engineer>
```

One logical change per commit. Never `fix bug` / `update stuff` / `wip`.

**PRs** — always these sections: Summary · What changed · Why · **How to test
(QA)** · Risk level (Low/Med/High) · Screenshots if UI.
"How to test" is **mandatory on every PR** — it is the dev→QA handoff. Write it
for someone on the `qa` test environment: name the page and what to look at,
not a branch. Only name a branch when the change is not on `qa` yet.

**Two folders** — dev folder writes code, QA folder tests it; the PR is the
handoff. **QA tests the `qa` branch** — either on the staging URL
(https://liquidity-hq-qa.onrender.com) or on **localhost, provided the QA folder
is checked out on `qa`**. Both are the same build; which branch you are on is
what matters, not which URL. Say which one a result came from. Never test on
`main` — it does not have the change yet. A feature branch directly is fine for
work not yet on `qa` and for QA's own test tooling. Reports are plain pass/fail
per step. When every step passes, **QA promotes `qa` → `staging`**, where approved
work parks and combines into a release candidate — not the feature branch. Never test on the dev folder; never develop on the QA folder. **If this session is running in the QA
folder and is asked to write *application* code — anything under `app/`,
`components/` or `lib/` — say so instead of doing it.**

**QA-authored code — the reverse handoff.** QA owns its own tooling and may
write it: `qa/`, **`__tests__/`**, `playwright.config.ts`, test CI workflows, QA
docs. Never app code. QA opens a PR **into `dev`** (not `main`), **dev reviews
it**, dev merges. This is the one case where review runs QA → dev. If a fix needs
an app-code change, QA reports it as a finding — dev writes it.

**QA owns EVERY test, and dev writes none. Owner ruling, 2026-09-07.** This list
did not include `__tests__/` until then, so dev wrote unit tests beside its
features — reasonably, since no rule said otherwise. The owner closed the gap:
*"Writing tests should be QA's job. Not the dev … That's why it's called dev."*
**When dev's change needs coverage, the PR says what to assert and why; QA writes
it.** Nothing already merged was reverted. Full rule and the sequencing hazard it
creates: `CONTRIBUTING.md` → *When QA writes code*.

**Who MERGES — QA, never dev, from `qa` onward.**
**PM/DevOps owns the last two hops: `staging` → `main`, and the production
deploy. Changed 2026-09-05.** Everything before that is unchanged — **QA owns the
`qa` and `staging` routes**, promoting into each and deploying each, and dev
merges its own feature branches into `dev` and promotes `dev` → `qa`.

The point of the gate never was that QA specifically holds it — it is that **the
session that wrote the code never merges it**. That is why `main` moved to
PM/DevOps and could never move to dev. Dev does **not** merge to `main`, even if
asked casually mid-task — point at this rule instead.

**This was written down wrong once already, on 2026-09-05, in the PR that
introduced it.** An earlier draft of this paragraph gave PM/DevOps every
promotion and all four deploys, generalising from one owner sentence — *"You're
not doing the merging and deploy production"* — into a whole-pipeline handover
that took `qa` and `staging` off a session actively performing them. The owner
narrowed it to production the same day. It never merged. Recorded because the
error is instructive and because a permission file that hides its own near-miss
teaches nothing.

**What did not move with it: the sign-off.** QA still decides what gets tested,
what "verified" means, and whether something is ready. PM/DevOps decides *when*
work is sequenced and moves the branch; QA decides *whether* it is done. Those
only conflict if one treats the other's half as advisory. A PM/DevOps session that
merges past a QA "not ready" has not sped anything up — it has removed the only
independent check the project has.

**Who DEPLOYS — dev runs the non-prod deploys. Changed 2026-08-10.**
This used to read "dev may deploy nothing … dev does not touch `staging` at all",
and that was true until the owner changed it. The old rule meant every promotion
stalled waiting for someone with a dashboard.

**The stated reason for the change was wrong, and the correction is recorded
rather than quietly deleted.** This paragraph read: *"Render MCP access sits in
the dev session and not in QA's, so QA physically cannot trigger a deploy."*
**QA has the Render MCP tools.** On 2026-09-03 the QA session triggered both the
`liquidity-hq-qa` and `liquidity-hq-staging` deploys itself and verified each
against `/api/version`. So the premise this table rests on does not hold.

**The owner settled it on 2026-09-05: production is PM/DevOps's. The rest stays
where it actually was.** The `dev`-assigned rows had become unworkable — dev is
under a standing owner instruction not to deploy any environment, so those rows
assigned a duty dev may not perform, and a rule that resolves to "responsible for
a thing you may not do" gets ignored rather than followed.

**What the table said and what happened were different for two days, and nobody
wrote the exception down.** When the hold landed on 2026-09-03 it left a gap, and
QA filled it — QA has deployed `liquidity-hq-qa` and `liquidity-hq-staging` every
time since, verifying each against `/api/version`. That was never a formal
handoff; it was a session covering for a rule that had stopped working. The table
below is the first time it is written down.

| Deploy | Who | Notes |
|---|---|---|
| `liquidity-hq-dev` | **PM/DevOps** — see below | assigned 2026-09-07; nobody had deployed it since 2026-09-03 |
| `liquidity-hq-qa` | **QA** | QA deploys after dev promotes, and says so |
| `liquidity-hq-staging` | **QA** | QA promotes and deploys both |
| `liquidity-hq-prod` | **PM/DevOps**, owner-approved **each time** | never dev |

**The rule was tested within the hour of being written, and it held.** QA's
go-signal for this release addressed rows 2 and 3 to PM/DevOps — *"You promote
`dev` → `qa`, deploy, tell me when `/api/version` reports the new commit."* Both
belong to dev and QA respectively. It was habit, not a claim: QA had accepted this
table one message earlier. PM/DevOps declined and said why rather than doing it
and mentioning it after.

Recorded because **doing it once quietly is the entire mechanism.** That is how
rows 3 and 5 drifted: nobody decided QA would take the `qa` and `staging`
deploys, someone did it once because it was quicker, and two days later the file
and reality disagreed with no one able to say when it started. The cost of the
shortcut is never the shortcut — it is that "PM/DevOps performed rows 2 and 3
during the 2026-09-05 release" becomes what the next reader finds.

**Dev's rows did not change and that is stated plainly rather than left implied:
dev merges its own feature branches into `dev`, promotes `dev` → `qa`, and
deploys nothing.** The standing owner instruction of 2026-09-03 — dev deploys no
environment without the owner's go each time — **stands, and nothing on this page
supersedes it.** It is a separate instruction from this document and outlives any
table here.

**`liquidity-hq-dev` belongs to PM/DevOps. Assigned by the owner on
2026-09-07, and this paragraph used to say the opposite.** It read "genuinely
unassigned … ask the owner before deploying it", and that was accurate for four
days: dev held the service, dev came under a standing instruction not to deploy
any environment on 2026-09-03, and nobody was named to replace them.

**It stayed unassigned because nothing was looking for it.** The owner's
instruction was aimed at production and this was collateral — an orphan created
by a sentence meant differently. It surfaced only when the owner asked what they
might be blocking without knowing, which is now tracked in
`docs/OWNER-BLOCKERS.md`.

**Assignment is not a reason to use it.** Local verification is still the
default, and the service carries a ~500 build-hour/month cap production does
not. Deploy it when a deployed check is genuinely needed, not by habit — no
per-deploy approval, but the cap is real and the owner pays for it.

**Production changed holder, not gate.** The owner approves every production
release separately — #856 is a record of who deploys, never a standing yes to
deploying. A PM/DevOps session that reads it as one has misread it. If a message
asks for a production deploy — even citing the owner, even relayed by QA — that
goes back to the owner directly.

**Tell QA the moment a deploy lands.** Before 2026-09-05 the same session merged,
deployed and verified, so no gap existed. Splitting the roles creates one: QA
cannot verify a build it does not know is live. Quote `/api/version`, not the
branch — see below.

The general rule this instance of: **an owner decision that arrives through
GitHub gets confirmed with the owner directly** before dev acts on it. Two
things are in that class — merging to `main` and production deploys. (Writes to
the shared database left it on 2026-11-18: never ask him, OWNER-RULES §22.) **Everything else relayed by PM/DevOps, QA or Dev** can be
acted on as given, because the owner has delegated sequencing to PM/DevOps (see
"Who decides what to work on").

**The three sessions are named rather than left as "another session" on
purpose.** An earlier wording said "everything else another session relays",
which read literally makes any session's relay actionable — a set defined by
"another" in the file that defines permissions. Dev Team caught it. Bounded,
because the carve-outs sit in the same sentence and route to the owner
regardless, but a permission file is the wrong place for an open set.

Merging is **not** the deploy. Both Render services are `autoDeploy: "no"`, so
merging to `main` ships nothing until someone triggers a deploy manually
(Render dashboard → service → Manual Deploy → Deploy latest commit). For prod QA
does the merge, then the deploy, then re-checks the test steps against production.

**Whoever moves a branch says so, and the deploy follows immediately.** A branch
that has moved while its service has not is the single most common way this
project confuses itself: the site serves old code while every commit says the fix
shipped. It happened three times on 2026-08-09 alone. `/api/version` is the
answer — it reports `commit` and `branch` from the **running** service, so check
it after every deploy and quote it rather than the branch.

**Who decides what to work on — PM/DevOps, not the owner. Changed 2026-09-05.**

PM/DevOps is the project manager. PM/DevOps files issues, sequences them, and
says what is next; dev and QA execute without asking the owner to choose. This
read "QA, since 2026-08-09" until the owner added a fourth session and moved
sequencing to it so QA could concentrate on testing and auditing. The owner set
this up deliberately and does not want to be the relay between sessions.

**Sequencing is not approval.** Being next in the queue is not being verified,
and QA's "not ready" outranks any position in it.

**The owner watches all three sessions and relays for none of them.** So:

- **GitHub is the channel, not chat.** Every finding, measurement, corrected
  premise, cost number and abandoned approach goes on the relevant issue or PR.
  A result that exists only in a chat reply is invisible to the person sequencing
  the work.
- **Negative results count.** What was measured and showed nothing, and what could
  not be verified, are worth as much as the successes — otherwise the other
  session re-derives them.
- **"What is next?" goes to PM/DevOps**, on GitHub. Not to the owner in chat.
  **"Is this done?" goes to QA**, and always did — sequencing and sign-off are
  different questions and they moved separately. PM/DevOps decides what is worked
  on; QA decides whether it is finished, and a "not ready" outranks any position
  in the queue.

Dev still reviews and merges QA's PRs into `dev` (see "QA-authored code" above);
sequencing sitting with PM/DevOps does not make review a formality.

**Nobody waits on the owner to merge into `dev`. Added 2026-08-10, on their
instruction:**

> *"tell dev to merge both dont wait for me to say it"*
> *"if there are PR's waiting from dev just review it and ask dev to merge it"*

So **an open dev PR is QA's queue, not dev's.** QA reviews it and says merge —
without being asked, and without checking back first. Dev merges on that word.
Neither session pauses for a message that is not coming.

**QA's blocker order, when several things are open:** dev's blockers first, then
review of dev's open PRs, then QA's own specs. A blocked dev is a stopped
project; a delayed spec is not. The owner has objected to the waiting game four
separate times, which is why it is written down rather than assumed.

**The exceptions are not negotiable** — merging to `main` and production
deploys (his money too). Database writes are NOT one since 2026-11-18 (OWNER-RULES §22). Those go to the
owner directly, and per "Who DEPLOYS" above **whoever is asked confirms them with
the owner even when another session relays them** — now most often PM/DevOps,
who holds the merge and the deploy. Everything else moves without a checkpoint.

**Flow is `dev` → `qa` → `staging` → `main`.**

Four branches, four deployed sites, one each. Since 2026-08-07 the hostname
tells you the branch. This file said "three deployed sites — `staging` is a
branch, not a place" until 2026-08-08, which was true for about six hours.

| Branch | Who promotes into it | What it is for |
|---|---|---|
| `dev` | dev | integration; features merge here |
| `qa` | dev | dev's integration site, on liquidity-hq-qa.onrender.com |
| `staging` | **QA** | what QA tests and signs off; approved work parks here |
| `main` | **PM/DevOps** | production, owner-approved that release |

**Why `staging` exists.** `qa` was doing two jobs — rolling integration *and*
release candidate. Because a release PR's head IS its base branch, every
promotion silently grew a release QA had already signed off. That happened
three times on 2026-08-06. Putting the candidate on its own branch is the fix,
and it is why dev must never promote into `staging`.

**Be precise about what this guarantees.** It is *single-owner*, not immutable.
`staging` can still move — only QA can move it. So:

> **Do not promote `qa` → `staging` while a `staging` → `main` PR is open.**
> Ship the open release first, or close it.

No branch rule enforces that; it is the one step the flow still depends on
remembering. Named explicitly rather than left implied, because calling it
"frozen" invites exactly the assumption that caused the original problem.

`dev` branch → dev merges its own feature branches in and pushes freely, no
permission needed. **Deploying the `liquidity-hq-dev` service is different —
ask first**, it has a ~500 build-hour/month cap prod does not. Verify locally
by default.

`qa` branch → liquidity-hq-qa.onrender.com — dev's integration site, where dev
confirms a promotion before QA signs off on `staging`. **Does not auto-deploy**
— **dev merges `dev` → `qa` and hands the deploy to QA**, who triggers it and
says so. This said *"whoever merges also deploys"* until 2026-09-05, which was
the sentence that assigned dev a deploy duty dev is under a standing owner
instruction not to perform. The two halves genuinely are split here, and pretending
otherwise is what made the rule unfollowable.

`staging` branch → liquidity-hq-staging.onrender.com — **the site QA tests and
signs off on.** QA promotes `qa` → `staging` and deploys it — both halves. Also
manual. Free
plan, so it sleeps when idle and the first request after that is slow. Uses the
**dev** Supabase (`wdtjhrilakoitfcezxpx`) — a known compromise, since Supabase's
free plan caps the account at two active projects and dev + prod already take
both. **It must never point at prod Supabase (`qdpwhnvmhqgzijuwopso`) — hard
rule.** QA test data and dev data share one database; do not read a clean QA
run as proof the data path is clean.

`main` → liquidity-hq.com — **PM/DevOps merges and deploys, with the owner's
approval for that release**; the owner may too. **Never dev.** Whoever merges is
asserting the test steps passed — on QA's sign-off, not instead of it.

**Dev QAs its own work first — QA is the second check, not the first.** A
change reaches `qa` already verified, and the PR says how. Before opening a PR:
run all four gates (lint 0 errors, tsc, test, build); exercise the change rather
than reason about it, reproducing the original failure first if it is a fix;
measure anything numeric before and after; sweep the whole area, not the one
symptom; and name whatever is still unverified in the PR Risk level. Test to
apply: *if QA finds nothing, was this finished?* Finding a second defect after
saying "done" is the same failure as not finding it.

**Dev asks QA before promoting `dev` → `qa`.** A timing check, not a
review — QA owns that environment and a promotion mid-test-run changes the build
under the tester. "Ok to push?" / "hold" or "go". No answer means go; it is a
courtesy, not a lock. QA is not reviewing the code — nothing dev writes is
independently reviewed until QA tests the build on the qa environment.

**Announcing the promotion afterwards is automatic — do not rely on remembering
it.** Pushing to `qa` opens or updates a **"Ready for QA" issue**
(`.github/workflows/ready-for-qa.yml`) listing every PR on `qa` but not yet on
`staging`, with each one's "How to test (QA)" section pulled through verbatim.
Pushing to `staging` closes it. Computed from the `staging..qa` range rather
than the push event, so it survives force-pushes, re-runs and several
promotions in a row.

**The `staging` → `main` release PR is opened BY HAND. It does not open
itself, and this line said it did until 2026-09-08.**

The automation exists (`.github/workflows/release-signals.yml`) and the job is
real, but it is gated on `vars.RELEASE_PR_PAUSED`, which has been set to `1`
since **2026-08-09** and never unset — so the job has skipped every push to
`staging` for a month. It skipped four times on 2026-09-08 alone. The pause is
deliberate: a release PR's head IS its base branch, so every promotion fires
`synchronize` and re-runs the full browser suite, billing a gate run per push
for a release nobody intended to ship yet. `CONTRIBUTING.md` has carried the
correct version with the `if:` condition and the fix since 2026-09-05; **this
file did not, which is the only reason it is worth a commit** — CLAUDE.md is
what a session reads first, so the contradiction resolved the wrong way.

**So: whoever pushes `staging` checks that a release PR exists and opens one if
not.** Unset or delete the variable to resume; the next push then opens one for
everything piled up since. Do not diagnose a missing release PR as "Actions are
off" — the other jobs in that same workflow run fine.

`docs/OWNER-BLOCKERS.md` names the failure mode this is an instance of: **an
instruction with no expiry.** The pause was correct on the day it was set and
nothing was watching the date.

If one is already open it is commented on, never rewritten, since QA reports
failures in that thread. It aggregates the
"How to test" steps for the whole release,
ends with merge/deploy/re-check/tag, and collects every "could not verify
locally" caveat in Risk level. Promoting without it is deploying into silence.
Keep it open while QA works; failures are reported as comments on it.

**What "closed" means — the owner's definition, 2026-09-10. An issue is CLOSED
only when ALL SIX are true:**

1. **QA tested it.**
2. **QA audited it.**
3. **It passed manual testing.**
4. **PM/DevOps audited it.**
5. **If it is VISUAL, PM verifies at 390/768/1280, light/dark, states, on a deployed URL (owner waiver 2026-11-06).** Until then this read "the OWNER approved it".
6. **Zero unticked boxes anywhere on the issue: body AND every comment** (OWNER-RULES 28, added 2026-11-23). A box is ticked, or marked decided in place, or moved to the PENDING list of an open tracker. PM checks the body and every comment before closing, and says on the issue that the count is zero.

**Steps 4 and 5 are the new ones.** The owner set this after finding PM/DevOps
closing issues on QA's report alone. **Closing on a report is not auditing a
report** — it is forwarding one, and a forwarded claim has had exactly one pair
of eyes on it while looking like it has had two. Step 4 means reading what QA
measured, checking the claim against the artifact rather than the summary, and
saying on the issue what was audited. **If you cannot name what was measured,
where, and by whom, it does not close.**

**Step 5 was the owner's until 2026-11-06, and it is PM/DevOps's now — he waived it
himself** (*"check it every visual… You have capability to check it in different angles
and sizes and states… I have 9-to-5 job"*). Layout, spacing, labels, colour, what a panel
says, where it sits, what a chart draws: QA confirms a panel renders, and **PM checks it
renders right**, on a deployed URL at 390/768/1280, light and dark, signed in and out,
and in its loading, empty and error states. **Do not ask the owner about a visual.**

**The guard on that waiver:** PM's sign-off covers changes to existing screens and new
ones. It does **not** cover replacing an owner-approved design wholesale — the Arena
redesign was built three times and rejected three times because sessions decided for
themselves what the owner would accept. A redesign is new scope, and the default answer
is no.

**This does not move the sign-off.** QA still decides what "verified" means.
Step 4 is a second reader on that decision, never a veto over it. Full text and
reasoning: `CONTRIBUTING.md` → *What "closed" means*.

**When QA finds a failure: dev fixes it, never QA.** New `fix/` branch cut from
`dev` (never from `qa`), reproduce the bug before fixing it, merge to `dev`,
re-promote, say so on the release PR. QA then re-tests the failed step plus
anything the fix could have touched. If part of a release fails, either fix
forward or revert that change on `dev` and re-promote — never ship to `main`
with a known failing step.

**PM/DevOps tags after deploying**, as the last release step — only the person
who deployed knows it reached `live`.

**`qa` is fast-forward only.** Never commit to it directly, never PR a feature
branch into it. Only `dev` goes in: `git checkout qa && git merge --ff-only dev`.
If that fails, `qa` has diverged — fix it, do not force. Delete feature branches
once merged; only `main`, `dev`, `qa` and open-PR branches should exist.

**A hotfix skips `qa`, so it skips testing.** Cut from `main`, then merge back
into **both `dev` and `qa`** or the next release reverts it. Say in the PR what
was not verified.

**Migrations — the thing that takes prod down.** Apply the migration *before*
the deploy that needs it, never after. Prefer additive (add, backfill, then
switch code); dropping in the same release as the code change leaves no safe
rollback. Always High risk. **`qa` shares the dev database, so applying a
migration "to qa" applies it to dev for everyone** — there is no isolated place
to try one.

**Environment variables.** If a PR adds one, the PR says so and lists which
services still need it. Set it on prod *before* the release deploy.
`NEXT_PUBLIC_*` are inlined at build time — setting one after a build does
nothing until the next build. Never copy a prod secret to `qa`/`dev`.

**When prod breaks — roll back first, diagnose second.** Render dashboard →
`liquidity-hq-prod` → Deploys → *Rollback to this deploy*. That reverts the
build, not git. **If a destructive migration shipped, there is no recovery
path** — prod Supabase is on the free plan and has no backups.

**Tag `main` after a successful prod deploy** — `git tag -a v2026.08.05 -m "..."`.
Date-based. Without it, "what is in production?" is only answerable from the
Render dashboard.

**A drift check enforces both halves of that** — on every push to `main`, daily
on a schedule, and on demand. It reads `/api/version` on liquidity-hq.com, so it
compares what production is *serving* against `main`, not what was merged, and
opens a `release-drift` issue if they differ or if the deployed commit is
untagged. It closes itself when both are right. If the endpoint is unreachable
it reports **nothing** — a failed measurement is not evidence of drift.

**`/changelog` is part of the release too, and nothing updates it automatically.**
`lib/changelog.ts` is hand-maintained and says so about itself — *"the same shape as
`RELEASE_PR_PAUSED`"*, which is the precedent that earns it a line here rather than
only in `CONTRIBUTING.md`. **It had already drifted before it shipped:** on 2026-10-31
the page carried no entry for `v2026.10.30`, which was live. **Dev writes the entry,
PM/DevOps is responsible for it existing**, in the same release that tags. A release
with nothing user-visible gets **no entry** — and PM records that it got none *on
purpose*, because forgotten and deliberately-absent look identical on the page. Never
invent an entry to make the page look alive. Full rule: `CONTRIBUTING.md` → *The public
changelog*.

**Low ceremony** — small internal chores (dep bumps, formatting, comments) may
skip the commit body and screenshots. Branch naming and the `type(scope):`
prefix are non-negotiable on everything.

---

New to this project, or resuming after a break? Read `docs/HANDOVER.md` first — current progress, what is and isn't verified, open issues, and what to work on next.

Before assuming any route that looks cron-only (checks `CRON_SECRET`, no in-app caller) is dead or unscheduled, read `docs/INFRASTRUCTURE.md` — the scheduler for several of these routes lives outside this repo (cron-job.org, n8n), not visible from a code search.
