# Meadow Range: space, bounce and roll

The low behind-ball perspective remains the default. Overview is a deliberate camera toggle. The meadow and legal aiming cone are wider, its five targets are farther apart and larger, and target selection sits above the green. Both WebGL and Canvas targets use flat scoring rings without flags or miniature cups. The ball has a rotating seam and contact shadow. The camera follows the flight, bounces and roll, then holds at rest and returns to the tee.

## Shot and save contracts

- The range has its own deterministic, absolute-time model. Flight reaches the first impact, two damped impacts lose energy, then constant turf friction stops the roll. Presentation samples the same trajectory at any frame rate. Full power carries 300 m and stops at 335 m; legal direction is −50° to 50°.
- Points come from the final resting position. The score and saved settled-command list do not advance at first impact or during roll. Pause, hidden tabs and blocking dialogs freeze elapsed time. A pending shot replays after explicit Resume following a reload and counts once. Reduced motion gives the identical final score without the animation.
- Published putting snapshots, both putting physics versions, competitive rewards and backend schema are unchanged.
- New-layout commands use `infini-golf-meadow-range-v2`, version 2. The previous version-one key remains untouched and is displayed as a previous-meadow record using a byte-identical archived model. Different target positions do not recalculate old records with new scoring. The wider layout starts a fresh basket and a separate best; the page explains this transition. An unfinished old shot remains unscored in the old record.
- Storage validation bounds command values and array lengths, rejects wrong versions and discards forged extra scores. Private local records are not uploaded or copied across origins.

## Update discovery

The second supplied screenshot has the old instruction text and lacks the labeled Overview control. Both currently open production range tabs displayed the new low view when inspected, so the user's exact earlier host/cache state remains unknown. The registration helper now checks when entering Range or returning to a visible page, coalesces requests and throttles checks to once a minute. It watches an already-installing worker as well as new update events. Installation never forces a reload.

An explicit Save & reload waits for activation before reloading. It is not offered during a range aim, moving shot, pause, modal, restart, hidden page or failed save. The successful persisted snapshot must match the current basket before the range is marked safe. Existing clients need their normal update once before this new helper can run.

## Evidence and limits

See `evidence/range-roll-build-manifest.json`, `evidence/range-roll-acceptance-ledger.json` and the release entry in BUILD_STATE.md for the final deployment and pass counts. Retained initial unit results caught a narrow-view camera edge case with powerful ±50° drives; an earlier follow transition repaired it without changing the low tee pose. A preview-access setup interruption was separate from application acceptance. A rounding-boundary assertion is compared against the actual displayed rounded power in the final check. The roll-pause test now waits for the scene render before taking its baseline; the previous assertion sampled one stale DOM frame. Review also aligned plain-turf contact across renderers and initialized recovered direction/power controls from the actual pending command.

The final visual pass corrected flat target paint fighting the grass depth at low camera angles. Private decal materials have explicit render order, polygon offset and no depth writes; the shared putting palette is unchanged. Ball/tree occlusion still uses depth testing, and private-material disposal is covered.

Controlled-registration browser tests exercise the real app's update UI and save lifecycle with a mocked worker registration; they are not a claim of a real OS-installed stale worker upgrade. Existing cached-navigation and module-retry evidence remains in the previous release. One initial WebKit controlled-update prompt test failed, then passed unchanged in a focused run and three diagnostic repetitions. A separate refined-run case stalled on initial lazy range loading before any update offer. All three controlled WebKit cases then passed sequentially on the same refined preview with unchanged 15-second assertions: initial range JavaScript loaded in 44 ms, CSS in 28 ms, ready in 407 ms, with no initial asset failures or pending requests. The original runs did not capture those diagnostics, so their causes remain unresolved; a later pass is not evidence of a fix. Every controlled case now records sanitized loading and registration diagnostics. Both failures and the diagnostic reports remain recorded.

The final paint candidate passed 17 of 18 targeted journeys on its initial run; its 360px WebKit camera case timed out waiting for Overview's click preconditions after the shot, score, tee return and visibility samples had passed. Three subsequent sequential diagnostic runs passed on the same build with normal clicks and unchanged timeouts. Overview clicks took 113–137 ms, button rectangles stayed identical, normal pointer events arrived and there were no reported page/request errors. The original stall still lacks a demonstrated cause. Its screenshot/context and the bounded frame/action diagnostics are retained in `evidence/range-roll-overview-original/` and `evidence/range-roll-overview-debug-summary.json`; no speculative runtime change or weakened assertion was made.

## Production connection handling

The first production smoke run hit `/club`500 after an unexpected PostgreSQL connection loss. Subsequent requests and the initial54-check smoke passed, but source inspection found a concrete existing defect: manually checked-out clients had no client-level error handler; the pool handler covered only idle connections. The Vercel startup promise already resets on rejection. The exact failed query and reason for the disconnect were not recoverable from logs.

The final server patch attaches its listener synchronously during checkout, stops queued work on a dead connection, discards that client and preserves the original operation error if rollback/release/shutdown also fail. It never retries writes. Ten injected-driver tests and the full350 local tests pass; the existing adapter suite passes7/7 including3 actual PostgreSQL cases, with disposable-schema cleanup verified. No production disconnect was induced. The final production54-check smoke passes; the initial failure is retained in `evidence/range-roll-production-initial-failure.json`.

The game client and standalone build assets are byte-identical to the playtested preview. The server rebuild renews only the generated service-worker cache identifier among captured browser outputs; worker source is unchanged. The final manifest distinguishes the client preview from the later server patch's production deployment.

Physical phones, assistive technology, sustained load and human play preference remain unverified. The other13 cloud domain cases were not repeated; database schema and data contracts are unchanged. The standalone putting edition is unchanged.
