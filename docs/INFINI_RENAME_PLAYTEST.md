# infini.golf — rename, putting and cross-pillar playtest

Historical report. The current expansion replaces the ball-local power badge, adds new physics/content and has its own measured acceptance in `INFINI_PLAYTEST.md`. Some shared screenshot/demo filenames have been refreshed by later runs; use the dated JSON reports for this earlier run's exact outcomes.

22 September 2026 UTC, Windows / Node 24.13.0. Local private build only.

## Changes

- Product, wordmark, HTML/PWA, share/scorecard metadata, npm workspaces, exports, source workspace and default database now use infini.golf / infini-golf.
- Stable cookie and IndexedDB identifiers retain existing identities, draft recovery, settings and offline replay queues. Published snapshots remain immutable; legacy official credits are aliased only when displayed. Original supplied source/reference documents and historical evidence remain historical inputs.
- Drag power measures actual pointer displacement, with a 6px dead zone and full-power pull of 90–140px after the dead zone. Grabbing slightly off-centre no longer creates an immediate shot. Camera angle/zoom do not change power sensitivity.
- The power badge follows the projected ball and stays within the canvas, with a smaller below-ball placement on narrow screens. Power above 75% transitions orange to red on the badge, arrow and trajectory preview. Warning text accompanies colour. Numeric/keyboard aiming remains available.
- A committed attempt accepts exact replay retries but rejects a changed replay on the same ticket, including a concurrent conflicting finish.
- Challenge/expedition tickets can resume after expiry while preserving their original start time, exact snapshot, stage and resources; expired/blocked/closed modes still reject.
- Each moderation removal retains its own hold; allowing an unrelated report or appealing another decision cannot silently restore content. Catalog approval remains distinct from moderation reinstatement.
- Removed Daily/archive holes render unavailable entries without breaking today's response or exposing removed content. Daily play retains its exact Daily context across page refresh.

## Hands-on observations

Actual screenshot-guided drag-back play, without numeric solution controls, completed Hello Cup in one stroke and Bank on It in two. Both received server-verified results; Bank on It unlocked the reusable bumper. The same existing local identity retained its progress through the rename and an actual service-worker update. The cosmetic shop rejected an unaffordable purchase without changing its balance.

Initial phone screenshots showed the new badge obscuring the forward fairway. It was reduced and moved below the ball before final validation. The previous lower-screen power meter was hidden on phones; the new ball-local meter remains present there.

## Evidence ledger

Final production client: index-BTzIInl_.js. TypeScript/production build passed. The final serial unit/domain run passed **95/95 tests across 11 files** in3.66s; all24 authored replay clears passed. Across the scoped browser suites, **56 executed checks passed**, counting the repaired pinch check and final follow-ups below; five engine-specific cases are intentionally unsupported/skipped. Earlier failed executions remain historical evidence, not final passes.

| Final check | Result | Evidence |
| --- | --- | --- |
| Unit/domain/simulation |95 passed|infini-unit-results.json|
| Core play/creator/social/brand/recovery/layout |33 passed;6 skipped; one canvas-measurement race later fixed and passed|infini-core-journeys-results.json + infini-pinch-results.json|
| Final aim + earned-coin shop, both engines |11 passed;1 WebKit native-CDP touch skip|aiming-shop-final-results.json|
| Daily reload + unavailable current/archive, both engines |6 passed|infini-daily-final-results.json|
| Enabled staff import + report/review/removal/appeal/reinstatement, both engines |4 passed; no skips|staff-review-results.json|
| New branded actual-core-loop recording |1 passed|infini-demo-results.json; infini-golf-demo.webm|

The two staff cases skipped in the core run were subsequently executed in the enabled isolated fixture run. Remaining engine skips are WebKit CDP pinch/native touch and three Chromium-only storage/service-worker fault injections; corresponding Chromium checks passed. Browser suites used separate contexts; staff moderation and final follow-ups used data/infini-review-qa.sqlite, then the preserved data/infini-golf.sqlite was restored with fixtures off. No player data was reset.

An overloaded run with multiple browser suites and unit workers simultaneously exceeded bounded replay-verifier deadlines (two domain cases and one Chromium Daily clear). The same complete95-test domain run and all6 Daily cases passed after serialization, with production timeouts unchanged. This is a local resource-contention finding; sustained load remains unverified.

Actual fresh-context initial page/resource transfer on this build was3,379,350 bytes (3.38MB), uncompressed local responses; this excludes worker-only requests and protocol overhead. The local1.47s capture is not a mobile/network startup benchmark. See initial-playable-network.json.

- `aiming-results.json`: eight pointer/camera cases passed; one test incorrectly expected the passive hint to disappear after touch cancellation. The corrected cancellation assertion requires zero power, inactive aim and unchanged strokes.
- `aiming-final-results.json`: corrected native touch case and warning screenshot cases passed. Final mobile-layout follow-up supersedes these visual captures.
- `infini-core-journeys-results.json`: full two-engine cross-pillar run.
- `infini-pinch-results.json`: the pinch regression passed after waiting for the rebuilt editor canvas to become measurable; the original failure was a null bounding box before touch dispatch.

Before/after database comparison: all 24 original immutable hole rows were unchanged; no original user or session was lost. `data/pre-infini-rename.sqlite` preserves the checkpoint before the rename and is excluded from distributable artifacts.

## Limits

Emulated phone viewports/touch are not physical phone testing. Actual iOS/Safari hardware, long-session thermal/memory behavior, human enjoyment/pacing, public hosting/load, external identity/payment/email providers and platform share previews remain unverified. Firefox previously failed to launch on this host and was not counted as passing. Brand/payment workflows use explicitly local fixtures. No real purchase, public deployment or domain ownership is implied.
