# Meadow Range — course alignment

The range now uses the ordinary infini.golf presentation: an original 3D miniature course, cream board and green turf, familiar camera controls, drag-back shots and a quieter play page. Ten-shot driver flight, five targets, deterministic scoring and the existing version-1 local basket remain the gameplay contract.

Live at **https://infini.golf/range**. Production `dpl_G2vwLjxp4XgoVRuV5XjSFG93xjoZ`, immutable `https://infinigolf-jjop660wy-joel-zacharys-projects.vercel.app`. Final protected preview `dpl_A3PECrCgLwJmQRwycxUZZ6fbBZGj` at `https://infinigolf-hemgg0pe6-joel-zacharys-projects.vercel.app`. Client `index-BDcMR9lP.js`; application schema8/PostgreSQL migration4 unchanged.

## Interaction and compatibility

- Pull back from the ball and release to drive. Power uses the same screen-space distance calculation as putting, independent of camera zoom. Escape, Cancel aim, interrupted gestures and dialogs cancel a held shot.
- Rotate, pan, zoom, change to top-down view and find the ball. Numeric direction/power controls and a Swing driver button remain under Aim controls; keyboard arrows adjust direction/power, Enter/Space swings once per press.
- The black power cue follows the ball while charging; power above75% progresses toward red. The preview shows a lofted flight and landing point.
- A dedicated Canvas2D presentation retains aiming and scoring when WebGL is unavailable or its context is lost. Device-local rounds, including pending balls restored paused, retain their original commands and recomputed scores.
- Main putting simulation, immutable courses, rewards, account roles, Club and feedback contracts are unchanged. Range remains personal practice without coins or competitive ranking.

## Evidence

Build/typecheck passed. Local unit run:270 passed,16 cloud-gated cases skipped. Content verification:29 current and24 preserved legacy clears, all24 mechanics represented. No backend/schema change; cloud database suites were not repeated.

The final protected preview passed20/20 range journeys across Chromium and WebKit, without skips or retries: actual pull/release and numeric shots, full ten-shot scoring, old-save/pending-ball recovery, cancellation, blocked dialogs, held-key repeat protection,360px controls, forced Canvas and context-loss continuation. Native Chromium touch delivery tested cancellation and a two-finger pinch that began on the ball: projected geometry grew1.449× with no ball spent, and the next real pull succeeded. This was emulation, not a physical phone.

Eight existing ordinary-putting camera/charge cases also passed across both engines on the initial candidate. Main putting source was unchanged by the final range-only visual adjustments. The initial20 range passes remain recorded separately. See `evidence/range-alignment-acceptance-ledger.json`, `range-alignment-build-manifest.json`, `range-alignment-unit-results.json`, and the three browser reports.

Source review caught and repaired initial camera centering, repeated Enter/Space consuming further balls and pinch cancellation clearing its own pointer state. Visual review then replaced the yellow ground with the main game's softer background, enlarged desktop framing, and moved mobile camera controls above the green with compact score badges. Desktop,360px, charging and fallback screenshots were inspected.

Production smoke passed50 checks: current client and exact range/geometry assets, public routes, PostgreSQL/schema8, protected staff/saved boundaries, sharing metadata, original artwork, aliases and byte-matching unchanged standalone portal assets. See `evidence/range-alignment-production-smoke.json`. Production account roles, feedback and the local SQLite database were not modified by this release.

Live in-app playtest applied Save & reload and retained Golfer C2B9/25 coins and the old60-point/9-ball basket. A visible pull-back gesture from the tee landed57m in Clover's center for60 points. Camera rotation reached45°; reload retained120 points/8 balls. The updated range is left open. One subsequent DOM result lookup timed out because its generic-role selector did not resolve; a fresh snapshot established flight and then the actual landed score, so no second gesture was sent.

Physical phones, actual assistive technology, traffic-scale performance and player preference remain unverified.
