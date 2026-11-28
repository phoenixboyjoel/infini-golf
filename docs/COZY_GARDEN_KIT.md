# Cozy Garden kit — 29 September 2026

Twelve original Blender assets extend the course scenery and give creators a
Scenery toolbox. The kit contains a tea cottage, gazebo, flower cart, wishing
well, lily pond, picnic nook, lantern post, lavender planter, mushroom grove,
birdhouse, bunny topiary and stone arch. Every player can use these decorations.

## Art and ownership

- Original geometry authored for Phoenix Feather Studios in Blender 5.2.0 LTS.
  No external models, textures or generated reference images were used for this
  kit. The existing selected Kenney CC0 foliage remains separately credited.
- `tools/build-cozy-kit.py` reproduces the meshes, exports and renders in an
  isolated factory-startup background session. It refuses an interactive session.
  The live Blender connector was unavailable; the installed Blender executable
  completed generation and rendering without touching a user's open scene.
- `assets/sources/cozy-garden/cozy-garden.blend` is the editable gallery scene.
  Twelve individual GLBs, a gallery render and a source manifest are beside it.
  `apps/web/public/art/scenery/` contains thumbnails of the actual meshes.
- Palette: cream, sage, coral, warm wood, lavender and pale gold. Modeled details
  include shingled roofs, tea settings, wagon spokes, a frog and a small bird.
  This pack adds scenery; it does not replace the existing functional obstacles.

## Runtime and creator contracts

- `studio-props.ts` loads merged, vertex-colored geometry baked into the client.
  Each prop uses one shared material and one mesh draw call, no texture request.
  Scenes own their geometry clones; shared templates/material survive disposal.
- All twelve unique models total **16,250 triangles**, **1,499,943 JSON bytes**
  and **205,999 gzip bytes**. Positions use millimetres; normals and linear colors
  use normalized 8-bit attributes. The GLBs retain full authored precision.
  These are payload/geometry measurements, not device frame-rate measurements.
- `HoleSnapshot.scenery` is optional, without a default value. Old snapshot
  parsing, canonical hashes, links and proofs remain unchanged. JSON storage
  accepts the field without a database migration or a new physics version.
- The schema permits only the twelve asset IDs, up to 48 pieces, scale 0.5–1.5,
  integer rotation and finite positions. Conservative rotated footprints must
  remain within six tiles of the course, clear every floor cell by 0.35 m, and
  leave 0.1 m between decorations. IDs are unique across scenery and mechanics.
  Preserve these declared footprints when revising an existing asset; new art
  must fit its published placement contract or receive a new asset ID.
- Decorations never enter collision or entitlement lists. Invalid imported
  layout drafts remain repairable; testing/publishing rejects invalid placement.
  Editing scenery invalidates a creator proof like any other course edit.
- Create offers thumbnails, search, pointer/numeric placement, selection,
  dragging, rotation, size, duplication, erase, undo/redo and draft recovery.
  Floor painting/resizing cannot silently enclose an existing decoration.
- Explicit position fields synchronize the visible ghost; incomplete/negative
  typing remains editable and cannot accidentally place a stale coordinate.
  Stationary pointer events caused by scrolling do not override field edits.
- Off-board props meet the garden ground; props over empty wooden board cells
  use the board cap. Preview rays, ghosts, selection and Canvas use the same
  support height. Range scenery uses that scene's separate garden ground.
- Four automatically positioned theme props dress existing courses without
  changing their snapshots. Meadow Range gets a matching perimeter set.
  Canvas compatibility has distinct lightweight silhouettes for all twelve,
  including placement/selection; detailed Blender geometry appears in WebGL.

## Release verification

- Live **https://infini.golf**, production `dpl_8nmzmtuBhFrbR6TGXXf2UPHiiVka`, immutable https://infinigolf-qlg4w7qyo-joel-zacharys-projects.vercel.app; client `index-D_VfHJH4.js`. Accepted preview `dpl_4CKdjXYFWsN5XgwGSxYuZy5EWcR4`, https://infinigolf-5wf53lqvb-joel-zacharys-projects.vercel.app. The same prebuilt artifacts were published. [Art, creator contracts and evidence](COZY_GARDEN_KIT.md).
- Twelve original Blender scenery pieces, actual-model thumbnails and **Create → Scenery**: place, select, move, rotate, resize, duplicate, erase, undo/redo and save/reopen. All players can decorate; validated footprints stay clear of the playable floor. Four automatic theme props dress existing courses and a matching set dresses Meadow Range. Canvas has distinct lightweight silhouettes. Editable Blender and twelve GLBs are included in the source backup.
- **494 local tests passed**, 16 cloud-gated skips; all 17 golden traces unchanged. **35 current +33 archived ig2 +24 legacy clears**, two dry waterfall alternatives and the relaxed windmill route verify. **22 distinct Chromium/WebKit journeys passed** in the latest-result ledger; **86 production HTTP checks passed**, including exact client/portal/thumbnail bytes and preserved course links. Failed and corrected browser runs are retained with diagnostics; see the kit document for their scope.
- Scenery is optional, cosmetic and separately validated; old snapshot hashes, physics, scoring, rewards, content versions, schema 8/PostgreSQL migration 4 and dependencies remain unchanged. The live production visual check spent no stroke and made no creator edit. Standalone ZIP refreshed (10 files, 1,442,526 bytes); its original 23 practice courses remain. Local SQLite stays 1,417,216 bytes with its 21 September timestamp, and the local API is unchanged. Source backup refreshed after evidence.
- Physical devices, Firefox, actual assistive technology, sustained frame rate/traffic scale and human art preference remain unverified. The earlier intermittent WebKit automation stall did not recur in the focused passing run; its cause remains unresolved.

### Evidence and limits

- `evidence/cozy-kit-full-tests.json`: 494 passed, 16 gated cloud cases skipped. The real worker proof/publish path, ownership boundaries, snapshot immutability, palette/bounds/payload budgets, placement and rendering state are covered locally. Cloud domain tests were not repeated for this no-migration change.
- `evidence/cozy-kit-acceptance-ledger.json`: latest executed outcome for each browser/file/title. Earlier failures are preserved, never added to the unique pass count. Coverage includes all twelve decoded thumbnails, negative/incomplete position typing, ghost-coordinate agreement, rotation/size/duplicate/undo/redo, save/reopen, desktop WebGL, 360 px Canvas, windmill/waterfall clears, range roll, standalone practice and graphics fallback/context loss.
- Early browser harness failures involved session readiness, a reload helper waiting for a course canvas on the homepage, HTTP 304 cache handling and reading an input before its buffer effect populated. Product fixes addressed stale/scroll-triggered preview positions, partial negative typing, hovering scenery and overlapping mobile hints. The final broad run passed all eighteen regression cases; subsequent creator checks are recorded separately.
- A later WebKit desktop run timed out despite successfully placing the cottage at the requested coordinates; the retained event timeline has a long automation action gap. The same immutable build also passed that journey. `evidence/cozy-kit-webkit-timeout-diagnostics.json` preserves the observation; the focused diagnostic passed in 48.9 seconds with 294–642 ms placement clicks and no failed, pending or over-one-second requests. Its action/network timings are in evidence/cozy-kit-webkit-action-network-diagnostics.json; passing later is not a root-cause explanation.
- `evidence/cozy-kit-build-manifest.json` records exact source and web/portal artifact hashes, plus preview/production identities. `evidence/cozy-kit-production-smoke.json` records 86 successful read-only live checks. Source GLB manifest hashes and twelve 320×280 PNG dimensions were also checked.
- `evidence/cozy-kit-final-images/` records grounded desktop WebGL, mobile Canvas and the rendered scenery library. `evidence/cozy-kit-live.jpg` and `evidence/cozy-kit-live-check.json` record the fresh live visual check.
- Standalone ZIP: 10 files, 1,442,526 compressed bytes, SHA256 `21a92665280ab28b7c0189aea38b9e0afca4a45a234ac57724f5130ded0e4c4e`. Browser acceptance covers the rebuilt hosted standalone, not a new publisher submission. Source ZIP is refreshed after final evidence; its hash and excluded-file audit live beside the ZIP to avoid a circular self-hash.

