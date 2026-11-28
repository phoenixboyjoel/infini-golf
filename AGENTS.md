# infini.golf
Responsive miniature golf: play to earn parts, build, verify, publish, and challenge friends.
- Node 24.13+, npm. Run `npm install`, `npm run dev`; web :5173, API :3100.
- `npm run build`, `npm test`, `npm run test:e2e`, `npm run content:verify`.
- Shared contracts: packages/shared/src/index.ts. Only lead changes this file or dependencies.
- Floor cells live only in `surfaces`; tee/cup live only in `objects`.
- Published snapshots immutable. All rewards derive from server-verified commands.
- Never use reference screenshots in shipped assets. Course geometry is generated in code; selected Kenney CC0 scenery and the original Blender Cozy Garden kit are tracked in assets/sources, docs/SCENERY_ASSETS.md and docs/COZY_GARDEN_KIT.md.
- Scenery is cosmetic and separate from physics objects. Preserve optional-field omission for archived hashes; validate its floor clearance, bounds and resource budget before publishing.
- Read docs/BUILD_STATE.md before continuation; update with exact evidence and remaining gaps.
- Agents share this checkout. Respect file ownership and preserve others' edits.
