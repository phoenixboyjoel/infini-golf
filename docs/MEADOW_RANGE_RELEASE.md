# Meadow Range and pending release checks

23 September 2026. Meadow Range is an original cozy arcade driving range for the main website. The standalone publisher candidate remains the separately scoped 23-hole putting edition.

Live: **https://infini.golf/range**. Production `dpl_CZjk8EuaZev18PU32fR5ByBzNwvG`, immutable `https://infinigolf-457kot0j8-joel-zacharys-projects.vercel.app`, client `index-BOP7EMrC.js`. Final protected candidate: `dpl_6NtyMrmpY2GbRnEV1XrB1mkgUCaJ`, `https://infinigolf-kj6uinh4j-joel-zacharys-projects.vercel.app`.

## Player experience

The homepage has a visible **Play driving range** card. `/range` opens directly, including a trailing slash, without requiring account loading to succeed. Players use a driver for ten shots at five flower-ring targets, roughly58–211m from the tee. Maximum carry is240m. Clicking a target sets the bearing while retaining the chosen power; clicking the field, sliders, numeric fields and keyboard provide equivalent aim controls. The landing guide and lofted flight show what power does. Outer/middle/center rings earn1×/2×/3× the target's distance tier (20,35,50,75,100 points). A perfect far-target shot scores300, maximum basket3000.

Scoring uses a separate deterministic analytic model; published putting physics and snapshots are untouched. SVG scenery runs without WebGL. Shots have a trail, ground shadow, restrained landing feedback and existing sound preferences. Pause, hidden-page handling, global dialogs, reduced motion, cancellation and confirmed basket restart are supported.

Completed personal bests, last baskets and unfinished rounds use the bounded `infini-golf-meadow-range-v1` device save. Scores are recalculated from shot commands, never from stored score numbers. A pending ball restores paused and counts once after resuming. Unavailable storage permits session play with an explicit warning. These are personal practice scores: no account sync, currency reward, server verification or public leaderboard is claimed. Shared messages include a completed score and the public `/range` link; the recipient's own local round is preserved. Public metadata uses a1200×630 range PNG and strips claimed score/query text from the canonical preview.

## Bugs found and addressed

- Account outage: `/range` can play without a profile, but the original account-sheet condition opened no dialog and blocked the game. A closable unavailable-account dialog now provides retry and return to play. Settings copy correctly distinguishes device scores from account progress.
- Phone layout: an initial sticky meadow could cover controls after target selection. The final layout uses normal document flow, a bounded field height and compact controls; target selection/focus aligns the complete work area. Browser assertions verify the field and Swing button are both in the800px viewport and do not overlap.
- Sharing copy originally promised a fresh round even when a local basket was restored. It now describes the actual recovery behavior.
- A global column layout for labels separated the reduced-motion checkbox from its caption. A local row override repairs it. The title uses the existing flower icon rather than a platform-specific emoji.

## Verification

- Build/typecheck and Vercel packaging pass. `evidence/meadow-range-build-manifest.json` records source and current asset hashes; no database schema change (schema6).
- Full unit run: **219 passed,11 gated skips**. The11 actual PostgreSQL tests were separately exercised on the validation database: **11/11 passed**, disposable schemas removed. Combined, every one of the230 unit cases has a passing execution across those two scoped runs. `evidence/meadow-range-unit-results.json`, `pending-cloud-results.json`, `pending-cloud-isolation.json`.
- `tests/e2e/meadow-range.spec.ts` uses genuine UI shots and checks scores, a complete ten-ball basket, local recovery, in-flight reload, invalid/empty inputs, cancel/pause/restart, keyboard play, blocked storage/session, dialog blocking and share metadata. No ball position or completion outcome is injected. The initial10/10 Chromium/WebKit run passed; the later stricter phone assertion found the sticky-layout defect. Its failed report is retained; the compact-layout follow-up passed2/2. Final integrated release results and the ledger also include hub sharing and separate account flows.
- Visual screenshots are in `evidence/meadow-range-visuals/`. Browser viewport tests are desktop emulation, not physical-phone certification. A first version can be mechanically verified without establishing long-term enjoyment or retention; target variety and balance need real player feedback.
- Final integrated release run: **24/24 passed**, Chromium/WebKit range, hub sharing and separate account flows. `evidence/meadow-range-release-results.json` and `meadow-range-acceptance-ledger.json` preserve exact scope and prior attempts.
- Public smoke: **27 checks passed**, covering current client/routes, canonical range metadata and PNG, immutable v1/v2 course links, PostgreSQL/schema6, anonymous401/guest403 admin protection, portal assets and aliases. `evidence/meadow-range-production-smoke.json`.
- Live in-app browser: the normal Save & reload action retained Golfer C2B9/25 coins. Homepage → Play driving range → ordinary −18.1°/24.1% shot scored60, leaving9 balls. Share range displayed `https://infini.golf/range` and its preview. Reload restored60 points/9 balls with an explicit unfinished-round notice. No account reward was granted; no outcome was injected. The range page is the browser deliverable.

## Earlier pending items

The actual portal ZIP was extracted to an API-free, independent protected origin at `/practice/nested/`. Every deployed file matches the nine-entry ZIP manifest; API probes return404. Expanded functional acceptance records31 passes and3 capability skips. Installed Chrome153 and Edge153 each additionally pass a real-clear/reload check and a forced-Canvas check. Firefox failed before browser startup on this host; no Firefox application result is claimed. See `distribution/ACCEPTANCE_GATES.md`, `evidence/portal-acceptance-ledger.json` and `portal-installed-browsers-results.json`.

A final scoped touch-numeric supplement passed2/2 in Chromium/WebKit against that same extracted ZIP: touch opens the form/focuses fields/submits; empty and101% power are rejected; valid input earns a real one-stroke clear and one saved best. Input text is supplied through browser automation, not a physical phone keyboard. `evidence/portal-touch-numeric-results.json`. This closes the emulated numeric-control gate while preserving the physical-device limitation.

Three original cover compositions and two18.52-second silent video drafts are saved in `distribution/art/`. The videos contain normal-speed captured gameplay. The full portrait capture's second Bank on It drag did not register; its test-helper wait was corrected but that whole portrait journey was not rerun. The selected earlier gameplay is usable draft footage, not proof of that failed journey. The image generator returned noncompliant static pixel dimensions; standard-resizer permission was requested before producing exact publisher exports. [Art master notes and prompts](distribution/art/README.md).

Publisher sign-in is absent in both available browsers. The CrazyGames login page was left in Chrome for the owner; no credentials, contract acceptance, submission, outreach or social posting occurred. Actual social scrapers/native OS share sheets, physical touch devices/Chromebook/high-refresh hardware, final art sizing/owner terms and official publisher preview/submission remain open. Revenue, traffic and retention are not measured or forecast here.
