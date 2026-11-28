# Scenery and modest difficulty adjustment — 28 September 2026

Live: **https://infini.golf**. Production `dpl_AsqGrsCyawN7dZoKcZ61gSjXKcMF`,
immutable https://infinigolf-3iitt52uu-joel-zacharys-projects.vercel.app.
Accepted preview `dpl_EyQxnZoVhJ8bGP7FSQC8zUtxgg6c` at
https://infinigolf-71ffxc0kd-joel-zacharys-projects.vercel.app.
The same prebuilt artifacts were deployed to both. Client `index-BdFgI_in.js`.

## Player-visible changes

- Crooked Mill has a slightly wider, slower gate. Cascade Crossing and
  Waterfall Finale have dry recovery strips beside their ponds. Skybridge's
  far rail is raised to the terrace's actual height. Each is now version 2.
  Existing links and saved snapshots retain version 1; ordinary play offers
  **Play updated course**. See [measured tolerances](DIFFICULTY_TUNING.md).
- Ten selected Kenney CC0 models replace trees, shrubs, flowers, rocks,
  mushrooms and decorative windmills. A warm palette keeps them consistent
  with the existing course art. This first scenery pass is shared by putting,
  the builder, range and standalone practice. Functional obstacles retain
  their collision-matched geometry. See [sources and licenses](SCENERY_ASSETS.md).
- Settings link to the public asset credits. Standalone notices include both
  original Kenney licenses. Runtime models require no separate texture calls;
  unique data totals 1,776 triangles, 212,188 JSON bytes / 20,881 gzip bytes.

## Evidence

- Build and TypeScript checks passed. Full local suite: **414 passed**,
  **16 cloud-gated skipped**. `evidence/cozy-balance-full-tests.json`.
- All **35 current +32 archived ig2 +24 legacy cg1** clear proofs and two dry
  waterfall alternatives verified. All 17 original full-state golden traces
  remain unchanged. Every preceding snapshot/proof is preserved; 31 current
  holes remain byte-identical. Physics, rewards, pars and order are unchanged.
- **18 distinct Chromium/WebKit browser scenarios passed**. Coverage includes
  updated-course opt-in and real server-verified Skybridge/Cascade clears,
  desktop/narrow scenery views, navigation/disposal, range pulls and rotation,
  native touch cancellation, standalone clear/reload, absent WebGL and GPU
  context-loss recovery. `evidence/cozy-balance-acceptance-ledger.json`.
- Desktop putting, decorative windmills, range and 360 px captures inspected.
  `evidence/cozy-balance-visuals/`. Art clarity is a review judgment, not an
  objective user-preference result or a sustained performance measurement.
- Two initial compatibility-test failures came after successful verified
  clears: the test still looked for **Build with this**, now labeled
  **Build with earned pieces**. The corrected cases passed in both engines.
  Initial and final reports are retained in the acceptance ledger.
- **67 production HTTP checks passed**, including exact web/portal asset
  bytes, all four old/new snapshots, the user's `5A4EVJG` link, credits,
  health/schema and aliases. `evidence/cozy-balance-production-smoke.json`.
  An initial smoke assertion incorrectly required the old Vercel alias to
  redirect; it serves the same current build directly. The www domain redirects
  to infini.golf. No routing change was made to satisfy that assertion.
- Live in-app browser inspection opened Cascade Crossing v2 in a separate
  tab: WebGL rendered, rotation changed to 45°, and strokes remained 0/12.
  The existing Golfer C2B9 profile/25 coins and original course tab were kept.
- Scenery re-import reproduces payload SHA256
  `952c66e295d9066e5a639df152f8c9ffe3ad948e55d0a636e6a38e12e052caa2`.
  Source and deployed artifact hashes: `evidence/cozy-balance-build-manifest.json`.
- Read-only specialist review found no blockers in immutable seeding,
  geometry disposal, windmill pivoting or supplied licenses.

## Preservation and remaining limits

Application schema 8 and PostgreSQL migration 4 are unchanged. Preview
gameplay used its isolated database; production smoke was read-only. The
local SQLite remains 1,417,216 bytes with timestamp 2026-09-21 22:11:39; the
old local API was not restarted. The standalone edition still pins its 23
original courses and preserves scores.

Standalone ZIP: 10 files, 1,215,094 bytes, SHA256
`22f601e5574ad1ace304816f905f0c76047684a3b61ec109d0fa2d19da209904`.
The private source backup is refreshed after final evidence and audited to
exclude player databases, environment secrets and preview authentication data.

Human retesting is still needed to establish whether the balance and art
feel better. Physical phones, Firefox, assistive technology, sustained FPS and
traffic scale were not verified in this pass. The 16 gated cloud suites were
not rerun; preview clears and live snapshot checks exercised this release's
content on PostgreSQL. The Canvas fallback intentionally uses simpler scenery.
