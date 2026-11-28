# Camera rotation — 24 September 2026

Live: https://infini.golf/5A4EVJG (Windmill Welcome, version 1).

- Hold the right mouse button and drag horizontally to turn the camera continuously. The browser menu is suppressed only over the course.
- The labeled **Rotate view** controls now sit above the green, with 44 × 44 px left/right buttons. Each tap turns 45°. Desktop and mobile share the controls.
- Shared camera input works in putting, the builder and standalone practice; Meadow Range uses the same gesture. Existing pan, pinch, scroll, top view and numeric aiming remain available.
- Starting rotation cancels any pending aim or placement. Left/right mouse-button chords, Escape, blur and lost capture cannot release a stale putt or commit a builder edit. Rotation preserves the simulation, strokes, scores and saved layouts.
- Physics, published layouts, progression and database contracts are unchanged. Local SQLite remains 1,417,216 bytes with its 21 September 2026 22:11:39 modification time; the local API was not restarted.

## Deployment

Production `dpl_2RZUxzwE9gtSqJu566696V7FRMRo`, immutable https://infinigolf-c7z6cplsw-joel-zacharys-projects.vercel.app, client `index-BBqw6eeT.js`.

Accepted final preview `dpl_GmuSAKwposxGUTVTeppcraRpgrRU`, https://infinigolf-1586nrulx-joel-zacharys-projects.vercel.app. The same prebuilt output was published. Initial preview `dpl_9VaFt9wHeUgFq86vf4osWGGbBLhU` carried the same putting/builder/standalone implementation. The final preview also prevents an idle range rotation from announcing a canceled shot when no aim was active.

## Evidence

- Build/typecheck passed. Full local suite: **406 passed**, 16 cloud-gated skips. Six new input-state tests cover pointer ownership, chord release orders, angle wrap, interruption and external button replacement. `evidence/camera-rotation-full-tests.json`, `evidence/camera-rotation-unit-tests.json`.
- **34 distinct Chromium/WebKit browser scenarios passed**: 12 new rotation scenarios and 22 existing camera/aim/editor/placement scenarios. Six range cases were rerun after the final range-notice adjustment. `evidence/camera-rotation-acceptance-ledger.json` records exact report ownership without counting repetitions.
- New scenarios cover the actual Windmill Welcome v1 layout, an existing stroke, 360 px native touch taps with 44 px targets, default/Canvas graphics, both mouse chord release orders, cancellation, range scoring and standalone interruption. Existing builder checks additionally compare saved layouts and revisions before/after right-drag with ground paint selected.
- Desktop and mobile captures inspected in `evidence/camera-rotation-visuals/`; controls sit outside the course and no page overflow occurs. Power-label clearance passes for rotated views, top view and the range.
- **47 production HTTP checks passed**, including the supplied short code resolving to Windmill Welcome v1, current client on main routes, every built JavaScript/CSS asset matching its local bytes, service worker, standalone entry and PostgreSQL health. `evidence/camera-rotation-production-smoke.json`, `evidence/camera-rotation-build-manifest.json`.
- The initial browser run used the production short code against the isolated preview database, where that code does not exist. Four cases failed before interaction; the run was stopped and the canonical versioned route used instead. Its interrupted runner did not emit a report, so the stale previous-release report was excluded. See `evidence/camera-rotation-initial-run-note.json`.
- Physical phones, hardware mouse/trackpad variants, Firefox and assistive technology were not tested in this pass. Touch validation is browser emulation; no new human playtest or database migration was performed.

Standalone ZIP refreshed: 10 files, 1,198,765 bytes, SHA256 `2d0cacdf436c2729ce2065ebdf65b29a862b5f3c31358acae464d8161b2ffe39`. Source backup is refreshed after this evidence.
