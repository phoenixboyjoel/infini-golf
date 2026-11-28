# infini.golf

A miniature-golf game at **[infini.golf](https://infini.golf)**: play to earn reusable construction parts, build a hole, prove its clear with the shared simulation, publish an immutable link, and play asynchronous rounds with another browser identity. Includes 29 authored holes, 24 mechanics, 24 earned-coin cosmetics, a fresh four-hole Daily Course, five-stage expeditions, and two explicitly fictional brand campaigns.

The public deployment serves static assets and a Node.js API/replay worker through Vercel, with durable pooled PostgreSQL on Neon. Local development retains SQLite through the same async database interface. See [VERCEL_DEPLOYMENT.md](docs/VERCEL_DEPLOYMENT.md) for the architecture and deployment procedure, and [BUILD_STATE.md](docs/BUILD_STATE.md) for the lead's current build/evidence ledger.

The **Player Feedback** tab accepts private glitches, ideas and tips with an immediate receipt and subsequent studio replies. The owner’s registered account is provisioned for the separate staff feedback portal; see [PLAYER_FEEDBACK.md](docs/PLAYER_FEEDBACK.md) for access and testing. Production has no real payment provider or recovery email delivery. Test-payment actions and development role fixtures are disabled there. Sample campaigns remain explicitly fictional. Read [REQUIREMENTS.md](docs/REQUIREMENTS.md) and the dated playtest reports for implemented scope and measured limits; deployment does not establish physical-device support, sustained capacity, or player enjoyment.

**Infinigolf Club** at `/club` is a shared public text lounge. Guests can read; registered players can chat, remove their own messages, mute and report. The existing registered staff role controls the unlisted `/admin/club` moderation portal. Approved original cover artwork appears on the homepage, in the Club and in invitation previews. See [CLUB_RELEASE.md](docs/CLUB_RELEASE.md) for contracts, evidence and limits. **Meadow Range** at `/range` offers ten-shot target practice with device-local scores, the same miniature-course presentation and pull-back feel as the greens, a low behind-ball camera that follows flight, bounces and roll, larger spread-out targets, optional Overview, and compatible Canvas fallback. Points count where the ball stops; the previous meadow record stays separate from the new layout. [Range physics and space](docs/RANGE_ROLL_AND_SPACE.md). Fast putts receive a visible cup-skip cue. [Range and cup feedback](docs/RANGE_FLIGHT_AND_CUP_FEEDBACK.md).

Course, Daily and range sharing includes **Share in Club** with explicit review before posting. Public game links in the lounge open separately while keeping its draft in place. [Course-sharing release](docs/CLUB_COURSE_SHARING.md).

**Saved** in the homepage course tabs keeps up to100 exact published greens or collections. Bookmark from cards or while playing, then open, share or remove from the list. Creating an account preserves the guest's bookmarks. [Saved courses release](docs/SAVED_COURSES.md).

Verified public-hole results offer **Play next green**, with a relevant published suggestion, exact-version replay and nearby save/share controls. Daily, creator and other ordered modes keep their own continuation. [Result continuation](docs/NEXT_GREEN.md).

## Launch

Prerequisites: **Node.js 24.13 or newer**, npm, and a modern browser. WebGL2 provides the full 3D presentation; Canvas2D offers simpler compatible graphics when GPU startup fails. Node's bundled SQLite emits an experimental API warning on Node 24; local use needs no separate database service.

```powershell
cd Q:\Projects\Infini-Golf
npm ci
Copy-Item .env.example .env
npm run db:seed
npm run build
npm start
```

Open **http://127.0.0.1:3100**. Migrations and idempotent fixture seeding also run automatically at startup. Stop with Ctrl+C. Keep the same `data/infini-golf.sqlite` and associated WAL files for persistent progress. Back up the database while the server is stopped. Seed never resets players or rewrites an existing published snapshot. Changes to authored content require a new immutable version or a separate fresh QA database.

For development:

```powershell
npm run dev
```

Open **http://127.0.0.1:5173** for HMR. The API and built application remain on port 3100. `/qa.html` and `/perf.html` are development-only verification pages on port 5173. Service workers register only in the production build. Use separate browser profiles for development and acceptance testing when possible.

The `.env` file is read by the start, dev-server, and seed scripts. Defaults bind only to loopback. `PUBLIC_ORIGIN` must match the origin used to access the API. `DB_PATH` selects local SQLite; `DATABASE_URL` selects PostgreSQL and takes precedence over `DB_PATH`. Leave `TEST_PAYMENT_SECRET` empty to generate and persist a private random test-provider secret. Payment fixtures also require explicit local fixture enablement and a nonproduction loopback origin. No cloud account is required for local play.

The existing local database and backups remain preserved. At this documentation handoff, the old process on port 3100 had not been restarted with the new deployment source. A new build on disk does not update an already-running API process. Cloud data is separate; startup does not automatically migrate local player records into Neon.

## Verification

```powershell
npm test
npm run content:verify
npm run build
npx playwright install chromium webkit
# Keep npm run dev running: browser UI uses :3100; golden parity uses :5173/qa.html.
npm run test:e2e -- --project=chromium --project=webkit
```

The Firefox project is also configured. Its installed executable failed to launch on the build host (`spawn UNKNOWN`); run it separately on a host where Firefox launches. Chromium-only fault-injection/pinch checks explicitly skip other engines. Staff browser checks skip when role fixtures are disabled. Domain tests still exercise staff permissions, import validation, payments, and moderation using isolated databases.

Run graphics-heavy browser suites and the full domain suite in sequence on this host. Give scoped browser runs separate `--output=test-results-name` paths and set `PLAYWRIGHT_JSON_OUTPUT_FILE` for each report. Do not rebuild while a browser journey is navigating lazy chunks. Full evidence and commands are in `docs/evidence`, `docs/EDITOR_QA.md`, and `docs/BACKEND_QA.md`.

## Five-minute demonstration

1. Open a fresh browser profile at the public site or local game and select **Learn to putt**. Drag backward from the ball to putt. For a reproducible accessible-control demonstration, select **Aim controls**, use **-90 degrees / 42%**, and Shoot on *Hello, Cup*. The server verifies the shot and grants six starter parts. The homepage's **Create a course** button grants the same basic kit and opens the builder directly.
2. Select **Next hole**. On *Bank on It*, try the bank preview or use **-90 / 41.2%**, wait for the ball to stop, then **-0.31 / 36.9%**. The verified clear earns a reusable bumper. Select **Build with this**.
3. Place a bumper away from the putting line. The accessible **Place without the canvas** controls can place it at **8,8**. Select the Cup in **Objects** and set **X=4, Y=3.5**; the default tee is **4,8.5**. Name and save the draft. **Test from tee**, then shoot **-90 / 41.2%**. Return to the editor; **Publish** is now enabled for this exact clear. Copy the link.
4. Open that link in a separate browser profile/incognito window, clear it, and inspect its parts. Progress and result belong to the second server identity. Editing the original draft invalidates its clear proof while the old published link stays frozen. The **Friends** screen creates a private ordered three-hole challenge and tracks each person's partial scorecard; send invitations yourself.
5. From Play, choose a clearly labeled sample brand pack or open **Settings → Brand studio**. Cloudberry Soda and Moss & Marble have three holes each. Complete the campaign, claim its styles, inspect their origin and any allocated serial, and build with them. A numbered edition requires eligible par clears and remaining supply; retrying a claim never creates another copy. Their public sample cards and provenance are available before earning them.

Full campaign completion extends this demo depending on putting pace. All authored solution commands are in `packages/content/src/solutions.json`; these prove solvability, not a five-minute user-study result.

## Bigger greens and new toys

Play → **Up & Away** contains Uphill Garden, Skybridge, Windmill Way, Loop the Loop and Catnap Meadows. Clear Uphill Garden to earn the ramp, windmill, loop and sleepy cat. Sand remains a reusable ground tool. New cups are wider and catch more slow rim putts. Old published versions still use their original rules, with an in-game link to the updated official green.

Shot power sits outside the aiming canvas: a left rail on desktop and a separate strip on phones. Above 75% it shifts through orange to red. **Cancel shot**, releasing a drag over that button, or **Escape** cancels without a stroke. Drag empty green to pan; scroll/pinch to zoom; **Find ball** recenters.

The editor supports boards up to **64×64**, terrain heights **0–8**, ramps, open ledges and falling/landing. Shift-drag or WASD pans the editor; scroll/pinch zooms; Find tee recenters. The camera stays in place when editing. Resize preserves existing work and refuses to clip it. One terrain height per cell is supported; stacked overlapping floors are not.

Published holes and course collections receive immutable seven-character root URLs, such as `/<course-code>`. Enter a code from Play, browse creator collections, or choose **Top rated creators**. Only independent players with a server-verified clear can rate that version. Public links use `https://infinigolf.vercel.app`; local and preview links belong to their own configured origins and databases.

## Creator and recovery behavior

Select a piece, move its snapped preview over the board, then click to place it. Placing selects that object; drag it directly to reposition it. Duplicate stages a preview of the copy, and **R** rotates the preview. **Done** or **Escape** leaves placement mode. Ground and erase tools paint continuous strokes, with one undo per gesture. **Fine tune** contains optional numeric controls. See [EDITOR_PLACEMENT.md](docs/EDITOR_PLACEMENT.md).

The editor supports ground painting, grid/object tools, rotation, move, duplication, erasing, bounded undo/redo, numeric placement, zoom/pan, pinch cancellation, validation, source-preserving remix, JSON import/export, autosave, and an accessible object list. **Details** assembles 1–9 already cleared/published owned holes into an immutable course. Imported JSON never grants inventory. Locked/unowned pieces remain inspectable and can be replaced with owned equivalents before testing/publishing.

**Play → Save these holes for offline play** stores selected snapshots. A loaded shell and downloaded holes work offline; first use still needs the server. Completed replays wait in IndexedDB until server verification. **Settings → Saved rounds & recovery** exposes retry errors and replay export. Failed uploads retain local edits; revision conflicts retain a recovery copy. If browser storage is disabled, the game explains export recovery and online server saving remains available. Challenge/expedition URLs retain their server checkpoint on reload; the current stage resumes from the tee, and connected time continues. Offline rounds do not enter connected-time challenges or claim a daily date from the device clock.

Build-version service-worker caches keep a loaded application together. Updates are offered away from active play and the editor. Deep links use immutable `?v=` versions; `/embed/h/:id?v=1` offers a compact click-to-play player and a full-page identity link. The supplied iframe test host exercises this locally; third-party cookie behavior on real publishing sites still needs validation.

## Daily Course

The homepage opens today's four-hole course at `/daily`. Four daily-exclusive layouts are generated for each UTC date, sharing a small story such as a snail's postal round or an otter picnic. Monday starts with broad, simple fairways; routes, surfaces and precision passages grow more demanding through Sunday. These layouts are separate from the authored packs and creator discovery.

Each competition runs from **00:00 UTC to the next 00:00 UTC**. Only a complete four-hole run ranks: lowest total strokes wins, with whole-run time breaking ties. The timer starts when you start the course and includes pauses, reloads and time between holes. Each putt saves a verified command checkpoint; reload reconstructs the ball and strokes. Restart begins a fresh whole course. Previous dates keep read-only scorecards. The first full clear each day awards 100 XP and 50 coins; repeat rounds can improve your score.

The homepage loads without the 3D engine; it loads when you play or build. See [DAILY_COURSE_API.md](docs/DAILY_COURSE_API.md), [DAILY_CONTENT.md](docs/DAILY_CONTENT.md), and [DAILY_BUILDER_PLAYTEST.md](docs/DAILY_BUILDER_PLAYTEST.md) for scoring rules and measured evidence. Generated route proofs establish solvability and progression constraints, not human difficulty or long-term variety.

## Local brand, asset, and review demonstration

Read [BRAND.md](docs/BRAND.md) for exact API contracts. `fixtures/original-cap.glb` is an original 48-triangle external-import example; regenerate with `node fixtures/generate-cap.mjs`. The import validator quarantines bounded static GLB geometry, rejects external resources/unsupported mechanics, and serves an approved model only after staff review. Renderer and simulation share the approved mechanic footprint.

For staff/reviewer UI demonstrations, stop the server, set `ENABLE_DEV_FIXTURES=true` in `.env`, leave `NODE_ENV` nonproduction and the origin loopback, then restart. **Brand studio → Staff** exposes labeled local identities. Fixtures are off by default and refused in production, including previously issued fixture cookies. Use the return-to-player control to restore the original identity. These are local test roles, not user-grantable production permissions.

Managed briefs and self-service campaigns persist separately. Organization verification, content review, campaign state, and payment state are distinct. Enabled local test checkout is labeled **no money charged**, uses a signed local webhook, and records idempotent events. Public production rejects checkout, test completion and test webhooks; a test-paid commercial campaign cannot be launched there. Reports support independent reviewer recommendations, staff resolution, appeals, and audit records, but a production operator still needs private provisioning. No external invitations, brand contacts, or charges are sent by these workflows.

## Source map

| Location | Responsibility |
| --- | --- |
| `packages/shared` | Versioned canonical schema, validation, legal shot quantization |
| `packages/sim` | Deterministic Rapier world, 120 Hz commands, replay verification, preview casts |
| `packages/content` | 24-part registry, six authored packs, 29 current holes and 24 preserved legacy versions, cosmetics, saved solutions |
| `apps/web/src/CourseScene.tsx`, `geometry.ts` | Three.js presentation, input, original procedural art, lifecycle cleanup |
| `apps/web/src/Editor.tsx`, `editor-model.ts` | Builder, history, validation and publication flow |
| `apps/web/src/DailyCourse.tsx`, `GameModes.tsx`, `BrandStudio.tsx` | Daily Course, social/expedition and brand/review UI |
| `apps/server/src` | Async SQLite/PostgreSQL persistence, sessions, worker verification, economy, brand/review routes |
| `tools/build-vercel.mjs`, `vercel.json` | Build Output API packaging, static routes, Node.js API/replay-worker deployment |
| `fixtures`, `tests`, `docs/evidence` | Reproducible imports, meaningful tests, actual browser captures |

Original visual assets are generated in `geometry.ts`, `components.tsx`, `public/icon.svg`, and `fixtures/generate-cap.mjs`. Audio is original Web Audio synthesis. Supplied visual references are design references only and are not shipped as game assets. Third-party licenses are listed in [THIRD_PARTY.md](docs/THIRD_PARTY.md).

## Public deployment limits

The Vercel site and Neon storage are provisioned; current deployment and acceptance evidence are recorded in BUILD_STATE.md. Operational monitoring, backup/restore procedures, email ownership/recovery, physical devices and sustained public load are not established by that deployment. PostgreSQL transactions serialize business writes with a database advisory lock across function instances; this preserves current invariants but is not a high-throughput claim. Local SQLite remains a single-process option. PostgreSQL rate counters are shared across cloud instances; these basic limits and guest identities do not prove human uniqueness or constitute comprehensive abuse prevention. Human enjoyment, long-term variety and difficulty remain unmeasured. Native apps, realtime multiplayer/chat/trading, arbitrary custom scripts/physics and stacked overlapping floors remain outside this MVP's scope.

## infini.golf update — 22 September 2026

The product is now **infini.golf**; the workspace is `Q:/Projects/Infini-Golf`, npm workspaces use `@infini-golf/*`, and the default database is `data/infini-golf.sqlite`. Existing local player data was checkpointed, backed up to `data/pre-infini-rename.sqlite`, and moved intact. Original users/sessions were retained and all 24 pre-existing immutable hole rows were compared byte-for-byte against that backup (zero changes). Browser database identifiers and session cookies deliberately retain their original internal keys so drafts, offline replays, preferences and identities survive the rename. Old official creator credits are translated for display; published snapshot contents and hashes are never rewritten. Supplied source/reference documents remain historical inputs.

Putting now measures displacement from the actual grab point in screen pixels. A six-pixel dead zone prevents taps/tremors from shooting; full power takes a shorter pull on phones and remains consistent through camera/zoom changes. The power indicator now occupies its own reserved rail, turning orange then red above 75%. The preview and arrow use the same warning scale. Touch cancellation, lost pointer capture, pause and Escape cancel cleanly. Numeric aiming remains available. Real pointer play completed Hello Cup in one stroke and Bank on It in two, with server-verified rewards.

The cross-pillar audit also repaired expired mode-ticket recovery without resetting challenge time/resources, independent moderation removal holds, safe unavailable Daily archive/current entries, and Daily context after page refresh. Current focused results and browser evidence are in `docs/INFINI_PLAYTEST.md`.
