# infini.golf — bigger greens and playful physics

User-directed implementation, 22 September 2026. This replaces the original single-plane scope for new courses; existing published snapshots and replay rules stay supported.

## Acceptance criteria

1. Shot power occupies a reserved area outside the playable canvas. A drag may be cancelled by Escape, pressing Cancel shot with another finger, or releasing over the visible cancel target. Cancellation costs no stroke; pause/focus loss/pointer cancellation cannot fire later.
2. Current-version cups accept a wider range of sensible approach speeds and slightly off-centre putts, without collecting fast fly-bys or airborne balls. Earlier versions use their original verifier.
3. A shareable hole or multi-hole course has a stable seven-character code at the root path. Each code refers to one immutable version. Old links continue working. Codes can be entered from Play; real creator courses and verified-player ratings are discoverable there.
4. Boards may be up to64×64, within explicit cell/object/serialized-size bounds. Large courses start at a useful playing scale and support panning, zoom and Find ball. Editor resizing never silently deletes existing work.
5. Terrain has explicit heights. Ramps climb from low to high; balls can leave unguarded raised edges, fall and land on lower terrain or incur a recoverable out-of-bounds penalty. Objects collide at the correct height. The first version uses one surface height per horizontal cell; stacked overlapping floors are not offered by the editor.
6. New buildable pieces include a timed windmill, a loop with a required entry speed and a sleepy cat that wakes, chases locally and swats the ball. Sand traps remain buildable and appear in the new examples. New gameplay state is fixed-step and server-verifiable.
7. Authored example greens demonstrate the mechanics, including a large pannable green and multi-height course. Saved proof commands verify each example. New pieces are earned through a short playable introduction, not a disconnected debug palette.

## Compatibility and validation

- Current physics/catalog: `rapier-deterministic-0.20.0-ig2` / `ig2`; preserved rules: `rapier-deterministic-0.20.0-cg1` / `cg1`.
- No changes to existing published JSON or player identities. New editions of authored greens receive new versions. Legacy links show an explicit way to open the updated course.
- Meaningful domain checks cover capture thresholds, height/collision separation, ramp launch/fall/landing, loop success/failure, deterministic cat behavior, legacy replay agreement, code stability/removal and independent verified ratings.
- Browser checks cover side-meter separation/cancellation, mobile panning, editor height/size/placement, exact-version short-link reloads, creator ratings/discovery and actual new obstacle play. Resource-heavy suites run in sequence on this machine.
- No domain purchase or public deployment is implied. Local links use the configured origin; the same paths work when a future owned domain is configured.

## Measured acceptance

Final build `index-SxGQnMM-.js` passes TypeScript and production bundling. All 133 domain/simulation tests pass across 16 files, and all 29 current plus 24 preserved legacy authored proofs clear at or below par with zero penalties. Chromium and WebKit match 17 full-state traces and 34 intermediate checkpoints.

Across the latest scoped browser reports, 84 unique checks pass and six are intentionally skipped. `evidence/toybox-acceptance-ledger.json` maps every case to its final report. The initial broad suite's seven stale fixture/pointer-rounding failures remain recorded; affected checks passed the final follow-up. Real publication, independent ratings/discovery, compact code reloads, course scorecards, mobile authoring, new obstacle play, existing game modes, economy, moderation and recovery are included.

Hands-on in-app drag play cleared Uphill Garden in two strokes, verified by the server, and earned all four new parts. Integration repaired missing starter pieces after direct advanced-lesson entry, reward labels, ramp-following object height, narrow-screen controls and modal Escape priority.

The normal player database is restored with staff fixtures off. The migration audit confirms all original rows preserved across 16 checked tables, including all 31 original immutable snapshots; 29 new snapshots were added. See `INFINI_PLAYTEST.md` for source reports, exact data audit and limits.

No physical device, sustained load, maximum-board GPU/thermal/memory or screen-reader certification is claimed. Terrain supports one height per cell; overlapping stacked floors are excluded. Loops are guided tracks and cats use bounded direct pursuit without pathfinding. Domain ownership, public hosting and external providers remain outside this local build.
