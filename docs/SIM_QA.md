# Simulation QA evidence

The focused Node suite contains 37 tests across `sim.test.ts` (22), `sim-expansion.test.ts` (11), `sim-golden.test.ts` (2), and `sim-render-contracts.test.ts` (2). Run:

```sh
npx vitest run tests/sim.test.ts tests/sim-expansion.test.ts tests/sim-golden.test.ts tests/sim-render-contracts.test.ts
npx tsc --noEmit --pretty false
npm run content:verify
node --input-type=module -e "await import('@infini-golf/sim'); await import('@infini-golf/content')"
```

The current expansion preserves all 24 cg1 proof streams and six original full-state golden traces. Existing official holes now also have separate version 2 ig2 snapshots. Every one of the 29 current and 24 legacy authored solutions verifies, completes at or below par, and incurs zero penalties. Native Node imports pass without a TypeScript loader, matching the server verifier's worker environment.

New behavior tests cover forgiving slow rim capture while rejecting a fast drive-by; smooth ramp ascent and slope direction; height-filtered collisions above low rails and below raised rails; airborne launch, fall and landing; falling recovery and one-use shield; exact mulligan restoration of height and cat state; windmill phase changing actual passage; full-circle loop travel versus weak-entry rollback; bounded cat wake/chase/swat/return behavior; and the large course's quiet authored route. Replay equality is checked after the new mechanics and across different stepping batches.

Existing tests cover legal settling and integer shots, command forgery/chronology, reset and stroke caps, full-power CCD, material friction, portal rotation/cooldown/clearance, switches, movers, force fields, tee/cup obstruction, zero-stroke protection and expedition perks. The integer quantizer is checked across 3,600 tenth-degree headings at full and excess drag power.

`packages/sim/fixtures/golden.json` retains six frozen cg1 traces. `golden-v2.json` adds eleven ig2 traces: six existing mechanics plus ramp ascent, terrace flight, windmill gating, vertical loop and cat swat. The five expansion traces contain 34 intermediate checkpoints, including airborne heights, cat pursuit/swat/return-to-sleep and windmill availability. Full results and checkpoints compare position, velocity, height, grounding, mover states, events, score and status. The integrated `/qa.html` comparison **passed all 17 traces and 34 checkpoints in both Chromium and WebKit**; see `evidence/expansion-final-browser-results.json`.

The bank preview test casts the real ball shape into a live collider and checks the reflected segment without changing state. The phase preview test compares deterministic future poses without changing time or perks. The integrated UI consumes its one-use phase reveal through the owner-bound server endpoint; server ownership/concurrency checks are separate backend tests.

Earlier renderer contract fixes cover configured force and portal arrow direction, unique geometry/material/texture disposal while preserving the shared palette, incomplete-draft inspection without a simulation, cleanup before async construction and after late GLTF completion, released WebGL contexts, dynamic quality/reduced-motion settings and pointer cancellation. Expansion rendering and camera interactions are owned by the integration/editor agents and require their browser evidence.

## Limits

The simulation models vertical travel deterministically above a 2D collision world; loops are guided tracks, and cats use bounded direct steering rather than obstacle pathfinding. No general 3D rigid-body behavior is claimed. Integration subsequently verified ig2 parity, expansion screenshots and actual creator/play journeys; see `INFINI_PLAYTEST.md` for the combined evidence and remaining limitations.

Test elapsed time is not a renderer benchmark. No sustained mobile GPU/thermal profile, FPS percentile, 4096-cell/400-object course benchmark, or WebGL heap plateau is claimed. Authored proofs establish reachability rather than human enjoyment or completion time. Physical phone/Safari hardware, sustained public concurrency and external deployment remain outside this specialist's evidence.
