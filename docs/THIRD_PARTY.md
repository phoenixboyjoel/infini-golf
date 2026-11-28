# Assets and dependency attribution

All hole layouts, procedural course/decor models, app mark, UI composition, synthesized sound patterns, and the supplied 48-triangle cap fixture were made for this project. Attached reference screenshots informed composition and materials; they are not runtime assets.

| Dependency | Pinned version | License |
| --- | --- | --- |
| Three.js | 0.186.0 | MIT |
| Rapier deterministic 2D compatibility runtime | 0.20.0 | Apache-2.0 |
| Lucide React icons | 0.468.0 | ISC |
| DM Sans via Fontsource | 5.3.0 | SIL OFL-1.1 |
| Manrope via Fontsource | 5.3.0 | SIL OFL-1.1 |
| resvg-wasm (server share-image rasterizer) | 2.6.2 | MPL-2.0 |

Fonts are bundled locally, with no third-party font network request. Preserve upstream license files when redistributing dependencies. Exact transitive packages are locked in `package-lock.json`; upstream package license metadata is installed under `node_modules`. These fictional sample brands make no affiliation or endorsement claim.

The standalone portal build includes `THIRD_PARTY_NOTICES.txt` with the full notices for its bundled React, React DOM, Scheduler, Three.js, Lucide, Zod, Rapier and DM Sans dependencies. resvg is used only by the website server and is not included in the portal ZIP.
