# infini.golf — expansion playtest

22 September2026 UTC. Windows, Node24.13.0, local Fastify/SQLite. Final production client `index-SxGQnMM-.js`. The earlier report is preserved in `INFINI_RENAME_PLAYTEST.md`; its ball-local power badge has been superseded.

## Changes

Power now occupies a reserved desktop side rail and a separate row below the canvas on narrow screens. Warning text and orange-to-red colour begin above75%. Cancel, Escape, release over Cancel, a second touch, focus loss and pointer cancellation cannot spend a stroke or fire a deferred shot. Numeric aiming cancels cleanly; Settings receives Escape before an aim underneath it.

Current cups are wider and accept gentle rim approaches. Fast fly-bys and airborne balls do not count. Existing published cg1 snapshots retain their original physics; updated official versions and new ig2 courses use the gentler rules.

Courses support6–64 tile boards, pan/zoom/Find ball and explicit heights0–8. Ramps lead to raised terrain; unguarded edges allow flight, falls and landing/recovery. The editor supports height painting, fixed/floor-following parts, safe resize and undoable templates. Up & Away adds Uphill Garden, Skybridge, Windmill Way, Loop-the-loop and Catnap Meadows. A real Uphill Garden clear unlocks ramp, windmill, loop and sleepy cat. Sand remains available. Cats wake, pursue locally, swat and return to sleep.

Each published hole/course version has a permanent seven-character root code. Main-page code entry, collections, creator discovery and Top rated creators use persisted records. Independent verified clears qualify for one updatable rating per version. Legacy links work. A future owned domain can use these same compact paths by changing the configured origin.

## Hands-on play

Screenshot-guided drag-back play in the in-app browser cleared Uphill Garden in **two strokes, par 3** on the restored player database. The first putt climbed the ramp and rested on the upper terrace. Switching to top-down view allowed a short finishing putt. The server verified the result and granted 150 XP, 25 coins and all four new pieces. No numeric solution or hidden-state injection was used for this round. On Skybridge, visible numeric aiming at 82% displayed the high-power warning; pressing Cancel returned to idle with zero strokes.

The side rail remains clear of the course. Inspected360px screenshots show power/cancel on screen outside the canvas, and the expanded builder keeps earned features and height controls within the document width. Skybridge and loop screenshots were also inspected. Functional checks do not establish long-term human enjoyment.

## Evidence

| Check | Outcome | Report |
| --- | --- | --- |
| Unit/domain/simulation | **133 passed,16 files** | `evidence/expansion-unit-results.json` |
| TypeScript/production build | Passed | `npm run build`; `dist/web` |
| Authored solutions | **29 current +24 original clears**, at/below par, zero penalties | `npm run content:verify`; solution fixtures |
| Browser simulation parity | **17 traces +34 checkpoints**, both engines | Golden cases in broad report |
| Creator + expansion editor |13 passed,1 intentional skip | `evidence/infini-expansion-editor-final-results.json` |
| Broad cross-pillar suite |68 passed,5 skips,7 initial failures later repaired/rerun | `evidence/expansion-final-browser-results.json` |
| Final controls/modal/reload/social follow-up | **29 passed,1 skip** | `evidence/expansion-followup-browser-results.json` |
| Latest unique browser outcomes | **84 passed,6 skipped across90 cases** | `evidence/toybox-acceptance-ledger.json` |
| Save migration | All original rows preserved across16 tables | `evidence/toybox-database-migration.json` |

The ledger uses the latest scoped result per browser/file/test title, rather than summing duplicate executions. Six skips: WebKit native CDP pinch/touch, three Chromium-only offline/service-worker injections, and a demonstration recorded once in Chromium. Corresponding Chromium checks passed. The new cup-on-ramp editor assertion passed both engines in the broad run after the earlier creator/editor run. The final modal keyboard change passed both engines in the follow-up.

Journeys cover visible strokes and verification, earn/build/save/publish, independent ratings/discovery, exact-version code opening/reload, course stages/scorecards, shop persistence, sample campaigns/editions, Daily, friend challenges, expedition progress, moderation and recovery. New obstacles use visible aim controls; deterministic checkpoints additionally prove intermediate ramp/flight/loop/windmill/cat states.

## Repaired findings

- Guests entering Uphill Garden before the tutorial could own advanced toys without the basic builder kit. Build now grants missing starter pieces idempotently; real creator journeys and an API regression pass.
- Multiple unlocked toys used a misleading starter-kit label. Rewards now name the actual pieces.
- Floor-following parts on ramps displayed underlying tile height. Editor/render helpers now match simulation support height; cup/rail tests and actual browser placement pass.
- Narrow-screen power/cancel visibility, editor camera retention and Escape handling with Settings above an aim were corrected and exercised.
- Seven broad-suite failures were test assumptions: new catalogue selection for seeded expeditions, changed authored stroke totals, and fractional pointer-coordinate rounding across engines. Tests now follow actual selected authored content and equal integer-pixel displacement; the power tolerance was not loosened. Every affected check passed on the final build. Historical failures remain in their original reports.

Heavy suites ran serially. Earlier concurrent graphics/worker saturation exceeded verifier deadlines; production limits were not weakened. The final build retains Vite's large-bundle warning (main chunk3,248,258 raw bytes); this is not a mobile startup/performance measurement.

## Data/runtime

QA used isolated `data/infini-toybox-qa.sqlite` with explicitly enabled staff fixtures on3100. After tests it was stopped and normal `data/infini-golf.sqlite` restored with fixtures disabled, confirmed by endpoint. Vite5173 stopped. Backup: `data/pre-toybox-expansion.sqlite`.

Before manual play, all56 original users,55 sessions,31 immutable snapshots,53 attempts,16 drafts, rewards, entitlements, editions and other checked rows matched the backup exactly.29 snapshots were added:24 updated official versions and five new examples. Manual play subsequently created ordinary new progress. Saves/QA databases are excluded from the source ZIP.

## Limits

One terrain height per horizontal cell; overlapping stacked floors are not included. Vertical travel uses deterministic2D collision, guided loops and bounded direct cat pursuit without obstacle pathfinding. Physical phones/Safari hardware, Firefox on this host, screen readers, sustained load, maximum-board frame rate/thermal/memory behavior, human pacing, public hosting/share previews and external payment/email/brand providers remain unverified. No domain ownership or deployment is implied.
