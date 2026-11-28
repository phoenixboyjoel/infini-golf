# Authored infini.golf content

## Current classics revision

The current catalog has **25 parts, 35 holes and seven packs**. The authored progression is The Green Room → Classic Gardens → The Boardwalk → Up & Away → The Clockwork Garden; sample-brand packs remain separate. The opening six Green Room courses are version 3 layouts. Six new Classic Gardens holes introduce windmills and shallow waterfall currents, then combine them with route choices, timing and elevation. Cup forgiveness is unchanged.

All 29 prior ig2 snapshots and proofs are frozen in `archived-holes.json` and `archived-solutions.json`, exported through `archived.ts`. The 24 cg1 snapshots/proofs also remain. Old compact links, saved greens and collections resolve their exact version. Standalone practice deliberately uses its original 23 archived non-brand layouts to preserve local progress.

Windmill Welcome unlocks the windmill; Waterfall Walk unlocks the waterfall. Both also unlock at level 2. Returning eligible players receive missing level parts without extra currency or XP. Uphill Garden keeps its original reward bundle. Builders can rotate a waterfall's current and set stream length, width, strength and cosmetic curtain height. Shallow currents apply drag and a nudge; deep-water floor is a separate penalty hazard.

`npm run content:verify` checks all 35 current, 29 archived and 24 legacy proofs. See [CLASSIC_GARDENS.md](../../docs/CLASSIC_GARDENS.md) for final release evidence and limits. The earlier documentation below describes the archived pre-classics catalog; its demonstration commands must use the stated older versions.

## Archived pre-classics catalog

`src/index.ts` exports 24 mechanical parts, 24 cosmetics, six packs and 29 individually authored current holes. The original three developer packs have six holes each; two explicitly fictional sample-brand packs have three each. The new five-hole **Up and Away** pack demonstrates elevation, launch/landing, windmill timing, a full vertical loop, and a sleepy cat on a 32-tile-wide course. Sand provides visible catch zones in the windmill, loop and cat examples. Alternate routes remain authored choices, not generated layouts.

Existing 24 holes use immutable version 2 snapshots with physics/catalog ig2. `src/legacy.ts` exports their frozen version 1 cg1 snapshots as `LEGACY_HOLES`; legacy links retain legacy physics and current links select the new snapshot. The five expansion holes start at version 1 with ig2. Never rewrite stored published snapshots to upgrade a course.

All four expansion parts unlock at level 2 or after clearing **Uphill Garden**, whichever happens first. Its gentle climb provides a quick legitimate route to building with ramps, windmills, loops and cats. Surfaces hold the floor cells and their optional elevations; tee and cup exist only as placed objects. Rail lengths are explicit. Large courses are bounded by authored cells and visible rails, including intentional ledges.

`src/solutions.json` holds one legal normal-rules replay for each of the 29 current holes. Every solution completes at or below par with zero penalties. `src/legacy-solutions.json` separately retains the 24 original proofs. Production catalog imports do not bundle proof streams: current proofs are available through `src/solutions.ts`.

Run `npm run content:verify` for schema, catalog coverage, pack membership, all 29 current replay proofs and all 24 legacy proofs. `npx tsx packages/content/tools/solve.ts` searches legal directions around explicit authored route waypoints and writes verified solutions; it does not generate layouts. Supplying hole IDs updates only those proof entries. Commit current solution changes with intentional current physics or layout changes, preserving legacy files.

Current tutorial demonstration: `shoot(0,-420)` on Hello Cup at tick 0, one stroke, capture tick 205. Its committed proof uses `(0,-412)` and captures at tick 219. Bank on It uses `(0,-412)` at tick 0 and `(369,-2)` at tick 310, capturing at tick 497. Uphill Garden uses `(0,-670)` at tick 0, capturing at tick 146; this corresponds to the visible 67% power control when aiming straight up.

The proofs establish reachability, not enjoyable difficulty or human completion times. Phone readability, camera navigation, alternate-route pacing and cosmetic appearance require integrated playtesting. Sample-brand names identify local fixture campaigns and imply no commercial relationship.
