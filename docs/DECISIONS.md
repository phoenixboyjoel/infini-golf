# Implementation decisions
2026-09-22: Build in Q:/Projects/Infini-Golf per supplied workspace. C:/PFS/AGENTS.md missing; supplied studio instructions followed. OneDrive remains read-only.
Use npm workspaces, Node 24 built-in SQLite, Fastify, React/Vite, Three.js and @dimforge/rapier2d-deterministic-compat 0.20.0 (official package metadata confirms current main repository). Pin browser/server to identical package. Determinism claims require measured replay agreement.
Canonical schema: integer floor cell coordinates in surfaces; placed tee/cup are objects. Quarter tile obstacle snapping. x/y simulation maps to x/z presentation. Units = tiles.
Visual contract after inspecting all four references: quiet warm tabletop, elevated single-plane green, cream rails, coral flag, clear shadows, original garden props. Course occupies central viewport. Mobile controls in thumb reach. Reference screenshots never shipped.
API prefix /api; dev web 5173 proxies server 3100. Production server hosts dist/web and crawler metadata. Local/test commerce only. No public hosting or external messages authorized.

2026-09-22 integration decisions:
- Session establishment is sequential: only GET /session creates a guest. Public parallel GETs never create competing cookie identities. Scene mounting waits for profile and the correct versioned hole; audio failure cannot cancel a shot.
- Only the authoritative discovery response populates discovery, so removed official content is not resurrected by the bundled teaching catalog. Cached hole keys include physics version, hole ID and immutable version. 4xx responses never fall back to stale cache.
- Completed connected and offline submissions enter a durable IndexedDB outbox before POST. The exact idempotency key survives retries and removal occurs only after a verified response. Errors remain inspectable/exportable. Private account/API data is not service-worker cached.
- Service-worker shell caches use a unique build ID. The old shell stays with its hashed assets until an explicit update outside play/editor. Physics and catalog validation also apply to persisted snapshots/replays.
- Editor and inspect rendering do not create a Rapier world. Invalid in-progress geometry remains editable. Resource cleanup is registered before allocations, disposes owned GPU resources and late GLTF loads, cancels RAF/listeners, and releases the WebGL context. Quality and reduced-motion changes preserve a live attempt.
- Legal pointer/keyboard vectors share integer-circle quantization; naive independent rounding could exceed the maximum legal magnitude. Static preview uses the real collider world; gold dashed segments disclose uncertainty at moving/force/portal/surface transitions.
- Phase preview is visual only: one authoritative per-run consumption, +120-tick ghost bars for four seconds. Shield and mulligan consumption are also persisted per expedition; ordinary play never inherits run effects.
- Self-host fonts, lazily load Editor/GameModes/BrandStudio, cap pixel ratio and particles, and keep replay work in a bounded worker queue. Initial compressed build bytes and observed frame cadence are distinct measurements.
- SQLite uses immutable published JSON plus separate removal state. Seeding only inserts missing versions and never mutates a published definition or invents community popularity. All sample commercial activity is explicitly fictional/local/test.
- Domain tests use real worker replay verification and isolated databases. Browser tests use visible putting/editor controls; targeted persisted checkpoints isolate otherwise-random perk cases and are labeled accordingly.

## User-directed rename and putting update — 22 September 2026

- User selected `infini.golf` as the title, replacing the original working name. Workspace and package scope use `Infini-Golf` / `@infini-golf`; immutable historical snapshots, stable browser/session keys and original supplied references retain compatibility identifiers.
- Ball-local power feedback is authoritative to the displayed input: warning begins strictly above75%, progresses orange→red, and includes a text label. Screen-space grab displacement fixes off-centre precharge and zoom-dependent sensitivity without changing physics/versioned replays. Narrow-screen HUD sits below the ball to reveal the cup.
- A mode-ticket renewal extends only expiry; original wall time and exact snapshot remain. A committed ticket accepts only the same replay. Removal decisions are independent holds and unavailable Daily records retain frozen references.
- Run resource-heavy browser and domain suites in sequence on this host. Parallel graphics + verifier-worker saturation can trigger the intentional replay deadline; do not loosen production verification bounds to hide an overloaded test runner.

2026-09-22 user-directed expansion supersedes the original flat-board scope: ig2 adds supported terrain heights, ramps, airborne motion, guided loops, timed windmills and bounded cats, while a separately preserved cg1 verifier handles immutable originals. Seven-character links refer to exact published versions. Ratings require independent verified clears. Power controls occupy reserved space outside the aiming canvas. See TOYBOX_EXPANSION.md for current acceptance and limits.
