# Garden polish — 29 September 2026

The windmill and waterfall now share the Cozy Garden kit's warm materials and
more detailed construction. Scenery placement is usable beside the course rather
than beneath twelve tall cards. This release is presentation and creator polish;
it does not revise the published holes, simulation, rewards or account contracts.

## Obstacle art and compatibility

- Original procedural architecture lives in `apps/web/src/obstacle-art.ts` so it
  can follow every authored width/height. The windmill has timber supports,
  plaster infill, windows, gables, individual terracotta roof tiles and framed
  cream sails on both outer faces of the axle, so the roof does not hide them
  from either approach. The waterfall has layered stonework, a lintel, moss and planted
  tufts outside its shallow, passable current. No external assets were added.
- Windmill gate and rotor remain direct tagged children with their original
  pivots and collision-plane alignment. Simulation still controls open/closed
  timing. Waterfall curtain, fourteen drops, ten foam marks, six splashes and
  three ripples retain their original tags and animation clock. Reduced motion,
  pause and background behavior continue through the shared animation system.
- Static architecture and each rotor assembly use merged vertex-colored
  geometry and one shared material. Scenes own the geometry; placement ghosts
  own tint materials and cannot recolor or dispose another scene's palette.
- Simple semantic faces describe the same architecture in Canvas. They are
  cached per renderer, not reconstructed from detailed mesh triangles each
  frame. Functional gate visibility and rotor poses remain live.
- New windmill architecture fits the existing placement footprint, including
  width extremes. Earlier columns could extend 0.15 m beyond it at wider
  settings; the new trim stays inside. The existing floor arrow remains outside
  the structural footprint and is unchanged. Passage/footprint checks cover
  rotations and small/large authored dimensions.
- Range Canvas now sorts trees, flowers and studio props together. Previously
  it painted every studio prop after every tree, allowing a distant cottage to
  cover a nearer tree after rotating the camera. This is approximate object
  depth ordering, not full WebGL per-pixel occlusion.
- Play-mode compatibility messages reserve 66 px above the course footer.
  Their wrapped height is measured so cup-skip feedback sits another 8 px
  above the message. At mobile widths the message also reserves 84 px on
  the right for the camera dock, and the temporary cup cue uses that same
  safe column when a compatibility message is present. Creator-mode spacing
  remains independently scoped.

Measured structural costs (default obstacles and current Waterfall Finale):

| Element | Meshes before → after | Triangles before → after | Shadow casters before → after |
| --- | --- | --- | --- |
| Windmill | 32 → 6 | 8,805 → 3,653 | 32 → 6 |
| Waterfall | 43 → 37 | 11,477 → 10,705 | 9 → 3 |
| Waterfall Finale board | 179 → 141 | 58,636 → 47,704 | 103 → 65 |

Counts come from scene/geometry traversal, before culling and GPU shadow passes.
They are not measurements of frame rate, device thermals or sustained memory use.
See `evidence/garden-polish-geometry-costs.json`.

## Creator flow

- The active placement card is directly below the board, with rotation, size,
  coordinates, validity and the Place action together. The scenery gallery has
  a bounded scroll area (460 px desktop / 340 px mobile), keeping the editor
  manageable. Thumbnail intrinsic dimensions and display ratio match the
  actual 320×280 renders.
- Return to course scrolls to and focuses the real canvas. Choosing a piece
  also brings its suggested ghost into view. Existing pointer-motion filtering
  prevents scrolling from silently changing numeric preview coordinates.
- Four labeled, 44 px touch nudge buttons move selected scenery by a quarter
  tile through the same clearance validation and history as dragging. Undo
  and Redo retain their existing behavior. Gallery arrow scrolling does not
  move selected scenery.
- Local recovery stores optional `selectedSceneryId`, checking that it exists
  in the restored/current server snapshot before selecting it. Old recovery
  records remain readable. Async saves read current selection rather than a
  stale render. This is a local UI field, not a shared schema migration.
- Incomplete/negative numeric typing remains local and cannot place stale
  coordinates. All original scenery placement, clearances, 48-piece limit,
  immutable published snapshots and proof invalidation rules remain.

## Release verification

The initial preview passed 30 browser journeys. Screenshot review still found
two presentation problems: the roof hid the sails from the default approach,
and the mobile compatibility message overlapped the footer. The final build
moves paired sails onto the outer axle faces and reserves measured message
clearance. Its affected browser journeys are repeated separately; the first
report and close-view diagnostic captures are retained.

After the 22 affected journeys passed, another screenshot review caught a
camera icon beneath the wrapped mobile notice. CSS-only refinements reserve
the dock's horizontal space for both the notice and temporary cup cue. Four
affected mobile journeys are repeated after each refinement, with rendered
bounds checks for the dock, footer, caption and cup feedback. The build/typecheck
is repeated and the final full local suite precedes only these CSS spacing changes.

- Live **https://infini.golf**, production `dpl_CxUu7TuvhpaNg9CHYKqcAJuS5gNQ`, immutable https://infinigolf-ekbjwogh8-joel-zacharys-projects.vercel.app; client `index-foZ1XVyZ.js`. Accepted preview `dpl_Ggbtkcb1nVftxHxWmuoyiP6dMq3N`, https://infinigolf-6vw9dkqbm-joel-zacharys-projects.vercel.app. Same prebuilt artifacts. [Contracts, measurements and evidence](GARDEN_POLISH.md).
- Richer functional windmill/waterfall art matches the Cozy Garden kit while preserving passage, widths and simulation-driven moving parts. Merged windmill meshes decrease 32→6 and triangles 8,805→3,653; waterfall meshes decrease 43→37. Canvas uses bounded cached semantic versions and correctly interleaves range trees/flowers/props by depth.
- Scenery controls now sit below the board, with a bounded gallery, correct thumbnail ratio, Return to course, four touch nudge buttons and restored local selection after reopening. Compatibility messages and cup-skip feedback clear the play footer. Existing validation, Undo/Redo, negative-coordinate typing and published identities are preserved.
- **506 local tests passed**, 16 cloud-gated skips; 17 unchanged golden traces. **35 current +33 archived ig2 +24 legacy clears**, dry waterfall alternatives and relaxed windmill route verify. **32 distinct Chromium/WebKit journeys passed**; **86 live HTTP checks passed** with exact assets, links and PostgreSQL/schema8. Initial and final browser reports are retained; the final build repeats affected journeys after visual-review refinements.
- No physics, content version, reward, shared schema, migration or dependency change. Local SQLite remains 1,417,216 bytes with its 21 September timestamp; local API unchanged. Standalone ZIP refreshed (10 files, 1,444,796 bytes); source backup refreshed after final evidence. Physical devices, Firefox, assistive technology, sustained GPU/load performance and human preference remain unverified.

### Evidence

- Fresh production WebGL inspection loaded `index-foZ1XVyZ.js`, rotated 0→45→0,
  and showed the revised art without warning/error logs. A separate tab preserved
  the original tab; Golfer C2B9 / 25 coins remained visible, with no stroke or
  creator edit. The accepted preview and final production source/artifact hashes
  match. Final mobile overlay checks passed in both engines, including active
  cup feedback and 12 px clearance from the camera dock.
- `evidence/garden-polish-full-tests.json`: final full local suite; cloud-gated cases were not rerun for this client-only release.
- `evidence/garden-polish-acceptance-ledger.json`: latest executed result per browser/file/title, retaining the earlier preview report. Browser journeys cover adjacent placement controls, bounded scrolling, complete and partial negative input, pointer/numeric placement, actual touch nudges, Undo/Redo, canvas focus, recovery before manual reselection, server draft reopen, windmill/waterfall clears, WebGL/Canvas, reduced motion, range roll, standalone and graphics recovery.
- `evidence/garden-polish-geometry-costs.json`: geometry measurements and their limits. Art-boundary tests include extreme dimensions/rotations and a passable opening; Canvas tests distinguish fixed architecture from dynamic gate/sails and check range depth from opposite viewpoints. Arbitrary oblique pixel-level occlusion remains approximate.
- `evidence/garden-polish-images/`: screenshots of the new obstacles and creator flow. `evidence/garden-polish-live.png` and `evidence/garden-polish-live-check.json` record the fresh production visual check.
- `evidence/garden-polish-build-manifest.json` records source/artifact hashes and deployment identities; `evidence/garden-polish-production-smoke.json` records the 86 live checks.
- Standalone ZIP: 10 files, 1,444,796 bytes, SHA256 `90e936387bafac67782d5de001dcc9162c903e70e2d53eec2c57f36640e5f85c`. No publisher submission. The source ZIP audit and hash sit beside the archive to avoid circular self-hashing.

