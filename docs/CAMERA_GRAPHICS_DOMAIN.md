# Camera, putting and custom domain — 22 September 2026

The main public address is https://infini.golf. Vercel hosts the application and durable PostgreSQL remains on the same production Neon branch. GoDaddy remains the registrar and DNS provider. `www.infini.golf` redirects to the apex with308; the previous `infinigolf.vercel.app` address remains usable.

## Changes

- Visible left/right camera controls turn45° in play and creation, including top view. They preserve the current simulation, pan/zoom and draft revision. Rotation safely cancels a charged shot.
- Pointer charge now gains25% more power for the same pull beyond the6px dead zone. Full charge needs112px on larger canvases or72px on small phones, plus the dead zone. The legal maximum impulse, numeric percentage meaning, published physics and replay verification remain unchanged.
- The arrow grows linearly with charge. A black label with white percentage sits above the ball; its border progresses orange/red above75%. It cannot intercept input and yields to the side meter when there is insufficient room above the ball. Cancel, Escape and release-over-Cancel remain available.
- Graphics initialization requests the browser's default GPU preference, then retries with a fresh canvas and lower settings. If WebGL2 is unavailable, a Canvas2D compatibility view presents the same deterministic simulation and supports ordinary play and building. A lost GPU context swaps to that view without rebuilding the simulation or losing the replay.
- Compatibility graphics omit decorative geometry, skins, lights and shadows. Semantic gameplay parts intentionally draw above terrain for readability; this is not a complete depth-buffer renderer. The wooden base stays behind terrain, and terrain cannot mask ramps. Ball, charge, moving obstacles and gates remain connected to the real scene and game state.

## Domain configuration

GoDaddy records: `A @ → 216.150.1.1`, `A @ → 216.150.16.1`, `CNAME www → 38f33e3d871349b3.vercel-dns-016.com`. Existing `_domainconnect`, DMARC and nameserver records were preserved. These addresses came from the project-specific Vercel configuration; generic old IP suggestions were not used.

Both domains are attached and ownership verified. Public Cloudflare/Google and GoDaddy authoritative DNS were checked. Apex certificate provisioning initially lagged; standard Vercel certificate issuance completed and trusted HTTPS was verified for both names. Detailed timepoints are in `evidence/custom-domain-setup.json`.

Production `PUBLIC_ORIGIN=https://infini.golf`; `ADDITIONAL_ORIGINS=https://infinigolf.vercel.app` explicitly preserves writes from the previous host. Tests refuse unrelated and lookalike origins. Share links and social metadata derive from the canonical domain. Guest cookies and device storage are origin-specific; no browser cookies, local profiles or private database rows were copied between domains.

## Verification

Broad unit/domain run:188 passed,9 cloud-gated skipped (`camera-domain-unit-results.json`). The final focused renderer, aiming and origin suite passes11/11 (`camera-domain-final-delta-unit-results.json`). It includes all terrain/base ordering across five camera directions and84 ramp visibility samples across four camera directions. These numbers describe separate runs, not their sum.

The browser ledger (`camera-graphics-acceptance-ledger.json`) records the latest executed Chromium/WebKit outcomes. Coverage includes1366/360px shot/cancel/charge, camera rotation without score/draft changes, part rotation and undo, large-board panning, disabled-WebGL verified clears and creation, reduced-settings startup, and context loss preserving an actual three-stroke replay.

Final ledger:33 passed,1 engine-specific native-touch skip. Final release candidate checks pass10/10, including the corrected Canvas drawing and the top-edge charge-label case. Live Chrome on infini.golf completed and verified a one-stroke round through the normal aim controls, received150XP/25coins/starter kit, and retained the25coins and same profile after homepage reload. Public compact link `/4H32ZMA`, metadata, health and old-host current-client checks pass.

The initial context-loss browser assertions timed out because the test tried to click Reset after recovery correctly closed the aim panel. Reopening that panel fixed the test; both engines then verified the original shot, reset penalty and final clear. Functional tests did not detect the first Canvas base-layer issue; screenshot inspection found it, and draw-order regressions were added. Earlier reports remain retained.

Final protected candidate: `dpl_3d3Wd5fxmZoDVLQtnqyNvJcL3kHf`, https://infinigolf-mm6k1h0wa-joel-zacharys-projects.vercel.app. Client `index-D8gfcYFj.js`; renderer chunk `CourseScene--93JRLDr.js`. See BUILD_STATE for the production deployment and final public smoke result.

## Unverified

The playtester's screenshot subsequently confirmed the old renderer-construction error on Garden Door v2 at `/TNACJCY`. Both Chromium and WebKit completed a verified one-stroke clear on that exact live short link with WebGL deliberately disabled (2/2, `evidence/chrome-report-garden-door-results.json`). No additional application patch was needed. Controlled initialization failures and context-loss recovery do not identify that person's underlying driver, settings or hardware issue. Physical mobile hardware, Firefox, real GPU driver crashes, and prolonged maximum-board performance were not tested in this pass. Compatibility presentation is deliberately simpler. Existing shipping limits in BUILD_STATE still apply.
