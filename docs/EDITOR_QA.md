# Builder and creator journey QA

**Current integration update:** expansion creator/editor acceptance passes in both Chromium and WebKit, including the later cup-on-ramp assertion in `evidence/expansion-final-browser-results.json`. The final full domain suite passes 133 tests, with 19 focused editor/render-contract checks included. Read the expansion results at the end and `INFINI_PLAYTEST.md`; historical “pending” notes below describe the state when those earlier sections were written.

Evidence collected 2026-09-22 UTC on Windows, Node 24, Playwright 1.63.0, Chromium 153.0.8010.12 (bundle revision 1243), and WebKit 26.6 (revision 2359). The application was served from a frozen Vite production build at `http://127.0.0.1:3100`, backed by the real local Fastify/SQLite service. Browser contexts used independent session cookies. The creator/social suites used `index-SNdw_pK1.js`; the later recorded demonstration, initial-load measurement, and complete 360px touch publication tests used `index-rsHLUEJa.js`. The normal project development server was not used for these acceptance runs.

## Results

| Check | Status | Evidence |
| --- | --- | --- |
| Complete tutorial through visible aim/power/Shoot controls; receive starter kit | Passed, Chromium | `tests/e2e/creator.spec.ts`, complete creator journey |
| Complete Bank on It with visible controls; earn bumper; place owned bumper in editor | Passed, Chromium | Same journey, saved server draft contains the placed bumper |
| Select cup from accessible object list; move using coordinates; save | Passed, Chromium | `chromium-creator-before-clear.png` |
| Complete exact saved draft from tee with ordinary rules; Publish becomes available | Passed, Chromium | Verified server result and enabled Publish assertion |
| Publish immutable snapshot; use Copy link | Passed, Chromium | Clipboard permission granted in the test; actual clipboard contents equal the displayed URL. `chromium-creator-published.png` |
| Independent browser session opens copied course link and completes it | Passed, Chromium | Distinct server identity; actual visible-control putt; `chromium-creator-second-player-clear.png` |
| Second player's score persists after reload | Passed, Chromium | Assertions verify the server score endpoint retains the same one-stroke, zero-penalty connected result after reload |
| Edit cleared draft invalidates proof; old publication stays immutable | Passed, Chromium | Publish immediately disabled, saved draft has no proof, direct publish rejected with HTTP 422, original version hash and cup coordinate unchanged |
| Earned bumper and draft survive refresh | Passed, Chromium | UI returns to saved title and owned bumper after browser reload |
| 360×800 touch place/select/rotate/delete/undo/Test | Passed, Chromium emulated touch | Actual `tap()` interaction, selected rotation and restored object assertions, no document overflow; `chromium-creator-touch-360.png` |
| 360×800 touch edit/save/verified clear/Publish | Passed, Chromium and WebKit | Touch actions and numeric controls move the cup, save, Test, Aim/Shoot, Return, and Publish. Both published snapshots retain the edited cup and rotated rail; `final-touch-results.json`, `chromium-creator-touch-published-360.png`, `webkit-creator-touch-published-360.png` |
| Two-finger pinch while placement tool active does not stamp parts | Passed, Chromium CDP touch input | Real multi-touch input dispatch; accessible object count unchanged; `chromium-creator-pinch.png` |
| History/import/portal/preset domain validation | Passed, 7 Vitest tests | `tests/editor-domain.test.ts` |
| Firefox creator journey and touch UI | Blocked before page load | Installed Firefox revision 1543 fails to launch with `browserType.launch: spawn UNKNOWN`. No Firefox behavior is claimed. Traces/error contexts in `test-results-creator-firefox/` |
| WebKit 26.6 / 360×800 touch editing | Passed | Actual touch place/select/rotate/delete/undo/Test journey; `webkit-creator-touch-360.png` |
| WebKit 26.6 / complete creator journey | Passed after audio compatibility fix | Visible tutorial, earned bumper, exact-draft clear, publish, Copy link, independent visitor clear, persisted score, proof invalidation, immutable old publication, and refresh all pass. `docs/evidence/webkit-creator-results.json`, `webkit-creator-*.png` |
| Slow real session response before course mount | Passed, Chromium and WebKit | Loading remains visible and no playable canvas mounts before identity arrives; a real verified putt succeeds afterward |
| WebKit multi-touch pinch | Not run | CDP multi-touch test is explicitly Chromium-only |
| Three-hole private challenge, two independent players | Passed, Chromium | Hello, Cup → Bank on It → Sand Wishes, visible-control clears, both scorecards `[1,2,2]`, five strokes, distinct identities, server winner; `chromium-challenge-scorecard-390.png`, `chromium-challenge-persisted.json` |
| Challenge partial progress, refresh resume, and rematch | Passed, Chromium | Reload after hole one preserves `1/3 played`; both players finish; rematch keeps frozen hole references and begins with empty scores |
| Daily and seven-hole archive UI | Passed, Chromium | Server date/title shown; current play sends `dailyId`; archived practice sends the frozen hole/version without `dailyId`; `chromium-daily-archive.png` |
| Expedition branching, budget, perk, and refresh resume | Passed, Chromium | Seed 2, choose Hello, Cup, real one-stroke clear, budget 20→19, perk choice and next branch persist after reload; `chromium-expedition-choice.png`, `chromium-expedition-perk-resume.png`, `chromium-expedition-resume.json` |
| Expedition rewards stay separate from classic first clears | Passed, Chromium | After that verified expedition stage, profile still has zero XP/coins, no classic first clears, and no earned part entitlements |

## Commands and observed outcomes

```powershell
npm exec vitest -- run tests/editor-domain.test.ts
# 7 passed

npm exec playwright -- test tests/e2e/creator.spec.ts --project=chromium --reporter=list --output=test-results-creator
# 3 passed, 51.7 seconds

npm exec playwright -- test tests/e2e/creator.spec.ts --project=chromium --grep 'earned part' --reporter=list --output=test-results-creator-copy
# 1 passed, 40.1 seconds; includes explicit clipboard-content assertion

$env:PLAYWRIGHT_JSON_OUTPUT_NAME='docs/evidence/chromium-creator-results.json'
npm exec playwright -- test tests/e2e/creator.spec.ts --project=chromium --reporter=list,json --output=test-results-creator-final
# Final audio-guard build: 4 passed, 1.0 minute

npm exec playwright -- test tests/e2e/creator.spec.ts --project=firefox --reporter=list --output=test-results-creator-firefox
# Browser executable launch failed before any application interaction

$env:PLAYWRIGHT_JSON_OUTPUT_NAME='docs/evidence/webkit-creator-results.json'
npm exec playwright -- test tests/e2e/creator.spec.ts --project=webkit --reporter=list,json --output=test-results-webkit
# 3 passed, 1 skipped (CDP pinch), 1.5 minutes on final audio-guard build

$env:PLAYWRIGHT_JSON_OUTPUT_NAME='docs/evidence/chromium-social-results.json'
npm exec playwright -- test tests/e2e/social.spec.ts --project=chromium --reporter=list,json --output=test-results-social
# 3 passed, 1.1 minutes

$env:PLAYWRIGHT_JSON_OUTPUT_NAME='docs/evidence/final-touch-results.json'
npm exec playwright -- test tests/e2e/creator.spec.ts --project=chromium --project=webkit --grep '360px touch' --reporter=list,json --output=test-results-final-touch
# 2 passed, 32.3 seconds on index-rsHLUEJa.js
```

Set `CREATOR_QA_URL` to test another private server. Keep output directories separate when running independent Playwright commands concurrently: Playwright cleans its output directory at startup. An initial run was interrupted during the production rebuild, and a shared-output run overlapped another suite; neither is used as final acceptance evidence. The list reporter does not retain the test's in-memory JSON attachment; use a JSON reporter with a unique `PLAYWRIGHT_JSON_OUTPUT_NAME` to retain that detail on a subsequent run.

The tests drive the real UI. They do not inject ball positions, scores, inventory, proof flags, or simulation commands through hidden application state. Social clears translate the checked-in canonical solutions into visible aim/power fields and press Shoot for each ordinary stroke. Read-only API checks confirm server identity, draft persistence, score persistence, and immutable snapshots. The one direct publish request after editing intentionally verifies server rejection of an invalidated proof.

The initial WebKit gameplay failure was diagnosed from a retained trace: `ReferenceError: Can't find variable: AudioContext` prevented Shoot from executing. The final build feature-detects standard/prefixed audio contexts and prevents unavailable audio from aborting gameplay. The full WebKit creator journey then passed. An earlier simulation-reference explanation was an unverified hypothesis and was superseded by the trace evidence. The first social test run also needed a test-helper correction: Friends correctly reopened its active challenge directly, whereas the helper assumed it would always show the challenge list. The final helper supports both visible navigation states.

## Visual inspection

Opened and inspected `docs/evidence/chromium-creator-touch-360.png`, `chromium-creator-published.png`, `chromium-challenge-scorecard-390.png`, `chromium-expedition-choice.png`, and `chromium-daily-archive.png`. The touch layout keeps Test and Publish in its sticky action area, the selected object controls remain reachable, and the object list stays inside the page width. The course is a real scene with visible floor grid, rails, ball, cup flag, and selection outline. Publication shows the actual course thumbnail and versioned link. At 390px, the challenge course strip and score table scroll horizontally inside their cards; the document does not overflow.

The object list initially exposed floating-point rail coordinates (for example, `8.540000000000001`). Display values now round to two decimals. The final tested build contains this display fix. An import/save race found during review was also fixed: importing waits for any initial pending save before creating a new draft identity. The import-race fix type-checks but was not separately exercised by a browser test.

## Recorded demonstration and measured initial load

`docs/evidence/infini-golf-demo.webm` is an unedited, silent Playwright screen recording: **62.88 seconds**, **1440×1000**, **25 fps**, **5,197,360 bytes**. It shows a fresh tutorial clear, the Bank on It bumper unlock, owned-bumper placement, cup editing, save, exact-draft verification, publication, and Copy link. There is no hidden-state injection, preloaded ownership, or prerecorded simulated gameplay. Build and publication frames were extracted and visually inspected. `tests/e2e/demo.spec.ts` reproduces the recording; `docs/evidence/demo-results.json` records its passing result.

```powershell
$env:PLAYWRIGHT_JSON_OUTPUT_NAME='docs/evidence/demo-results.json'
npm exec playwright -- test tests/e2e/demo.spec.ts --project=chromium --reporter=list,json --output=test-results-demo
# 1 passed, 1.1 minutes
```

The same fresh browser context measured page/navigation Resource Timing before the first stroke or lazy editor/game-mode navigation. Reported initial transfer was **3,401,563 bytes (3.40 MB decimal)**, with **3,397,963 encoded body bytes** and the same decoded body total; this local server delivered uncompressed responses. Asset payloads account for 3,289,805 bytes. `docs/evidence/initial-playable-network.json` retains all resources, definitions, conditions, and totals. No entry had zero reported transfer size. This is an observed unthrottled Windows/local-server measurement, not a mobile startup claim. Its scope excludes service-worker background fetches, browser chrome requests, and network-protocol overhead.

## Practical limits and checks not run here

- Touch is browser emulation at 360×800/390×844, not a physical phone benchmark.
- Playwright WebKit on Windows is a second engine check, not a physical Safari/iOS compatibility certification. No physical iOS/Android device was tested.
- Keyboard-accessible fields and object selection are exercised; this is not a screen-reader audit.
- The history test proves 50 undoable commands. A brush gesture currently stamps one grid cell per tap; continuous drag painting is not implemented.
- Local recovery and conflict-copy code are present. Offline/crash recovery, concurrent-tab recovery copies, and browser-storage failure were not exercised by this browser suite.
- Domain tests cover oversized/malformed/incompatible imports, duplicate cells, attribution retention, and unowned edition rejection. Whole multi-hole course import/export is not implemented; JSON import/export currently handles one hole. The Details panel assembles 1–9 separately verified published holes into an immutable course through the server.
- Brand-style placement, numbered-edition selection, and course composition were implemented against real endpoints and type-checked; those specific editor features were not exercised by this suite.
- Daily/archive browser coverage verifies routing and attempt context, not midnight rollover or a daily reward clear. The expedition browser journey covers the first stage and persistent perk choice, not a complete five-stage win, budget exhaustion, or every perk. Friend codes/blocking were not exercised by this suite.
- No server restart was performed by this suite. Reload persistence was verified; restart persistence belongs to the server acceptance tests.


## Expansion editor implementation — pending browser acceptance

The editor now supports 6–64 tile board dimensions, up to 4,096 floor squares and 400 objects, explicit build heights from 0 to 8, floor-following or fixed part elevation, and configurable ramps, loops and windmills. Resizing retains all existing floor and parts; a smaller size that would clip either a floor square or rotated part is rejected. Replacing a layout is a separate template action and remains undoable. JSON import accepts up to 512 KB, carries source attribution, and upgrades only the new draft copy to the current physics/catalog. Editing a legacy draft upgrades that mutable copy; immutable published inputs retain their original bytes.

`tests/editor-domain.test.ts`, `tests/editor-geometry.test.ts`, and the existing `tests/sim-render-contracts.test.ts` pass **17/17 checks**. The geometry checks raycast actual 4,096-cell terrain and rotated ramp meshes, verify explicit/inherited heights and legacy/current cup sizes, and confirm a bounded tile draw-call batch count plus real windmill/cat animation nodes. This is CPU geometry/contract evidence, not a rendered frame-rate or visual-quality claim.

`tests/e2e/expansion-editor.spec.ts` prepares three actual UI journeys: narrow touch resize/raised floor and part/reload/rejected shrink; full 64×64 template/Undo; and a real Uphill Garden clear earning all four new features before configuring them in the editor. `creator.spec.ts` now resolves the seven-character publication link and extends the independent visitor journey with a verified five-star rating and Top rated creators discovery. These browser changes are not yet run against the expansion build. Do not treat earlier screenshots or browser totals in this report as evidence for the new heights/features.


### Expansion browser results and ramp-support follow-up

On build `index-B5h5Xd-P`, the full creator and expansion editor run completed **13 passed, 1 skipped in 2.9 minutes**, serially across Chromium and WebKit. The skip is the existing Chromium-CDP-only native pinch case on WebKit. Report: `docs/evidence/infini-expansion-editor-final-results.json`; traces/output: `test-results-expansion-editor-final`. Both engines passed actual creator verification/publication, independent player clear and five-star rating, Top rated creators discovery, seven-character immutable link reopening/reload, narrow touch publication, height editing and camera retention, destructive-resize rejection and reload recovery, large template/Undo, and earning all four new features through a real Uphill Garden clear before construction. Screenshots `chromium-expanded-elevated-editor-360.png` and `chromium-earned-raised-features-360.png` were opened and visually inspected; their controls and object details fit the narrow document width.

The initial run exposed a real direct-entry onboarding issue: a guest who earned advanced parts before the tutorial could enter the editor with the starter kit locked. The lead fixed the Build entry to enroll missing starter pieces and corrected the multi-part reward label. The passing run verifies that direct new-lesson entry. An obsolete single-bumper reward-label test was replaced by checking the actual earned entitlement. The interrupted initial run is documented honestly in `docs/evidence/infini-expansion-editor-initial-partial.json` and is not included in the final passing count.

A subsequent static review found that floor-following pieces placed on ramps displayed the underlying tile height. Editor and geometry helpers now use the simulation's `floorAt` for non-ramp pieces, while a ramp's base remains on its underlying tile. Two targeted regressions cover a cup and rail at different ramp heights and prevent the ramp from lifting by its own midpoint. The focused suite passes **19/19**, and TypeScript passes. The new cup-on-ramp browser assertion subsequently **passed in both engines** in `evidence/expansion-final-browser-results.json`; the earlier 13-pass report precedes this follow-up.


## Placement simplification — implementation and pending acceptance

The builder now follows pick → preview → place → drag. Picking a part scrolls the course into view and shows a translucent, quarter-tile-snapped mesh with an orientation/footprint outline. Placement validity and its reason appear in the current-tool strip; invalid positions do not commit. New parts become selected after placement. Dragging a selected or unselected placed object moves it once on release. Duplicate starts a copy preview and leaves the original untouched until the copy is placed. Rotate, Delete, Undo and Done remain visible; R rotates, Ctrl/Cmd+D duplicates, and Escape ends or cancels the current tool.

Ground painting and floor erasure accumulate crossed cells locally during a pointer drag, including fast movement between samples. A release commits the entire stroke as one history operation. Escape, pointer cancellation, loss of focus and a second touch discard the unfinished gesture. Touch pinching therefore cannot leave the first brush tile behind. Fine tune controls are collapsed for direct canvas work and open automatically for the object list and numeric placement. The rendering snapshot changes only for actual course geometry/theme/physics changes, so title edits and server save acknowledgements do not destroy active gestures.

The additive `CourseSceneProps.editor` contract carries the tool, placement template and move/paint/preview/cancel callbacks; the putting branch remains separate. `tests/editor-placement.test.ts` plus the existing editor/geometry/render contracts pass **23/23** checks. New `tests/e2e/editor-placement.spec.ts` covers actual ghost placement/rotation, drag, staged duplication, invalid placement, one-step brush Undo, Escape cancellation and a native Chromium pinch. Creator/expansion editor tests now explicitly open `/h/hello-cup?v=2` because the root URL is the new home screen. Browser acceptance of this placement redesign is pending the lead's integrated build; no browser suites, builds or server changes were run for it here.
