# QA report

**Current update:** the infini.golf expansion passed **133 tests across 16 files**, **29 current + 24 legacy authored clears**, and **84 unique browser checks**, with six intentional skips. Both browser engines match 17 simulation traces and 34 checkpoints. See [INFINI_PLAYTEST.md](INFINI_PLAYTEST.md) for scoped reports, repaired failures, save migration and remaining limits. The baseline below describes earlier builds unless explicitly updated.

Evidence collected 2026-09-21/22 on Windows with Node24.13.0, locked npm dependencies, Fastify/SQLite, and shared `@dimforge/rapier2d-deterministic-compat@0.20.0`. Browser UI tests target the actual production build on127.0.0.1:3100; the explicit golden comparison and frame harness run on the local Vite development server5173. No public deployment or production provider is claimed.

## Results

| Check | Actual outcome | Evidence |
| --- | --- | --- |
| TypeScript + production build | Passed; final build entry `index-Dm3dO98g.js` | `npm run build`; generated `dist/web` |
| Meaningful domain/simulation tests | **74 passed,8 files**; latest full run17.78s while browser QA also ran | `npm test`; server, domain, reliability, brand, sim, golden, renderer, editor test sources |
| Authored content | **24/24** legal normal-rules clears, at/below par, zero penalties;20 mechanics and24 cosmetics represented | `npm run content:verify`, committed solution JSON |
| Chromium creator | **4 passed** | `evidence/chromium-creator-results.json` |
| WebKit creator | **3 passed,1 intentionally skipped** Chromium-only CDP pinch | `evidence/webkit-creator-results.json` |
| Chromium gameplay/layout/goldens | **3 passed** | Chromium entries in `evidence/game-results.json` |
| WebKit gameplay/layout/goldens | **3 passed** after audio fix | `evidence/game-webkit-results.json` supersedes the earlier WebKit failure in `game-results.json` |
| Three-hole friends/daily/expedition browser | **3 passed** Chromium | `evidence/chromium-social-results.json` and persisted challenge/run JSON |
| Brand/provenance/publish and mobile managed form | **4 passed,2 intentionally skipped** staff-role browser checks | `evidence/brand-browser-results.json`; both Chromium and WebKit |
| Final owned-style collection follow-up | **1 passed** Chromium,42.2s | `evidence/brand-browser-final-results.json`; earned cards → actual selected/placed style → publish |
| Browser recovery | **5 passed**,46.9s | `evidence/recovery-results.json`: offline completion/reload/double reconnect; real SW update; iframe; offline draft/reload/upload; denied storage |
| Final narrow touch publication | **2 passed**, Chromium and WebKit; actual360px taps through clear and persisted publish | `evidence/final-touch-results.json` |
| Final sandboxed iframe | **2 passed**, Chromium and WebKit; Space cannot bypass click-to-play | `evidence/final-iframe-results.json` |
| Active-mode reload | **4 passed**, Chromium and WebKit; real challenge ticket/scorecard and expedition budget/reward isolation survive reload | `evidence/mode-reload-results.json` |
| Recorded demo | Passed actual visible UI flow | `evidence/demo-results.json`, `evidence/infini-golf-demo.webm`,62.88s silent1440×1000 recording |
| Dependency audit |0 production vulnerabilities reported at check time | `npm audit --omit=dev --json`; not an independent security audit |

The root game report intentionally retains an earlier WebKit failure for diagnosis. Its later dedicated WebKit report is the current result. Older `playwright-results.json` and the explicitly named browser-tool stitching artifact are historical, not current acceptance evidence. Individual reporters have separate output directories; this avoids parallel Playwright runs deleting one another's artifacts.

## What the connected browser journeys prove

The two-engine creator journey uses visible controls to finish Hello Cup, earn the starter kit, clear Bank on It, place the actually earned bumper, save, clear the exact draft, publish, copy its URL, and open/finish it from an independent browser identity. The server's persisted second-player result is asserted. Editing invalidates the creator proof and publishing fails until cleared again, while the original publication hash still resolves.

The social journey plays three distinct frozen holes in two independent sessions, preserves partial progress across reload, checks totals `[1,2,2]`, winner ordering and rematch identity. Daily and archive buttons send the correct server contexts. The expedition journey chooses a real seeded branch, submits a real putt, sees budget19, selects a real offered perk, reloads the checkpoint, and confirms the expedition did not grant ordinary first-hole rewards. Full five-stage wins/losses and every effect/resource have separate replay-backed API tests; this is not evidence for all random combinations.

The brand journey actually clears all three Cloudberry holes, claims an available unique edition, opens the acquisition story, follows the frozen origin, places the earned style/owned edition, clears and publishes the draft, and checks the persisted `styleId` and exact `editionId`. The final follow-up also visits the real Collection cards at desktop/390px and builds from that card. Both sample campaigns, imports, last-supply concurrency, actual analytics, signed test payment and moderation are covered with real isolated API/SQLite tests. Staff-role browser checks were intentionally skipped because runtime fixtures are disabled.

Recovery tests disconnect a live ticketed round, finish, reload offline, reconnect and retry twice: one stored replay becomes one reward. Another disconnects an editor upload, reloads the local changes and later uploads successfully. Denying IndexedDB verifies that online play and server draft saves still work with a visible export/recovery explanation. A dedicated local proxy serves an actually updated SW script and proves its prompt waits until play/editor are left; accepting it reloads successfully. This is an application update test, not a device OS lifecycle test.

## Visual inspection and performance

Inspected actual gameplay/editor screenshots against the reference objectives: angled tabletop board, substantial cream rails, readable coral flag/cup, turf/surface cues, original low-poly garden props, quiet cream/green/coral interface and visible gameplay controls. These are application captures, not a mock title screen or reused reference image.

Both engines have no horizontal page overflow at360×800,390×844,768×1024,1366×768 and1920×1080, with Shoot/Test/Publish present. The editor's bottom Test/Publish controls remain reachable on narrow screens. Actual touch events exercise select/place/move/rotate/delete/undo/Test; Chromium two-finger CDP input confirms no accidental object stamp. Final touch-publication follow-up passes actual save → Test → Aim/Shoot → clear → Return → Publish in both engines. This is emulated touch, not hardware phone testing.

Actual initial playable response transfer: **3,401,563 bytes (3.40MB)**, including core/physics/fonts/session/hole/discovery responses; encoded body3,397,963 bytes. This local server sends uncompressed bodies, so the observed transfer is already under the5MB target. Vite reports about1.10MB gzip for the main bundle, which is a calculated compression figure rather than the local server's actual transfer. Editor/brand/game-mode chunks are lazy. The fresh-context snapshot was875.5ms on an unthrottled local Windows machine; no mobile/network startup claim follows. The measurement includes page/navigation Resource Timing entries, excluding worker-only background requests and protocol-level overhead; it was recorded on index-rsHLUEJa.js before the final roughly1.4KB input-guard/mode-resume change. Full per-resource definitions and values are in `evidence/initial-playable-network.json`.

Actual rendered RAF measurements in Codex Chromium153 on Windows at1280×720,5 seconds per scene:

| Scene | Samples | Average cadence |95th-percentile frame interval |
| --- | --- | --- | --- |
| Hello Cup |297|59.999 FPS|16.8ms|
| Maximum supported576 cells /200 parts /12 movers |297|60.000 FPS|16.8ms|

These are short idle-scene measurements. They do not measure physical-phone performance, long-session memory, GPU time, battery or thermal throttling. The bounded renderer uses a DPR cap, shared palette, low-power option and explicit disposal. Resource-contract tests verify disposal and invalid editor drafts render without constructing a physics world. No long-duration GPU/heap plateau claim is made.

Useful captures:

- `evidence/chromium-first-play.png`, `chromium-bank-aim.png`, `chromium-tutorial-reward.png`.
- `evidence/chromium-creator-before-clear.png`, `chromium-creator-touch-360.png`, `chromium-creator-published.png`, `chromium-creator-second-player-clear.png`.
- `evidence/chromium-brand-provenance.png`, `chromium-brand-reward.png`, `chromium-earned-styles-mobile.png`, `chromium-brand-studio-mobile.png`.
- `evidence/chromium-challenge-scorecard-390.png`, `chromium-expedition-choice.png`, `chromium-expedition-perk-resume.png`.
- Matching `webkit-*` captures and `chromium-play-*`/`chromium-editor-*` viewport sets.

## Defects found and repaired

- Concurrent first-visit GETs created competing guest cookies; only `/session` now creates the identity and boot waits for it.
- Stale scene references could lose accessible shots; mounting/ready ownership is explicit. WebKit's unavailable AudioContext separately threw before Shoot; optional prefixed/standard audio now fails safely without blocking simulation.
- Full-power component rounding could exceed the legal vector circle; shared integer quantization fixes pointer and alternate input.
- Narrow navigation overflow, numeric object-coordinate noise, and an in-flight save/import draft-identity race were corrected from browser evidence.
- Removed bundled official holes could reappear in discovery; discovery now uses the persisted filtered response. Versioned cache keys and no4xx fallback prevent stale source resurrection.
- Active-mode reload lost challenge/expedition context. Versioned URLs now restore the server-owned mode/checkpoint before starting a round, with an explicit restart-from-tee explanation.
- Submission network failure could discard a completed round; connected and offline completions now persist before upload and retain idempotent retry state.
- An abandoned expedition could be resurrected by a worker finishing later; completion transaction rechecks the current checkpoint/membership.
- Incomplete editor geometry previously tried constructing a world; edit/inspect now use a read-only preview. Lifecycle cleanup covers early errors/late models and releases GPU contexts.
- Field/portal visual arrows disagreed with force direction; cardinal-direction contracts now agree. Bank preview uses actual collider casts; uncertain portions are visually distinct. Phase consumption survives reload as a server-owned run resource.
- Provenance falsely assumed every campaign had three holes; it now reads real count/state/version/supply. Earned styles appear in Collection and correctly hand off into the editor.

## Not verified or configured

Firefox155 could not launch (`spawn UNKNOWN`) before any page interaction. WebKit26.6 here is a Windows Playwright engine, not actual Safari/iOS hardware. No claim of universal browser/device support is made.

Not run: physical phone/tablet FPS, formal screen-reader/contrast audit, long-term GPU/heap/thermal testing, hardware storage failure/abrupt database-write interruption, human enjoyment/pacing evaluation across24 holes, every cosmetic and imported mesh visually, every staff/import/moderation form in the browser, actual third-party-cookie blocking platforms, public social crawler image acceptance, external traffic/scaling/security penetration testing. The frame harness and scripted solutions do not substitute for these.

Not configured: public hosting, real money, real organization/provider verification, email ownership/password recovery, distributed abuse protection and multi-instance allocation. Local/test workflows are complete and labeled; deployment/provider activation is separate authorized work. Account upgrade preserves a guest identity, but a new anonymous identity is not proof of a new human.
