# Cozy scenery — 29 September 2026

The [Cozy Garden kit](COZY_GARDEN_KIT.md) adds twelve original Blender models,
an editable source scene, individual GLBs and a creator Scenery toolbox. The
Kenney selection below remains the licensed foliage foundation. The newer kit
also has simple silhouettes in Canvas compatibility mode.

The first scenery upgrade replaces the procedural trees, shrubs, flowers,
rocks, mushrooms and decorative windmill with ten selected Kenney CC0 models.
Putting, the builder, Meadow Range and standalone practice share the models.
Their warm sage, cream, coral and lavender palette matches infini.golf.
Functional obstacles keep their existing collision-matched geometry.
The lighter Canvas compatibility renderer remains available without these
decorations; gameplay and collision data do not depend on rendering assets.

## Sources and provenance

- [Nature Kit](https://kenney.nl/assets/nature-kit): nine models, original
  OBJ/MTL files and License.txt in `assets/sources/kenney-nature`.
- [Minigolf Kit](https://kenney.nl/assets/minigolf-kit): decorative windmill,
  original OBJ/MTL, palette atlas and License.txt in `assets/sources/kenney-minigolf`.
- Both packs list CC0; [Kenney support](https://kenney.nl/support) explicitly
  permits commercial use. No paid packs, logos or preview images are shipped.
- `assets/sources/kenney-manifest.json` records source hashes and measured
  model counts. `kenney-models.json` is the explicit selection.
- Public credits: `/ASSET_CREDITS.txt`; standalone credits are included in
  `THIRD_PARTY_NOTICES.txt`. Original license files remain in the source backup.

## Reproducible import and runtime budget

Run `node tools/build-kenney-props.mjs` from the repository root. It normalizes
each selected mesh to unit height, converts source colors into the game's
palette, samples the stock atlas into vertex colors, and writes the checked-in
`apps/web/src/assets/kenney-props.json`. No runtime OBJ/texture loader or new
dependency is required. The palette atlas is an import source only.

The ten unique models total 1,776 triangles. The generated JSON is below
225 KB raw / 23 KB gzip, uses one shared material, and makes zero separate
texture requests. Repeated scenery instances add their own draw calls; these
figures describe unique model data, not total frame geometry or measured FPS.
Templates are cached; live scenes own geometry clones, while their shared
material survives disposal and navigation between scenes.

## Validation and limits

Asset tests check finite geometry, normalized bounds, the payload budget and
scene disposal safety. Release browser checks exercise actual WebGL scenes,
the Canvas fallback, range shots and standalone play; final evidence is
recorded in BUILD_STATE.md. This is a first scenery pass, not a replacement of
every obstacle, prop or interface illustration. Human art preference and
sustained performance on physical phones remain unverified.
