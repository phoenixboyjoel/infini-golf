# Animation polish — September 2026

## Player-visible changes

Trees, shrubs and flowers sway around their planted bases. Decorative windmill sails turn and flags flutter. Waterfalls have more falling streaks, travelling foam, splash beads and widening ripples. Cats breathe while sleeping and blend into alert eyes, raised ears, a diagonal running gait, tail movement and paw swats based on their real behavior.

Putts produce a short launch ring and a light trail; real rail, bumper, windmill and landing events trigger restrained impact rings and ball compression. A captured ball settles into the cup over 0.35 seconds with a bounded burst, leaving a quiet completion ring. Earned trail and effect colors still apply.

The simpler Canvas renderer reads the actual animated ball, cat, water and feedback transforms. It shows a rotating ball seam. Range Canvas now honors completed-ball visibility and reduced motion; both range renderers suppress trails in reduced motion.

## Contracts

- Presentation only: no published snapshot, physics, camera/input contract, scoring, rewards or schema changes. The windmill's functional rotor and gate remain driven by the simulation phase, independently of decorative sails.
- Cup completion is reported immediately as before; the cosmetic sink never delays verification or changes competitive time. The completed result panel waits 0.45 seconds, then fades in over 0.15 seconds and receives keyboard focus. Reduced motion skips this reveal delay. Standalone practice allows the completed ball's visual clock to finish while keeping shot input blocked.
- One caller-owned presentation clock freezes pause/background time. Reduced motion clears transient effects and restores quiet scenery; awake cats retain a still, readable alert posture.
- Scene animation caches tagged objects. Ball feedback owns a fixed pool of eight transient rings, 24 motes and one completed-cup ring, with at most 16 newly observed events handled per frame. No new timer, dependency, texture request or random simulation input.
- Replayed completed states settle quietly. Resets/teleports clear effects. Both helpers release their handles/resources through existing scene cleanup; shared licensed materials and custom-style visibility are preserved.
- Local player SQLite and the old local API are preserved. Browser testing uses the protected preview with its isolated database; ordinary public course reloads start a fresh round, whereas replay restoration is tested at the module boundary and by existing checkpoint coverage.

## Validation and release

Live at **https://infini.golf**, production `dpl_EMRv8rSEEtwzUsdVEwswyausBXJR`, immutable https://infinigolf-93jghkfhw-joel-zacharys-projects.vercel.app, client `index-CFSHPLxP.js`. Accepted final preview `dpl_8tDyFZGRxjX16UkqodWCMVZqsXyy`, https://infinigolf-g1ic89z5h-joel-zacharys-projects.vercel.app. The same prebuilt artifacts were published.

- Build/typecheck pass. **450 local tests pass**, 16 gated cloud skips. The full suite includes 17 unchanged golden simulation traces. Content verification passes **35 current +33 archived ig2 +24 legacy clears**, two dry waterfall routes and the relaxed windmill route.
- **28 distinct Chromium/WebKit journeys pass** in `evidence/animation-polish-acceptance-ledger.json`. Initial preview passed all 28; the final panel reveal adjustment repeated 12 relevant animation/standalone journeys successfully. Browser evidence covers real pixel changes, pause freeze, reduced-motion reset, paused preference switches, verified three-putt clears, cup-skip feedback, range bounce/roll/pause/reload, older range saves, graphics context recovery, earned waterfall builder configuration and standalone progression without API calls.
- Visual review found the existing result panel hid the new sink. The final tests capture the actual drawn cup frame before the panel appears, then verify the revealed panel and keyboard focus. No result submission delay was introduced. Module tests additionally cover restored state, rewind/reset, resource disposal, pool bounds, preserved cosmetics and unchanged authoritative replay. Background timing is covered by clock tests and lifecycle review, not a physical-device background test.
- **74 production HTTP checks pass**, including exact client/portal asset bytes, schema 8, preserved old/current course snapshots and both domain aliases. `evidence/animation-polish-production-smoke.json` and `animation-polish-build-manifest.json` record exact identities/hashes. PostgreSQL migration 4 is unchanged; gated cloud persistence tests were not repeated because server/data contracts are unchanged.
- Reviewed WebGL/Canvas waterfall, paused putting, settled range and unobscured cup captures in `evidence/animation-polish-visuals/`. Live in-app check opened Waterfall Walk in a separate tab, confirmed WebGL and the advancing presentation clock, and retained Golfer C2B9/25 coins/0 strokes. `evidence/animation-polish-live-waterfall.jpg`. The original windmill tab was not reloaded.
- Standalone ZIP refreshed: **10 files, 1,219,866 bytes**, SHA256 `2a0bb59f1783d4116bd3b214154b0ddcbf999c7a21d4d40b71c9e1a04da4dc5e`. Its original 23 courses and saved-score format remain unchanged. The source backup is refreshed after this evidence, with its final hash recorded in the external `Infini-Golf-Private-MVP.audit.json`.

Physical devices, Firefox, sustained performance and human animation preference have not been verified for this pass. No new artwork source or third-party licensing change was introduced.
