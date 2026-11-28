# Daily Course and builder acceptance

22 September 2026. Windows, Node 24.13, local Fastify/SQLite, final production client `index-4yz9JmJg.js` on port 3100. Tests used an isolated database; normal player data is restored and backed up separately. This report supersedes the single-hole Daily behavior in earlier playtest reports.

## Changes

- The homepage offers the Daily Course, Create a course, Learn to putt, expeditions, course codes and creator discovery. Its thumbnails are lazy SVG images. The Three.js/Rapier scene loads only on entering play or the editor.
- Placement uses a snapped, translucent valid/invalid preview. One placement selects the piece for direct dragging. Duplicate stages another preview; rotation, Done and Escape work before placement. Ground/erase strokes interpolate cells and form one undo action. Numeric adjustments remain in Fine tune.
- Each UTC date has four generated, daily-exclusive layouts sharing a cute theme. Monday has broad, simple routes; later days add bends, surfaces and precision passages. These are generated daily-only layouts, not four manually authored levels per day or reused campaign holes.
- The server verifies a complete ordered four-hole run. Total strokes rank first, whole-run elapsed time breaks ties. Pauses and gaps count. Competition closes exactly at the next 00:00 UTC; historical scorecards are read-only.
- Each putt checkpoints actual commands. Reload reconstructs the current ball and strokes. Failed saves retain the shot and pause input until retry; restart abandons the whole run. Old checkpoint/finish responses cannot overwrite a new attempt.

## Evidence

- `daily-builder-final-unit-results.json`: 168 tests across 20 files passed on the final source, including backend competition/deadline/checkpoint regressions and actual replay reconstruction.
- `daily-builder-acceptance-ledger.json`: **97 unique browser cases passed, seven intentionally skipped**. The latest executed result is selected by project/file/suite/title; unrun entries never replace executed results. The final 14-case follow-up passed across both engines, including the embedded fix, full Daily Course, checkpoint recovery and two-player rematch.
- `daily-content-sweep.json`: 1,464 generated holes across all 366 dates of a leap year completed under par, with zero penalties. All 366 course geometry fingerprints differ. Separate tests independently reverify 112 generated replays spanning four representative weeks.
- `daily-builder-first-browser-results.json` preserves the initial run: 14 passed, one intentional WebKit CDP pinch skip, one WebKit test failure. The failed test inspected the previous scene during a hole transition; it now waits for the new attempt and reset stroke count.
- `daily-builder-daily-followup-results.json`: six Daily Course/home checks passed in Chromium and WebKit. Both engines completed all four holes using visible aim controls, reloaded mid-hole while retaining the first putt, and published a verified total to the leaderboard. The WebKit round used a 390×844 viewport; both homepage checks also used 360px width.
- `daily-builder-recovery-followup-results.json`: all six targeted checkpoint failure/retry, restart during an in-flight save, and delayed finish-response checks passed across both engines. The earlier report preserves two WebKit injection failures: the installed worker bypassed page interception, so those tests never applied their simulated failure. These injection tests now block service workers; the separate recovery suite checks real worker behavior.
- The initial broad run (`daily-builder-full-browser-results.json`) stopped after 36 passes and five obsolete UI assumptions: four expected the tutorial canvas when reloading into the new homepage; one tried to type into the newly collapsed Fine tune controls. They were corrected to navigate the current UI. Unrun fail-fast entries do not count as passed or intentional skips. Follow-up reports and the acceptance ledger record the final outcomes.
- The full WebKit pass exposed an embedded-player handoff bug: a fully loaded paused preview could lose the parent's simulation reference on Click to play. The playable scene now remounts at that transition, and numeric shot/reset controls wait for readiness. Its regression explicitly waits for the preview to finish before clicking Play. A separate friend-scorecard test now waits for clubhouse loading to finish before choosing a card, avoiding a transient list that automatically opens the shared invitation.
- Production TypeScript and Vite build pass. Run browser suites and domain tests serially; do not rebuild while journeys load lazy chunks.

The homepage Resource Timing captures in `daily-home-network-*.json` show the initial local transfer and confirm that no CourseScene JavaScript was requested. This measurement excludes worker-only requests and protocol overhead; it is not a physical-phone or throttled-network benchmark. The 3D scene still costs approximately 2.88 MB raw when actually needed.

`npm run content:verify` also passes all 29 current and 24 preserved legacy authored holes. Both browser engines match 17 saved full-state traces and 34 intermediate checkpoints.

## Data and final manual check

QA ran against `data/infini-daily-builder-qa.sqlite`. The normal server now uses `data/infini-golf.sqlite`, with staff fixtures confirmed off; Vite5173 and the QA server are stopped. Backup: `data/pre-daily-course.sqlite`.

Both pre-manual and post-manual audits compare every original column of every original row across 41 tables, with zero changes or missing rows. This includes all 58 original users, 57 sessions, 60 immutable snapshots, 56 attempts and 16 drafts. One runtime-check guest and one new default draft were added afterward; original player records remain intact.

The in-app browser applied the offered update and retained its existing Level2/50-coin profile and 11 owned pieces. Manual canvas interaction placed a bumper at 5.75,5.75, dragged it to 7.25,6.75, then undid both changes and restored the angled view. The new draft saved successfully. The homepage and today's four-hole themed preview were visually inspected; no competitive run was started on the normal player's account. The browser is left on the new homepage.

## Preserved boundaries

Original published snapshots and player data remain private and immutable. Generated Daily holes live in separate tables and cannot be rated, remixed, used for ordinary rewards, shared as normal course codes, or selected into expeditions. Daily checkpoints prevent the normal reload path from erasing accepted strokes; they are not a complete trusted-input anti-cheat protocol.

Human enjoyment, long-term perceived variety and weekday difficulty have not been established by a player study. Physical phones/Safari hardware, Firefox on this host, screen readers, sustained load and maximum-board GPU/thermal performance remain unverified. No domain purchase or public deployment was performed. Existing local brand/payment/email demonstrations remain fixtures.
